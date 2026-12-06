'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 정적 배포라 로그인 세션 확인과 저장을 브라우저에서 한다.

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function NewMeetingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const org = searchParams.get('org') ?? undefined;

  const [userId, setUserId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [team, setTeam] = useState('');
  const [attendees, setAttendees] = useState('');
  const [rawText, setRawText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/login');
        return;
      }
      if (!org) {
        router.replace('/orgs');
        return;
      }
      setUserId(user.id);
    })();
  }, [org, router]);

  async function createMeeting(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedRawText = rawText.trim();
    if (!org || !trimmedTitle || !meetingDate || !trimmedRawText || !userId) {
      setError('제목, 날짜, 원본 내용은 필수입니다.');
      return;
    }
    setError(null);
    setSaving(true);
    const supabase = createClient();

    const { data: meeting, error: meetingError } = await supabase
      .from('meetings')
      .insert({
        organization_id: org,
        title: trimmedTitle,
        meeting_date: meetingDate,
        team: team.trim() || null,
        attendees: attendees.trim() || null,
        created_by: userId,
      })
      .select('id')
      .single();
    if (meetingError || !meeting) {
      setError(meetingError?.message ?? '회의록 저장에 실패했습니다.');
      setSaving(false);
      return;
    }

    // 원본은 한 번만 저장되고 이후 수정할 수 없다 (DB 트리거 + RLS로 차단)
    const sha256 = await sha256Hex(trimmedRawText);
    const { error: originalError } = await supabase
      .from('meeting_originals')
      .insert({ meeting_id: meeting.id, raw_text: trimmedRawText, sha256, created_by: userId });
    if (originalError) {
      setError(originalError.message);
      setSaving(false);
      return;
    }

    router.push(`/meetings/detail?id=${meeting.id}`);
  }

  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">새 회의록</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        정리되지 않은 글을 그대로 입력해도 됩니다. 입력한 원본은 그대로 보존되며 수정할 수 없습니다.
      </p>
      <form onSubmit={createMeeting} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium">회의 제목 *</label>
          <input name="title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 12월 중등부 회의" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">회의 날짜 *</label>
            <input name="meeting_date" type="date" required value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">팀</label>
            <input name="team" value={team} onChange={(e) => setTeam(e.target.value)} placeholder="예: 중등부" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">참석자</label>
          <input name="attendees" value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="예: 김 선생님, 이 선생님" className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">회의 원본 내용 *</label>
          <textarea
            name="raw_text"
            required
            rows={12}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="예: 겨울 수련회는 조이코리아 캠프로 진행하기로 했다. 학생은 약 100명, 교사는 30명 예상. 차량 문제는 김 선생님이 확인하기로 했고, 다음 주까지 참가 인원을 확정해야 한다. 회비는 아직 결정하지 못했다."
            className="w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900"
          />
          <p className="mt-1 text-xs text-gray-500">저장 후 원본은 수정할 수 없습니다. 정리는 정리본에서 합니다.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className="rounded-lg bg-gray-900 px-5 py-2.5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
          {saving ? '저장 중…' : '원본 저장'}
        </button>
      </form>
    </div>
  );
}

export default function NewMeetingPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>}>
      <NewMeetingInner />
    </Suspense>
  );
}
