import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // v7 에서 켜 두었던 future.v8_* 동작(middleware·split route modules·Vite Environment API·
  // passThroughRequests·trailing slash data requests)은 v8 기본값이다.
} satisfies Config;
