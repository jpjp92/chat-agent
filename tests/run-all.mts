/**
 * 전체 하니스 러너 — `npm test` 의 입구.
 *
 * **초판은 `&&` 체인이었다**(`tsx a.mts && tsx b.mts && ...`, 19개). 하나가 깨지면
 *    **뒤의 하니스가 아예 돌지 않는다.** 화면에는 "1건 실패"로 보이지만 실제로는
 *    "1건 실패 + **미확인 n건**"이고, 고치고 다시 돌려야 다음 실패가 보인다.
 *    깨진 게 3개면 3번 왕복한다 — 리팩터링에서 가장 손해가 큰 자리다.
 *    전부 돌리고 **끝에 집계**한다. 종료 코드는 하나라도 실패하면 1.
 *
 * **목록을 손으로 적지 않는다** — `tests/*.mts` 를 훑는다. 하니스를 새로 만들고
 *    `package.json` 에 등재하는 것을 잊으면 **조용히 안 돌던** 구멍이 있었다.
 *    실전 호출이 드는 것들은 `tests/manual/` 에 있고 하위 디렉터리는 훑지 않으므로
 *    여기 걸리지 않는다 — 그래서 `tests/manual/` 의 파일에 `test-` 접두를 쓰면 안 된다.
 *
 * **CI(`CI=true`)에선 통과한 하니스 출력을 접는다** — 37개 전부 찍으면 실패 위치를 로그에서 찾기 어렵다.
 *    실패한 하니스만 출력 전체를 보여준다. 로컬은 그대로 전부 찍는다.
 *
 * **`TEST_JOBS=n`(기본 1)이면 n개씩 병렬** — 커밋 전 verify 에서 쓴다(60개 순차 ~100 s → 3개 병렬 44 s,
 *    메모리 +314 MB, DEV_261208 §6). 병렬이면 출력이 섞이지 않게 하니스마다 모아서 끝난 순서로 찍는다.
 *    기본은 순차 그대로 — 출력이 실시간으로 흐르고 하니스 하나만 메모리에 있다.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const HERE = new URL('.', import.meta.url);
const SELF = 'run-all.mts';

const harnesses = fs.readdirSync(HERE)
    .filter(f => f.endsWith('.mts') && f !== SELF)
    .sort();

if (harnesses.length === 0) {
    console.error('❌ 하니스를 하나도 못 찾았다 — 수집 규칙이 깨졌다');
    process.exit(1);
}

const QUIET = process.env.CI === 'true';
const JOBS = Math.max(1, Math.min(8, Number(process.env.TEST_JOBS) || 1));
const failed: string[] = [];
const started = Date.now();
const headerOf = (file: string) => `\n${'─'.repeat(72)}\n▶ ${file}\n${'─'.repeat(72)}`;
// signal 로 죽은 경우 status 는 null 이다 — 통과로 세면 안 된다
const record = (file: string, status: number | null, signal: NodeJS.Signals | null) => {
    if (status !== 0) failed.push(`${file}${signal ? ` (signal ${signal})` : ` (exit ${status})`}`);
};

if (JOBS === 1) {
    for (const file of harnesses) {
        const header = headerOf(file);
        if (!QUIET) console.log(header);
        const r = spawnSync('npx', ['tsx', new URL(file, HERE).pathname], {
            stdio: QUIET ? ['inherit', 'pipe', 'pipe'] : 'inherit', shell: false, maxBuffer: 64 * 1024 * 1024,
        });
        if (QUIET) {
            if (r.status === 0) console.log(`✅ ${file}`);
            else { console.log(header); process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? ''); }
        }
        record(file, r.status, r.signal);
    }
} else {
    console.log(`병렬 ${JOBS}개 — 하니스 출력은 끝난 순서로 모아서 찍는다`);
    const queue = [...harnesses];
    const runOne = (file: string) => new Promise<void>(resolve => {
        const child = spawn('npx', ['tsx', new URL(file, HERE).pathname], { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
        const out: Buffer[] = [];
        child.stdout.on('data', d => out.push(d));
        child.stderr.on('data', d => out.push(d));
        child.on('close', (status, signal) => {
            if (status === 0 && QUIET) console.log(`✅ ${file}`);
            else { console.log(headerOf(file)); process.stdout.write(Buffer.concat(out)); }
            record(file, status, signal);
            resolve();
        });
    });
    await Promise.all(Array.from({ length: JOBS }, async () => {
        for (let f = queue.shift(); f; f = queue.shift()) await runOne(f);
    }));
    failed.sort();
}

const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n${'═'.repeat(72)}`);
console.log(`하니스 ${harnesses.length}개 · 실패 ${failed.length}개 · ${secs}s`);
if (failed.length > 0) {
    for (const f of failed) console.log(`  ❌ ${f}`);
    console.log('\n🔴 위 하니스는 전부 돌았다 — 실패 하나가 다른 하니스를 가리지 않는다.');
    process.exit(1);
}
console.log('✅ 전부 통과');
