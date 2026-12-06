import type { MetadataRoute } from 'next';

// 정적 내보내기(output: 'export')에서는 메타데이터 라우트도 정적임을 명시해야 한다.
export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AI 협업 회의록',
    short_name: '회의록',
    description: '회의 원본 보존, 결정·업무 추적, 이전 회의 연결을 위한 협업 회의록 시스템',
    start_url: '/meeting-ai/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#111827',
    lang: 'ko',
    icons: [
      { src: '/meeting-ai/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/meeting-ai/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
