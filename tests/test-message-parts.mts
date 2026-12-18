/**
 * 답 본문 → 파트 나누기 골든 하니스 — `npx tsx tests/test-message-parts.mts`
 *
 * ChatMessage 리팩토링(PLAN_CHATMESSAGE_REFACTOR_261217) 0단계 안전망: `splitMessageParts` 의 지금 출력을
 * 표본마다 (파트 종류 순서 + 전체 JSON 해시)로 고정한다. 리팩토링 단계는 이 골든이 그대로여야 한다.
 * 골든을 바꾸는 건 **의도된 동작 변경일 때만** — 사유를 커밋·DEV 로그에 적는다.
 *
 * 표본은 실제 답 형식을 본뜬 합성문이다(저장소에 사용자 대화 원문을 두지 않는다).
 * 골든 다시 뽑기: `GOLDEN_PRINT=1 npx tsx tests/test-message-parts.mts`
 */
import { createHash } from 'node:crypto';
import { extractDrugChips, splitMessageParts, type MessagePart } from '../lib/message-parts.js';
import { BLOCK_TYPES, FIXED_CARD_RE } from '../lib/chat-blocks.js';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? `\n     ${detail}` : ''}`);
};

const block = (type: string, json: string) => '```json:' + type + '\n' + json + '\n```';
const around = (type: string, json: string) => `앞 글입니다.\n\n${block(type, json)}\n\n뒤 글입니다.`;
const GENERIC = '{"title":"예시","items":[1,2]}';

const SAMPLES: Record<string, { content: string; streaming?: boolean }> = {};
// ① 블록 이름 17종 — 정규화가 있는 것(smiles·crystal)은 통과하는 입력으로
const BLOCKS = ['chart', 'treemap', 'smiles', 'bio', 'constellation', 'diagram', 'biosim', 'mathplot', 'crystal',
    'drug', 'pharmacy', 'hospital', 'vet', 'law', 'movie', 'paper', 'weather'];
for (const t of BLOCKS) {
    const json = t === 'smiles' ? '{"smiles":"CCO","name":"에탄올"}'
        : t === 'crystal' ? '{"type":"rocksalt","elements":{"M":"Na","X":"Cl"}}'
        : GENERIC;
    SAMPLES[`블록 ${t}`] = { content: around(t, json) };
}
// ② 정규화에서 걸러지는 블록·깨진 JSON·흔한 JSON 실수 보정
SAMPLES['smiles 빈 값 → 카드 없음'] = { content: around('smiles', '{"smiles":"","name":""}') };
SAMPLES['crystal 모르는 type → 카드 없음'] = { content: around('crystal', '{"type":"unknown","elements":{}}') };
SAMPLES['깨진 JSON → 건너뜀'] = { content: around('chart', '{"title": "x",') };
SAMPLES['끝 쉼표·빈 칸 배열 보정'] = { content: around('chart', '{"data":[, 1, 2,],"t":"x",}') };
SAMPLES['대문자·공백 블록 이름'] = { content: '글\n\n```json : Chart\n{"a":1}\n```\n' };
// ③ 카드 여러 개·카드만
SAMPLES['카드 두 개 사이 글'] = { content: `처음\n\n${block('chart', GENERIC)}\n\n가운데\n\n${block('paper', GENERIC)}\n\n끝` };
SAMPLES['카드만'] = { content: block('drug', GENERIC) };
// ④ 날씨 카드 뒤 글은 카드 위로
SAMPLES['날씨 카드 뒤 글 → 위로'] = { content: `${block('weather', GENERIC)}\n오늘은 맑아요. 우산은 필요 없어요.` };
SAMPLES['날씨 카드 앞뒤 글'] = { content: `서울 날씨입니다.\n\n${block('weather', GENERIC)}\n\n외출하기 좋아요.` };
// ⑤ 글 전처리 — <br>·표 안 수식 파이프·홀수 ** 닫기·닫히지 않은 코드 펜스
SAMPLES['표 셀 <br>'] = { content: '| 항목 | 값 |\n|---|---|\n| 증상 | 기침<br>발열 |\n' };
SAMPLES['카드 앞 홀수 ** 닫기'] = { content: `**굵게 시작\n\n${block('chart', GENERIC)}` };
SAMPLES['끝 글 홀수 ** 닫기'] = { content: '결론은 **중요한 것', streaming: true };
SAMPLES['끝 글 닫히지 않은 코드 펜스'] = { content: '코드:\n\n```python\nprint(1)', streaming: true };
// 블록 앞 글과 끝 글의 전처리 차이 — <br> 치환 순서(표 안 수식 파이프와), 블록 앞 글은 코드 펜스를 닫지 않음(2단계 전 고정)
SAMPLES['카드 앞 표 <br>·표 안 수식 파이프'] = { content: `| 식 | 설명 |\n|---|---|\n| $$|x|$$ | 절댓값<br>거리 |\n\n${block('chart', GENERIC)}\n\n끝 | $$|y|$$ 아님` };
SAMPLES['끝 글 표 <br>·표 안 수식 파이프'] = { content: '| 식 | 설명 |\n|---|---|\n| $$|x|$$ | 절댓값<br/>거리 |' };
SAMPLES['카드 앞 닫히지 않은 코드 펜스(안 닫음)'] = { content: `코드:\n\n\`\`\`python\nprint(1)\n\n${block('chart', GENERIC)}` };
SAMPLES['수식·화학식'] = { content: '물은 H2O 이고 $$E = mc^2$$ 문장 이어짐. 반응 $\\Delta H$.' };
// ⑥ 스트리밍 — 미완성 카드·닫히지 않은 $$·작성 중 표
SAMPLES['스트리밍 미완성 chart'] = { content: '설명 먼저.\n\n```json:chart\n{"title":"부분', streaming: true };
SAMPLES['완료 뒤 미완성 chart(드롭)'] = { content: '설명 먼저.\n\n```json:chart\n{"title":"부분', streaming: false };
// 1단계(블록 목록 한 곳)에서 미완성 판정에 paper 가 들어가 의도적으로 바뀐 골든 — 전엔 JSON 이 코드 블록으로 보였다
SAMPLES['스트리밍 미완성 paper → 감춤'] = { content: '논문입니다.\n\n```json:paper\n{"title":"부분', streaming: true };
SAMPLES['스트리밍 닫히지 않은 $$'] = { content: '식은 다음과 같다. $$\\frac{a}{b', streaming: true };
SAMPLES['스트리밍 작성 중 표'] = { content: '정리하면:\n\n| 항목 | 값 |\n|---|---|\n| A | 1 |\n| B |', streaming: true };
SAMPLES['완료된 표'] = { content: '정리하면:\n\n| 항목 | 값 |\n|---|---|\n| A | 1 |\n| B | 2 |', streaming: false };
// ⑦ 경계
SAMPLES['빈 본문'] = { content: '' };
SAMPLES['글만'] = { content: '그냥 답입니다. 3~5도, `0.01~0.99`.' };

