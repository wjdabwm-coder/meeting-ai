-- 조직 생성 실패("permission denied for table organizations") 수정
-- 초기 마이그레이션은 RLS 정책만 만들고 테이블 권한(GRANT)을 주지 않았다.
-- SQL Editor로 만든 테이블은 authenticated 역할에 권한이 자동 부여되지 않으므로
-- 로그인한 사용자가 INSERT/SELECT를 할 수 없었다.
-- 앞으로 만드는 테이블에도 자동 적용되도록 기본 권한도 함께 설정한다.

grant usage on schema public to authenticated, anon;

grant select, insert, update, delete
  on all tables in schema public
  to authenticated;

grant select
  on all tables in schema public
  to anon;

grant usage, select
  on all sequences in schema public
  to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

alter default privileges in schema public
  grant select on tables to anon;

alter default privileges in schema public
  grant usage, select on sequences to authenticated;
