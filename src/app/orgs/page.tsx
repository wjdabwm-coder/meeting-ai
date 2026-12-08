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

type Member = { user_id: string; name: string; email: string; role: string };

type Invite = {
  id: string;
  organization_id: string;
  role: string;
  expires_at: string;
  max_uses: number;
  used_count: number;
  revoked_at: string | null;
  created_at: string;
};

// 초대 토큰: 32바이트 무작위 값을 URL-safe 문자열로 만든다. DB에는 해시만 저장한다.
function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function inviteExpiryIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export default function OrgsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [membersByOrg, setMembersByOrg] = useState<Map<string, Member[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [newOrgName, setNewOrgName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitesByOrg, setInvitesByOrg] = useState<Map<string, Invite[]>>(new Map());
  const [inviteRole, setInviteRole] = useState<Record<string, string>>({});
  const [inviteDays, setInviteDays] = useState<Record<string, string>>({});
  const [createdLink, setCreatedLink] = useState<Record<string, string>>({});
  const [copiedOrg, setCopiedOrg] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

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
        .select('organization_id, user_id, role, profiles(display_name, email)')
        .in('organization_id', orgIds)
        .order('created_at', { ascending: true });
      for (const row of allMembers ?? []) {
        const profile = row.profiles as unknown as { display_name: string | null; email: string } | null;
        const list = byOrg.get(row.organization_id) ?? [];
        list.push({ user_id: row.user_id, name: profile?.display_name ?? '', email: profile?.email ?? '', role: row.role });
        byOrg.set(row.organization_id, list);
      }
    }
    setMembersByOrg(byOrg);

    // 활성 초대 목록 (admin만 볼 수 있다 — RLS)
    if (orgIds.length > 0) {
      const { data: inviteRows } = await supabase
        .from('org_invites')
        .select('id, organization_id, role, expires_at, max_uses, used_count, revoked_at, created_at')
        .in('organization_id', orgIds)
        .is('revoked_at', null)
        .order('created_at', { ascending: false });
      const byInviteOrg = new Map<string, Invite[]>();
      for (const row of inviteRows ?? []) {
        const list = byInviteOrg.get(row.organization_id) ?? [];
        list.push(row as Invite);
        byInviteOrg.set(row.organization_id, list);
      }
      setInvitesByOrg(byInviteOrg);
    }
  }, []);

  const loadInvites = useCallback(async (orgIds: string[]) => {
    if (orgIds.length === 0) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('org_invites')
      .select('id, organization_id, role, expires_at, max_uses, used_count, revoked_at, created_at')
      .in('organization_id', orgIds)
      .is('revoked_at', null)
      .order('created_at', { ascending: false });
    const byInviteOrg = new Map<string, Invite[]>();
    for (const row of data ?? []) {
      const list = byInviteOrg.get(row.organization_id) ?? [];
      list.push(row as Invite);
      byInviteOrg.set(row.organization_id, list);
    }
    setInvitesByOrg(byInviteOrg);
  }, []);

  // 초대 링크 만들기 (admin만). 토큰 원문은 화면에 한 번만 보여주고 DB에는 해시만 저장한다.
  async function createInvite(orgId: string) {
    if (!userId) return;
    setError(null);
    setInviteBusy(true);
    const supabase = createClient();
    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const days = Number(inviteDays[orgId] ?? '7');
    const expiresAt = inviteExpiryIso(days);
    const { error: insertError } = await supabase.from('org_invites').insert({
      organization_id: orgId,
      token_hash: tokenHash,
      role: inviteRole[orgId] ?? 'member',
      created_by: userId,
      expires_at: expiresAt,
      max_uses: 1,
    });
    setInviteBusy(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setCreatedLink((prev) => ({ ...prev, [orgId]: `${window.location.origin}/meeting-ai/invite?token=${token}` }));
    await loadInvites([orgId]);
  }

  async function revokeInvite(inviteId: string, orgId: string) {
    const supabase = createClient();
    const { error: revokeError } = await supabase
      .from('org_invites')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', inviteId);
    if (revokeError) {
      setError(revokeError.message);
      return;
    }
    await loadInvites([orgId]);
  }

  async function copyLink(orgId: string) {
    const link = createdLink[orgId];
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedOrg(orgId);
      setTimeout(() => setCopiedOrg((cur) => (cur === orgId ? null : cur)), 2000);
    } catch {
      setError('복사에 실패했습니다. 링크를 직접 선택해 복사해 주세요.');
    }
  }

  async function changeMemberRole(orgId: string, memberId: string, role: string) {
    const supabase = createClient();
    const { error: roleError } = await supabase
      .from('memberships')
      .update({ role })
      .eq('organization_id', orgId)
      .eq('user_id', memberId);
    if (roleError) {
      setError(roleError.message);
      return;
    }
    if (userId) await load(userId);
  }

  async function removeMember(orgId: string, memberId: string, memberEmail: string) {
    if (memberId === userId) return;
    if (!window.confirm(`${memberEmail} 님을 조직에서 제거할까요?`)) return;
    const supabase = createClient();
    const { error: removeError } = await supabase
      .from('memberships')
      .delete()
      .eq('organization_id', orgId)
      .eq('user_id', memberId);
    if (removeError) {
      setError(removeError.message);
      return;
    }
    if (userId) await load(userId);
  }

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
                        <li key={`${member.email}-${i}`} className="flex flex-wrap items-center gap-2">
                          <span>
                            {member.name || member.email}
                            {member.name && member.email ? ` (${member.email})` : ''}
                          </span>
                          {m.role === 'admin' && member.user_id !== userId ? (
                            <>
                              <select
                                value={member.role}
                                onChange={(e) => changeMemberRole(m.organization_id, member.user_id, e.target.value)}
                                className="rounded border border-gray-300 px-1 py-0.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                                aria-label={`${member.email} 역할 변경`}
                              >
                                <option value="admin">관리자</option>
                                <option value="member">구성원</option>
                                <option value="viewer">보기 전용</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => removeMember(m.organization_id, member.user_id, member.email)}
                                className="text-xs text-red-600 hover:underline dark:text-red-400"
                              >
                                제거
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-gray-500"> · {member.role}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.role === 'admin' && (
                    <div className="mt-4 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                      <h3 className="text-sm font-semibold">초대 링크 만들기</h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          value={inviteRole[m.organization_id] ?? 'member'}
                          onChange={(e) => setInviteRole((prev) => ({ ...prev, [m.organization_id]: e.target.value }))}
                          className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900"
                          aria-label="초대 역할"
                        >
                          <option value="member">구성원</option>
                          <option value="viewer">보기 전용</option>
                        </select>
                        <select
                          value={inviteDays[m.organization_id] ?? '7'}
                          onChange={(e) => setInviteDays((prev) => ({ ...prev, [m.organization_id]: e.target.value }))}
                          className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900"
                          aria-label="만료 기한"
                        >
                          <option value="1">1일</option>
                          <option value="7">7일</option>
                          <option value="30">30일</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => createInvite(m.organization_id)}
                          disabled={inviteBusy}
                          className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900"
                        >
                          {inviteBusy ? '만드는 중…' : '초대 링크 만들기'}
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-gray-500">링크는 1회용입니다. 받은 사람이 Google 로그인 후 링크를 열면 참여합니다.</p>
                      {createdLink[m.organization_id] && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input
                            readOnly
                            value={createdLink[m.organization_id]}
                            onFocus={(e) => e.target.select()}
                            className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                          />
                          <button
                            type="button"
                            onClick={() => copyLink(m.organization_id)}
                            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs dark:border-gray-700"
                          >
                            {copiedOrg === m.organization_id ? '복사됨' : '복사'}
                          </button>
                        </div>
                      )}
                      {(invitesByOrg.get(m.organization_id) ?? []).length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-gray-600 dark:text-gray-400">
                          {(invitesByOrg.get(m.organization_id) ?? []).map((inv) => (
                            <li key={inv.id} className="flex flex-wrap items-center gap-2">
                              <span>
                                {inv.role === 'viewer' ? '보기 전용' : '구성원'} · 만료 {new Date(inv.expires_at).toLocaleDateString('ko-KR')} · 사용 {inv.used_count}/{inv.max_uses}
                              </span>
                              <button
                                type="button"
                                onClick={() => revokeInvite(inv.id, m.organization_id)}
                                className="text-xs text-red-600 hover:underline dark:text-red-400"
                              >
                                폐기
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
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
