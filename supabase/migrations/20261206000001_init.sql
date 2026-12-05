-- AI 협업형 회의록 및 업무 관리 시스템 — 초기 스키마
-- 핵심 원칙: 원본(meeting_originals)은 불변. UPDATE/DELETE를 DB 레벨에서 차단한다.

create extension if not exists pgcrypto;

-- ========== 프로필 ==========
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- 신규 가입 시 프로필 자동 생성
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ========== 조직 / 멤버십 ==========
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create type public.org_role as enum ('admin', 'member', 'viewer');

create table public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.org_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

-- ========== 회의 / 원본 / 정리본 ==========
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  meeting_date date not null,
  team text,
  attendees text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 원본: 회의당 1개, 불변
create table public.meeting_originals (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references public.meetings(id) on delete cascade,
  raw_text text not null,
  sha256 text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.block_original_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception '회의 원본은 수정하거나 삭제할 수 없습니다.';
end;
$$;

create trigger meeting_originals_no_update
  before update on public.meeting_originals
  for each row execute function public.block_original_mutation();

create trigger meeting_originals_no_delete
  before delete on public.meeting_originals
  for each row execute function public.block_original_mutation();

-- 정리본 버전 (AI 초안 + 사람 수정 이력)
create table public.meeting_versions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  version_no int not null,
  content text not null,
  is_ai_generated boolean not null default false,
  is_approved boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (meeting_id, version_no)
);

-- ========== 결정 / 업무 (Phase 5 대비 스키마 선행) ==========
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create type public.task_status as enum ('waiting', 'in_progress', 'done', 'on_hold', 'cancelled');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  assignee_id uuid references public.profiles(id),
  assignee_label text,
  due_date date,
  status public.task_status not null default 'waiting',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.task_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  from_status public.task_status,
  to_status public.task_status not null,
  changed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ========== 인덱스 / 검색 ==========
create index meetings_org_date_idx on public.meetings (organization_id, meeting_date desc);
create index tasks_org_status_idx on public.tasks (organization_id, status);
create index tasks_assignee_idx on public.tasks (assignee_id);
create index meeting_originals_fts_idx on public.meeting_originals using gin (to_tsvector('simple', raw_text));

-- ========== RLS 헬퍼 ==========
create or replace function public.is_org_member(org uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid()
  );
$$;

create or replace function public.is_org_admin(org uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.can_edit_org(org uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid() and role in ('admin', 'member')
  );
$$;

-- ========== RLS 정책 ==========
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_originals enable row level security;
alter table public.meeting_versions enable row level security;
alter table public.decisions enable row level security;
alter table public.tasks enable row level security;
alter table public.task_history enable row level security;

-- 프로필: 본인 조회/수정, 같은 조직 멤버 조회
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());
create policy profiles_select_org_peers on public.profiles
  for select using (
    exists (
      select 1 from public.memberships m1
      join public.memberships m2 on m1.organization_id = m2.organization_id
      where m1.user_id = auth.uid() and m2.user_id = profiles.id
    )
  );
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid());

-- 조직: 멤버만 조회, 로그인 사용자는 생성 가능(생성자가 admin 멤버십을 함께 만듦)
create policy orgs_select_member on public.organizations
  for select using (public.is_org_member(id));
create policy orgs_insert_authenticated on public.organizations
  for insert with check (created_by = auth.uid());
create policy orgs_update_admin on public.organizations
  for update using (public.is_org_admin(id));

-- 멤버십: 같은 조직 멤버 조회, 본인 최초 가입(조직 생성 시) 또는 admin이 추가
create policy memberships_select_member on public.memberships
  for select using (public.is_org_member(organization_id));
create policy memberships_insert_self_or_admin on public.memberships
  for insert with check (user_id = auth.uid() or public.is_org_admin(organization_id));
create policy memberships_delete_admin_or_self on public.memberships
  for delete using (user_id = auth.uid() or public.is_org_admin(organization_id));

-- 회의: 멤버 조회, 편집 권한자 작성/수정
create policy meetings_select_member on public.meetings
  for select using (public.is_org_member(organization_id));
create policy meetings_insert_editor on public.meetings
  for insert with check (public.can_edit_org(organization_id) and created_by = auth.uid());
create policy meetings_update_editor on public.meetings
  for update using (public.can_edit_org(organization_id));

-- 원본: 멤버 조회, 편집 권한자 삽입만. UPDATE/DELETE 정책 없음 + 트리거로 이중 차단.
create policy originals_select_member on public.meeting_originals
  for select using (
    exists (select 1 from public.meetings m where m.id = meeting_id and public.is_org_member(m.organization_id))
  );
create policy originals_insert_editor on public.meeting_originals
  for insert with check (
    created_by = auth.uid()
    and exists (select 1 from public.meetings m where m.id = meeting_id and public.can_edit_org(m.organization_id))
  );

-- 정리본: 멤버 조회, 편집 권한자 삽입
create policy versions_select_member on public.meeting_versions
  for select using (
    exists (select 1 from public.meetings m where m.id = meeting_id and public.is_org_member(m.organization_id))
  );
create policy versions_insert_editor on public.meeting_versions
  for insert with check (
    created_by = auth.uid()
    and exists (select 1 from public.meetings m where m.id = meeting_id and public.can_edit_org(m.organization_id))
  );

-- 결정/업무: 멤버 조회, 편집 권한자 작성·수정
create policy decisions_select_member on public.decisions
  for select using (
    exists (select 1 from public.meetings m where m.id = meeting_id and public.is_org_member(m.organization_id))
  );
create policy decisions_insert_editor on public.decisions
  for insert with check (
    exists (select 1 from public.meetings m where m.id = meeting_id and public.can_edit_org(m.organization_id))
  );

create policy tasks_select_member on public.tasks
  for select using (public.is_org_member(organization_id));
create policy tasks_insert_editor on public.tasks
  for insert with check (public.can_edit_org(organization_id));
create policy tasks_update_editor on public.tasks
  for update using (public.can_edit_org(organization_id));

create policy task_history_select_member on public.task_history
  for select using (
    exists (select 1 from public.tasks t where t.id = task_id and public.is_org_member(t.organization_id))
  );
create policy task_history_insert_editor on public.task_history
  for insert with check (
    exists (select 1 from public.tasks t where t.id = task_id and public.can_edit_org(t.organization_id))
  );
