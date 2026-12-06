// 로그인 (Supabase Auth password grant). 스플릿 레이아웃: 좌측 브랜드 패널 + 우측 폼.
// 게이트(workers/auth-gate.ts)가 이 경로만 미인증 통과시킨다.
import { Form, redirect, useActionData, useLoaderData, useNavigation, useSearchParams } from "react-router";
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

// 표지 호수: 서비스 시작일(2026-06-27, JST)부터의 일수 + 1. 날짜도 JST 기준.
const LAUNCH_UTC = Date.UTC(2026, 5, 27);
const DAY_MS = 86_400_000;
export function issueLine(now: Date): { vol: number; dateLabel: string } {
  const jst = new Date(now.getTime() + 9 * 3_600_000);
  const y = jst.getUTCFullYear();
  const m = jst.getUTCMonth();
  const d = jst.getUTCDate();
  return { vol: Math.floor((Date.UTC(y, m, d) - LAUNCH_UTC) / DAY_MS) + 1, dateLabel: `${y}년 ${m + 1}월 ${d}일` };
}

// DB 조회 없음(미인증 공개 페이지) — 표지 날짜만 서버에서 계산해 하이드레이션 불일치를 막는다.
export function loader() {
  return { issue: issueLine(new Date()) };
}

// 표지 이미지: 이미 공개된 정적 브랜드 배너만 사용(수집 데이터 노출 금지).
const COVER = [
  { src: "/brand-banners/anua.jpg", brand: "Anua", wide: true },
  { src: "/brand-banners/vt-cosmetics.jpg", brand: "VT Cosmetics", wide: false },
  { src: "/brand-banners/manyo.jpg", brand: "ma:nyo", wide: false },
  { src: "/brand-banners/medicube.png", brand: "medicube", wide: true },
];

export default function Login() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const submitting = navigation.state !== "idle";
  const { issue } = useLoaderData<typeof loader>();

  return (
    <div className="flex min-h-screen bg-background text-on-surface">
      {/* ── 좌측: 매거진 커버 (데스크톱 전용) ─────────────────── */}
      <div className="hidden min-h-screen flex-1 flex-col bg-surface-container-low px-12 py-10 lg:flex">
        <div className="flex justify-between text-[12px] font-medium text-on-surface-variant">
          <span>
            Vol. {issue.vol} · {issue.dateLabel} 브리핑
          </span>
          <span>Japan · K-Beauty</span>
        </div>
        <div className="mt-2 border-t-2 border-on-surface" />

        <h1 className="mt-6 font-display text-[clamp(76px,8.4vw,128px)] font-semibold leading-[0.9] tracking-[-0.03em]">
          Beauty
          <br />
          <span className="italic text-primary">Radar</span>
        </h1>

        <div className="mt-10 grid flex-1 grid-cols-12 gap-8">
          <div className="col-span-4 flex flex-col">
            <p className="text-[19px] font-bold leading-snug">
              경쟁사가 어젯밤 낸 광고,
              <br />
              오늘 아침 가장 먼저.
            </p>
            <p className="mt-3 text-[14px] leading-relaxed text-on-surface-variant">
              일본 K-뷰티 브랜드의 Meta 광고와 SNS 게시물을 매일 수집해, 집행 일수와 변형 수로 어떤 광고가 살아남는지
              읽습니다.
            </p>
            <p className="mt-auto pt-6 text-[12px] text-outline">Meta 광고 · Instagram · X · TikTok</p>
          </div>
          <div className="col-span-8 grid grid-cols-3 content-start gap-4">
            {COVER.map((c) => (
              <figure key={c.src} className={c.wide ? "col-span-2" : ""}>
                <img
                  src={c.src}
                  alt={c.brand}
                  className={`w-full rounded-md object-cover ${c.wide ? "aspect-[1.9/1]" : "aspect-square"}`}
                />
                <figcaption className="mt-1.5 text-[12px] font-semibold text-on-surface-variant">{c.brand}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>

      {/* ── 우측 로그인 패널 ─────────────────────────────────── */}
      <div className="flex w-full items-center justify-center bg-background px-6 lg:w-[520px] lg:shrink-0 lg:border-l lg:border-outline-variant">
        <div className="w-full max-w-[360px] py-16">
          {/* 모바일: 축약 마스트헤드 */}
          <div className="lg:hidden">
            <p className="text-[11px] font-medium text-on-surface-variant">
              Vol. {issue.vol} · {issue.dateLabel} 브리핑
            </p>
            <div className="mt-1.5 border-t-2 border-on-surface" />
            <p className="mt-3 font-display text-[28px] font-semibold leading-none tracking-tight">
              Beauty <span className="italic text-primary">Radar</span>
            </p>
          </div>
          <div className="hidden items-center gap-3 lg:flex">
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
              {submitting ? "확인 중…" : "오늘의 브리핑 보기 →"}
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
