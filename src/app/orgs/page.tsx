import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

// 로그인 세션(쿠키)을 읽는 인증 전용 화면이라 요청마다 서버에서 렌더링된다.

async function createOrg(formData: FormData) {
  'use server';
  const name = String(formData.get('name') ?? '').trim();
  if (!name) return;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: org, error } = await supabase
    .from('organizations')
    .insert({ name, created_by: user.id })
    .select('id')
    .single();
  if (error || !org) throw new Error(error?.message ?? '조직 생성에 실패했습니다.');

  const { error: memberError } = await supabase
    .from('memberships')
    .insert({ organization_id: org.id, user_id: user.id, role: 'admin' });
  if (memberError) throw new Error(memberError.message);

  revalidatePath('/orgs');
  redirect(`/meetings?org=${org.id}`);
}

export default async function OrgsPage() {
  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(name, created_at)')
    .eq('user_id', user.id);

  // 내 조직들의 구성원 목록 (같은 조직 멤버끼리만 프로필이 보인다 — RLS)
  const orgIds = (memberships ?? []).map((m) => m.organization_id);
  const membersByOrg = new Map<string, { name: string; email: string; role: string }[]>();
  if (orgIds.length > 0) {
    const { data: allMembers } = await supabase
      .from('memberships')
      .select('organization_id, role, profiles(display_name, email)')
      .in('organization_id', orgIds)
      .order('created_at', { ascending: true });
    for (const row of allMembers ?? []) {
      const profile = row.profiles as unknown as { display_name: string | null; email: string } | null;
      const list = membersByOrg.get(row.organization_id) ?? [];
      list.push({ name: profile?.display_name ?? '', email: profile?.email ?? '', role: row.role });
      membersByOrg.set(row.organization_id, list);
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold">조직</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">교회·팀·단체 단위로 회의록을 분리해 관리합니다. 한 계정이 여러 조직에 속할 수 있습니다.</p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">내 조직</h2>
        {memberships && memberships.length > 0 ? (
          <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {memberships.map((m) => {
              const org = m.organizations as unknown as { name: string } | null;
              const members = membersByOrg.get(m.organization_id) ?? [];
              return (
                <li key={m.organization_id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span>{org?.name ?? '(이름 없음)'} <span className="text-xs text-gray-500">· 내 권한 {m.role} · 구성원 {members.length}명</span></span>
                    <Link href={`/meetings?org=${m.organization_id}`} className="text-sm text-blue-600 hover:underline">회의록 보기</Link>
                  </div>
                  {members.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-400">
                      {members.map((member, i) => (
                        <li key={`${member.email}-${i}`}>
                          {member.name || member.email}
                          {member.name && member.email ? ` (${member.email})` : ''}
                          <span className="text-xs text-gray-500"> · {member.role}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">아직 속한 조직이 없습니다.</p>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">새 조직 만들기</h2>
        <form action={createOrg} className="mt-3 flex gap-2">
          <input
            name="name"
            required
            placeholder="예: OO교회 중등부"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
          />
          <button type="submit" className="shrink-0 rounded-lg bg-gray-900 px-4 py-2 font-medium text-white dark:bg-white dark:text-gray-900">
            만들기
          </button>
        </form>
        <p className="mt-2 text-xs text-gray-500">만든 사람이 관리자(admin)가 됩니다. 구성원 초대는 다음 단계에서 추가됩니다.</p>
      </section>
    </div>
  );
}
