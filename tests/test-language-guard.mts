/**
 * 문자 체계 혼입 탐지 하니스 — `npx tsx tests/test-language-guard.mts`
 *
 * 모델이 낱말 하나를 다른 언어 토큰으로 시작·끝내는 이탈(`алхим술이`)을 잡고,
 * 한국어 답에 정상으로 붙는 기호·영문·외국어 인용은 잡지 않는다(PLAN_OUTPUT_LANGUAGE_GUARD_261210).
 * 사례는 저장된 답 1,239건 감사에서 나온 실제 단어다(결함 2·정상 3).
 */
import { findMixedScriptWords, isMixedWord } from '../server/agent/language-guard';
import { turnFields } from '../server/agent/turn-log';
import { turnMetaOf } from '../server/agent/tracing';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};
const n = (t: string) => findMixedScriptWords(t).n;

console.log('── 실측 사례 (DB 감사) ──');
check('결함: алхим술이 (키릴+한글)', n('алхим술이 실패한 핵심 이유도 화학적 방법으로는') === 1);
check('결함: 십数만 (한글+한자)', n('매년 십数만 명이 방문합니다') === 1);
check('정상: θ는 (그리스 기호)', n('경사각 θ는 30°입니다') === 0);
check('정상: PDGFRα+였습니다', n('표지자는 PDGFRα+였습니다') === 0);
check('정상: 4Ω이면', n('저항이 4Ω이면 전류는') === 0);
const r = findMixedScriptWords('алхим술이 실패한 이유');
check('문자 체계 이름을 돌려준다', JSON.stringify(r.scripts) === '["Hangul","Cyrillic"]', JSON.stringify(r.scripts));

console.log('\n── 정상 조합은 잡지 않는다 ──');
check('한영 조사 결합 (API를·GPT-6의)', n('API를 호출하면 GPT-6의 답이 옵니다') === 0);
check('일본어 표기 (漢字とカタカナ)', n('東京スカイツリーは高い') === 0);
check('중국어 속 라틴 (iPhone手机)', n('我买了iPhone手机') === 0);
check('한자 병기는 괄호로 나뉜다 — 연금술(鍊金術)', n('연금술(鍊金術)은 중세에') === 0);
// 실측(12-10 모델 프로브, GPT-5.6 luna): 괄호 없이 붙인 병기 — 같은 글자 수만 허용
check('괄호 없는 한자 병기 — 사士·농農·공工·연금술鍊金術', n('사士, 농農, 공工, 연금술鍊金術') === 0);
check('병기 모양이라도 글자 수가 다르면 잡는다 (연금술鍊)', n('연금술鍊 이란') === 1);
check('한글 사이에 낀 한자는 계속 잡는다 (십数만)', n('십数만 명') === 1);
check('외국어 요청 답 — 단어가 통째로 외국어', n('러시아어로는 алхимия 라고 합니다. Это алхимия.') === 0);
check('결합 문자·이모지·숫자', n('café 를 좋아해요 😊 3.14 ① ②') === 0);

console.log('\n── 단어 경계에서 걸리는 다른 결함 ──');
check('라틴+키릴 동형 문자 (Hellо — о 가 키릴)', isMixedWord('Hellо') !== null);
check('한글+가나', n('이것은カタ입니다') === 1);
check('한글+아랍', n('결과는 سلام값입니다') === 1);

console.log('\n── 문장부호 뒤에 붙은 드문 문자 토막 (실측 12-17, GPT-5.6 luna) ──');
// 답 끝 `높아집니다.ાજુ` — 마침표에서 낱말이 갈려 "한 단어 안 혼합"으로는 안 잡혔다. 첫 글자가 결합 모음이라 화면엔 ◌ 로 보였다.
const gu = findMixedScriptWords('국내 배출이 겹치면 농도가 훨씬 높아집니다.\u0ABE\u0A9C\u0AC1');
check('결함: 높아집니다.ાજુ (마침표 뒤 구자라트)', gu.n === 1 && gu.scripts.includes('Gujarati'), JSON.stringify(gu));
check('결함: 한 단어 안 한글+구자라트', n('높아집니다ાજુ') === 1);
check('결함: 한 단어 안 한글+타밀', n('결과는தமிழ்입니다') === 1);
check('같은 낱말을 두 번 세지 않는다 (다ાજુ.)', n('높아집니다ાજુ.') === 1);
check('정상: 공백으로 떨어진 외국어 단어', n('안녕은 힌디어로 नमस्ते 이고 구자라트어로 નમસ્તે 입니다') === 0);
check('정상: 붙어 나와도 라틴·한자는 제외 (GPT-6의, 東京(도쿄))', n('GPT-6의 답, 東京(도쿄)에서, café.를') === 0);

console.log('\n── 보호 구간은 검사하지 않는다 ──');
check('카드 JSON (json:paper 안 외국어 제목)', n('결론입니다\n\n```json:paper\n{"title":"алхим술 Москва 東京"}\n```\n') === 0);
check('코드 펜스', n('```python\nx = "алхим술"\n```') === 0);
check('인라인 코드', n('변수 `алхим술` 을 보세요') === 0);
check('URL', n('출처 https://ru.wikipedia.org/wiki/Алхим술 참고') === 0);
check('LaTeX', n('식 $алхим술 = 1$ 과 $$θ술$$') === 0);
check('보호 구간 밖은 그대로 잡는다', n('```json:chart\n{}\n```\n그리고 алхим술이 문제') === 1);

console.log('\n── 턴 로그 배선 ──');
const f = turnFields({ text: '연금술은 алхим술이라 불렸다', outcome: 'ok' });
const ms = f.mixedScript as { n: number; scripts: string[] };
check('turnFields 에 mixedScript 가 실린다', ms?.n === 1 && ms.scripts.includes('Cyrillic'), JSON.stringify(ms));
check('🔴 로그에 단어·본문을 싣지 않는다', !JSON.stringify(f).includes('алхим'), JSON.stringify(f).slice(0, 200));
check('깨끗한 답은 0 건으로 남는다(검사 안 함과 구분)', (turnFields({ text: '정상 답입니다', outcome: 'ok' }).mixedScript as any)?.n === 0);
const meta = turnMetaOf(f);
check('LangSmith 메타데이터: 건수 + 체계별 불리언', meta.mixedScript === 1 && meta.mixedScript_Cyrillic === true, JSON.stringify(meta));

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
