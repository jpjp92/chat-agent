import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 대화의 첨부 파일 — 무엇을 올렸는지 적어 두고(`chat_messages.attachment_paths`), 대화를 지우면 파일도 지운다. DEV_261225 §22
 *
 * 경로는 `버킷/사용자/파일`. 🔴 지우는 것은 **사용자 권한 클라이언트로만** 한다 — 남의 파일은 Storage RLS 가 막는다
 * (`storage-user-prefix-rls.sql`). 아래의 자기 폴더 검사는 헛된 요청을 줄이는 것이지 인가가 아니다.
 */
const BUCKETS = new Set(['chat-imgs', 'chat-videos', 'chat-docs']);
/** 주소에 싣는 목록이라 나눠 묻는다 — 길면 게이트웨이가 요청을 거절한다 */
const QUERY_CHUNK = 30;
const MAX_PER_MESSAGE = 50;

const publicPrefix = (base: string) => `${base.replace(/\/+$/, '')}/storage/v1/object/public/`;
const isOwn = (path: string, uid: string): boolean => {
    const parts = path.split('/');
    return parts.length === 3 && BUCKETS.has(parts[0]) && parts[1] === uid && /^[\w.-]+$/.test(parts[2]) && !/^\.+$/.test(parts[2]);
};

/** 우리 저장소의 자기 폴더 파일이면 경로, 아니면(웹 링크·base64·남의 폴더·옛 평면 경로) null */
export const ownFilePath = (url: unknown, uid: string, base: string): string | null => {
    const prefix = publicPrefix(base);
    if (typeof url !== 'string' || !url.startsWith(prefix)) return null;
    const path = url.slice(prefix.length).split(/[?#]/)[0];
    return isOwn(path, uid) ? path : null;
};

/** 보낸 첨부 전부 — `attachment_url` 은 첫 번째만 담아 둘째부터는 어느 대화 것인지 알 수 없었다 */
export const uploadedPaths = (attachments: unknown, uid: string, base: string): string[] => {
    if (!Array.isArray(attachments)) return [];
    const urls = attachments.slice(0, MAX_PER_MESSAGE).flatMap((a: { storageUrl?: unknown; data?: unknown } | null) => [a?.storageUrl, a?.data]);
    return [...new Set(urls.map(u => ownFilePath(u, uid, base)).filter(p => p !== null))];
};

type Row = { attachment_url?: unknown; attachment_paths?: unknown };
type DbError = { code?: string; message?: string };
const pathsOf = (rows: Row[], uid: string, base: string): string[] => [...new Set(rows.flatMap(r => [
    ownFilePath(r.attachment_url, uid, base),
    ...(Array.isArray(r.attachment_paths) ? r.attachment_paths.filter((p): p is string => typeof p === 'string' && isOwn(p, uid)) : []),
]).filter(p => p !== null))];

/** 대화를 지우기 **전에** 읽는다 — 지운 뒤에는 어떤 파일이 있었는지 알 수 없다 */
export const sessionFiles = async (db: SupabaseClient, sessionId: string, uid: string, base: string): Promise<{ paths: string[]; error: DbError | null }> => {
    // `*` — attachment_paths 칸이 아직 없는 DB(chat-messages-attachment-paths.sql 전)에서도 읽힌다. 첨부가 있는 행만이라 적다
    const { data, error } = await db.from('chat_messages').select('*').eq('session_id', sessionId).not('attachment_url', 'is', null);
    return { paths: error ? [] : pathsOf(data ?? [], uid, base), error };
};

/** 아직 다른 대화에 나오는 파일 — 주소를 복사해 다시 붙인 경우. 확인하지 못하면 던진다(모르면 지우지 않는다) */
const stillUsed = async (db: SupabaseClient, paths: string[], uid: string, base: string): Promise<Set<string>> => {
    const used = new Set<string>();
    for (let i = 0; i < paths.length; i += QUERY_CHUNK) {
        const chunk = paths.slice(i, i + QUERY_CHUNK);
        const [byUrl, byPath] = await Promise.all([
            db.from('chat_messages').select('attachment_url').in('attachment_url', chunk.map(p => publicPrefix(base) + p)),
            db.from('chat_messages').select('attachment_paths').overlaps('attachment_paths', chunk),
        ]);
        if (byUrl.error) throw byUrl.error;
        // 42703 = 칸이 아직 없다 → 그 칸으로 쓰는 대화도 없다
        if (byPath.error && byPath.error.code !== '42703') throw byPath.error;
        for (const p of pathsOf([...byUrl.data, ...(byPath.data ?? [])], uid, base)) used.add(p);
    }
    return used;
};

/**
 * 대화를 지운 **뒤에** 부른다. 던지지 않는다 — 대화는 이미 지워졌고, 남은 파일은 db-health.sql 의 orphan_files 로 드러난다.
 * 로그엔 개수만(경로에 사용자 id 와 파일 이름이 있다).
 */
export const removeFiles = async (db: SupabaseClient, paths: string[], uid: string, base: string): Promise<void> => {
    if (!paths.length) return;
    let removed = 0, kept = 0;
    try {
        const used = await stillUsed(db, paths, uid, base);
        kept = used.size;
        for (const bucket of BUCKETS) {
            const names = paths.filter(p => !used.has(p) && p.startsWith(`${bucket}/`)).map(p => p.slice(bucket.length + 1));
            if (!names.length) continue;
            const { data, error } = await db.storage.from(bucket).remove(names);
            if (error) console.warn('[attachments] remove failed:', bucket, error.name);
            removed += data?.length ?? 0;
        }
    } catch (error) {
        console.warn('[attachments] cleanup failed:', (error as DbError)?.code ?? (error as Error)?.name);
    }
    if (removed + kept < paths.length) console.warn('[attachments] files left behind:', { files: paths.length, removed, kept });
};
