'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

// 초대 링크로 들어오는 페이지. 토큰 원문은 URL에만 있고, 검증·참여는
// security definer 함수(get_org_invite_info / accept_org_invite)가 한다.

type InviteInfo = {
  organization_id: string;
  org_name: string;
  role: string;
  expires_at: string;
  valid: boolean;
};

function InviteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [loading, setLoading] = useState(() => isSupabaseConfigured && token.length > 0);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !token) return;
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        // 로그인 후 같은 초대 링크로 돌아오도록 토큰을 저장한다.
        try {
          localStorage.setItem('pending_invite_token', token);
        } catch {
          // 저장 실패 시 로그인 후 대시보드로 간다.
        }
        router.replace('/login');
        return;
      }
      const { data, error: rpcError } = await supabase.rpc('get_org_invite_info', { p_token: token });
      if (rpcError) {
        setError(rpcError.message);
      } else if (!data || data.length === 0) {
        setError('유효하지 않은 초대 링크입니다.');
      } else {
        setInfo(data[0] as InviteInfo);
      }
      setLoading(false);
    })();
  }, [token, router]);

  async function join() {
    if (!token) return;
    setError(null);
    setJoining(true);
    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc('accept_org_invite', { p_token: token });
    setJoining(false);
    if (rpcError || !data) {
      setError(rpcError?.message ?? '참여에 실패했습니다.');
      return;
    }
    try {
      localStorage.removeItem('pending_invite_token');
    } catch {
      // 무시
    }
    router.push(`/meetings?org=${data}`);
  }

  if (!isSupabaseConfigured) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">Supabase 환경변수를 먼저 설정하세요. (README 참고)</p>;
  }

  if (loading) {
    return <p className="text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>;
  }

  if (!token) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">초대 링크가 올바르지 않습니다</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">초대 링크를 다시 확인해 주세요.</p>
        <Link href="/" className="text-sm text-blue-600 hover:underline">대시보드로 가기</Link>
      </div>
    );
  }

  if (error || !info) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">초대에 참여할 수 없습니다</h1>
        <p className="text-sm text-red-600">{error ?? '초대 정보를 찾을 수 없습니다.'}</p>
        <Link href="/" className="text-sm text-blue-600 hover:underline">대시보드로 가기</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm space-y-4 py-10 text-center">
      <h1 className="text-2xl font-bold">조직 초대</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        <span className="font-semibold text-gray-900 dark:text-gray-100">{info.org_name}</span> 조직에{' '}
        {info.role === 'admin' ? '관리자' : info.role === 'viewer' ? '보기 전용' : '구성원'}로 참여합니다.
      </p>
      {info.valid ? (
        <>
          <p className="text-xs text-gray-500">만료: {new Date(info.expires_at).toLocaleString('ko-KR')}</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="button"
            onClick={join}
            disabled={joining}
            className="w-full rounded-lg bg-gray-900 px-4 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900"
          >
            {joining ? '참여 중…' : '참여하기'}
          </button>
        </>
      ) : (
        <p className="text-sm text-red-600">이 초대 링크는 만료되었거나 이미 사용되었습니다.</p>
      )}
    </div>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-sm text-gray-600 dark:text-gray-400">불러오는 중…</p>}>
      <InviteInner />
    </Suspense>
  );
}
