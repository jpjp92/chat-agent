# Upload & Document Parsing Guide

업로드 가능한 모든 파일 타입과 각 처리 경로(멀티모달 네이티브 vs 텍스트 추출) 레퍼런스. 첨부 → 추출/전달 → 모델 입력까지의 흐름과 한도·동작을 한 곳에 정리한다.

> 최종 수정: 2026-12-27

> 관련: kordoc HWP 연동 [`../logs/DEV_260621.md`](../logs/2026/06/DEV_260621.md) §6·§7, 검증·설계 [`../logs/DEV_260620.md`](../logs/2026/06/DEV_260620.md) §2, [`../plans/tools/PLAN_KORDOC_INTEGRATION_260620.md`](../plans/tools/PLAN_KORDOC_INTEGRATION_260620.md)
> 코드: 첨부 처리 [`components/ChatInput.tsx`](../../components/ChatInput.tsx) `processFile`, 서버 파싱 [`app/api/parse-document/route.ts`](../../app/api/parse-document/route.ts), 컨텍스트 주입 [`src/hooks/useChatStream.ts`](../../src/hooks/useChatStream.ts)

---

## 공통 제약

| 항목 | 값 | 위치 |
|---|---|---|
| 최대 첨부 개수 | **3** | `MAX_ATTACHMENTS` |
| 최대 파일 크기 | **50MB** (이미지·문서·영상 공통 — Supabase 무료 요금제의 파일당 상한, 12-25 에 100MB 에서) | `MAX_FILE_SIZE` |
| HWP 직행/Storage 임계값 | **4MB** (`INLINE_MAX`) | ChatInput `parseViaKordoc` |
| `accept` 속성 | `image/*, video/*, application/pdf, .docx, .xlsx, .txt, .md, .csv, .hwp, .hwpx, .hwp3, .hwpml, .pptx` | ChatInput |

> ⚠️ Vercel 함수 본문 한도 4.5MB — 텍스트 추출형은 추출 결과(텍스트)만 `webContent`로 전송하므로 영향 적음. 멀티모달(이미지/PDF)은 공개 URL(`storageUrl`) 우선, 인라인 base64는 압축/크기로 관리. HWP만 4MB 임계값으로 직행/Storage 분기.

---

## 두 가지 처리 경로

### A. 멀티모달 네이티브

바이너리/`fileData`를 모델 입력으로 전달해 레이아웃·이미지·표를 직접 인식한다. 이미지는 선택한
Gemini/GPT가 처리한다. PDF는 GPT도 Responses `input_file`로 직접 읽는다(2026-10-11, [DEV_261011](../logs/2026/10/DEV_261011.md)).
영상·오디오는 OpenAI 어댑터가 받지 않으므로 GPT 선택 시 `ROLE_MODEL`(3.5 Flash-Lite)이 대신 답한다.

| 타입 | 처리 | 비고 |
|---|---|---|
| **이미지** (`image/*`) | 클라에서 최대 1920px·JPEG 85% 압축 후 `image_url` | GIF는 애니메이션 보존 위해 원본 유지 |
| **영상** (`video/*`) | Gemini 네이티브 비디오 파트 | GPT 선택 시 `ROLE_MODEL`(3.5 Flash-Lite)이 대신 답함. YouTube 원본도 동일 |
| **PDF** (`application/pdf`) | Gemini 네이티브 멀티모달(`fileData` fileUri/base64) | GPT 선택 시 GPT가 `input_file`로 직접(업로드·링크 `file_url`, 인라인 `file_data`). 링크를 못 받으면(400) 그 턴만 `ROLE_MODEL`. **kordoc 경유 안 함** |

> 서버 `supportedMimeTypes`는 `audio/`도 멀티모달로 수용하나 `accept`에 없어 파일 선택기로는 노출 안 됨(백엔드 capable, UI 미노출).

### B. 텍스트 추출 (extractedText → `[EXTRACTED_CONTENT:]`)

추출 텍스트를 `webContent`에 `[EXTRACTED_CONTENT: 파일명]` 마커로 주입. 모델은 텍스트만 본다.

