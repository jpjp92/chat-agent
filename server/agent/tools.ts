import { tool } from "@langchain/core/tools";
import { parseDdgHtml, formatDdgResults } from "./ddg-parse";
import { z } from "zod";
import { searchMfdsPills } from "../mfds-logic";
import { searchPill } from "../pill-logic";

/**
 * DuckDuckGo HTML 로 웹을 검색하는 도구.
 * 약 용법·용량·성분처럼 빠진 정보를 찾을 때 쓴다.
 */
export const searchWebTool = tool(
    async ({ query }) => {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);
            let res: Response;
            try {
                res = await fetch("https://html.duckduckgo.com/html/", {
                    method: "POST",
                    signal: controller.signal,
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    },
                    body: `q=${encodeURIComponent(query)}`
                });
            } finally {
                clearTimeout(timeoutId);
            }
            const html = await res.text();
            // 봇 확인 페이지(202 anomaly)는 "결과 0건"과 다르다 — 섞이면 차단을 검색 실패로 오인한다(11-28 Node fetch 전부 202)
            if (res.status === 202 || /anomaly/i.test(html.slice(0, 4000))) {
                console.warn('[Agent Tool] searchWebTool: DDG 봇 확인으로 차단됨', res.status);
                return `웹 검색이 차단되었습니다. 질의: ${query}`;
            }
            // 파싱은 `server/agent/ddg-parse.ts` 로 분리했다 — 여기 정규식이 박혀 있던 탓에
            //    DDG 가 HTML 을 바꿔도(속성 순서 변경 + uddg 리디렉션 폐지) 아무도 몰랐고,
            //    **전 검색에서 출처 URL 이 0건**이 됐다. 순수 함수라 하니스로 고정된다.
            const results = parseDdgHtml(html);
            if (results.length === 0) {
                // 질의는 사용자 질문에서 나온다 — 운영 로그엔 길이만(PLAN_TURN_LOG_261105 §3)
                console.warn('[Agent Tool] searchWebTool: 파싱 결과 0건 — DDG HTML 구조가 또 바뀌었을 수 있다. 질의', process.env.NODE_ENV === 'production' ? `${String(query).length}자` : query);
            }
            return formatDdgResults(query, results);
        } catch (e: any) {
            console.error("[Agent Tool] searchWebTool error:", e);
            return "웹 검색 중 오류가 발생했습니다.";
        }
    },
    {
        name: "search_web",
        description: "Search the web for general information, especially useful for finding specific drug usage (용법), dosage (용량), or ingredient details that are not provided by visual drug databases.",
        schema: z.object({
            query: z.string().describe("The search query (e.g., '타파진정 10mg 주요 성분과 용법')"),
        }),
    }
);

/**
 * pharm.or.kr DB 로 약을 식별하는 도구.
 * 모델이 이미지에서 외형 속성을 뽑았을 때 쓴다.
 */
// 제조사의 법인 표기를 뗀다 — 모델이 "제품명(제조사)" 로 쓰면 "((주)한독)" 처럼 괄호가 겹쳤다(11-28)
const plainCompany = (name: string | null | undefined): string =>
    String(name ?? '').replace(/\(주\)|㈜|주식회사|\(유\)|유한회사/g, '').replace(/\s+/g, ' ').trim();

const formatPharm = (result: { match_type: string; filteredResults: any[] }): string => {
    let out = `[PROVIDED_PILL_DATA]\nmatch_type: ${result.match_type}\n`;
    result.filteredResults.forEach((r, i) => {
        out += `Candidate ${i + 1}:\n`;
        out += `- Name: ${r.product_name}\n`;
        out += `- Company: ${plainCompany(r.company)}\n`;
        // 빈 면은 빼고 잇는다 — "CFX /" 처럼 슬래시만 남으면 없는 뒷면 각인이 있는 것처럼 보였다
        out += `- Imprint: ${[r.front_imprint, r.back_imprint].map((v: string) => (v ?? '').trim()).filter(Boolean).join(' / ')}\n`;
        out += `- Color: ${r.color}\n`;
        out += `- Shape: ${r.shape}\n`;
        out += `- Image: ${r.thumbnail ?? ''}\n`;
        out += `- Mark: ${r.mark_image ?? ''}\n`;
        out += `- Detail URL: ${r.detail_url}\n\n`;
    });
    return out;
};

/**
 * 식약처 각인 원문을 사람이 읽는 꼴로 — "K분할선50"/"분할선" → "앞 K|50 · 뒤 (분할선)".
 * 원문이 없으면 빈 문자열(호출부가 검색용 코드 목록으로 대신 쓴다). DEV_261129 §18
 */
