# AI 협업형 회의록 및 업무 관리 시스템

교회 조직을 첫 사용 환경으로 하는 AI 기반 회의록·업무 관리 웹앱(PWA)입니다.

핵심 원칙:
- **회의 원본은 불변으로 보존**합니다. DB 트리거와 RLS로 수정·삭제를 차단합니다.
- AI 정리본은 원본과 분리해 버전으로 관리하고, 사람이 승인해야 확정됩니다.
- 결정사항과 업무는 회의록에서 분리해 추적하고, 다음 회의에 자동으로 이어집니다.

현재 상태: **Phase 2 MVP 개발 중** (Google 로그인, 조직·구성원 목록, 회의록 작성·원본 보존·조회, 정리본 수동 작성·버전 이력, 키워드 검색). Supabase 프로젝트·스키마·Google OAuth 연결이 끝나 있고, GitHub Pages 정적 배포로 전환했다 (정적 내보내기·클라이언트 인증·GitHub Actions 자동 배포). 배포 절차는 `docs/배포_GitHubPages.md`를 따른다. 구성원 초대는 `docs/구성원_초대_설계안.md`의 결정 후 구현한다.

## 기술 스택

- Next.js 16 (App Router) + TypeScript + Tailwind CSS + PWA
- Supabase (PostgreSQL + Auth + Row Level Security)
- Google Drive: 문서 저장·백업용 하이브리드 (Phase 6에서 연동, `drive.file` 스코프만 사용)
- 호스팅: GitHub Pages 정적 배포 (GitHub Actions 자동 배포, 절차는 `docs/배포_GitHubPages.md`)

## 로컬 실행

```bash
npm install
cp .env.example .env.local   # 아래 Supabase 설정 후 값 입력
npm run dev
```

http://localhost:3000/meeting-ai 에서 확인합니다. (배포 주소와 같은 하위 경로를 씁니다.)

## Supabase 설정 (최초 1회)

1. https://supabase.com 에서 무료 프로젝트를 만듭니다.
2. SQL Editor에서 `supabase/migrations/20261206000001_init.sql` 전체를 실행합니다.
3. Authentication → Providers → Google을 켭니다. Google Cloud Console에서 OAuth 클라이언트를 만들고, Supabase가 안내하는 콜백 URL(`https://<프로젝트>.supabase.co/auth/v1/callback`)을 승인된 리디렉션 URI에 넣습니다.
4. Authentication → URL Configuration에서 Site URL과 Redirect URL에 앱 주소(배포: `https://wjdabwm-coder.github.io/meeting-ai`, 로컬: `http://localhost:3000/meeting-ai/auth/callback`)를 넣습니다.
5. Project Settings → API에서 URL과 anon 키를 복사해 `.env.local`에 넣습니다.

## Google OAuth 주의사항

- 로그인 스코프는 `openid`, `email`, `profile`만 사용합니다.
- Drive 연동 시에도 `drive.file`(앱이 만든 파일만 접근)만 요청합니다. 전체 Drive 접근(`drive`)은 보안 평가 비용이 발생하므로 사용하지 않습니다.
- OAuth 동의 화면은 출시 시 "프로덕션"으로 게시합니다. "테스트" 상태에서는 리프레시 토큰이 7일 후 만료됩니다.

## 폴더 구조

```
src/app/          화면 (대시보드/로그인/조직/회의록)
src/lib/supabase/ Supabase 브라우저 클라이언트 (정적 배포라 서버 클라이언트 없음)
.github/workflows/ GitHub Pages 자동 배포 워크플로
supabase/         DB 마이그레이션
docs/             설계 문서
```

## 개발 단계

- Phase 1. 기획·기술 검토 (완료)
- Phase 2. 기본 MVP (진행 중)
- Phase 3. AI 정리 (결정·업무 추출, 사람 승인)
- Phase 4. 협업 (공동 편집, 버전 복원, 충돌 방지)
- Phase 5. 업무 관리 (담당자별 업무, 이전 회의 연결, 대시보드)
- Phase 6. 안정화·배포 (실제 테스트, 백업·복구, 자동 배포)
