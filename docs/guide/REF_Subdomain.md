# 하위 주소(`이름.axvi.app`) 붙이기

> 작성: 2026-12-27 · 외부 서비스에 하위 주소를 실제로 붙여 보며 정리. 운영 주소 자체의 설정은 [REF_CICD 「도메인」](REF_CICD.md).

`axvi.app` 은 Vercel 에서 샀고 DNS 도 Vercel 이 관리한다. 하위 주소는 추가 비용 없이 만들 수 있고, 아래 순서대로 하면 `axvi.app`·`www` 는 바뀌지 않는다.

## 1. 어디에 띄운 사이트인가

| 사이트가 있는 곳 | 할 일 | DNS 레코드 |
|---|---|---|
| **Vercel 프로젝트**(같은 팀) | 그 프로젝트 → Settings → Domains 에 `이름.axvi.app` 추가 | 직접 넣지 않는다(Vercel 이 처리) |
| **외부 서비스**(ChatGPT Sites 등) | 아래 §3 | 서비스가 알려 준 값을 Vercel DNS 에 직접 넣는다 |

🔴 외부 서비스에 붙일 주소를 Vercel 프로젝트의 Domains 에 넣지 않는다. 그 주소에서 외부 사이트 대신 Vercel 프로젝트가 열린다.

## 2. 붙이기 전
- **공개 범위를 먼저 정한다.** 관리용이면 비공개로 바꾸고, 시크릿 창에서 첫 화면과 데이터 주소(`/api/…`)가 **둘 다** 막히는지 본다. 바꾼 직후 수십 초는 열려 있을 수 있어 한 번 더 본다.
- 하위 주소 이름은 비밀이 아니다. DNS 와 인증서 기록으로 누구나 찾을 수 있으니, 어려운 이름으로 숨기지 말고 접근 제한으로 막는다.
- 서비스에 넣은 키는 필요한 만큼만 읽는 것으로 한다. DB 전체 권한 키는 피한다.

## 3. 외부 서비스에 붙이는 순서
1. **서비스 설정**에서 Custom domain 에 `이름.axvi.app` 을 넣는다. `axvi.app`·`www.axvi.app` 은 운영 주소라 넣지 않는다.
2. 서비스가 보여 주는 레코드를 복사한다. 보통 연결용 CNAME 1개와 소유 확인용 TXT 1~2개다. 화면에서 값이 잘려 보이므로 Copy 버튼을 쓴다.
3. **Vercel** → 왼쪽 메뉴 Domains → `axvi.app` → **DNS Records** 탭 → **Add record**. 레코드마다 한 번씩 따로 추가한다.

   | 칸 | 넣는 값 |
   |---|---|
   | Name | 서비스가 준 이름에서 **끝의 `.axvi.app` 을 뺀 것**. 맨 앞 밑줄(`_`)은 남긴다 |
   | Type | 기본값이 `A` 다. `CNAME`·`TXT` 로 바꾼다 |
   | Value | 복사한 그대로. CNAME 끝의 점(`.`)은 있어도 된다 |
   | TTL | 60 그대로 |

   예시 — `demo.axvi.app` 을 붙일 때(값은 가상):

   | 서비스가 준 이름 | Name | Type | Value |
   |---|---|---|---|
   | `demo.axvi.app` | `demo` | CNAME | `custom.example-host.com` |
   | `_verify.demo.axvi.app` | `_verify.demo` | TXT | `site-verification=abc123` |

   Name 에 전체를 넣으면 `demo.axvi.app.axvi.app` 이 될 수 있다.
4. **"Wildcard Domain Override"** 창이 뜨면 적힌 주소를 본다. `이름.axvi.app`·`*.이름.axvi.app` 뿐이면 Confirm. `axvi.app` 이나 `www.axvi.app` 이 단독으로 있으면 취소한다.
5. 서비스로 돌아가 레코드를 넣었다는 버튼을 누르고 기다린다(보통 최대 24시간으로 안내한다).

자물쇠가 붙은 레코드는 Vercel 이 관리하는 것이라 건드리지 않는다. `*` 는 따로 정하지 않은 하위 주소를 모두 Vercel 로 보내는데, 직접 넣은 레코드가 그보다 먼저다.

## 4. 확인

```bash
N=demo
curl -s "https://dns.google/resolve?type=CNAME&name=$N.axvi.app"      # Answer 에 서비스 주소
curl -s "https://dns.google/resolve?type=TXT&name=_verify.$N.axvi.app" # 넣은 TXT 이름으로 바꿔서
curl -sI "https://$N.axvi.app/" | head -1                             # 인증서·상태 코드
curl -sI "https://axvi.app/" | head -1                                # 운영은 그대로 200
```

- 비공개 사이트면 **새 주소와 옛 주소 둘 다** 첫 화면·데이터 주소가 401·403 이거나 로그인 화면으로 가야 한다. 새 주소만 열리면 바로 도메인을 뗀다.
- 연결된 뒤에도 레코드는 지우지 않는다.

## 5. 안 될 때

| 증상 | 원인과 할 일 |
|---|---|
| DNS 는 맞는데 `SSL handshake failure`·보안 오류 | 인증서 발급 대기. 레코드를 바꾸지 말고 기다린다 |
| 24시간이 지나도 인증서가 안 나옴 | `axvi.app` 의 CAA 는 Google(`pki.goog`)·Let's Encrypt·Sectigo 만 허용한다. 서비스가 다른 발급처를 쓰면 그 하위 주소에 CAA 를 더해야 하는지 서비스 문서를 확인한다 |
| 새 주소에서 Vercel 화면이 나옴 | 옛 DNS 응답이 남아 있음(약 30분) — 계속되면 Name 오타나 Vercel 프로젝트에 같은 주소가 있는지 본다 |
| TXT 가 조회되지 않음 | Name 에 `.axvi.app` 까지 넣었는지 확인 |

## 6. 앱 로그인을 쓰는 사이트라면
- 로그인 세션은 주소별로 저장돼 `axvi.app` 의 로그인이 하위 주소로 이어지지 않는다. 쿠키 방식으로 바꾸더라도 범위를 `.axvi.app` 전체로 넓히지 않는다. 다른 하위 주소가 세션을 읽을 수 있다.
- Supabase Redirect URLs·Google JS 원본·카카오 지도 SDK 도메인에 새 주소를 한 줄씩 더한다([REF_Auth §4](REF_Auth.md)).

## 7. 뗄 때
1. 서비스 설정에서 도메인을 먼저 지운다.
2. 이어서 Vercel DNS 에서 넣었던 레코드를 **모두** 지운다. CNAME 만 남으면 그 서비스에서 다른 사람이 이 하위 주소를 차지할 위험이 있다.
