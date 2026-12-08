'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 정적 배포라 로그인 세션 확인과 데이터 조회를 브라우저에서 한다.

type OrgMembership = {
  organization_id: string;
  organizations: { name: string } | null;
};

type Meeting = {
  id: string;
  title: string;
  meeting_date: string;
  team: string | null;
};

function MeetingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const org = searchParams.get('org') ?? undefined;
  const q = searchParams.get('q') ?? undefined;

  const [orgList, setOrgList] = useState<OrgMembership[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);

  const selectedOrg = org && orgList.some((m) => m.organization_id === org)
    ? org
    : orgList[0]?.organization_id;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/login');
        return;
      }

      const { data: membershipRows } = await supabase
        .from('memberships')
        .select('organization_id, organizations(name)')
        .eq('user_id', user.id);
      const rows = (membershipRows ?? []) as unknown as OrgMembership[];
      setOrgList(rows);

      const currentOrg = org && rows.some((m) => m.organization_id === org)
        ? org
        : rows[0]?.organization_id;

      let result: Meeting[] = [];
      if (currentOrg) {
        let query = supabase
          .from('meetings')
          .select('id, title, meeting_date, team')
          .eq('organization_id', currentOrg)
          .is('deleted_at', null)
          .order('meeting_date', { ascending: false });

        if (q && q.trim()) {
          const kw = q.trim();
          // 제목 검색 + 원본 본문 검색 결과를 합친다
          const { data: originalHits } = await supabase
            .from('meeting_originals')
            .select('meeting_id, meetings!inner(organization_id)')
            .ilike('raw_text', `%${kw}%`)
            .eq('meetings.organization_id', currentOrg);
          const hitIds = (originalHits ?? []).map((h) => h.meeting_id as string);
          query = hitIds.length > 0
            ? query.or(`title.ilike.%${kw}%,id.in.(${hitIds.join(',')})`)
            : query.ilike('title', `%${kw}%`);
        }

        const { data } = await query.limit(100);
        result = data ?? [];
      }
      setMeetings(result);
      setLoading(false);
    })();
  }, [org, q, router]);

  function onSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const keyword = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    const params = new URLSearchParams();
    if (selectedOrg) params.set('org', selectedOrg);
    if (keyword) params.set('q', keyword);
    router.push(`/meetings?${params.toString()}`);
  }

  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  if (loading) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">회의록</h1>
        {selectedOrg && (
          <Link href={`/meetings/new?org=${selectedOrg}`} className="rounded-lg bg-gray-900 px-4 py-2 font-medium text-white dark:bg-white dark:text-gray-900">
            새 회의록
          </Link>
        )}
      </div>

      {orgList.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {orgList.map((m) => {
            const active = m.organization_id === selectedOrg;
            return (
              <Link
                key={m.organization_id}
                href={`/meetings?org=${m.organization_id}`}
                className={active
                  ? 'rounded-full bg-gray-900 px-3 py-1 text-sm text-white dark:bg-white dark:text-gray-900'
                  : 'rounded-full border border-gray-300 px-3 py-1 text-sm dark:border-gray-700'}
              >
                {m.organizations?.name ?? '조직'}
              </Link>
            );
          })}
        </div>
      )}

      <form onSubmit={onSearch} className="flex gap-2">
        <input
          key={q ?? ''}
          name="q"
          defaultValue={q ?? ''}
          placeholder="제목 또는 본문 키워드 검색"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
        />
        <button type="submit" className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 dark:border-gray-700">검색</button>
      </form>

      {!selectedOrg ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          먼저 <Link href="/orgs" className="text-blue-600 hover:underline">조직을 만들어</Link> 주세요.
        </p>
      ) : meetings.length > 0 ? (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          {meetings.map((mt) => (
            <li key={mt.id} className="px-4 py-3">
              <Link href={`/meetings/detail?id=${mt.id}`} className="font-medium hover:underline">{mt.title}</Link>
              <div className="text-xs text-gray-500">{mt.meeting_date}{mt.team ? ` · ${mt.team}` : ''}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-400">{q ? '검색 결과가 없습니다.' : '아직 회의록이 없습니다.'}</p>
      )}
    </div>
  );
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>}>
      <MeetingsInner />
    </Suspense>
  );
}
