import assert from 'node:assert/strict';
import { parseResearchGoal, applyResearchRouting, resolveIntentFrom } from '../server/agent/research-routing';

// 1. parseResearchGoal — 유효값 보존, 누락·오타는 none 안전 폴백
assert.equal(parseResearchGoal('identify'), 'identify');
assert.equal(parseResearchGoal('literature'), 'literature');
assert.equal(parseResearchGoal('verify'), 'verify');
assert.equal(parseResearchGoal('concept'), 'concept');
assert.equal(parseResearchGoal('none'), 'none');
assert.equal(parseResearchGoal('unknown_value'), 'none');
assert.equal(parseResearchGoal(undefined), 'none');
assert.equal(parseResearchGoal(null), 'none');

// 2. identify 단일 매핑: paper_search / arxiv_search 를 general + needs_search=true 로 전환
assert.deepEqual(
    applyResearchRouting({ intent: 'paper_search', paperSource: 'arxiv', researchGoal: 'identify', llmNeedsSearch: false }),
    { intent: 'general', llmNeedsSearch: true, reason: 'paper_search→general(identify)' },
);
assert.deepEqual(
    applyResearchRouting({ intent: 'general', paperSource: 'none', researchGoal: 'identify', llmNeedsSearch: false }),
    { intent: 'general', llmNeedsSearch: true, reason: undefined },
);

// 3. literature: 기존 paper_source 3분기 유지
assert.deepEqual(
    applyResearchRouting({ intent: 'paper_search', paperSource: 'arxiv', researchGoal: 'literature', llmNeedsSearch: true }),
    { intent: 'arxiv_search', llmNeedsSearch: true, reason: 'paper_search→arxiv_search' },
);
assert.deepEqual(
    applyResearchRouting({ intent: 'paper_search', paperSource: 'pubmed', researchGoal: 'literature', llmNeedsSearch: true }),
    { intent: 'paper_search', llmNeedsSearch: true },
);
assert.deepEqual(
    applyResearchRouting({ intent: 'paper_search', paperSource: 'none', researchGoal: 'literature', llmNeedsSearch: true }),
    { intent: 'general', llmNeedsSearch: true, reason: 'paper_search→general(outside-db)' },
);

// 4. none 은 기존 검색 판단을 억제하지 않는다
assert.deepEqual(
    applyResearchRouting({ intent: 'general', paperSource: 'none', researchGoal: 'none', llmNeedsSearch: true }),
    { intent: 'general', llmNeedsSearch: true },
);
assert.deepEqual(
    applyResearchRouting({ intent: 'drug_info', paperSource: 'none', researchGoal: 'identify', llmNeedsSearch: false }),
    { intent: 'drug_info', llmNeedsSearch: false },
);

// 5. resolveIntentFrom — 정상 파생(arxiv_search·identify→general)은 router, 실제 가드 개입만 guard
assert.equal(resolveIntentFrom(null, null, 'general'), 'rule');
assert.equal(resolveIntentFrom('paper_search', 'arxiv_search', 'arxiv_search'), 'router');
assert.equal(resolveIntentFrom('paper_search', 'general', 'general'), 'router');
assert.equal(resolveIntentFrom('paper_search', 'arxiv_search', 'general'), 'guard');
assert.equal(resolveIntentFrom('general', 'general', 'general'), 'router');

console.log('연구 질문 목적 분류·파생 회귀 통과');
