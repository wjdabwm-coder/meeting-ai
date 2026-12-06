import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

// 로그인 세션(쿠키)을 읽는 인증 전용 화면이라 요청마다 서버에서 렌더링된다.

export default async function Home() {
  if (!isSupabaseConfigured) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">AI 협업 회의록</h1>
        <p className="text-gray-600 dark:text-gray-400">
          Supabase 환경변수가 아직 설정되지 않았습니다. <code>.env.local</code>에
          <code> NEXT_PUBLIC_SUPABASE_URL</code>과 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>를 넣은 뒤 다시 실행하세요.
          자세한 순서는 README를 참고하세요.
        </p>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(name)')
    .eq('user_id', user.id);

  const orgIds = (memberships ?? []).map((m) => m.organization_id);
  let recentMeetings: { id: string; title: string; meeting_date: string; organization_id: string }[] = [];
  if (orgIds.length > 0) {
    const { data } = await supabase
      .from('meetings')
      .select('id, title, meeting_date, organization_id')
      .in('organization_id', orgIds)
      .order('meeting_date', { ascending: false })
      .limit(10);
    recentMeetings = data ?? [];
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold">대시보드</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{user.email} 님으로 로그인 중입니다.</p>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">내 조직</h2>
          <Link href="/orgs" className="text-sm text-blue-600 hover:underline">조직 관리</Link>
        </div>
        {memberships && memberships.length > 0 ? (
          <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {memberships.map((m) => {
              const org = m.organizations as unknown as { name: string } | null;
              return (
                <li key={m.organization_id} className="flex items-center justify-between px-4 py-3">
                  <span>{org?.name ?? '(이름 없음)'} <span className="text-xs text-gray-500">· {m.role}</span></span>
                  <Link href={`/meetings?org=${m.organization_id}`} className="text-sm text-blue-600 hover:underline">회의록 보기</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            아직 속한 조직이 없습니다. <Link href="/orgs" className="text-blue-600 hover:underline">조직을 만들어</Link> 시작하세요.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">최근 회의록</h2>
        {recentMeetings.length > 0 ? (
          <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {recentMeetings.map((mt) => (
              <li key={mt.id} className="px-4 py-3">
                <Link href={`/meetings/${mt.id}`} className="font-medium hover:underline">{mt.title}</Link>
                <span className="ml-2 text-xs text-gray-500">{mt.meeting_date}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">아직 회의록이 없습니다.</p>
        )}
      </section>
    </div>
  );
}
