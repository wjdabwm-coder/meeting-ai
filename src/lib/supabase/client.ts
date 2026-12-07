import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key',
    {
      // 정적 배포(서버 없음)에서는 PKCE 코드 검증값을 브라우저 저장소에서
      // 찾지 못해 로그인이 실패할 수 있다. implicit 방식으로 토큰을 URL 해시로
      // 받아 세션을 감지한다.
      auth: { flowType: 'implicit' },
    },
  );
}

export const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
