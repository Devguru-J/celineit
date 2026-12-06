// 회원가입: 가입 코드(SIGNUP_CODE)를 아는 사람만 계정 생성 가능.
// 서버 action 이 코드 검증 후 Admin API 로 생성 + 자동 로그인. (게이트 제외 경로)
import { Form, Link, redirect, useActionData, useNavigation } from "react-router";
import { sessionCookies, signUpWithCode, signupRateLimited } from "~/lib/auth.server";

export function meta() {
  return [{ title: "Beauty Radar · 회원가입" }];
}

export async function action({ request }: { request: Request }) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const passwordConfirm = String(form.get("passwordConfirm") ?? "");
  const code = String(form.get("code") ?? "");

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "이메일 형식이 올바르지 않습니다." };
  if (password.length < 8) return { error: "비밀번호는 8자 이상이어야 합니다." };
  if (password !== passwordConfirm) return { error: "비밀번호가 서로 일치하지 않습니다." };
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "unknown";
  if (signupRateLimited(ip)) return { error: "시도 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요." };

  const result = await signUpWithCode(email, password, code);
  if (!result.ok) return { error: result.error };
  const headers = new Headers();
  for (const c of sessionCookies(result.tokens)) headers.append("set-cookie", c);
  return redirect("/", { headers });
}

const inputCls =
  "w-full rounded-lg border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px] text-on-surface placeholder:text-outline focus:border-primary focus:outline-hidden";
const labelCls = "mb-1.5 block text-[12.5px] font-semibold text-on-surface-variant";

export default function Signup() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 text-on-surface">
      <div className="w-full max-w-[380px] py-16">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
            <svg viewBox="0 0 32 32" className="h-5 w-5">
              <path d="M9 21h14v3H9zM9 15h10v3H9zM9 9h14v3H9z" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-[19px] font-semibold tracking-tight">
            <span className="text-primary">Beauty</span> Radar
          </span>
        </div>
        <div className="mt-4 h-[3px]" />

        <h2 className="mt-5 text-[26px] font-bold tracking-tight">회원가입</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-on-surface-variant">
          팀에서 공유받은 가입 코드가 있어야 계정을 만들 수 있습니다.
        </p>

        <Form method="post" className="mt-8 space-y-4">
          <div>
            <label htmlFor="email" className={labelCls}>이메일 주소</label>
            <input id="email" name="email" type="email" required autoFocus autoComplete="username" placeholder="name@company.com" className={inputCls} />
          </div>
          <div>
            <label htmlFor="password" className={labelCls}>비밀번호 (8자 이상)</label>
            <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="비밀번호" className={inputCls} />
          </div>
          <div>
            <label htmlFor="passwordConfirm" className={labelCls}>비밀번호 확인</label>
            <input id="passwordConfirm" name="passwordConfirm" type="password" required minLength={8} autoComplete="new-password" placeholder="비밀번호 다시 입력" className={inputCls} />
          </div>
          <div>
            <label htmlFor="code" className={labelCls}>가입 코드</label>
            <input id="code" name="code" type="text" required autoComplete="off" placeholder="팀에서 공유받은 코드" className={inputCls} />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-primary py-2.5 text-[14px] font-bold text-on-primary transition-colors hover:bg-primary-fixed disabled:opacity-60"
          >
            {submitting ? "생성 중…" : "계정 만들기"}
          </button>
          {actionData?.error && <p className="text-[12.5px] text-danger">{actionData.error}</p>}
        </Form>

        <p className="mt-6 text-center text-[13px] text-on-surface-variant">
          이미 계정이 있나요?{" "}
          <Link to="/login" className="font-semibold text-primary">
            로그인
          </Link>
        </p>
      </div>
    </div>
  );
}