| 타입 | 추출 방식 | 위치 | 표 보존 |
|---|---|---|---|
| **HWP 4종** `.hwp/.hwpx/.hwp3/.hwpml` | **kordoc** → 구조 보존 마크다운(진짜 `<table>`) via `/api/parse-document` | **서버** | ✅ `<table>` (colspan/rowspan) |
| **XLSX** `.xlsx` | SheetJS → 마크다운 표(첫 시트) | 클라 | ✅ 마크다운 표 |
| **CSV** `.csv` | 줄/콤마 파싱 → 마크다운 표 | 클라 | ✅ 마크다운 표 |
| **DOCX** `.docx` | mammoth **`convertToHtml`** → `<table>` 보존 | 클라 | ✅ `<table>` (th/td) |
| **PPTX** `.pptx` | JSZip — `<a:tbl>`→마크다운 표 + 비표 텍스트(슬라이드별) | 클라 | ✅ 마크다운 표(병합 셀은 근사), 이미지 위주 슬라이드는 안내 문구 |
| **TXT/MD** `.txt/.md` | UTF-8 디코드(실패 시 EUC-KR 폴백) | 클라 | — |

---

## HWP 파싱 상세 (kordoc)

기존 `.hwpx`는 JSZip `<hp:t>` 텍스트만 추출해 셀 경계가 공백으로 뭉개졌고(표→평문), 구형 `.hwp`/`.hwp3`/`.hwpml`은 미지원이었다. kordoc은 `<th>/<td>`로 키-값을 보존 → 요약·표 질의 정확도 직결.

```
HWP 첨부 → ChatInput.parseViaKordoc(file)
  ├─ raw ≤ 4MB → [직행] POST /api/parse-document  (multipart raw, download hop 없음·55~62% 빠름)
  └─ raw > 4MB → POST /api/create-signed-url → Storage PUT → POST {filePath}
                    → 서버가 storage.download → kordoc.parse  (Vercel 4.5MB 우회)
  → { markdown, truncated, fileType, blockCount, tableCount, metadata }
  → extractedText → webContent [EXTRACTED_CONTENT:] → /api/chat
  실패 시(.hwpx 한정) → 기존 JSZip <hp:t> 폴백 (.hwp/.hwp3/.hwpml은 폴백 없음=원래 미지원)
```

- 라우트: `runtime=nodejs`, `preferredRegion=icn1`, `maxDuration=60`. `next.config.ts`에 `serverExternalPackages:['kordoc','pdfjs-dist']`(webpack이 kordoc 내부 pdfjs worker 정적 import 번들하려다 빌드 실패 → 외부화).
- **길이 상한(L4)**: 마크다운 100,000자 초과 시 트렁케이트 + 안내(`truncated:true`). NIA 159K자 사례 대응.
- **인증·보안**: 두 `/api/parse-document` 경로 모두 Bearer 토큰을 요구한다. Storage 경로는 `^{uuid}/\d+_[a-z0-9._-]+\.(hwp|hwpx|hwp3|hwpml)$` 형태만 받고, 첫 세그먼트 소유권은 Storage RLS가 `auth.uid()`와 대조한다. 4MB 초과 HWP 의 임시본은 파싱 뒤 사용자 권한으로 지운다(12-25).
- **대화를 지우면 첨부도 지운다**(12-25): 올린 파일 경로를 `chat_messages.attachment_paths` 에 모두 적어 두고, 대화 삭제 때 함께 지운다. 다른 대화가 쓰는 파일은 남긴다([server/attachment-files.ts](../../server/attachment-files.ts) · [DEV_261225 §22](../logs/2026/12/DEV_261225.md)).

---

## PDF 처리 상세 (네이티브 멀티모달)

PDF는 **첫 턴에 텍스트 추출(kordoc/mammoth) 경유 금지**다(후속 턴 근거용 `pdfText`는 별도 — 아래 멀티턴). Gemini가 PDF를 직접 읽어 레이아웃·표·이미지·스캔본까지 인식한다. `[EXTRACTED_CONTENT:]` 마커를 만들지 않는다. GPT도 PDF 원본을 `input_file`로 직접 읽는다(텍스트 추출 아님).

```
PDF 첨부 → ChatInput: base64 data URL로 읽기(압축·추출 없음)
  attachment = { data: base64, mimeType: 'application/pdf', extractedText: undefined }
  │
  └─ useChatStream 업로드 판정 (raw = base64 × 0.75)
       ├─ raw < 1MB  → 인라인 base64 유지 (Vercel 4.5MB 본문 우회 가능)
       └─ raw ≥ 1MB  → chat-docs 버킷 업로드 → data를 공개 URL로 교체
  │
  └─ /api/chat 전달:
       ├─ data=http(업로드됨) → fileData { fileUri, mimeType:'application/pdf' }  ← Gemini가 URL에서 직접 읽음
       └─ data=base64(인라인) → image_url { url:'data:application/pdf;base64,…' }
```

