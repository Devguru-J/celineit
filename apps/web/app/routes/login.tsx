// 로그인 (Supabase Auth password grant). 스플릿 레이아웃: 좌측 브랜드 패널 + 우측 폼.
// 게이트(workers/auth-gate.ts)가 이 경로만 미인증 통과시킨다.
import { Form, redirect, useActionData, useNavigation, useSearchParams } from "react-router";
import { sessionCookies, signInWithPassword } from "~/lib/auth.server";

export function meta() {
  return [{ title: "Beauty Radar · 로그인" }];
}

// open redirect 방지: 사이트 내부 경로만 허용.
// 브라우저는 http(s) URL 에서 "\\" 를 "/" 로 정규화하므로 "/\\evil.com" 도 외부로 빠진다 — 역슬래시 금지.
function safeNext(v: string | null): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || /[\\]/.test(v)) return "/";
  try {
    const u = new URL(v, "https://internal.invalid");
    return u.origin === "https://internal.invalid" ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

export async function action({ request }: { request: Request }) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeNext(String(form.get("next") ?? "/"));
  if (!email || !password) return { error: "이메일과 비밀번호를 모두 입력해 주세요." };
  const result = await signInWithPassword(email, password);
  if (!result.ok) return { error: result.error };
  const headers = new Headers();
  for (const c of sessionCookies(result.tokens)) headers.append("set-cookie", c);
  return redirect(next, { headers });
}

export default function Login() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const submitting = navigation.state !== "idle";

  return (
    <div className="flex min-h-screen bg-background text-on-surface">
      {/* ── 좌측 브랜드 패널 (데스크톱 전용) ─────────────────── */}
      <div className="relative hidden flex-1 overflow-hidden bg-surface-container-low lg:block">
        {/* 상단 로고 */}
        <div className="absolute left-10 top-8 flex items-center gap-3">
          <LogoMark />
          <span className="font-display text-[20px] font-semibold tracking-tight">
            <span className="text-primary">Beauty</span> Radar
          </span>
          <span className="border-l border-outline-variant pl-3 text-[12px] font-medium text-on-surface-variant">
            K-뷰티 모니터
          </span>
        </div>

        {/* 중앙 헤드라인 */}
        <div className="absolute left-10 top-1/2 max-w-lg -translate-y-1/2">
          <p className="mb-4 text-[13px] font-semibold text-primary">일본 시장 · 경쟁 광고 모니터링</p>
          <h1 className="text-[40px] font-bold leading-tight tracking-tight">
            일본 K-뷰티 경쟁의
            <br />
            흐름을 <span className="text-primary">한눈에</span>.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-on-surface-variant">
            일본 시장의 K-뷰티 브랜드 광고·콘텐츠·트렌드를 매일 수집해 비교하는 내부
            인텔리전스 도구입니다.
          </p>
          <div className="mt-7 inline-block rounded-lg border border-outline-variant bg-surface px-4 py-2 text-[12px] font-semibold text-on-surface-variant">
            Meta 광고 · Instagram · X · TikTok
          </div>
        </div>

        {/* 하단 캡션 */}
        <div className="absolute bottom-7 left-10 text-[12px] text-outline">
          피드 · 위닝 광고 · 트렌드 · 트렌드 뷰어
        </div>
      </div>

      {/* ── 우측 로그인 패널 ─────────────────────────────────── */}
      <div className="flex w-full items-center justify-center bg-background px-6 lg:w-[520px] lg:shrink-0 lg:border-l lg:border-outline-variant">
        <div className="w-full max-w-[360px] py-16">
          <div className="flex items-center gap-3">
            <LogoMark />
            <span className="font-display text-[19px] font-semibold tracking-tight">
              <span className="text-primary">Beauty</span> Radar
            </span>
          </div>
          <div className="mt-4 h-[3px]" />

          <h2 className="mt-5 text-[26px] font-bold tracking-tight">로그인</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-on-surface-variant">
            내부 도구입니다. 권한이 부여된 계정으로만 접근할 수 있습니다.
          </p>

          <Form method="post" className="mt-8 space-y-5">
            <input type="hidden" name="next" value={next} />
            <div>
              <label htmlFor="email" className="mb-1.5 block text-[12.5px] font-semibold text-on-surface-variant">
                이메일 주소
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoFocus
                autoComplete="username"
                placeholder="name@company.com"
                className="w-full rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-hidden"
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-[12.5px] font-semibold text-on-surface-variant">
                비밀번호
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="비밀번호를 입력하세요"
                className="w-full rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-primary py-2.5 text-[14px] font-bold text-on-primary transition-colors hover:bg-primary-fixed disabled:opacity-60"
            >
              {submitting ? "확인 중…" : "로그인 →"}
            </button>
            {actionData?.error && (
              <p className="text-[12.5px] text-danger">{actionData.error}</p>
            )}
          </Form>

          <div className="mt-8 rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3 text-[12.5px] leading-relaxed text-on-surface-variant">
            계정이 없나요? 가입 코드가 있다면{" "}
            <a href="/signup" className="font-semibold text-primary">
              회원가입
            </a>
            할 수 있습니다. 비밀번호를 잊은 경우 관리자에게 문의하세요.
          </div>
        </div>
      </div>
    </div>
  );
}

function LogoMark() {
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
      <svg viewBox="0 0 32 32" className="h-5 w-5">
        <path d="M9 21h14v3H9zM9 15h10v3H9zM9 9h14v3H9z" fill="currentColor" />
      </svg>
    </span>
  );
}
