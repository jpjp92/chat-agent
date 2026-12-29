/**
 * 가끔 응답이 아예 오지 않는 외부 API 용 겹쳐 부르기 — 첫 요청을 끊지 않은 채 잠시 뒤 하나를 더 보내 먼저 온 정상 응답을 쓴다.
 * 끊고 다시 부르면 느릴 뿐 살아 있던 응답까지 버린다.
 */
type HedgedRequest = {
    /** 먼저 온 정상 응답. 둘 다 비정상이면 마지막 응답, 둘 다 던지면 그 오류. */
    done: Promise<string>;
    /** 남은 요청을 끊는다 — 응답을 썼거나 포기했으면 반드시 부른다. */
    cancel: () => void;
};

export function startHedged(run: (signal: AbortSignal) => Promise<string>, isOk: (text: string) => boolean, hedgeAfterMs: number): HedgedRequest {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = new Promise<string>((resolve, reject) => {
        let started = 0, finished = 0;
        let lastText: string | undefined;
        const settleBad = (error?: unknown) => {
            finished++;
            if (started < 2) { launch(); return; }        // 바로 실패했으면 기다리지 않고 두 번째를 보낸다
            if (finished === 2) { if (lastText !== undefined) resolve(lastText); else reject(error); }
        };
        const launch = () => {
            clearTimeout(timer);
            if (started >= 2 || controller.signal.aborted) return;
            started++;
            run(controller.signal).then((text) => {
                if (isOk(text)) { clearTimeout(timer); resolve(text); return; }
                lastText = text;
                settleBad();
            }, settleBad);
        };
        launch();
        timer = setTimeout(launch, hedgeAfterMs);
    });
    done.catch(() => { /* 포기한 뒤 늦게 오는 실패 — 기다리는 쪽이 없어도 프로세스 오류가 되지 않게 */ });
    return { done, cancel: () => { clearTimeout(timer); controller.abort(); } };
}

/** 정해진 시간 안에 안 오면 null. 요청은 끊지 않는다 — 더 기다릴지는 부른 쪽이 정한다. */
export async function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([promise, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms); })]);
    } finally { clearTimeout(timer); }
}
