import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // GitHub Pages 정적 배포: 서버 없이 정적 파일만 내보낸다.
  // 저장소 이름(meeting-ai)이 하위 경로가 되므로 basePath를 맞춘다.
  // (절차는 docs/배포_GitHubPages.md 참고)
  output: "export",
  basePath: "/meeting-ai",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