const summarize = (parts: MessagePart[]) => ({
    types: parts.map(p => p.type).join(','),
    sha: createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16),
});

if (process.env.GOLDEN_PRINT) {
    for (const [name, s] of Object.entries(SAMPLES)) {
        const g = summarize(splitMessageParts(s.content, !!s.streaming));
        console.log(`    ${JSON.stringify(name)}: { types: ${JSON.stringify(g.types)}, sha: '${g.sha}' },`);
    }
    process.exit(0);
}

const GOLDEN: Record<string, { types: string; sha: string }> = {
    "블록 chart": { types: "text,chart,text", sha: 'ce0a9279f8c01b82' },
    "블록 treemap": { types: "text,chart,text", sha: 'ce0a9279f8c01b82' },
    "블록 smiles": { types: "text,chemical,text", sha: 'e52bb6e9ed3f89fd' },
    "블록 bio": { types: "text,bio,text", sha: '8b4acdcad3676b13' },
    "블록 constellation": { types: "text,constellation,text", sha: 'efa5006b8e6e6c58' },
    "블록 diagram": { types: "text,diagram,text", sha: 'cb006128176bcaf2' },
    "블록 biosim": { types: "text,biosim,text", sha: '84e9709caf5e83de' },
    "블록 mathplot": { types: "text,mathplot,text", sha: '7fba9a0f8069bf5e' },
    "블록 crystal": { types: "text,crystal,text", sha: '16289104ef48d33a' },
    "블록 drug": { types: "text,drug,text", sha: 'aa2ad3c70eece753' },
    "블록 pharmacy": { types: "text,pharmacy,text", sha: 'a9733e72612f6b18' },
    "블록 hospital": { types: "text,hospital,text", sha: '932c25d28656d42f' },
    "블록 vet": { types: "text,vet,text", sha: '61688736568a2b9f' },
    "블록 law": { types: "text,law,text", sha: '142f08c54acbb2f1' },
    "블록 movie": { types: "text,movie,text", sha: '146dea79a3ca88c4' },
    "블록 paper": { types: "text,paper,text", sha: '2c2e8e5cdd79f3e0' },
    "블록 weather": { types: "text,text,weather", sha: '893ec6193510fbb0' },
    "smiles 빈 값 → 카드 없음": { types: "text,text", sha: '116c5e4229236264' },
    "crystal 모르는 type → 카드 없음": { types: "text,text", sha: '116c5e4229236264' },
    "깨진 JSON → 건너뜀": { types: "text,text", sha: '116c5e4229236264' },
    "끝 쉼표·빈 칸 배열 보정": { types: "text,chart,text", sha: '9628437a5dba35f8' },
    "대문자·공백 블록 이름": { types: "text,chart,text", sha: '4c9c784892e3910a' },
    "카드 두 개 사이 글": { types: "text,chart,text,paper,text", sha: 'e29b980322503acb' },
    "카드만": { types: "drug", sha: '18a3b6207af34c73' },
    "날씨 카드 뒤 글 → 위로": { types: "text,weather", sha: '415daf7aa8a3a243' },
    "날씨 카드 앞뒤 글": { types: "text,text,weather", sha: 'dfaa334b63203eab' },
    "표 셀 <br>": { types: "text", sha: '77bacc51e7753ff2' },
    "카드 앞 홀수 ** 닫기": { types: "text,chart", sha: 'ece116659bc18ef0' },
    "끝 글 홀수 ** 닫기": { types: "text", sha: '51c2b84fab135ac7' },
    "끝 글 닫히지 않은 코드 펜스": { types: "text", sha: 'fe9e562af0536f36' },
    "카드 앞 표 <br>·표 안 수식 파이프": { types: "text,chart,text", sha: '3c36ccd4a38df0a6' },
    "끝 글 표 <br>·표 안 수식 파이프": { types: "text", sha: 'ef1429b160c58819' },
    "카드 앞 닫히지 않은 코드 펜스(안 닫음)": { types: "text,chart", sha: '68cd149130edaba7' },
    "수식·화학식": { types: "text", sha: 'aaccbe91891d39d8' },
    "스트리밍 미완성 chart": { types: "text,chart_loading", sha: 'f29989b957aa1a98' },
    "완료 뒤 미완성 chart(드롭)": { types: "text", sha: '496643f770b8a8a1' },
    "스트리밍 미완성 paper → 감춤": { types: "text,chart_loading", sha: '8eae88d09ddb8b23' },
    "스트리밍 닫히지 않은 $$": { types: "text,chart_loading", sha: '2c0c83b8620f54ff' },
    "스트리밍 작성 중 표": { types: "text", sha: '40af98c7d04b1670' },
    "완료된 표": { types: "text", sha: '808f57b0a8950d9a' },
    "빈 본문": { types: "", sha: '4f53cda18c2baa0c' },
    "글만": { types: "text", sha: 'b730a3b5d90f510e' },
};

