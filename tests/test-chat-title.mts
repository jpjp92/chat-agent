/** 대화 제목 — 보내는 양·모델 순서·키(server/chat-title.ts). 네트워크 없음. 실행: npx tsx tests/test-chat-title.mts */
import { readFileSync } from 'node:fs';
import { buildTitlePrompt, titleFrom, titleFromQuestion, FALLBACK_TITLE } from '../server/chat-title';

let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => { console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` → ${JSON.stringify(detail)}`}`); if (!ok) fail++; };
const body = (h: unknown, lang: unknown = 'ko') => buildTitlePrompt(h, lang)?.split('[대화 내용]\n')[1];

check('질문·답을 정리해 싣는다', body([{ role: 'user', content: '이거 요약 https://a.com/x 해줘' }, { role: 'model', content: '**굵게** 답\n```json:chart\n{"a":1}\n```' }]) === 'User: 이거 요약 해줘\nAssistant: 굵게 답');
check('질문 1,000자 · 답 500자까지', body([{ role: 'user', content: '가'.repeat(9000) }, { role: 'model', content: '나'.repeat(9000) }]) === `User: ${'가'.repeat(1000)}...\nAssistant: ${'나'.repeat(500)}...`);
const at = Date.now();
const huge = buildTitlePrompt(Array.from({ length: 200 }, () => ({ role: 'user', content: '[`'.repeat(1_000_000) })), 'ko')!;
check('큰 요청도 최근 6개·상한 안에서, 빨리', huge.length < 7000 && Date.now() - at < 1000, { len: huge.length, ms: Date.now() - at });
check('형식이 틀린 요청', [undefined, 'x', [], {}].every(h => buildTitlePrompt(h, 'ko') === null) && body([null, { role: 'user', content: { a: 1 } }]) === 'Assistant: \nUser: ');
check('모르는 언어는 한국어 지시', buildTitlePrompt([{ role: 'user', content: 'x' }], 'constructor')!.startsWith('아래 대화의'));

const run = async (answers: (string | undefined | Error)[]) => { const asked: string[] = []; const title = await titleFrom(['a', 'b'], async m => { asked.push(m); const r = answers[asked.length - 1]; if (r instanceof Error) throw r; return r; }); return { asked: asked.join(), title }; };
const warn = console.warn; console.warn = () => {};
const ok = await run(['\n "제목" \n둘째 줄']), gone = await run([Object.assign(new Error('not found'), { status: 404 }), '둘째']), empty = await run([undefined, '둘째']), none = await run([new Error('x'), new Error('y')]);
console.warn = warn;
check('첫 모델이 되면 한 번만', ok.asked === 'a' && ok.title === '제목', ok);
check('🔴 못 쓰는 모델·빈 답이면 같은 요청을 되풀이하지 않고 다음 모델로', gone.asked === 'a,b' && gone.title === '둘째' && empty.asked === 'a,b', { gone, empty });
check('둘 다 안 되면 기본 제목', none.asked === 'a,b' && none.title === FALLBACK_TITLE);

const q = (content: unknown) => titleFromQuestion([{ role: 'user', content }, { role: 'model', content: '답' }]);
check('한도를 넘으면 첫 질문 앞부분(주소·서식 빼고 40자)', q('**타이레놀** 부작용 https://a.com/x 알려줘') === '타이레놀 부작용 알려줘' && q('가'.repeat(60)) === `${'가'.repeat(40)}…` && q('😀'.repeat(41)) === `${'😀'.repeat(40)}…`, q('**타이레놀** 부작용 https://a.com/x 알려줘'));
check('쓸 글이 없으면 기본 제목', [q('https://a.com'), q(''), q({ a: 1 }), titleFromQuestion([]), titleFromQuestion(null)].every(t => t === FALLBACK_TITLE));

const route = readFileSync(new URL('../app/api/summarize-title/route.ts', import.meta.url), 'utf8');
check('🔴 회원 확인 뒤에만, 유료 키 하나로(무료 풀 순환 없음)', route.indexOf('requireProfile(req') < route.indexOf('getMemberApiKey()') && !/API_KEYS|getNextApiKey/.test(route));

check('🔴 한도 확인은 모델을 부르기 전에, 넘으면 오류가 아니라 질문으로', /if \(await titleQuotaReached\(auth\)\) return NextResponse\.json\(\{ title: titleFromQuestion\(history\) \}\);\s*\n\s*const ai = geminiClient/.test(route));

console.log(fail ? `\n❌ 실패 ${fail}` : '\n✅ 전부 통과');
process.exit(fail ? 1 : 0);
