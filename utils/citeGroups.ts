/**
 * 붙어 있는 인용 번호(`[1](…)[7](…)[8](…)`)를 한 묶음으로 — remark 플러그인. 화면(markdown.tsx)이 `cite-group` 을 그린다.
 * 하나뿐인 번호는 그대로 두어 지금 칩으로 나온다. 번호 사이엔 공백·쉼표만 허용한다(글자가 끼면 다른 자리다).
 */
type MdNode = { type: string; value?: string; url?: string; children?: MdNode[]; data?: Record<string, unknown> };
export type CiteRef = [n: number, uri: string];

const citeOf = (n: MdNode): CiteRef | null => {
    const label = n.type === 'link' && n.children?.length === 1 && n.children[0].type === 'text' ? n.children[0].value ?? '' : '';
    return /^\d+$/.test(label) && /^https?:/.test(n.url ?? '') ? [Number(label), n.url!] : null;
};
const isGap = (n: MdNode | undefined) => n?.type === 'text' && /^[ \t,]*$/.test(n.value ?? '');

const groupIn = (parent: MdNode): void => {
    const kids = parent.children;
    if (!kids) return;
    const out: MdNode[] = [];
    for (let i = 0; i < kids.length;) {
        const first = citeOf(kids[i]);
        if (!first) { groupIn(kids[i]); out.push(kids[i++]); continue; }
        const refs: CiteRef[] = [first];
        let end = i + 1;
        for (let j = end; j < kids.length; j++) {
            const ref = citeOf(kids[j]);
            // 같은 번호가 되풀이되면 한 번만
            if (ref) { if (!refs.some(r => r[1] === ref[1])) refs.push(ref); end = j + 1; } else if (!isGap(kids[j])) break;
        }
        out.push(refs.length > 1 ? { type: 'citeGroup', children: [], data: { hName: 'cite-group', hProperties: { dataCites: JSON.stringify(refs) } } } : kids[i]);
        i = end;
    }
    parent.children = keepWithText(out);
};

const text = (value: string): MdNode => ({ type: 'text', value });
/** 칩만 다음 줄로 떨어지지 않게 앞 낱말 끝(최대 8자)·뒤 문장부호와 한 덩어리로 — 글자나 순서는 바꾸지 않는다 */
const keepWithText = (kids: MdNode[]): MdNode[] => {
    const out: MdNode[] = [];
    for (let i = 0; i < kids.length; i++) {
        const node = kids[i];
        if (node.type !== 'citeGroup' && !citeOf(node)) { out.push(node); continue; }
        const inner = [node];
        const before = out[out.length - 1];
        const tail = before?.type === 'text' ? before.value?.match(/[^\s]{1,8}[ \t]*$/u)?.[0] : undefined;
        if (tail) {
            out.pop();
            const head = before.value!.slice(0, -tail.length);
            if (head) out.push(text(head));
            inner.unshift(text(tail));
        }
        const after = kids[i + 1];
        const mark = after?.type === 'text' ? after.value?.match(/^[.,;:!?)。、」』”’]+/)?.[0] : undefined;
        if (mark) {
            inner.push(text(mark));
            kids[i + 1] = text(after.value!.slice(mark.length));
        }
        out.push(inner.length > 1 ? { type: 'citeKeep', children: inner, data: { hName: 'span', hProperties: { className: ['whitespace-nowrap'] } } } : node);
    }
    return out.filter(n => n.type !== 'text' || n.value);
};

export const remarkCiteGroups = () => (tree: unknown): void => groupIn(tree as MdNode);
