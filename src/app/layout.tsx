import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI 협업 회의록',
  description: '회의 원본 보존, 결정·업무 추적, 이전 회의 연결을 위한 협업 회의록 시스템',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#111827',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100">
        <header className="border-b border-gray-200 dark:border-gray-800">
          <nav className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 text-sm">
            <Link href="/" className="font-bold">AI 협업 회의록</Link>
            <Link href="/orgs" className="text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100">조직</Link>
            <Link href="/meetings" className="text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100">회의록</Link>
            <span className="ml-auto">
              <Link href="/login" className="text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100">로그인</Link>
            </span>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-gray-200 py-4 text-center text-xs text-gray-500 dark:border-gray-800">
          회의 원본은 수정할 수 없도록 보존됩니다.
        </footer>
      </body>
    </html>
  );
}
