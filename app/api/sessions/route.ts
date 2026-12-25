import { NextRequest, NextResponse, after } from 'next/server';
import { createRouteClient, isAuthError, unauthorized, userIdFromToken } from '../../../lib/supabase/route';
import { isSessionId } from '../../../lib/chat-route';
import { removeFiles, sessionFiles } from '../../../server/attachment-files';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
// Supabase 가 서울(ap-northeast-2)이라 함수도 서울에 둔다. 기본값 iad1(워싱턴)이면
// 서울 사용자→US 함수→서울 DB 로 태평양을 두 번 건너 ~900ms 가 더 든다.
export const preferredRegion = 'icn1';

// user_id 는 요청에서 받지 않는다. Bearer 토큰의 auth.uid() 와 RLS 가 스코프를 강제한다.
// `?user_id=` 가 와도 무시된다.

function fail(error: { code?: string; message?: string }, tag: string) {
    if (isAuthError(error)) return unauthorized();
    console.error(`[Sessions API] ${tag}:`, error.message);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

export async function GET(req: NextRequest) {
    const db = createRouteClient(req);
    if (!db) return unauthorized();

    const { searchParams } = req.nextUrl;
    const session_id = searchParams.get('session_id');

    if (session_id) {
        // 대화 주소(/c/<id>)로 들어온 값이라 형식부터 본다 — uuid 가 아니면 DB 가 형 변환 오류(500)를 낸다
        if (!isSessionId(session_id)) return NextResponse.json({ error: 'Invalid session_id' }, { status: 400 });
        // RLS: 본인 세션만 보인다. 남의 세션·지운 세션은 둘 다 0행이라 메시지 빈 배열과 가르려면 세션 행을 따로 본다.
        const [sessionRes, messagesRes] = await Promise.all([
            db.from('chat_sessions').select('id, title, created_at, updated_at').eq('id', session_id).maybeSingle(),
            db.from('chat_messages')
                // `*` — 열을 적으면 end_state 가 아직 없는 DB 에서 대화가 통째로 안 열린다
                .select('*')
                .eq('session_id', session_id)
                .order('created_at', { ascending: true }),
        ]);
        if (sessionRes.error) return fail(sessionRes.error, 'GET session');
        if (messagesRes.error) return fail(messagesRes.error, 'GET messages');
        if (!sessionRes.data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
        return NextResponse.json({ session: sessionRes.data, messages: messagesRes.data });
    }

    const offset = parseInt(searchParams.get('offset') || '0', 10);
    const limit = parseInt(searchParams.get('limit') || '30', 10);

    const { data: sessions, error } = await db
        .from('chat_sessions')
        .select('id, title, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) return fail(error, 'GET sessions');

    return NextResponse.json({ sessions, hasMore: (sessions?.length ?? 0) === limit });
}

export async function POST(req: NextRequest) {
    const db = createRouteClient(req);
    if (!db) return unauthorized();

    let title: string | undefined;
    try {
        ({ title } = await req.json());
    } catch {
        title = undefined;
    }

    // user_id 를 넘기지 않는다 — DB 의 `default auth.uid()` 가 채운다.
    const { data: session, error } = await db
        .from('chat_sessions')
        .insert({ title: title || 'New Chat' })
        .select('id, title, created_at, updated_at')
        .single();
    if (error) return fail(error, 'POST');

    return NextResponse.json({ session });
}

export async function DELETE(req: NextRequest) {
    const db = createRouteClient(req);
    if (!db) return unauthorized();

    const { session_id } = await req.json();
    if (!session_id) return NextResponse.json({ error: 'session_id is required' }, { status: 400 });

    // 첨부 목록은 지우기 전에만 알 수 있다 — 못 읽으면 대화도 지우지 않는다(파일만 영영 남는다). 다시 누르면 된다
    const uid = userIdFromToken(req) ?? '', base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const files = await sessionFiles(db, session_id, uid, base);
    if (files.error) return fail(files.error, 'DELETE attachments');

    // RLS 가 타인의 세션을 걸러내므로 소유권 검증 코드가 필요 없다.
    const { error } = await db.from('chat_sessions').delete().eq('id', session_id);
    if (error) return fail(error, 'DELETE');
    // 파일은 응답 뒤에 — 화면이 기다리지 않는다
    after(() => removeFiles(db, files.paths, uid, base));

    return NextResponse.json({ success: true });
}

export async function PATCH(req: NextRequest) {
    const db = createRouteClient(req);
    if (!db) return unauthorized();

    const { session_id, title } = await req.json();
    if (!session_id || !title) {
        return NextResponse.json({ error: 'session_id and title are required' }, { status: 400 });
    }

    const { data: session, error } = await db
        .from('chat_sessions')
        .update({ title })
        .eq('id', session_id)
        .select('id, title, updated_at')
        .maybeSingle();
    if (error) return fail(error, 'PATCH');

    // 타인의 세션이면 RLS 가 0행을 반환한다 → 404 (200으로 성공을 위장하지 않는다).
    if (!session) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    return NextResponse.json({ session });
}
