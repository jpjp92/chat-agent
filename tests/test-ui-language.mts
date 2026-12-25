/** 처음 쓸 화면 언어(lib/ui-language.ts) — 고른 언어 → 브라우저 언어 → 영어. 실행: npx tsx tests/test-ui-language.mts */
import { readFileSync } from 'node:fs';
import { initialLanguage } from '../lib/ui-language';

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = got === want; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : `  — ${got}`}`); if (!ok) fail++; };
eq('직접 고른 언어가 먼저', initialLanguage('ko', ['en-US']), 'ko');
eq('고른 적 없으면 브라우저 언어', initialLanguage(null, ['es-MX', 'en']), 'es');
eq('지역이 붙어도', initialLanguage(null, ['fr-CA']), 'fr');
eq('한국어 브라우저는 전과 같다', initialLanguage(null, ['ko-KR', 'ko', 'en-US']), 'ko');
eq('첫 언어가 없으면 그다음으로 원하는 언어', initialLanguage(null, ['ja-JP', 'ko']), 'ko');
eq('가진 언어가 하나도 없으면 영어', initialLanguage(null, ['de-DE', 'zh-CN']), 'en');
eq('브라우저가 아무것도 안 주면 영어', initialLanguage(null, []), 'en');
eq('저장값이 깨졌으면 무시', initialLanguage('xx', ['fr']), 'fr');
const app = readFileSync('App.tsx', 'utf8');
eq('🔴 첫 그림부터 그 언어(뒤에 바꾸면 한국어가 번쩍인다)', /useState<Language>\(\(\) => \{[\s\S]{0,300}initialLanguage\(saved, navigator\.languages/.test(app), true);
eq('🔴 저장은 사용자가 바꿨을 때만', (app.match(/setItem\('gemini_language'/g) ?? []).length === 1 && /handleLanguageChange = \(lang: Language\) => \{\s*setLanguage\(lang\);\s*localStorage\.setItem\('gemini_language', lang\)/.test(app), true);
eq('문서 언어도 화면 언어를 따른다', /document\.documentElement\.lang = language/.test(app), true);
console.log(`\n${fail ? '❌' : '✅'} 실패 ${fail}`);
process.exit(fail ? 1 : 0);
