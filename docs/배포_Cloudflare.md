# 배포 절차 — Cloudflare Workers (OpenNext)

작성일: 2026-12-06 · 상태: 로컬 준비 완료, 실제 배포는 사용자 승인 후 진행

## 0. 왜 Pages가 아니라 Workers인가

Phase 1 보고서는 "Cloudflare Pages + OpenNext 어댑터"를 추천했다. 그 뒤 Cloudflare의
Pages용 Next.js 런타임이 종료(deprecated)되고 Workers가 공식 경로가 됐다.
이 프로젝트는 **Cloudflare Workers + OpenNext 어댑터(`@opennextjs/cloudflare`)**로 배포한다.
무료 티어 범위와 $0 운영 판단은 Phase 1 보고서와 동일하다.

- Cloudflare 공식 가이드: https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/

## 1. 배포 전에 고친 문제 (2026-12-06 확인·수정 완료)

### 문제 A. `next build` 실패 (프리렌더 오류)

- 증상: 인증 화면 5개(`/`, `/orgs`, `/meetings`, `/meetings/new`, `/meetings/[id]`)에서
  "uncached or runtime data during prerendering" 오류로 빌드 종료 코드 1.
- 원인: `.env.local`이 생긴 뒤(2026-12-06 08:54 KST) 페이지가 설정 안내로 조기 종료되지 않고
  쿠키·파라미터를 실제로 읽게 됐는데, Cache Components가 켜져 있어 정적 셸 프리렌더와 충돌했다.
  이전 "빌드 통과" 보고는 환경변수 입력 전 상태 기준이었다.
- 1차 수정: Next.js 16 지침대로 해당 라우트에 `export const instant = false`를 넣어 빌드를 통과시켰다.

### 문제 B. Workers 미리보기에서 페이지 요청이 멈춤 (500)

- 증상: `opennextjs-cloudflare preview`(workerd 로컬 실행)에서 `/login`, `/`가
  "Worker's code had hung" 오류로 500. 정적 파일(manifest, 아이콘)은 200.
- 원인 확정 과정: Supabase 주소를 더미로 바꿔도, 세션 프록시(`src/proxy.ts`)를 제거해도 동일하게 멈췄다.
  Cache Components는 Node.js 런타임을 요구하는데 Workers(workerd)는 Node 런타임이 아니다.
  OpenNext 빌드 경고도 "Cache Components are not fully supported on Cloudflare yet"였다.
- 최종 수정: `next.config.ts`에서 `cacheComponents: false`로 끄고, `partialPrefetching`과
  라우트별 `instant` 설정을 제거했다. 이 앱은 전부 로그인 세션을 읽는 동적 화면이라
  캐시 셸이 필요 없고, 화면 동작은 달라지지 않는다(오히려 비로그인 리다이렉트가
  스트리밍 200이 아닌 정상 307로 동작한다).

### 검증 결과 (2026-12-06, 로컬)

- `npm run build` 통과 (10개 라우트 생성), `npm run lint` 통과, `npx tsc --noEmit` 통과
- `npx opennextjs-cloudflare build` 통과 (`.open-next/worker.js` 생성)
- Workers 미리보기 스모크 테스트 통과:
  - `GET /login` → 200, "Google로 로그인" 버튼 표시
  - `GET /` (비로그인) → 307 → `/login`
  - `GET /orgs` (비로그인) → 307 → `/login`
  - `GET /manifest.webmanifest` → 200
- 남은 경고 1건: Node.js 미들웨어(세션 갱신 프록시)는 OpenNext에서 실험 단계다.
  비로그인 흐름은 미리보기에서 정상 동작했고, 로그인 후 세션 갱신은 배포 후 실테스트에서 확인한다.

## 2. 승인 후 배포 순서

### 2-1. Cloudflare 계정 (사용자 작업)

1. https://dash.cloudflare.com 에서 무료 계정을 만들거나 로그인한다.
2. 로컬에서 `npx wrangler login`으로 인증한다. (브라우저 로그인이 필요해 사용자 입력이 있을 수 있다)

### 2-2. 환경변수

빌드 시점(클라이언트 번들에 들어감)과 런타임(서버) 모두에 같은 3개가 필요하다.