**핵심 동작**
- **크기**: 네이티브라 30MB+ 가능. **1MB 임계값**으로 인라인(base64)/Storage(공개 URL) 분기 — HWP의 4MB 임계값과는 별개(PDF는 base64라 임계값이 더 보수적). 업로드 후 URL 치환은 **세션 상태에도 반영**해야 다음 턴 history가 base64를 재전송하지 않는다(누락 시 3.9MB PDF → 후속 요청 10.4MB 선차단, DEV_261013 §7).
- **검색 게이트**: PDF는 Gemini 멀티모달 경로로 처리되므로 Search 동시 사용을 끄고 첨부 본문을 우선한다.
  ⚖️ **이 차단은 Gemini 전용이다**(2026-09-02 정정). tier 400 은 *"Gemini 는 이미지와 grounding 을 한
  요청에 못 담는다"* 는 API 사실이고, OpenAI Responses 는 `input_image` 와 `web_search` 를 함께 보낸다 —
  그래서 `decideGoogleSearch` 가 `provider` 를 받아 400 을 Gemini 턴에서만 낸다
  ([REF_SearchRouting §1-1](REF_SearchRouting.md), [DEV_260902 §3.1](../logs/2026/09/DEV_260902.md)).
- **멀티턴** (2026-10-13 변경, [DEV_261013 §7](../logs/2026/10/DEV_261013.md)):
  - chat 라우트는 최근 **메시지 3개**(`mediaWindow`, 턴이 아니라 메시지 단위)의 첨부만 history에 재전송(`fileData`)한다 — **후속 1회째까지만** PDF 원본이 가고, 2회째부터는 `[Attached File: 파일명]` 이름표만 남는다.
  - 그 공백을 메우려고 첨부 시 브라우저에서 **pdfjs로 텍스트층을 추출**해 `pdfText`(최대 200K자, [lib/pdf-text.ts](../../lib/pdf-text.ts))에 담는다. 첫 턴엔 쓰지 않고(`extractedText`와 분리 — 첫 분석은 네이티브 그대로), 후속 턴에 `lastActiveDoc.pdfText` → `[PREVIOUSLY_UPLOADED_DOCUMENT_CONTENT:]`(30K자 상한)로 복원한다.
  - `pdfText`는 서버로 보내지 않는다(클라 전용). 스캔 PDF는 텍스트층이 없어 빈 값 → 기존처럼 이름표만.
  - 한계: `lastActiveDoc`은 메모리 상태라 새로고침하면 사라진다(DOCX 등도 동일). 30K자 초과분은 잘린다.
- **저장/표시**: 업로드 경로는 `${auth.uid()}/{timestamp}_{name}`이고 쓰기·열거는 Storage RLS가 격리한다. 다만 버킷은 아직 public이라 `getPublicUrl`을 아는 제3자의 읽기는 가능하며, 비공개 전환과 기존 URL 백필은 Phase 2 백로그다.

> 비교: **표/키-값 추출이 목적**이면 HWP/XLSX/CSV(구조 보존)가 유리하고, **레이아웃·이미지·스캔 인식**이 목적이면 PDF 네이티브가 최선. 같은 한글 문서라도 .hwp는 kordoc(표 마크다운), .pdf는 멀티모달로 서로 다른 강점.

---

## 링크 PDF (다운로드형 URL 포함)

사용자가 PDF 링크를 주면 업로드 PDF 와 같은 경로를 탄다(2026-10-14, [DEV_261014](../logs/2026/10/DEV_261014.md)).

- **판별**: 경로가 `.pdf` 로 끝나는 링크는 바로 PDF. 그 외(`callDownload.do` 등)는 `/api/fetch-url` 이 응답으로 판별한다 —
  Content-Type → `Content-Disposition` 파일명 → 본문 `%PDF-` 순([pdf-sniff.ts](../../server/pdf-sniff.ts)).
  대체 스크래퍼가 PDF 바이트를 글자로 돌려준 경우도 PDF 로 본다(캐시하지 않음).
- **첫 턴**: 모델이 URL 을 직접 읽는다(Gemini `fileData`, GPT `input_file.file_url`).
- **후속 턴**: fetch-url 이 서버에서 텍스트층을 뽑아 `pdfText` 로 돌려주고([pdf-text-node.ts](../../server/pdf-text-node.ts), 8초 상한),
  클라가 사용자 메시지 첨부와 `lastActiveDoc` 에 기록한다 → 아래 멀티턴 경로로 이어진다.
