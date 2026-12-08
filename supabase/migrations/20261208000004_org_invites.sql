-- 구성원 초대 링크 (A안): org_invites + 참여 함수
-- 토큰 원문은 DB에 저장하지 않고 SHA-256 해시만 저장한다.
-- 초대 생성·조회·폐기는 해당 조직 admin만. 참여는 security definer 함수로만 수행한다.

create table public.org_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  token_hash text not null unique,
  role public.org_role not null default 'member',
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null,
  max_uses int not null default 1,
  used_count int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.org_invites enable row level security;

-- 초대 조회/생성/폐기는 admin만
create policy org_invites_select_admin on public.org_invites
  for select using (public.is_org_admin(organization_id));
create policy org_invites_insert_admin on public.org_invites
  for insert with check (public.is_org_admin(organization_id) and created_by = auth.uid());
create policy org_invites_update_admin on public.org_invites
  for update using (public.is_org_admin(organization_id));

-- 멤버 역할 변경은 admin만 (제거 정책은 초기 마이그레이션에 이미 있음)
create policy memberships_update_admin on public.memberships
  for update using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

-- 초대 정보 조회 (로그인한 누구나 토큰으로 조회 가능, 해시는 노출하지 않음)
create or replace function public.get_org_invite_info(p_token text)
returns table (organization_id uuid, org_name text, role public.org_role, expires_at timestamptz, valid boolean)
language plpgsql
security definer set search_path = public
stable
as $$
declare
  v_hash text := encode(digest(p_token, 'sha256'), 'hex');
begin
  return query
  select i.organization_id, o.name, i.role, i.expires_at,
    (i.revoked_at is null and i.expires_at > now() and i.used_count < i.max_uses)
  from public.org_invites i
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = v_hash;
end;
$$;

-- 초대 수락: 유효한 토큰이면 멤버로 등록하고 사용 횟수를 올린다. 이미 멤버면 중복 등록하지 않는다.
create or replace function public.accept_org_invite(p_token text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_hash text := encode(digest(p_token, 'sha256'), 'hex');
  v_invite public.org_invites%rowtype;
  v_org_id uuid;
begin
  select * into v_invite
  from public.org_invites
  where token_hash = v_hash
  for update;

  if not found then
    raise exception '유효하지 않은 초대 링크입니다.';
  end if;
  if v_invite.revoked_at is not null then
    raise exception '폐기된 초대 링크입니다.';
  end if;
  if v_invite.expires_at <= now() then
    raise exception '만료된 초대 링크입니다.';
  end if;
  if v_invite.used_count >= v_invite.max_uses then
    raise exception '이미 사용된 초대 링크입니다.';
  end if;

  v_org_id := v_invite.organization_id;

  insert into public.memberships (organization_id, user_id, role)
  values (v_org_id, auth.uid(), v_invite.role)
  on conflict (organization_id, user_id) do nothing;

  update public.org_invites
  set used_count = used_count + 1
  where id = v_invite.id;

  return v_org_id;
end;
$$;

grant select, insert, update on public.org_invites to authenticated;
grant execute on function public.get_org_invite_info(text) to authenticated;
grant execute on function public.accept_org_invite(text) to authenticated;