check('골든이 모든 표본을 덮는다', Object.keys(GOLDEN).length === Object.keys(SAMPLES).length,
    `골든 ${Object.keys(GOLDEN).length} / 표본 ${Object.keys(SAMPLES).length}`);
for (const [name, s] of Object.entries(SAMPLES)) {
    const got = summarize(splitMessageParts(s.content, !!s.streaming));
    const want = GOLDEN[name];
    check(name, !!want && got.types === want.types && got.sha === want.sha,
        `want ${JSON.stringify(want)} / got ${JSON.stringify(got)}`);
}

// 골든과 별개로, 읽히는 핵심 계약 몇 개
const p = (c: string, st = false) => splitMessageParts(c, st).map(x => x.type).join(',');
check('계약: 미완성 카드는 스트리밍 중에만 로딩 자리', p(SAMPLES['스트리밍 미완성 chart'].content, true).endsWith('chart_loading')
    && !p(SAMPLES['완료 뒤 미완성 chart(드롭)'].content, false).includes('chart_loading'));
check('계약: 날씨 카드 바로 뒤 글은 앞으로', p(SAMPLES['날씨 카드 뒤 글 → 위로'].content) === 'text,weather');
check('계약: treemap 은 chart 파트', p(SAMPLES['블록 treemap'].content) === 'text,chart,text');
check('계약: smiles 는 chemical 파트', p(SAMPLES['블록 smiles'].content) === 'text,chemical,text');
check('계약: 목록의 블록은 모두 미완성일 때 감춰진다', BLOCKS.every(t => p(`앞\n\n\`\`\`json:${t}\n{"a":`, true) === 'text,chart_loading'));
check('계약: 표본이 블록 목록을 전부 덮는다', JSON.stringify([...BLOCKS].sort()) === JSON.stringify(Object.keys(BLOCK_TYPES).sort()));
check('계약: 고정 폭은 movie·weather 만 빠진다', Object.entries(BLOCK_TYPES).filter(([, d]) => !d.fixedWidth).map(([n]) => n).join(',') === 'movie,weather'
    && FIXED_CARD_RE.test('```json:treemap\n') && FIXED_CARD_RE.test('```json:biosim\n') && !FIXED_CARD_RE.test('```json:weather\n'));

// 약 칩은 카드와 같은 파서 — 끝 쉼표 블록에서 카드만 뜨고 칩이 빠지던 어긋남(DEV_261218 §5)
const drugTrailing = around('drug', '{"name":"타이레놀정500밀리그램","pharm_url":"https://example.com/d",}');
check('계약: 끝 쉼표 약 블록 — 카드와 칩이 함께', p(drugTrailing) === 'text,drug,text'
    && JSON.stringify(extractDrugChips(drugTrailing)) === JSON.stringify([{ name: '타이레놀정500밀리그램', pharmUrl: 'https://example.com/d' }]));
check('계약: 약 칩 — 이름 없는·깨진·다른 블록은 칩 없음', extractDrugChips(
    around('drug', '{"pharm_url":"x"}') + around('drug', '{"name":') + around('chart', '{"name":"차트"}')).length === 0);

console.log(`\n${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
