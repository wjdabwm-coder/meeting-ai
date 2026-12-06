import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// 로컬 `next dev`에서도 Cloudflare 바인딩을 쓸 수 있게 한다. (배포 빌드에는 영향 없음)
initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  /* config options here */
  // Cache Components는 Node.js 런타임을 요구해 Cloudflare Workers(workerd)에서
  // 페이지 요청이 멈추는 문제가 확인됐다. 이 앱은 전부 로그인 세션을 읽는
  // 동적 화면이라 캐시 셸이 필요 없으므로 끈다. (docs/배포_Cloudflare.md 참고)
  cacheComponents: false,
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
