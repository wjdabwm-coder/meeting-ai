-- 조직 생성 시 "new row violates row-level security policy" 수정
-- 앱이 조직 INSERT 후 .select('id')로 새 행을 돌려받는데(RETURNING),
-- 기존 SELECT 정책(orgs_select_member)은 "이미 멤버인 조직"만 허용한다.
-- 조직 생성 직후에는 아직 멤버십이 없어서 RETURNING이 RLS에 막혔다.
-- 생성자는 본인이 만든 조직을 조회할 수 있도록 정책을 추가한다.

create policy orgs_select_creator on public.organizations
  for select using (created_by = auth.uid());
