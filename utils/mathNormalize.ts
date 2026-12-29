/** 수식 마크다운 후처리 — 순수. 검증: `npx tsx tests/test-math-normalize.mts` */

const KOREAN_PROSE = /[가-힣]/;
/** 여는 `$$` 부터 모은 글이 식인가 — `\text{}` 밖에 한글이 있으면 짝이 안 맞는 `$$` 가 문장을 문 것이다 */
const looksLikeFormula = (tex: string): boolean => !!tex.trim() && !KOREAN_PROSE.test(tex.replace(/\\(?:text|mbox|textbf|mathrm)\s*\{[^{}]*\}/g, ''));
const countFences = (line: string): number => (line.replace(/`[^`]*`/g, '').match(/\$\$/g) ?? []).length;
/** 줄 전체가 식 하나 */
const SOLE_FORMULA = /^\$\$[^$]+\$\$[.,]?$/;

const balanced = (tex: string): boolean =>
  (tex.match(/(?<!\\)\{/g) ?? []).length === (tex.match(/(?<!\\)\}/g) ?? []).length
  && (tex.match(/\\left(?![a-z])/g) ?? []).length === (tex.match(/\\right(?![a-z])/g) ?? []).length;
/** 줄마다 `=` 로 이어 쓴 풀이는 등호를 맞춰 세운다 — 식 안의 줄바꿈은 무시돼 한 줄로 길어지고 폰에서 잘린다 */
const alignSteps = (rows: string[]): string[] => {
  const steps = rows.slice(1);
  if (!steps.length || !steps.every(r => /^=(?!=)/.test(r)) || rows.some(r => /\\\\|(?<!\\)&|\\(?:begin|end|tag)\b/.test(r) || !balanced(r))) return rows;
  return ['\\begin{aligned}', `${rows[0]} ${steps.map(r => `&${r}`).join(' \\\\\n')}`, '\\end{aligned}'];
};

/**
 * 모델이 `$$` 를 어떻게 붙여 쓰든 remark-math 가 읽는 두 모양으로 맞춘다 — 한 줄 `$$식$$`, 또는 `$$` 만 있는 줄로 감싼 블록.
 * remark-math 는 줄 첫머리 `$$` 가 같은 줄에서 안 닫히면 **블록 시작**으로 읽는다: 그 줄의 식은 버리고, `$$` 만 있는 줄이
 * 나올 때까지(없으면 끝까지) 삼켜 이후 답변이 빨간 원문이 된다.
 *
 * 펜스 안/밖 상태를 추적하는 줄 스캐너로 판정한다 — 정규식 한 줄로 하면 단독 `$$` 펜스 블록의
 * 닫는 줄을 여는 줄로 오인해 이후 `$$` 짝이 한 칸씩 밀린다(블록 수식을 펜스로 쓰는 모델). 코드 펜스(```)도
 * 건너뛴다. 짝을 못 찾으면(스트리밍 중 등) 그대로 둔다 → DEV_261009 · DEV_261229
 */