| 이름 | 값 | 넣는 곳 |
|------|----|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL | 빌드 환경 + Workers 변수 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable(anon) 키 | 빌드 환경 + Workers 변수 |
| `NEXT_PUBLIC_SITE_URL` | 배포 주소 (예: `https://meeting-ai.<계정>.workers.dev`) | 빌드 환경 + Workers 변수 |

- 로컬 빌드·미리보기는 `.env.local`과 `.dev.vars`(둘 다 Git 제외)를 쓴다. 이미 준비돼 있다.
- 배포용 런타임 값은 `npx wrangler secret put <이름>` 또는 대시보드 Workers 설정에서 넣는다.
  anon 키는 RLS 전제의 공개 키지만, 습관상 비밀 저장 방식을 쓴다.
- DB 비밀번호와 Google Client Secret은 이 앱에 필요 없다. 절대 넣지 않는다.

### 2-3. Supabase Auth 주소 추가 (배포 주소가 정해진 뒤)

Supabase 대시보드 → Authentication → URL Configuration:

- Site URL: 배포 주소로 변경 (로컬 개발을 계속하려면 Redirect URLs에 로컬 주소 유지)
- Redirect URLs에 추가: `https://<배포주소>/auth/callback` (기존 `http://localhost:3000/auth/callback`도 유지)

Google Cloud 쪽 콜백(Supabase 콜백 URL)은 바뀌지 않는다.

### 2-4. Google OAuth 동의 화면 게시 (중요)

- 현재 동의 화면이 "테스트" 상태면 테스터 100명 제한과 리프레시 토큰 7일 만료가 걸린다.
- 비민감 스코프만 쓰므로 심사 없이 "프로덕션"으로 게시할 수 있다. 배포 전에 게시한다.

### 2-5. 배포

```bash
npm run deploy
```

`opennextjs-cloudflare build` 후 Wrangler가 Workers에 올린다. 끝나면 `workers.dev` 주소가 출력된다.

### 2-6. 배포 후 실테스트 (Phase 2 완료 기준)

1. `npm run check:supabase` — Auth 헬스, 테이블 9개, 비로그인 RLS 차단 확인.
   (백그라운드 환경에서는 외부 호출이 정책으로 막혀 있어 배포 단계에서 실행한다)
2. 실제 Google 로그인 → 조직 생성 → 회의록 작성(원본+해시 표시) → 정리본 버전 1→2 → 키워드 검색.
3. 원본 불변 테스트: `docs/Supabase_연결_검증.md`의 UPDATE/DELETE 거부 SQL 실행.
4. 권한 테스트: 다른 계정에서 남의 조직이 안 보이는지, viewer가 회의록을 못 만드는지.
5. 모바일 화면에서 입력·조회.

### 2-7. 되돌리기

문제가 생기면 Cloudflare 대시보드에서 이전 버전으로 되돌리거나 `npx wrangler rollback`을 쓴다.
DB 데이터는 Supabase에 있어 배포 롤백과 무관하게 남는다.

## 3. Supabase 무료 일시정지 대응

- 무료 프로젝트는 7일간 DB 활동이 낮으면 일시정지되고, 트래픽만으로는 깨어나지 않는다.
  대시보드에서 수동 복원이 필요하고, 복원 가능 기간은 일시정지 후 1년이다.
- 이 프로젝트는 2026-12-06에 만들어졌으므로, 아무 활동이 없으면 2026-12-13 전후로
  일시정지 경고 메일이 올 수 있다. 배포하고 실제로 쓰기 시작하면 자연히 해소된다.
- 배포 후에도 사용이 뜸할 수 있으니, 하루 몇 번의 실제 DB 조회를 만드는 keep-alive를 붙인다.
  후보: GitHub Actions 스케줄 워크플로에서 `npm run check:supabase` 실행(anon 키는 GitHub Secrets),
  또는 Muse 예약 작업. HTTP 핑만으로는 부족할 수 있어 실제 조회가 있는 위 스크립트를 쓴다.
- 확실한 방법은 Supabase Pro(약 $25/월, 일시정지 없음 + 자동 백업)다. 실운영 단계에서 판단한다.

## 4. 비용

- Cloudflare Workers 무료 + Supabase 무료 = $0 (Phase 1 판단 유지)
- 실운영 시 Supabase Pro 약 $25/월 예상. 도메인은 선택(약 $12/년).
