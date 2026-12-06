import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

// 로그인 세션(쿠키)을 읽는 인증 전용 화면이라 요청마다 서버에서 렌더링된다.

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

async function createVersion(formData: FormData) {
  'use server';
  const meetingId = String(formData.get('meeting_id') ?? '');
  const content = String(formData.get('content') ?? '').trim();
  if (!meetingId || !content) {
    throw new Error('정리본 내용이 필요합니다.');
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // 새 버전으로만 저장한다. 기존 버전은 덮어쓰지 않는다 (수정 이력 보존).
  // 동시 저장으로 버전 번호가 겹치면(unique 위반) 번호를 다시 계산해 재시도한다.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: latestRows } = await supabase
      .from('meeting_versions')
      .select('version_no')
      .eq('meeting_id', meetingId)
      .order('version_no', { ascending: false })
      .limit(1);
    const nextNo = (latestRows?.[0]?.version_no ?? 0) + 1;

    const { error } = await supabase.from('meeting_versions').insert({
      meeting_id: meetingId,
      version_no: nextNo,
      content,
      is_ai_generated: false,
      is_approved: false,
      created_by: user.id,
    });
    if (!error) break;
    if (error.code !== '23505' || attempt === 2) throw new Error(error.message);
  }

  revalidatePath(`/meetings/${meetingId}`);
}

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
  const older = versions?.slice(1) ?? [];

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
        <form action={createVersion} className="mt-3 space-y-3">
          <input type="hidden" name="meeting_id" value={id} />
          <textarea
            name="content"
            required
            rows={16}
            defaultValue={latest?.content ?? VERSION_TEMPLATE}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm leading-6 dark:border-gray-700 dark:bg-gray-900"
          />
          <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2.5 font-medium text-white dark:bg-white dark:text-gray-900">
            새 버전으로 저장
          </button>
        </form>
      </section>
    </div>
  );
}