export const splitInlineDisplayMath = (text: string): string => {
  const lines = text.split('\n');
  const out: string[] = [];
  let inMathFence = false;
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inMathFence && /^(```|~~~)/.test(trimmed)) { inCodeFence = !inCodeFence; out.push(line); continue; }
    if (inCodeFence) { out.push(line); continue; }
    // 단독 `$$` 줄 = 펜스 여닫기. 안쪽은 건드리지 않는다.
    if (trimmed === '$$') { inMathFence = !inMathFence; out.push(line); continue; }
    if (inMathFence) {
      // 닫는 `$$` 에 식이나 문장이 붙은 꼴 — 닫는 줄을 따로 세우고 나머지는 다음 줄로 다시 읽는다
      const at = line.indexOf('$$');
      if (at < 0) { out.push(line); continue; }
      if (line.slice(0, at).trim()) out.push(line.slice(0, at).trimEnd());
      inMathFence = false;
      out.push('$$', '');
      const rest = line.slice(at + 2).trim();
      if (rest) { lines[i] = rest; i--; }
      continue;
    }

    // 이어지는 식 줄("…$$\n$$=…$$")은 한 문단으로 붙어 나온다 — 식 하나뿐인 줄은 문단을 나눈다
    if (SOLE_FORMULA.test(trimmed)) {
      if (out.length && out[out.length - 1].trim()) out.push('');
      out.push(line);
      if (lines[i + 1]?.trim()) out.push('');
      continue;
    }

    // 표 줄은 여러 줄에 걸칠 수 없다. `$$` 짝이 이 줄에서 맞으면 문장 속 수식으로 잘 읽힌다 — 쪼개면 짧은 식이
    // 따로 떨어진 블록이 되고 문장이 다음 줄로 밀린다(PLAN_MATHPLOT_261213 §8)
    if (trimmed.startsWith('|') || countFences(line) % 2 === 0) { out.push(line); continue; }

    // 이 줄에서 안 닫힌 식 — 같은 문단 안에서(빈 줄을 넘지 않고) 닫는 `$$` 를 찾는다
    const open = line.lastIndexOf('$$');
    let buf = line.slice(open + 2);
    let j = i;
    let close = -1;
    while (close < 0 && j + 1 < lines.length && lines[j + 1].trim() !== '') {
      j++;
      const from = buf.length;
      buf += '\n' + lines[j].replace(/^\s*>\s?/, '');
      close = buf.indexOf('$$', from);
    }
    const expr = close < 0 ? '' : buf.slice(0, close);
    if (close < 0 || !looksLikeFormula(expr)) { out.push(line); continue; }

    const rest = buf.slice(close + 2);
    if (trimmed.startsWith('$$') && open === line.indexOf('$$')) {
      const indent = line.slice(0, open);
      out.push(`${indent}$$`, ...alignSteps(expr.trim().split('\n').map(l => l.trim())).join('\n').split('\n').map(l => indent + l), `${indent}$$`, '');
      if (rest.trim()) { lines[j] = indent + rest.trim(); i = j - 1; } else i = j;
    } else {
      // 문장·목록 뒤에서 시작한 식은 한 줄로 잇는다 — 다음 줄이 `-`·`=` 로 시작하면 목록이나 제목으로 읽힌다
      lines[j] = `${line.slice(0, open)}$$${expr.trim().replace(/\s*\n\s*/g, ' ')}$$${rest}`;
      i = j - 1;
    }
  }
  return out.join('\n');
};

/**
 * 단일 `$…$` 중 LaTeX 명령(`\text` 등)이 든 것만 `$$…$$`(인라인 수식)로 올린다.
 * 단일 `$` 수식은 통화("$0.3 … $0.7")가 수식으로 묶여 꺼 뒀다(DEV_260624 §6). 그 바람에 모델이 쓰는
 * `$-\text{CH}_3$` 같은 인라인 수식이 원문으로 노출된다 — 통화엔 역슬래시 명령이 없으니 이것만 구제한다.
 * 코드 펜스·인라인 코드 안은 건드리지 않는다.
 */
const SINGLE_TEX = /(?<![\\$])\$(?![\s$])([^$\n]*?\\[a-zA-Z]+[^$\n]*?)(?<!\s)\$(?!\$)/g;
export const promoteTexInlineMath = (text: string): string => {
  let inCodeFence = false;
  return text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) { inCodeFence = !inCodeFence; return line; }
    if (inCodeFence) return line;
    // 홀수 칸이 인라인 코드 안이다
    return line.split('`').map((seg, k) => k % 2 ? seg : seg.replace(SINGLE_TEX, '$$$$$1$$$$')).join('`');
  }).join('\n');
};

// 원소 기호 — 화학식 판정용. 없는 기호(A·B·X 등)가 섞이면 수학 변수로 본다
const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu'.split(' '));
const CHEM_BODY = /^(?:[A-Z][a-z]?(?:_\{?\d+\}?)?)+$/;
const CHEM_TOKEN = /([A-Z][a-z]?)(?:_\{?\d+\}?)?/g;
const CHEM_SIGN = /^[-=+]\s*/;
const isChemFormula = (body: string): boolean => {
  if (!CHEM_BODY.test(body) || !/_\{?\d/.test(body)) return false;
  const syms = [...body.matchAll(CHEM_TOKEN)].map(m => m[1]);
  // 원소 둘 이상 — `V_1`·`P_2` 같은 첨자 변수를 화학식으로 오인하지 않는다
  return syms.length >= 2 && syms.every(s => ELEMENTS.has(s));
};

/**
 * 같은 줄의 `$$화학식$$` 을 `\mathrm{}` 으로 감싼다 — 수식 기본체(기울임)로 그리면 C₈H₁₀N₄O₂ 가
 * 변수 곱처럼 보인다. 화학식 관례는 정체(正體).
 */
export const uprightChemFormulas = (text: string): string => {
  let inCodeFence = false;
  return text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) { inCodeFence = !inCodeFence; return line; }
    if (inCodeFence) return line;
    return line.split('`').map((seg, k) => k % 2 ? seg : seg.replace(/\$\$([^$\n]+?)\$\$/g, (m, expr: string) => {
      const t = expr.trim();
      const sign = t.match(CHEM_SIGN)?.[0] ?? '';
      const body = t.slice(sign.length);
      return isChemFormula(body) ? `$$${sign}\\mathrm{${body}}$$` : m;
    })).join('`');
  }).join('\n');
};

/** GFM 표 구분 줄(`|---|:--:|`) */
const TABLE_DELIM = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/**
 * 표 줄 안 `$$…$$` 의 `|` → `\vert ` (PLAN_MATHPLOT_261213 §1).
 * remark-gfm 은 표를 수식보다 먼저 나눠, `$$y=|x|$$` 의 `|` 를 칸 구분자로 읽는다 → `["$$y=", "x"]` 로 깨진다
 * (절대값·조건부 확률 `P(A|B)`·`\left|…\right|`). `\|`(노름)는 표 문법이 이스케이프로 넘겨 이미 맞게 그려지므로 둔다.
 * 표 밖 수식과 코드 펜스·인라인 코드는 건드리지 않는다. 닫히지 않은 `$$`(스트리밍 중)도 그대로 둔다.
 */
export const escapeTableMathPipes = (text: string): string => {
  const lines = text.split('\n');
  const inTable = new Array<boolean>(lines.length).fill(false);
  let inCodeFence = false;
  const fenced = lines.map(line => {
    if (/^\s*(```|~~~)/.test(line)) { inCodeFence = !inCodeFence; return true; }
    return inCodeFence;
  });
  for (let i = 0; i + 1 < lines.length; i++) {
    if (fenced[i] || fenced[i + 1] || !lines[i].includes('|') || !TABLE_DELIM.test(lines[i + 1])) continue;
    inTable[i] = inTable[i + 1] = true;
    let j = i + 2;
    for (; j < lines.length && !fenced[j] && lines[j].trim() && lines[j].includes('|'); j++) inTable[j] = true;
    i = j - 1;
  }
  return lines.map((line, k) => !inTable[k] || !line.includes('$$') ? line
    : line.split('`').map((seg, n) => n % 2 ? seg
      : seg.replace(/\$\$([^$\n]+?)\$\$/g, (_m, expr: string) => `$$${expr.replace(/(?<!\\)\|/g, '\\vert ')}$$`)).join('`'),
  ).join('\n');
};