- 첨부 칩 이름은 링크 파일명(확장자가 없으면 `.pdf` 를 붙인다).

## 멀티턴 문서 컨텍스트

- 첫 턴 첨부: `[EXTRACTED_CONTENT: 파일명]`
- 후속 턴(첨부 없이 이전 문서 참조): 세션 `lastActiveDoc`에서 `[PREVIOUSLY_UPLOADED_DOCUMENT_CONTENT: 파일명]`로 복원, **30,000자 상한**(`MAX_DOC_CHARS`, 초과 시 `[CONTENT_TRUNCATED]`).
- 영상 후속 턴은 `[VIDEO_ANALYSIS_SUMMARY]`(1차 분석 결과 재사용).

---

## 첨부 문서 search-gate (웹 검색 기본 off)

첨부 문서가 답변 근거이므로 문서가 있으면 웹 검색을 기본 비활성화한다. 선택한 Gemini/GPT가 추출
본문을 그대로 처리하고, 사용자가 외부 검증을 명시한 경우에만 해당 공급자의 검색 경로를 연다.

- 트리거 마커: `[EXTRACTED_CONTENT:]`(현재 턴) / `[PREVIOUSLY_UPLOADED_DOCUMENT_CONTENT:]`(후속 턴)
- **예외(검색 on)**: 사용자가 **문서 외 추가 검증**을 명시 요청할 때 — `검색|찾아|조사|출처|근거|최신|최근|실시간|뉴스|latest|recent|search|source|cite`. `검토`/`정리`/`요약`은 매치 안 됨.
- 동작: 게이트 열림 → general 게이트(`needsSearch`)가 최종 판정. URL 게이트와 동일 철학. PDF는 멀티모달이라 `[EXTRACTED_CONTENT:]` 미생성 + Gemini 턴은 이미 grounding off → 충돌 없음(**OpenAI 턴은 400 이 안 서므로 검색이 붙을 수 있다**).
- ⚠️ **첨부가 미디어로 실리는 범위는 최근 `mediaWindow`(기본 3) 개까지다.** 그 밖으로 밀리면 `[Attached File: …]` 텍스트로 강등되고, **그 순간 Gemini 의 tier 400 이 사라져 같은 대화의 검색 판정이 뒤집힌다.** 강등 시 `[History] 첨부 미디어 → 텍스트 강등` 로그가 남는다(DEV_260902 §9.5).
- 구현: [`server/agent/nodes/generator.ts`](../../server/agent/nodes/generator.ts) renderer 게이트 직후. (DEV_260621 §7)

---

## 테스트 프롬프트

```
# HWP — 표 보존 요약
(정부 사업계획서.hwp 첨부) 문서 검토해줘
→ intent=general, "Doc content present ... suppressed", useGoogleSearch=false,
   단일 패스로 표·수치 보존 요약

# 문서 + 외부 검증 (grounding on)
(문서 첨부) 이 내용 최신 통계랑 비교해서 검색해줘
→ 게이트 열림 → needsSearch 판정 → grounding on

# XLSX/CSV — 표 인식
(데이터.xlsx 첨부) 이 표에서 매출 1위 항목 알려줘

# DOCX — 표 보존 (convertToHtml → <table>)
(버전 히스토리 표가 있는 보고서.docx 첨부) 표 내용 정리해줘

# PPTX — 표 보존 (<a:tbl> → 마크다운 표)
(표가 든 발표.pptx 첨부) 마지막 슬라이드 표 정리해줘
```

---

## Tips

- **표는 모든 텍스트 추출 포맷이 보존** — HWP(kordoc `<table>`)·DOCX(mammoth `convertToHtml` `<table>`)·XLSX/CSV(마크다운 표)·PPTX(`<a:tbl>`→마크다운 표). 단 **PPTX 병합 셀(gridSpan/rowSpan)은 마크다운 한계로 근사**(빈 셀 패딩)되므로, 병합이 많은 복잡한 표가 핵심이면 PDF(멀티모달)로 첨부하는 편이 정확.
- **PDF는 그대로** — 레이아웃·이미지·스캔 인식이 필요하면 PDF 네이티브가 최선(kordoc 경유 금지).
- **대용량 HWP(>4MB)** — 자동으로 Storage 경유. 최대 32MB도 왕복 ~4초로 `maxDuration=60` 여유.
- **search-gate** — 문서 요약 중 웹 결과가 섞이길 원하면 "검색/최신/출처" 같은 단어를 명시.
