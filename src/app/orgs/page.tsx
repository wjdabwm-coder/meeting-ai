'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 정적 배포라 로그인 세션 확인과 데이터 조회를 브라우저에서 한다.

type Membership = {
  organization_id: string;
  role: string;
  organizations: { name: string; created_at: string } | null;
};

type Member = { name: string; email: string; role: string };

export default function OrgsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [membersByOrg, setMembersByOrg] = useState<Map<string, Member[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [newOrgName, setNewOrgName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (uid: string) => {
    const supabase = createClient();
    const { data: membershipRows } = await supabase
      .from('memberships')
      .select('organization_id, role, organizations(name, created_at)')
      .eq('user_id', uid);
    const rows = (membershipRows ?? []) as unknown as Membership[];
    setMemberships(rows);

    // 내 조직들의 구성원 목록 (같은 조직 멤버끼리만 프로필이 보인다 — RLS)
    const orgIds = rows.map((m) => m.organization_id);
    const byOrg = new Map<string, Member[]>();
    if (orgIds.length > 0) {
      const { data: allMembers } = await supabase
        .from('memberships')
        .select('organization_id, role, profiles(display_name, email)')
        .in('organization_id', orgIds)
        .order('created_at', { ascending: true });
      for (const row of allMembers ?? []) {
        const profile = row.profiles as unknown as { display_name: string | null; email: string } | null;
        const list = byOrg.get(row.organization_id) ?? [];
        list.push({ name: profile?.display_name ?? '', email: profile?.email ?? '', role: row.role });
        byOrg.set(row.organization_id, list);
      }
    }
    setMembersByOrg(byOrg);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/login');
        return;
      }
      setUserId(user.id);
      await load(user.id);
      setLoading(false);
    })();
  }, [router, load]);

  async function createOrg(e: React.FormEvent) {
    e.preventDefault();
    const name = newOrgName.trim();
    if (!name || !userId) return;
    setError(null);
    setCreating(true);
    const supabase = createClient();

    // RLS SELECT 정책 적용 여부와 무관하게 동작하도록, 조직 ID를 클라이언트에서
    // 미리 만들고 INSERT만 한다(.select() 없음 = RETURNING 없음).
    // 기존 방식(.select('id'))은 생성 직후 멤버십이 없어 SELECT 정책에 막혔다.
    const orgId = crypto.randomUUID();
    const { error: orgError } = await supabase
      .from('organizations')
      .insert({ id: orgId, name, created_by: userId });
    if (orgError) {
      setError(orgError.message);
      setCreating(false);
      return;
    }

    const { error: memberError } = await supabase
      .from('memberships')
      .insert({ organization_id: orgId, user_id: userId, role: 'admin' });
    if (memberError) {
      setError(memberError.message);
      setCreating(false);
      return;
    }

    router.push(`/meetings?org=${orgId}`);
  }

  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  if (loading) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>;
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
              const members = membersByOrg.get(m.organization_id) ?? [];
              return (
                <li key={m.organization_id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span>{m.organizations?.name ?? '(이름 없음)'} <span className="text-xs text-gray-500">· 내 권한 {m.role} · 구성원 {members.length}명</span></span>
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
        <form onSubmit={createOrg} className="mt-3 flex gap-2">
          <input
            name="name"
            required
            value={newOrgName}
            onChange={(e) => setNewOrgName(e.target.value)}
            placeholder="예: OO교회 중등부"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
          />
          <button type="submit" disabled={creating} className="shrink-0 rounded-lg bg-gray-900 px-4 py-2 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
            {creating ? '만드는 중…' : '만들기'}
          </button>
        </form>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <p className="mt-2 text-xs text-gray-500">만든 사람이 관리자(admin)가 됩니다. 구성원 초대는 다음 단계에서 추가됩니다.</p>
      </section>
    </div>
  );
}
