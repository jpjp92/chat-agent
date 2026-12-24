# dev 보안 안정화

- 작성일 2026-12-15 KST
- 상태: 1·2차 + Next.js 16.5.2 공식 보안 패치 적용·verify 완료 (`743b666`), Vercel dev 프로덕션 빌드 확인 대기
- 검토 시작 기준 dev `d962457`. 보안 참조 문서는 [REF_Security](../../guide/REF_Security.md).

## 작업 단위

1. markdown-it와 Hono를 기존 허용 범위 안에서 패치하고 lockfile 변경을 대조한다.
2. 약품 이미지 다운로드 전체 fallback에서 기존 5·8·10·12초 제한이 본문 읽기까지 적용되게 한다. 전체 외부 요청은 기존 함수 실행 예산 60초를 공유한다. 이미지·HTML 10MB, 스크래퍼 본문은 기존 직접 다운로드와 같은 30MB 상한으로 시작한다. 더 좁은 2MB·20~30초 값은 성공률 측정 후 판단한다.
3. fetch-url의 로그에서 URL은 호스트로 줄이고, 외부 본문 sample과 예외 상세를 제거한다. 요청 payload는 원본 URL을 사용한다. YouTube 분기도 호스트 판별·본문 상한·타이머 유지로 보완한다. LangSmith 원문 모드 오류도 오류 이름으로 줄인다.
4. Zod 3→4 및 다른 메이저 전환은 실제 호출 경로와 파싱 결과 확인 후 판단한다.
5. Next.js는 12-15 공식 보안 패치(`16.5.2`) 공개 확인 후 `16.4.6 → 16.5.2`로 일괄 적용 완료(12-16, `npm audit --omit=dev` Next.js 경고 0건, 4단계 verify 73/73 통과).

## 검증

- 과대 Content-Length·길이 미지정 과대 본문·본문 지연 중 abort·취소 및 로그 토큰 제외 하니스.
- 기존 보안 기준선 191건과 문서 파싱 표본 4개.
- 깨끗한 worktree에서 knip → strict tsc → ESLint → 전체 테스트. 단계마다 1.5GB 상한.
- 배포용 빌드, 감사 전후 패키지 수와 중복 제거 GHSA 대조(`npm audit --omit=dev`: 13건[high 3·moderate 6·low 4] → 10건[high 2·moderate 4·low 4], `markdown-it`·`hono` 해소).
- 실제 외부 정상 응답 성공률·지연은 미측정. 모델 유료 호출 전 비용 안내.

## 남은 범위

공개 Storage 전환 · DB 권한 · 운영 배포는 기존 계획과 결정에 따른다. (DNS 연결 주소 고정/TOCTOU 방어 12-15 완료, Next.js `16.5.2` 공식 보안 패치 12-16 완료.)