const printedImprint = (front: string | null, back: string | null): string => {
    const face = (v: string | null) => {
        const t = (v ?? '').trim();
        if (!t || t === '-') return '';
        const shown = t.replace(/십자분할선/g, '+').replace(/분할선/g, '|').replace(/\s+/g, ' ').trim();
        return /[a-z0-9가-힣]/i.test(shown.replace(/마크/g, '')) || /마크/.test(shown) ? shown : '(분할선)';
    };
    const f = face(front), b = face(back);
    if (!f && !b) return '';
    return [f && `앞 ${f}`, b && `뒤 ${b}`].filter(Boolean).join(' · ');
};

export const identifyPillTool = tool(
    async ({ imprint_front, imprint_back, color, shape, form, imprint_alternatives }) => {
        // 1순위: MFDS 식약처 DB (Supabase mfds_pills 테이블)
        try {
            const mfds = await searchMfdsPills({ imprint_front, imprint_back, color, shape, form, imprint_alternatives });

            // 각인을 읽었는데 MFDS 가 각인으로 못 찾고 색상·모양(similar)만 냈으면 약학정보원 각인 검색을 먼저 본다.
            // 전엔 MFDS 0건일 때만 불러, 색상·모양 단계가 거의 항상 뭔가를 내는 탓에 약학정보원이 사실상 안 돌았다(G10).
            const readImprint = [imprint_front, imprint_back].some(v => /[a-z0-9]/i.test(v ?? ''));
            // MFDS 가 각인 후보를 냈어도 가장 긴 각인 토큰과 맞는 행이 없으면(짧은 토큰으로만 겹침) 약학정보원을 먼저 본다(11-29 §15)
            if (readImprint && (mfds.match_type === 'similar' || (mfds.match_type === 'imprint_only' && mfds.weak))) {
                try {
                    const pharm = await searchPill({ imprint_front, imprint_back, color, shape, form });
                    if (pharm.match_type === 'exact' || pharm.match_type === 'imprint_only') {
                        return formatPharm(pharm);
                    }
                } catch (e: any) {
                    console.warn('[identifyPillTool] 약학정보원 각인 검색 실패 → MFDS 색상·모양 후보:', e?.message);
                }
            }

            if (mfds.match_type !== 'none' && mfds.results.length > 0) {
                let out = `[PROVIDED_PILL_DATA]\nmatch_type: ${mfds.match_type}\n`;
                mfds.results.forEach((r, i) => {
                    out += `Candidate ${i + 1}:\n`;
                    out += `- Name: ${r.item_name}\n`;
                    out += `- Company: ${plainCompany(r.entp_name)}\n`;
                    out += `- Imprint: ${printedImprint(r.print_front, r.print_back) || r.mark_codes.join(', ')}\n`;
                    out += `- Color: ${r.color_class1 ?? '-'}\n`;
                    out += `- Shape: ${r.drug_shape ?? '-'}\n`;
                    out += `- Form: ${r.form_code_name ?? '-'}\n`;
                    out += `- Image: ${r.item_image ?? ''}\n`;
                    out += `- Detail URL: ${r.detail_url}\n\n`;
                });
                return out;
            }
        } catch (e: any) {
            console.warn('[identifyPillTool] MFDS DB 조회 실패, pharm.or.kr 폴백:', e?.message);
        }

        // 2순위: pharm.or.kr 스크래핑 폴백
        try {
            const result = await searchPill({ imprint_front, imprint_back, color, shape, form });

            if (result.match_type === 'none' || result.filteredResults.length === 0) {
                return "약학정보원 DB에서 일치하는 약품을 찾지 못했습니다. 시각적 유사성을 기반으로 답변하되, 반드시 의사나 약사에게 정확한 식별을 의뢰하라고 경고하세요.";
            }
            return formatPharm(result);
        } catch (e: any) {
            console.error('[identifyPillTool] 모든 DB 조회 실패:', e?.message);
            return "약학정보원 DB 조회 중 오류가 발생했습니다. (검색 실패)";
        }
    },
    {
        name: "identify_pill",
        description: "Search the Korean pharmaceutical database (MFDS/식약처) to identify a pill based on its visual characteristics (imprint, color, shape). Call this tool only when you have extracted visual information from a pill image.",
        schema: z.object({
            imprint_front: z.string().describe("The exact text imprinted on the front of the pill. Empty string if none."),
            imprint_back: z.string().optional().describe("The exact text imprinted on the back of the pill. Empty string if none."),
            color: z.string().optional().describe("The main color of the pill (e.g. 하양, 노랑, 주황, 분홍, 초록, 파랑, 갈색)."),
            shape: z.string().optional().describe("The shape of the pill (e.g. 원형, 타원형, 장방형, 육각형, 기타)."),
            form: z.string().optional().describe("Dosage form: 정제, 경질캡슐, 연질캡슐, 기타. Empty if unknown."),
            imprint_alternatives: z.array(z.string()).optional().describe("Other readings of uncertain imprint characters (e.g. 0/O). Optional."),
        }),
    }
);
