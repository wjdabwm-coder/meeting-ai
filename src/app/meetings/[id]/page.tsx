import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';


export default async function MeetingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: meeting } = await supabase
    .from('meetings')
    .select('id, title, meeting_date, team, attendees, organization_id, created_at')
    .eq('id', id)
    .single();
  if (!meeting) notFound();

  const { data: original } = await supabase
    .from('meeting_originals')
    .select('raw_text, sha256, created_at')
    .eq('meeting_id', id)
    .single();

  const { data: versions } = await supabase
    .from('meeting_versions')
    .select('version_no, content, is_ai_generated, is_approved, created_at')
    .eq('meeting_id', id)
    .order('version_no', { ascending: false });

  const latest = versions?.[0];

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/meetings?org=${meeting.organization_id}`} className="text-sm text-blue-600 hover:underline">← 회의록 목록</Link>
        <h1 className="mt-2 text-2xl font-bold">{meeting.title}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {meeting.meeting_date}{meeting.team ? ` · ${meeting.team}` : ''}{meeting.attendees ? ` · 참석: ${meeting.attendees}` : ''}
        </p>
      </div>

      <section>
        <h2 className="text-lg font-semibold">회의 원본 <span className="text-xs font-normal text-gray-500">(수정 불가 · 보존본)</span></h2>
        {original ? (
          <>
            <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm leading-6 dark:border-gray-800 dark:bg-gray-900">{original.raw_text}</pre>
            <p className="mt-2 break-all text-xs text-gray-500">SHA-256: {original.sha256}</p>
          </>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">원본이 없습니다.</p>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">정리본</h2>
        {latest ? (
          <>
            <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-gray-200 p-4 text-sm leading-6 dark:border-gray-800">{latest.content}</pre>
            <p className="mt-2 text-xs text-gray-500">
              버전 {latest.version_no} · {latest.is_ai_generated ? 'AI 생성' : '수동 작성'} · {latest.is_approved ? '승인됨' : '미승인'}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            아직 정리본이 없습니다. 정리본 작성과 AI 자동 정리는 Phase 3에서 추가됩니다.
          </p>
        )}
      </section>
    </div>
  );
}
