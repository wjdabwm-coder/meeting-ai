# Supabase 연결 및 검증 체크리스트

Phase 2 MVP를 실제 서비스에 연결하는 순서와, 연결 후 반드시 확인할 검증 항목입니다.
연결 전에는 로컬 코드와 빌드만 검증된 상태이며, 실제 로그인·저장 동작은 이 체크리스트를 통과해야 확인됩니다.

## 1. 연결 순서 (최초 1회, 계정 소유자 작업)

1. https://supabase.com 에서 무료 프로젝트를 만듭니다. (프로젝트 이름 예: `meeting-ai`, 리전은 가까운 곳)
2. SQL Editor에서 `supabase/migrations/20261206000001_init.sql` 전체를 실행합니다.
   - 테이블 9개, 원본 불변 트리거, RLS 정책이 만들어집니다.
3. Authentication → Providers → Google을 켭니다.
   - Google Cloud Console에서 OAuth 클라이언트를 만들고, Supabase가 안내하는 콜백 URL(`https://<프로젝트>.supabase.co/auth/v1/callback`)을 승인된 리디렉션 URI에 넣습니다.
   - 로그인 스코프는 `openid`, `email`, `profile`만 사용합니다. Drive 전체 접근 스코프는 사용하지 않습니다.
4. Authentication → URL Configuration에서 Site URL과 Redirect URL에 앱 주소를 넣습니다. (로컬: `http://localhost:3000/**`)
5. Project Settings → API에서 URL과 anon 키를 복사해 `.env.local`에 넣습니다. (`.env.example` 참고)
6. `npm run dev` 후 http://localhost:3000 에서 Google 로그인을 테스트합니다.

## 2. 연결 후 검증 (Phase 2 완료 기준)

### 기본 동작
- [ ] Google 로그인 후 대시보드에 내 이메일이 표시된다.
- [ ] 조직을 만들면 만든 사람이 admin이 되고, 조직 목록에 구성원 1명으로 표시된다.
- [ ] 회의록을 만들면 원본이 저장되고 상세 화면에 SHA-256 해시가 표시된다.
- [ ] 정리본을 작성하면 버전 1이 생기고, 다시 저장하면 버전 2가 쌓이며 이전 버전이 그대로 보인다.
- [ ] 키워드 검색으로 제목·원본 본문이 검색된다.
- [ ] 모바일 화면에서 입력·조회가 된다.

### 원본 불변 테스트 (핵심 원칙)
SQL Editor에서 아래를 실행해 **둘 다 오류로 거부되어야** 합니다.

```sql
-- 테스트용 회의 원본 1건을 고른 뒤 실행
update public.meeting_originals set raw_text = '수정 시도' where id = '<원본 id>';
delete from public.meeting_originals where id = '<원본 id>';
-- 기대 결과: "회의 원본은 수정하거나 삭제할 수 없습니다." 오류
```

### 권한(RLS) 테스트
- [ ] 다른 Google 계정으로 로그인하면 남의 조직과 회의록이 보이지 않는다.
- [ ] viewer 역할 계정은 회의록을 만들 수 없다. (SQL Editor에서 memberships.role을 'viewer'로 바꿔 확인)
- [ ] 조직 멤버가 아닌 계정은 회의록 상세 URL을 직접 열어도 볼 수 없다.

## 3. 남은 결정 사항 (구현 전 확인 필요)

- **구성원 초대 방식**: 현재 RLS는 같은 조직 멤버끼리만 프로필을 볼 수 있어, 아직 가입하지 않은 사람을 이메일로 찾아 추가할 수 없습니다. 초대 토큰(링크) 테이블을 추가하는 스키마·보안 정책 변경이 필요하므로, 방식 확정 후 마이그레이션을 추가합니다.
- **정리본 승인**: 승인 상태 변경은 `meeting_versions`에 UPDATE 정책이 없어 현재는 새 버전 저장만 가능합니다. 승인 흐름(누가 승인할 수 있는지)은 Phase 3 AI 정리와 함께 설계합니다.

## 4. 비용

- MVP 단계: Supabase Free + 로컬 실행으로 $0.
- 주의: Supabase Free는 7일 비활성 시 일시정지되고 자동 백업이 없습니다. 실운영 시 Pro(약 $25/월) 또는 keep-alive + 백업 자동화가 필요합니다. (Phase 1 보고서 8장)
