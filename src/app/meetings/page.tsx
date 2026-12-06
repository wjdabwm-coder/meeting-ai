import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

// 로그인 세션(쿠키)을 읽는 인증 전용 화면이라 요청마다 서버에서 렌더링된다.

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string; q?: string }>;
}) {
  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  const { org, q } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, organizations(name)')
    .eq('user_id', user.id);

  const orgList = memberships ?? [];
  const selectedOrg = org && orgList.some((m) => m.organization_id === org)
    ? org
    : orgList[0]?.organization_id;

  let meetings: { id: string; title: string; meeting_date: string; team: string | null }[] = [];
  if (selectedOrg) {
    let query = supabase
      .from('meetings')
      .select('id, title, meeting_date, team')
      .eq('organization_id', selectedOrg)
      .order('meeting_date', { ascending: false });

    if (q && q.trim()) {
      const keyword = q.trim();
      // 제목 검색 + 원본 본문 검색 결과를 합친다
      const { data: originalHits } = await supabase
        .from('meeting_originals')
        .select('meeting_id, meetings!inner(organization_id)')
        .ilike('raw_text', `%${keyword}%`)
        .eq('meetings.organization_id', selectedOrg);
      const hitIds = (originalHits ?? []).map((h) => h.meeting_id as string);
      query = hitIds.length > 0
        ? query.or(`title.ilike.%${keyword}%,id.in.(${hitIds.join(',')})`)
        : query.ilike('title', `%${keyword}%`);
    }

    const { data } = await query.limit(100);
    meetings = data ?? [];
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
            const o = m.organizations as unknown as { name: string } | null;
            const active = m.organization_id === selectedOrg;
            return (
              <Link
                key={m.organization_id}
                href={`/meetings?org=${m.organization_id}`}
                className={active
                  ? 'rounded-full bg-gray-900 px-3 py-1 text-sm text-white dark:bg-white dark:text-gray-900'
                  : 'rounded-full border border-gray-300 px-3 py-1 text-sm dark:border-gray-700'}
              >
                {o?.name ?? '조직'}
              </Link>
            );
          })}
        </div>
      )}

      <form method="get" className="flex gap-2">
        {selectedOrg && <input type="hidden" name="org" value={selectedOrg} />}
        <input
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
              <Link href={`/meetings/${mt.id}`} className="font-medium hover:underline">{mt.title}</Link>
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
