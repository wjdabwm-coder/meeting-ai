import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

// 로그인 세션(쿠키)을 읽는 인증 전용 화면이라 요청마다 서버에서 렌더링된다.

async function createMeeting(formData: FormData) {
  'use server';
  const organizationId = String(formData.get('organization_id') ?? '');
  const title = String(formData.get('title') ?? '').trim();
  const meetingDate = String(formData.get('meeting_date') ?? '');
  const team = String(formData.get('team') ?? '').trim() || null;
  const attendees = String(formData.get('attendees') ?? '').trim() || null;
  const rawText = String(formData.get('raw_text') ?? '').trim();
  if (!organizationId || !title || !meetingDate || !rawText) {
    throw new Error('제목, 날짜, 원본 내용은 필수입니다.');
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: meeting, error } = await supabase
    .from('meetings')
    .insert({
      organization_id: organizationId,
      title,
      meeting_date: meetingDate,
      team,
      attendees,
      created_by: user.id,
    })
    .select('id')
    .single();
  if (error || !meeting) throw new Error(error?.message ?? '회의록 저장에 실패했습니다.');

  // 원본은 한 번만 저장되고 이후 수정할 수 없다 (DB 트리거 + RLS로 차단)
  const sha256 = createHash('sha256').update(rawText, 'utf8').digest('hex');
  const { error: originalError } = await supabase
    .from('meeting_originals')
    .insert({ meeting_id: meeting.id, raw_text: rawText, sha256, created_by: user.id });
  if (originalError) throw new Error(originalError.message);

  redirect(`/meetings/${meeting.id}`);
}

export default async function NewMeetingPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string }>;
}) {
  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  const { org } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (!org) redirect('/orgs');

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">새 회의록</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        정리되지 않은 글을 그대로 입력해도 됩니다. 입력한 원본은 그대로 보존되며 수정할 수 없습니다.
      </p>
      <form action={createMeeting} className="space-y-4">
        <input type="hidden" name="organization_id" value={org} />
        <div>
          <label className="mb-1 block text-sm font-medium">회의 제목 *</label>
          <input name="title" required placeholder="예: 12월 중등부 회의" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">회의 날짜 *</label>
            <input name="meeting_date" type="date" required defaultValue={today} className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">팀</label>
            <input name="team" placeholder="예: 중등부" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">참석자</label>
          <input name="attendees" placeholder="예: 김 선생님, 이 선생님" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">회의 원본 내용 *</label>
          <textarea
            name="raw_text"
            required
            rows={12}
            placeholder="예: 겨울 수련회는 조이코리아 캠프로 진행하기로 했다. 학생은 약 100명, 교사는 30명 예상. 차량 문제는 김 선생님이 확인하기로 했고, 다음 주까지 참가 인원을 확정해야 한다. 회비는 아직 결정하지 못했다."
            className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
          />
          <p className="mt-1 text-xs text-gray-500">저장 후 원본은 수정할 수 없습니다. 정리는 정리본에서 합니다.</p>
        </div>
        <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2.5 font-medium text-white dark:bg-white dark:text-gray-900">
          원본 저장
        </button>
      </form>
    </div>
  );
}
