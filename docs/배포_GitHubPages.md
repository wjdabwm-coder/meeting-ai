# 배포 절차 — GitHub Pages

배포 방식: Next.js 정적 내보내기(`output: 'export'`) + GitHub Actions 자동 배포.
서버가 없으므로 로그인 세션 확인·데이터 조회·저장은 전부 브라우저에서 Supabase를 직접 호출한다.
데이터 보호는 DB의 RLS 정책이 담당한다 (조직 멤버만 접근 가능).

- 배포 주소: https://wjdabwm-coder.github.io/meeting-ai
- 저장소 이름이 하위 경로가 되므로 `next.config.ts`의 `basePath`가 `/meeting-ai`로 고정돼 있다.
  저장소 이름을 바꾸면 basePath와 아래 주소들을 함께 바꿔야 한다.

## 1. GitHub 저장소 설정 (최초 1회)

1. 저장소를 **Public**으로 바꾼다. (GitHub Free는 공개 저장소에서만 Pages를 쓸 수 있다.
   코드에는 비밀키가 없고, 회의록 데이터는 Supabase에 있어 로그인+RLS로 보호된다.)
2. Settings → Pages → Build and deployment → Source를 **GitHub Actions**로 선택한다.

## 2. 자동 배포 (GitHub Actions)

- 워크플로: `.github/workflows/deploy.yml`
- `main` 브랜치에 push하면 자동 실행된다. 수동 실행(workflow_dispatch)도 가능하다.
- 순서: 의존성 설치 → CJK 폰트 설치 → 아이콘 생성(`scripts/generate-icons.mjs`) →
  `npm run build`(정적 내보내기, `out/` 생성) → Pages 아티팩트 업로드 → 배포.
- 빌드 환경변수는 워크플로에 직접 적혀 있다. anon(publishable) 키는 공개 키라 비밀값이 아니다.
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXT_PUBLIC_SITE_URL` = https://wjdabwm-coder.github.io/meeting-ai

## 3. Supabase 설정 (최초 1회)

Authentication → URL Configuration에 아래를 추가한다.

- Site URL: `https://wjdabwm-coder.github.io/meeting-ai`
- Redirect URLs에 추가: `https://wjdabwm-coder.github.io/meeting-ai/auth/callback`

Google 로그인 콜백은 Supabase 주소(`https://<프로젝트>.supabase.co/auth/v1/callback`)를
그대로 쓰므로 Google Cloud 쪽 변경은 없다.

## 4. 로컬 개발

```bash
npm install
cp .env.example .env.local   # Supabase URL·anon 키 입력
npm run dev
```

주의: `basePath`가 적용되므로 로컬 주소도 `http://localhost:3000/meeting-ai`이다.
로컬에서 Google 로그인을 테스트하려면 Supabase Redirect URLs에
`http://localhost:3000/meeting-ai/auth/callback`도 넣어 둔다.

## 5. 배포 후 확인

1. https://wjdabwm-coder.github.io/meeting-ai 접속 → 로그인 화면으로 이동하는지 확인
2. Google 로그인 → 대시보드 진입 확인
3. 조직 만들기 → 회의록 작성(원본 저장) → 상세에서 원본·SHA-256 표시 확인
4. 정리본 새 버전 저장 → 버전 이력 확인
5. 다른 Google 계정으로 로그인했을 때 남의 조직 데이터가 보이지 않는지 확인 (RLS)

## 참고

- 정적 배포라 서버 기능(서버 액션, 미들웨어, 동적 경로)은 쓰지 않는다.
  회의록 상세는 `/meetings/detail?id=<회의록ID>` 형태로 연다.
- PWA 아이콘(`public/icon-192.png`, `public/icon-512.png`)은 빌드 때
  `src/app/icon.svg`에서 자동 생성된다.
- GitHub Free의 Pages는 사이트가 공개된다. 로그인 화면까지는 누구나 열 수 있지만,
  데이터는 조직 멤버만 볼 수 있다. 가입 자체를 막으려면 Supabase Auth에서
  신규 가입을 제한하는 설정을 별도로 검토한다.
