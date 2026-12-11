// 결정 카드 표본 — 하니스(test-crystal)와 dev 미리보기(app/dev/card-preview)가 같은 입력을 쓰게 한 곳에 둔다.
// tests/ 는 나중에 로컬 전용으로 빠질 수 있어 앱 코드가 import 할 수 있는 lib/ 에 둔다(PLAN_CARD_PREVIEW_SHOTS_261211 §3).
// 경계값(범위 자르기·지어낸 type·잘못된 원소 기호)은 표본이 아니라 검사라 test-crystal 안에 둔다.

/** 대표 입력 6개 — 5유형 전부, 격자 상수는 모두 표 값으로 풀린다. */
export const CRYSTAL_SAMPLES = {
    srtio3: { type: 'perovskite', title: 'SrTiO₃', elements: { A: 'Sr', B: 'Ti', X: 'O' } },
    cspbbr3: { type: 'perovskite', title: 'CsPbBr₃', elements: { A: 'Cs', B: 'Pb', X: 'Br' } },
    nacl: { type: 'rocksalt', title: 'NaCl', elements: { M: 'Na', X: 'Cl' } },
    cscl: { type: 'cesium-chloride', title: 'CsCl', elements: { M: 'Cs', X: 'Cl' } },
    cu: { type: 'fcc', title: 'Cu', elements: { M: 'Cu' } },
    fe: { type: 'bcc', title: 'Fe', elements: { M: 'Fe' } },
} as const;

/** 모델이 실제로 낸 블록 원문(12-11 로컬 화면 확인 대화에서 블록만 추출) — 문자열 그대로 ChatMessage 파싱 경로를 탄다. */
export const CRYSTAL_STORED_BLOCKS = {
    srtio3: '{ "type": "perovskite", "title": "SrTiO₃", "elements": { "A": "Sr", "B": "Ti", "X": "O" } }',
    cspbbr3: '{ "type": "perovskite", "title": "CsPbBr₃", "elements": { "A": "Cs", "B": "Pb", "X": "Br" } }',
    cu: '{ "type": "fcc", "title": "구리(Cu)", "elements": { "M": "Cu" } }',
} as const;
