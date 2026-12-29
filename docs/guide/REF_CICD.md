# REF_CICD — GitHub Actions CI/CD 가이드

> 작성일: 2026-05-26 · 최종 확인: 2026-12-27

---

## 현재 구성

| 무엇 | 어디서 | 언제 |
|---|---|---|
| Verify(CI) | GitHub Actions `.github/workflows/verify.yml` | `dev` push, `main`·`dev` 대상 PR |
| 운영 배포 — main | Vercel **`chat-agent`**(12-19 `chat-agent-dev` 에서 이름 변경 · 주소 **`axvi.app`**(12-20 Vercel 에서 구매 — 첫해 $9.99, 갱신 $15/년, 자동 갱신 ON) 하나, 나머지는 308 리다이렉트 — 아래 「도메인」) | **main merge → Production**(Production 브랜치 = `main`, 12-19). dev → main PR 은 필수 체크 `verify` 통과 뒤 merge. 문제 배포는 이전 배포 Promote/Instant Rollback |
| 검증 배포 — dev | 같은 프로젝트의 **Preview**(dev 브랜치 고정 주소 `chat-agent-git-dev-….vercel.app`) | `dev` push. Preview env(12-19): 유료 키·TTS·카카오 2·Google 클라이언트 ID·CGV 를 Preview 에도 체크, **`CHAT_TRACING*`·`LANGSMITH_*` 9개는 Production 만**(Preview 트레이스가 운영 LangSmith 에 섞이지 않게 — 켤 땐 Preview 용 `LANGSMITH_PROJECT` 를 다른 값으로). Preview 주소에서 로그인·지도를 쓰려면 Supabase Redirect URLs·카카오 지도 SDK 도메인·Google JS 원본에 그 주소 추가 |
| 옛 운영(보관) | Vercel **`chat-agent-legacy`**(옛 `chat-agent`, main 11-01 `a92d61f`, 옛 운영 Supabase) | **빌드 없음** — 12-19 주소를 떼고 Git 연결을 끊음(DEV_261219 §11). 2~4주 뒤 삭제 여부 판단 |
| 의존성 보안 PR | Dependabot(저장소 설정, 파일 없음) | 기본 브랜치 `main` 대상 — 12-19 main = dev 뒤 경고 21 → 8(DEV_261219 §12) |
| main 보호 규칙 | GitHub Settings → Branches | PR 필수(승인 0) · 필수 체크 `verify` 하나(12-19 — 옛 `Vercel – chat-agent` 체크는 영영 안 오므로 뺌) |

- **Auto PR(dev → main) 워크플로는 12-19 삭제** — 11-05 부터 손으로 꺼 둔 상태(`disabled_manually`)였고 PR #112~117 은 모두 닫혔다. main 은 dev 로 통째 교체할 계획이라 자동 PR 이 쓸 데가 없다. 필요하면 아래 "수동 PR 생성".
- **Node 버전 — 26**: 운영 `chat-agent` 26.x · CI `node-version: 26`. 옛 `chat-agent-legacy`(24.x)는 12-19 부터 빌드하지 않아 맞출 필요 없음. 로컬은 24(`engines` `^22.17.0 || >=24.0.0` 안) — 런타임 차이가 의심되면 26 으로.

### Verify (dev push · main/dev PR)

**파일**: `.github/workflows/verify.yml` (2026-10-25 추가)  
**트리거**: `dev` push, `main`·`dev` 대상 PR  
**동작**: Node 26 · `npm ci --no-audit --no-fund` → `npm run verify` = `typecheck:strict`(12-18 부터 하니스 `tests/**/*.mts`·`manual/` 포함 — tsx 는 타입을 안 본다) → `lint -- --quiet` → `lint:dead`(knip) → `npm test`(`tests/run-all.mts`, 하니스 전부 돌린 뒤 집계 — 실패 하나가 나머지를 가리지 않는다)  
**동시 실행**: `concurrency: verify-<ref>` + `cancel-in-progress` — 잇따라 push 하면 앞 실행은 취소(마지막 커밋만 본다).  
**액션**: `actions/checkout@v7`·`actions/setup-node@v7`(Node 24 런타임 — v4 는 "Node.js 20 deprecated" 경고, 12-19 교체).  
**소요**(12-18 실측, 2분 24초): 준비 9 s · `npm ci` 58 s · strict tsc 7 s · eslint 14 s · knip 3 s · 하니스 76개 40 s. 최근 30회 중 실패 1회(12-17 문서 링크 깊이). CI 는 Vercel 배포를 막지 않는다 — 빨개지면 곧바로 고침 커밋.  
**권한**: `contents: read`  
CI 에선 `CI=true` 라 통과한 하니스 출력은 접고 실패만 전문을 보인다(러너 규칙, [tests/README](../../tests/README.md) "러너" 절). CI 는 순차(`TEST_JOBS` 없음).

### 로컬 커밋 전 검증 (변경 범위만큼 — 넓은 변경만 CI 와 같은 4단계)

`npm run verify` 를 로컬에서 한 번에 돌리지 않는다 — 머신 3.7 GB 에서 OOM(exit 137)으로 세션이 두 번 끊겼다. dev push 마다 CI 가 4단계 전부를 돌므로, 로컬은 **CI 를 빨갛게 만들 실패만 미리** 잡는다(12-17 결정 — CI 실패 원인은 전부 문서 검사였다).

