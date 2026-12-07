'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

// Google 로그인 후 돌아오는 주소. 정적 배포라 서버가 없으므로
// 브라우저에서 인증 코드를 세션으로 교환한다.
function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramError = searchParams.get('error_description') ?? searchParams.get('error');
  const [exchangeError, setExchangeError] = useState<string | null>(null);

  useEffect(() => {
    if (paramError) return;
    const supabase = createClient();
    // implicit 방식: 토큰이 URL 해시(#access_token=...)로 돌아온다.
    // getSession()이 해시에서 세션을 감지한다.
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        setExchangeError(error.message);
      } else if (data.session) {
        router.replace('/');
      } else {
        setExchangeError('세션을 찾을 수 없습니다. 다시 로그인해 주세요.');
      }
    });
  }, [paramError, router]);

  const error = paramError ?? exchangeError;

  if (error) {
    return (
      <div className="mx-auto max-w-sm space-y-4 py-10 text-center">
        <h1 className="text-2xl font-bold">로그인 실패</h1>
        <p className="text-sm text-red-600">로그인에 실패했습니다: {error}</p>
        <Link href="/login" className="text-sm text-blue-600 hover:underline">로그인 화면으로 돌아가기</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm space-y-4 py-10 text-center">
      <p className="text-sm text-gray-600 dark:text-gray-400">로그인 중입니다…</p>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-sm text-gray-600 dark:text-gray-400">로그인 중입니다…</p>}>
      <CallbackInner />
    </Suspense>
  );
}
