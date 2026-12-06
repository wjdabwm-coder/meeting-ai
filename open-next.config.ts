import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// 기본 설정으로 시작한다. 인증 전용 앱이라 ISR 캐시가 필수는 아니며,
// 필요해지면 R2 incremental cache를 여기에 추가한다. (docs/배포_Cloudflare.md 참고)
export default defineCloudflareConfig();
