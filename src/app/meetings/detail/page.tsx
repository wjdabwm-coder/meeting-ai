'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 정적 배포라 동적 경로(/meetings/[id]) 대신 ?id= 쿼리로 회의록을 찾는다.
// 로그인 세션 확인과 데이터 조회를 브라우저에서 한다.

// 수동 정리본 템플릿 (기획서 3-C 형식). 결정되지 않은 사항은 미결/미정으로 남긴다.
const VERSION_TEMPLATE = `1. 회의 개요

2. 주요 논의 사항

3. 결정 사항

4. 미결 사항

5. 실행해야 할 업무
- 업무:
  담당자: 미정
  마감일: 미정

6. 다음 회의에서 확인할 사항
`;

type Meeting = {
  id: string;
  title: string;
  meeting_date: string;
  team: string | null;
  attendees: string | null;
  organization_id: string;
  created_at: string;
  deleted_at: string | null;
};

type Original = {
  raw_text: string;
  sha256: string;
  created_at: string;
};

type Version = {
  version_no: number;
  content: string;
  is_ai_generated: boolean;
  is_approved: boolean;
  created_at: string;
};

function MeetingDetailInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id') ?? '';

  const [userId, setUserId] = useState<string | null>(null);
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [original, setOriginal] = useState<Original | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [content, setContent] = useState(VERSION_TEMPLATE);
  const [loading, setLoading] = useState(true);
  const [notFoundMeeting, setNotFoundMeeting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTeam, setEditTeam] = useState('');
  const [editAttendees, setEditAttendees] = useState('');
  const [deleting, setDeleting] = useState(false);
  const formRef = useRef<HTMLTextAreaElement | null>(null);

  const loadVersions = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('meeting_versions')
      .select('version_no, content, is_ai_generated, is_approved, created_at')
      .eq('meeting_id', id)
      .order('version_no', { ascending: false });
    const rows = data ?? [];
    setVersions(rows);
    setContent(rows[0]?.content ?? VERSION_TEMPLATE);
  }, [id]);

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
      if (!id) {
        setNotFoundMeeting(true);
        setLoading(false);
        return;
      }

      const { data: meetingRow } = await supabase
        .from('meetings')
        .select('id, title, meeting_date, team, attendees, organization_id, created_at, deleted_at')
        .eq('id', id)
        .is('deleted_at', null)
        .single();
      if (!meetingRow) {
        setNotFoundMeeting(true);
        setLoading(false);
        return;
      }
      setMeeting(meetingRow);

      const { data: originalRow } = await supabase
        .from('meeting_originals')
        .select('raw_text, sha256, created_at')
        .eq('meeting_id', id)
        .single();
      setOriginal(originalRow ?? null);

      await loadVersions();
      setLoading(false);
    })();
  }, [id, router, loadVersions]);

  function startEdit() {
    if (!meeting) return;
    setEditTitle(meeting.title);
    setEditDate(meeting.meeting_date);
    setEditTeam(meeting.team ?? '');
    setEditAttendees(meeting.attendees ?? '');
    setEditing(true);
  }

  // 회의 정보(제목·날짜·팀·참석자)만 수정한다. 원본 텍스트는 수정할 수 없다.
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    const title = editTitle.trim();
    if (!id || !title || !editDate || !userId) {
      setError('제목과 날짜가 필요합니다.');
      return;
    }
    setError(null);
    setSaving(true);
    const supabase = createClient();
    const { data, error: updateError } = await supabase
      .from('meetings')
      .update({
        title,
        meeting_date: editDate,
        team: editTeam.trim() || null,
        attendees: editAttendees.trim() || null,
      })
      .eq('id', id)
      .select('id, title, meeting_date, team, attendees, organization_id, created_at, deleted_at')
      .single();
    setSaving(false);
    if (updateError || !data) {
      setError(updateError?.message ?? '수정에 실패했습니다.');
      return;
    }
    setMeeting(data);
    setEditing(false);
  }

  // 삭제는 목록에서만 사라지게 한다(소프트 삭제). 원본 보존 원칙에 따라
  // 데이터는 DB에 남고, 원본 삭제 차단 트리거도 그대로 유지된다.
  async function deleteMeeting() {
    if (!id || !meeting) return;
    if (!window.confirm(`"${meeting.title}" 회의록을 삭제할까요? 목록에서 사라지고, 원본과 정리본은 데이터베이스에 보관됩니다.`)) return;
    setDeleting(true);
    const supabase = createClient();
    const { error: deleteError } = await supabase
      .from('meetings')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    setDeleting(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    router.push(`/meetings?org=${meeting.organization_id}`);
  }

  // 정리하기: 원본에서 결정·미결·업무를 뽑아 정리본 초안을 만든다.
  // (규칙 기반 초안이다. AI 자동 정리는 Phase 3에서 추가된다.)
  // 초안은 그대로 저장되지 않고, 작성 칸에 채워져 사용자가 고친 뒤 저장한다.
  function buildDraftFromOriginal(raw: string): string {
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const decided: string[] = [];
    const undecided: string[] = [];
    const tasks: string[] = [];
    const rest: string[] = [];
    for (const line of lines) {
      const sentences = line.split(/(?<=[.!?다요음함\.])\s+/).map((s) => s.trim()).filter(Boolean);
      for (const s of sentences) {
        // 날짜·참석자 안내는 개요에 이미 들어가므로 본문 분류에서 제외한다.
        if (/^\d{4}년/.test(s) || s.includes('참석')) continue;
        if (/미정|아직|정하지|못했|미뤘|미결|확인 필요|필요하다|모르/.test(s)) {
          undecided.push(s);
        } else if (/결정|정함|정했|하기로 했|하기로 했다|하기로 한다|하기로 했다|정하기로|채택|승인/.test(s)) {
          decided.push(s);
        } else if (/맡는다|맡기로|해야 한다|해야함|준비한다|준비하기로|확인한다|주문|신청|연락|보낸다|진행한다|담당/.test(s)) {
          tasks.push(s);
        } else {
          rest.push(s);
        }
      }
    }
    const section = (title: string, items: string[]) =>
      items.length > 0 ? `${title}\n${items.map((i) => `- ${i}`).join('\n')}\n` : `${title}\n- 없음\n`;
    return (
      `1. 회의 개요\n일시: ${meeting?.meeting_date ?? ''}${meeting?.team ? ` / 팀: ${meeting.team}` : ''}${meeting?.attendees ? ` / 참석: ${meeting.attendees}` : ''}\n\n` +
      section('2. 주요 논의 사항', rest) +
      `\n` +
      section('3. 결정 사항', decided) +
      `\n` +
      section('4. 미결 사항', undecided) +
      `\n` +
      `5. 실행해야 할 업무\n${tasks.length > 0 ? tasks.map((t) => `- 업무: ${t}\n  담당자: 미정\n  마감일: 미정`).join('\n') : '- 없음'}\n\n6. 다음 회의에서 확인할 사항\n`
    );
  }

  function startOrganize() {
    if (!meeting) return;
    if (original?.raw_text) {
      setContent(buildDraftFromOriginal(original.raw_text));
    } else if (content === VERSION_TEMPLATE || !content.trim()) {
      setContent(VERSION_TEMPLATE);
    }
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    formRef.current?.focus();
  }

  async function createVersion(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!id || !trimmed || !userId) {
      setError('정리본 내용이 필요합니다.');
      return;
    }
    setError(null);
    setSaving(true);
    const supabase = createClient();

    // 새 버전으로만 저장한다. 기존 버전은 덮어쓰지 않는다 (수정 이력 보존).
    // 동시 저장으로 버전 번호가 겹치면(unique 위반) 번호를 다시 계산해 재시도한다.
    let lastError: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: latestRows } = await supabase
        .from('meeting_versions')
        .select('version_no')
        .eq('meeting_id', id)
        .order('version_no', { ascending: false })
        .limit(1);
      const nextNo = (latestRows?.[0]?.version_no ?? 0) + 1;

      const { error: insertError } = await supabase.from('meeting_versions').insert({
        meeting_id: id,
        version_no: nextNo,
        content: trimmed,
        is_ai_generated: false,
        is_approved: false,
        created_by: userId,
      });
      if (!insertError) {
        lastError = null;
        break;
      }
      lastError = insertError.message;
      if (insertError.code !== '23505' || attempt === 2) break;
    }

    if (lastError) {
      setError(lastError);
      setSaving(false);
      return;
    }
    await loadVersions();
    setSaving(false);
  }

  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  if (loading) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>;
  }

  if (notFoundMeeting || !meeting) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">회의록을 찾을 수 없습니다</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">존재하지 않거나 접근 권한이 없는 회의록입니다.</p>
        <Link href="/meetings" className="text-sm text-blue-600 hover:underline">← 회의록 목록</Link>
      </div>
    );
  }

  const latest = versions[0];
  const older = versions.slice(1);

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/meetings?org=${meeting.organization_id}`} className="text-sm text-blue-600 hover:underline">← 회의록 목록</Link>
        <h1 className="mt-2 text-2xl font-bold">{meeting.title}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {meeting.meeting_date}{meeting.team ? ` · ${meeting.team}` : ''}{meeting.attendees ? ` · 참석: ${meeting.attendees}` : ''}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={startEdit} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium dark:border-gray-700">수정</button>
          <button type="button" onClick={deleteMeeting} disabled={deleting} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 disabled:opacity-50 dark:border-red-800 dark:text-red-400">
            {deleting ? '삭제 중…' : '삭제'}
          </button>
          <button type="button" onClick={startOrganize} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-gray-900">정리하기</button>
        </div>
        {editing && (
          <form onSubmit={saveEdit} className="mt-4 space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-800">
            <p className="text-sm font-semibold">회의 정보 수정 <span className="font-normal text-gray-500">(원본 텍스트는 수정할 수 없습니다)</span></p>
            <label className="block text-sm">
              제목
              <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
            </label>
            <label className="block text-sm">
              날짜
              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} required className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
            </label>
            <label className="block text-sm">
              팀
              <input value={editTeam} onChange={(e) => setEditTeam(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
            </label>
            <label className="block text-sm">
              참석자
              <input value={editAttendees} onChange={(e) => setEditAttendees(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
                {saving ? '저장 중…' : '수정 저장'}
              </button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm dark:border-gray-700">취소</button>
            </div>
          </form>
        )}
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
              버전 {latest.version_no} · {latest.is_ai_generated ? 'AI 생성' : '수동 작성'} · {latest.is_approved ? '승인됨' : '미승인'} · {new Date(latest.created_at).toLocaleString('ko-KR')}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            아직 정리본이 없습니다. 아래 양식으로 첫 정리본을 작성하세요. AI 자동 정리는 Phase 3에서 추가됩니다.
          </p>
        )}

        {older.length > 0 && (
          <div className="mt-4 space-y-2">
            <h3 className="text-sm font-semibold">이전 버전 ({older.length}개)</h3>
            {older.map((v) => (
              <details key={v.version_no} className="rounded-lg border border-gray-200 px-4 py-3 dark:border-gray-800">
                <summary className="cursor-pointer text-sm">
                  버전 {v.version_no} · {v.is_ai_generated ? 'AI 생성' : '수동 작성'} · {v.is_approved ? '승인됨' : '미승인'} · {new Date(v.created_at).toLocaleString('ko-KR')}
                </summary>
                <pre className="mt-3 whitespace-pre-wrap text-sm leading-6">{v.content}</pre>
              </details>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{latest ? '정리본 새 버전 작성' : '정리본 작성'}</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          저장하면 새 버전으로 쌓이고 이전 버전은 그대로 남습니다. 결정되지 않은 사항은 미결·미정으로 적어 주세요.
        </p>
        <form onSubmit={createVersion} className="mt-3 space-y-3">
          <textarea
            ref={formRef}
            name="content"
            required
            rows={16}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm leading-6 dark:border-gray-700 dark:bg-gray-900"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={saving} className="rounded-lg bg-gray-900 px-5 py-2.5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
            {saving ? '저장 중…' : '새 버전으로 저장'}
          </button>
        </form>
      </section>
    </div>
  );
}

export default function MeetingDetailPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>}>
      <MeetingDetailInner />
    </Suspense>
  );
}
