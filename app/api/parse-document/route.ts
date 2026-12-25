import { NextRequest, NextResponse, after } from 'next/server';
import { requireProfile } from '../../../lib/supabase/route';

/**
 * HWP 계열 문서 파싱 API — kordoc으로 구조 보존 마크다운(표 포함) 추출.
 *   POST (multipart/form-data, field "file")  ← 직행, raw ≤ 4MB (download hop 없음)
 *   POST { filePath }                          ← Storage 경유, raw > 4MB (Vercel 4.5MB 본문 한도 우회)
 *
 * 스코프: .hwp/.hwpx/.hwp3/.hwpml만. PDF는 native 멀티모달로 보내고, docx/xlsx는 클라이언트에서 처리.
 * kordoc은 zlib·cfb 등 Node 내장 모듈을 쓰므로 nodejs 런타임 필수.
 * Supabase Storage(서울)와의 download 지연을 줄이려고 서울 리전 고정(chat/showtimes와 동일).
 *
 * 설계: docs/plans/tools/PLAN_KORDOC_INTEGRATION_260620.md §3 (4MB 임계값 라우팅).
 */
export const runtime = 'nodejs';
export const preferredRegion = 'icn1';
export const maxDuration = 60;

// HWP 계열 4종만 — PDF(native)/docx(mammoth)/xlsx(현행)는 제외
const SUPPORTED = ['.hwp', '.hwpx', '.hwp3', '.hwpml'];
const STORAGE_BUCKET = 'chat-docs';
// filePath 는 업로드가 만든 형식(`${uid}/${timestamp}_${safeBaseName}.ext`)만 허용한다.
// 소유권은 Storage RLS 가 강제하고, 이 정규식은 형태만 본다(`..`·중첩 슬래시 차단).
const STORAGE_PATH_RE = /^[0-9a-f-]{36}\/\d+_[a-z0-9._-]+\.(hwp|hwpx|hwp3|hwpml)$/i;
// 마크다운 길이 상한(L4) — NIA 159K자(≈5만 토큰) 사례. /api/chat 주입 전 트렁케이트로
// LLM TTFT·생성 지연 + 토큰 비용 절감. 대다수 문서(중기부 35K 등)는 영향 없음.
const MARKDOWN_MAX = 100_000;

const isSupported = (name: string) => {
  const lower = (name || '').toLowerCase();
  return SUPPORTED.some((ext) => lower.endsWith(ext));
};

async function parseBuffer(buffer: Buffer) {
  // 동적 import — kordoc 미설치 환경에서 빌드가 깨지지 않도록
  const { parse } = await import('kordoc');
  // kordoc은 Buffer를 직접 수용. Buffer는 풀링된 ArrayBuffer의 뷰일 수 있으므로
  // .buffer 슬라이스 대신 Buffer 자체를 전달(잘못된 오프셋 방지).
  return parse(buffer);
}

function buildResponse(result: Awaited<ReturnType<typeof parseBuffer>>) {
  if (!result.success) {
    return NextResponse.json(
      { error: result.error || 'Parse failed', code: result.code },
      { status: 422 },
    );
  }
  // 길이 상한(L4) — 한도 초과 시 트렁케이트 + 안내 문구
  let markdown = result.markdown ?? '';
  let truncated = false;
  if (markdown.length > MARKDOWN_MAX) {
    markdown = markdown.slice(0, MARKDOWN_MAX) +
      `\n\n[...문서가 길어 약 ${MARKDOWN_MAX.toLocaleString()}자에서 잘렸습니다. 이후 내용은 포함되지 않았습니다.]`;
    truncated = true;
  }

  // 페이로드 최소화(L5) — blocks[] 원본은 반환하지 않음
  return NextResponse.json({
    markdown,
    truncated,
    fileType: result.fileType,
    blockCount: result.blocks?.length ?? 0,
    tableCount: result.blocks?.filter((b) => b.type === 'table').length ?? 0,
    metadata: result.metadata ?? null,
  });
}

export async function POST(req: NextRequest) {
  try {
    // 두 경로 모두 인증을 요구한다 —
    //   ⓐ 직행도 파싱 연산을 소비한다.
    //   ⓑ 는 Storage download 가 토큰을 검증하지만 ⓐ 는 DB 를 거치지 않아 위조 토큰이 통과한다
    //     (userIdFromToken 은 서명을 안 본다) → 두 경로 모두 requireProfile 로 먼저 확인한다.
    const auth = await requireProfile(req, 'parse-document');
    if (auth.res) return auth.res;
    const { db } = auth;

    const contentType = req.headers.get('content-type') || '';

    // ── ⓐ 직행: multipart/form-data raw 바이너리 (raw ≤ 4MB) ──
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') {
        return NextResponse.json({ error: 'Missing file field' }, { status: 400 });
      }
      const fileName = (file as File).name || '';
      if (!isSupported(fileName)) {
        return NextResponse.json({ error: `Unsupported format: ${fileName}` }, { status: 415 });
      }
      const buffer = Buffer.from(await (file as File).arrayBuffer());
      const result = await parseBuffer(buffer);
      return buildResponse(result);
    }

    // ── ⓑ Storage 경유: { filePath } (raw > 4MB) ──
    const { filePath } = await req.json();
    if (!filePath || typeof filePath !== 'string') {
      return NextResponse.json({ error: 'Missing filePath' }, { status: 400 });
    }
    // 경로 형식 엄격 검증 — traversal(`..`/슬래시)·타 객체 접근 차단(IDOR 완화)
    if (!STORAGE_PATH_RE.test(filePath)) {
      return NextResponse.json({ error: 'Invalid filePath' }, { status: 400 });
    }
    const { data, error } = await db.storage.from(STORAGE_BUCKET).download(filePath);
    if (error || !data) {
      console.error('[parse-document] storage download failed:', error?.message || 'no data');
      return NextResponse.json({ error: 'Storage download failed' }, { status: 502 });
    }

    // 글자를 뽑으려고 올린 임시본이다 — 대화에 붙는 파일은 보낼 때 따로 올라가므로, 남기면 어느 대화 것도 아닌 파일이 된다.
    // 사용자 권한(RLS)으로 지워 남의 파일은 지울 수 없다
    after(async () => {
      const { error: removeError } = await db.storage.from(STORAGE_BUCKET).remove([filePath]);
      if (removeError) console.warn('[parse-document] temp file left behind:', removeError.name);
    });
    const buffer = Buffer.from(await data.arrayBuffer());
    const result = await parseBuffer(buffer);
    return buildResponse(result);
  } catch (err: any) {
    // 예상 못 한 예외의 원문(파서 내부·스택 단서)은 로그에만. 파서가 알려 주는 실패 이유(buildResponse)는 그대로 둔다
    console.error('[parse-document] failed:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
