'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 정적 배포라 로그인 세션 확인과 데이터 조회를 브라우저에서 한다.

type Membership = {
  organization_id: string;
  role: string;
  organizations: { name: string } | null;
};

type Meeting = {
  id: string;
  title: string;
  meeting_date: string;
  organization_id: string;
};

export default function Home() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [recentMeetings, setRecentMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/login');
        return;
      }
      // 초대 링크로 들어와 로그인한 경우, 저장해 둔 토큰으로 초대 페이지로 복귀한다.
      try {
        const pending = localStorage.getItem('pending_invite_token');
        if (pending) {
          localStorage.removeItem('pending_invite_token');
          router.replace(`/invite?token=${encodeURIComponent(pending)}`);
          return;
        }
      } catch {
        // 무시
      }
      setEmail(user.email ?? null);

      const { data: membershipRows } = await supabase
        .from('memberships')
        .select('organization_id, role, organizations(name)')
        .eq('user_id', user.id);
      const rows = (membershipRows ?? []) as unknown as Membership[];
      setMemberships(rows);

      const orgIds = rows.map((m) => m.organization_id);
      if (orgIds.length > 0) {
        const { data } = await supabase
          .from('meetings')
          .select('id, title, meeting_date, organization_id')
          .in('organization_id', orgIds)
          .order('meeting_date', { ascending: false })
          .limit(10);
        setRecentMeetings(data ?? []);
      }
      setLoading(false);
    })();
  }, [router]);

  if (!isSupabaseConfigured) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">회의록</h1>
        <p className="text-gray-600 dark:text-gray-400">
          Supabase 환경변수가 아직 설정되지 않았습니다. <code>.env.local</code>에
          <code> NEXT_PUBLIC_SUPABASE_URL</code>과 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>를 넣은 뒤 다시 실행하세요.
          자세한 순서는 README를 참고하세요.
        </p>
      </div>
    );
  }

  if (loading) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>;
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold">대시보드</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{email} 님으로 로그인 중입니다.</p>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">내 조직</h2>
          <Link href="/orgs" className="text-sm text-blue-600 hover:underline">조직 관리</Link>
        </div>
        {memberships && memberships.length > 0 ? (
          <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {memberships.map((m) => (
              <li key={m.organization_id} className="flex items-center justify-between px-4 py-3">
                <span>{m.organizations?.name ?? '(이름 없음)'} <span className="text-xs text-gray-500">· {m.role}</span></span>
                <Link href={`/meetings?org=${m.organization_id}`} className="text-sm text-blue-600 hover:underline">회의록 보기</Link>
              </li>
            ))}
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
                <Link href={`/meetings/detail?id=${mt.id}`} className="font-medium hover:underline">{mt.title}</Link>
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
