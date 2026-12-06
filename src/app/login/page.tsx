'use client';

import { useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function signInWithGoogle() {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/meeting-ai/auth/callback` },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm space-y-4 py-10 text-center">
      <h1 className="text-2xl font-bold">로그인</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">Google 계정으로 로그인합니다.</p>
      {!isSupabaseConfigured && (
        <p className="rounded bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Supabase 환경변수가 설정되지 않아 로그인을 사용할 수 없습니다. README의 설정 순서를 확인하세요.
        </p>
      )}
      <button
        onClick={signInWithGoogle}
        disabled={loading || !isSupabaseConfigured}
        className="w-full rounded-lg bg-gray-900 px-4 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900"
      >
        {loading ? '이동 중…' : 'Google로 로그인'}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