| 변경 | 로컬에서 돌릴 것 |
|---|---|
| 문서만 | `test-doc-links`·`test-doc-index`(새 파일은 먼저 `git add` — `git ls-files` 기준) |
| 일반 코드(기존 파일 안, export·새 파일 없음) | `tsc --noEmit -p .`(`tests/` 를 고쳤으면 strict tsc) + 바뀐 하니스 + 문서 검사 2개 |
| 넓은 변경(리팩터·파일 추가/삭제·export·의존성) | 아래 4단계를 **각각 따로** |

| 단계 | 로컬 명령 | 실측 |
|---|---|---|
| knip | `npm run lint:dead` | 3~14 s · ~300 MB |
| strict tsc(하니스 포함) | `tsc --noEmit -p tsconfig.strict.json --incremental --tsBuildInfoFile <scratch>` | 처음 ~13 s · 다음 ~5 s · ~850 MB(12-18) |
| eslint | `NODE_OPTIONS=--max-old-space-size=1024 npm run lint:split`(4분할) | ~26 s · ~734 MB |
| 하니스 | `CI=true TEST_JOBS=2 npm test` | 95개 ~40 s(12-30) · ~204 MB(12-18, 76개 때) |

커밋을 여러 단위로 나눌 때만 worktree 에서 단위별로 쌓는다. 개발 서버(next dev)가 켜져 있으면 가용 메모리가 ~0.9 GB 로 떨어지므로 끄고 돌린다. 절차 전문은 로컬 skill `verify-commit`(git 제외), 측정 경위는 [DEV_261208](../logs/2026/12/DEV_261208.md) §6 · [DEV_261209](../logs/2026/12/DEV_261209.md) · [DEV_261217](../logs/2026/12/DEV_261217.md).

---

## 운영 메모(12-21 README 에서 옮김)

### 공공 API 키 만료
data.go.kr 서비스는 계정 키 하나(`PHARM_KEY`)를 같이 쓰지만 서비스마다 승인이 따로라, 하나가 만료되면 그 카드만 멈춘다. 만료 전에 연장한다.

| 서비스 | 쓰는 곳 | 만료 |
| --- | --- | --- |
| 전국 약국 정보 조회 | 약국 카드 | 2028-05-06 |
| 병원정보서비스 (`hospInfoServicev2`) | 병원 카드 | 2028-05-07 |
| 동물병원 조회서비스 | 동물병원 카드 | 2028-05-10 |
| 의료기관별상세정보서비스 (`MadmDtlInfoService2.8`) | 병원 진료시간·응급실 | 2028-08-23 |

### 트레이싱
`CHAT_TRACING=true` + `LANGSMITH_API_KEY` 면 정리된 트레이스를 보낸다(`LANGSMITH_TRACING=false` 유지). Vercel 에선 Production 에만 넣어 Preview 트레이스가 섞이지 않는다. `CHAT_TRACING_RAW=true` 는 원문 프롬프트·답을 별도 프로젝트로 — 합성 질문 디버깅용, 로컬 또는 `CHAT_TRACING_RAW_ALLOW_DEPLOYED=true` 인 `dev` 브랜치 배포에서만, `main` 에선 절대 안 돈다. 쓰고 나면 끈다. 변수: [.env.example](../../.env.example).

### 로그
운영 빌드는 서버·클라이언트 모두 `console.log/info/debug/warn` 을 지운다. 진단할 땐 Vercel 에 `KEEP_LOGS=1` 을 넣고 다시 배포한 뒤, 끝나면 뺀다. Hobby 런타임 로그는 1시간 보관이라 사후 집계는 `[turn]`·LangSmith 루트 메타데이터로(DEV_261220 §6·§10).

### 도메인
운영 대표 주소 `axvi.app` — Vercel 에서 구매(첫해 $9.99, 갱신 $15/년, 자동 갱신 ON). 새 주소를 붙일 땐 Supabase Redirect URLs·Google JS 원본·카카오 지도 SDK 도메인에 한 줄씩([REF_Auth §4](REF_Auth.md)). 하위 주소(`이름.axvi.app`)는 [REF_Subdomain](REF_Subdomain.md).

12-24 부터 운영 주소는 하나다(Vercel `chat-agent` → Settings → Domains):

| 주소 | 설정 |
|---|---|
| `axvi.app` | Production |
| `www.axvi.app` · `chat-gem.vercel.app` · `chat-agent-dev.vercel.app` | 308 → `axvi.app`(경로·쿼리 유지) |

- 로그인은 주소별로 저장돼 옛 주소에서 쓰던 사람은 한 번 다시 로그인한다. 대화는 계정에 있어 그대로.
- `www` 를 추가할 때 「Include apex and www variants」 는 끈다 — 이미 Production 인 `axvi.app` 까지 같은 리다이렉트로 잡힐 수 있다.
- GitHub 레포 소개의 Website 칸은 Vercel 이 운영 배포 때 덮어쓴다(끄는 설정 없음). 전에는 `chat-gem` 이 계속 되살아나 주소를 하나로 모으고 `https://axvi.app` 으로 바꿨다.

## 수동 PR 생성

```bash
gh pr create --base main --head dev --title "dev → main" --fill
```

---

## 하지 않은 것(12-19 검토)

| 안 | 이유 |
|---|---|
| CI 에 `next build` | Vercel 이 push 마다 빌드한다 — 빌드 실패는 거기서 보인다. CI 시간만 두 배 |
| `node_modules` 통째 캐시 | `npm ci` 58 s 가 가장 길지만 lock 이 바뀔 때 무효화가 까다롭다 — `--no-audit --no-fund` 만 |
| 액션 커밋 SHA 고정 | 혼자 쓰는 저장소라 이득이 작다 — 메이저 태그(`@v7`) |
| Node 여러 버전 매트릭스 | CI 시간 배. 실제로 쓰는 dev 와 같은 한 버전(26)만 |
