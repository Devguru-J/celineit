// 라이트 에디토리얼 테마 검사.
//   node scripts/visual/check-theme.mjs [--contrast] [--classes] [--css <built.css>]
//   인자 없으면 셋 다(--css 는 build/client/assets/root-*.css 자동 탐색, 없으면 경고 후 건너뜀).
// 실패 시 위반 목록을 출력하고 exit 1.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../..", import.meta.url));
const args = process.argv.slice(2);
const all = !args.some((a) => a.startsWith("--"));
const want = (f) => all || args.includes(f);
const failures = [];

// ── 대비 ─────────────────────────────────────────────
function luminance(hex) {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function themeColors() {
  const css = readFileSync(join(WEB, "app/app.css"), "utf8");
  const block = css.match(/@theme\s*{([\s\S]*?)\n}/)?.[1] ?? "";
  const colors = {};
  for (const m of block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) colors[m[1]] = m[2];
  return colors;
}
// 전경 × 배경 (토큰명 또는 #hex), 모두 4.5:1 이상
const PAIRS = [
  ...["on-surface", "on-surface-variant"].flatMap((f) =>
    ["background", "surface", "surface-container-low"].map((b) => [f, b]),
  ),
  ["outline", "background"], ["outline", "surface"],
  ["primary", "background"], ["primary", "surface"],
  ["on-primary", "primary"], ["on-primary", "primary-fixed"],
  ["on-primary-container", "primary-container"],
  ["on-error-container", "error-container"],
  ["success", "surface"], ["warning", "surface"], ["danger", "surface"],
  ["success", "#E7F1EA"], ["warning", "#FBF1DF"], ["danger", "#FBE9E7"],
];
if (want("--contrast")) {
  const c = themeColors();
  const val = (k) => (k.startsWith("#") ? k : c[k]);
  // 라이트 테마 전제: 페이지 배경·표면은 밝아야 한다(상대 휘도 0.85 이상).
  for (const k of ["background", "surface"]) {
    if (c[k] && luminance(c[k]) < 0.85) failures.push(`theme: ${k}(${c[k]}) 가 라이트가 아님 (휘도 ${luminance(c[k]).toFixed(2)})`);
  }
  for (const [f, b] of PAIRS) {
    if (!val(f) || !val(b)) { failures.push(`contrast: 토큰 없음 ${f} / ${b}`); continue; }
    const r = contrast(val(f), val(b));
    if (r < 4.5) failures.push(`contrast: ${f}(${val(f)}) on ${b}(${val(b)}) = ${r.toFixed(2)} < 4.5`);
  }
}

// ── 금지 클래스/색 ───────────────────────────────────
const BANNED_HEX = ["#D8C28A", "#C8A45D", "#1C1C1C", "#17171A", "#141416", "#111113", "#0F0F11", "#1E1C18", "#221A06", "#2C2C2C", "#3A3A3A", "#5F5F5F", "#B8B8B8", "#E7E2DC", "#F4F4F4"];
const BANNED_RE = [/border-white\//, /divide-white\//, /bg-white\//, /text-white\//, /surface-grid/, /\buppercase\b/, /tracking-widest/,
  // 다크 테마용 그림자: 진한 검정 그림자, 금색 그림자, 어두운 면 위 흰 inset 하이라이트
  /rgba\(0,\s*0,\s*0,\s*0?\.[2-9]/, /rgba\(200,\s*164,\s*93/, /rgba\(216,\s*194,\s*138/, /inset_0_1px_0_rgba\(255,\s*255,\s*255/];
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
if (want("--classes")) {
  for (const file of walk(join(WEB, "app"))) {
    const rel = relative(WEB, file);
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      const at = `${rel}:${i + 1}`;
      for (const hex of BANNED_HEX) if (line.toUpperCase().includes(hex)) failures.push(`classes: ${at} 금지색 ${hex}`);
      for (const re of BANNED_RE) if (re.test(line)) failures.push(`classes: ${at} 금지 패턴 ${re.source}`);
      // text-white 단독 금지 — 같은 줄(className)에 미디어 오버레이 bg-black/ 가 있을 때만 허용
      // 들여쓰기 손상 감지: 공백 1칸(홀수)으로 시작하는 줄 — 프로젝트는 2칸 단위 들여쓰기
      if (/^ (?! )/.test(line) || /^(  )* (?! )\S/.test(line)) failures.push(`format: ${at} 들여쓰기 홀수 칸`);
      if (/\btext-white\b(?!\/)/.test(line) && !/bg-black\//.test(line)) failures.push(`classes: ${at} text-white (오버레이 아님)`);
    });
  }
}

// ── 빌드 CSS 에 반투명 토큰 변형 생성 확인 ──────────────
let cssFile = args[args.indexOf("--css") + 1];
if (want("--css")) {
  if (!args.includes("--css")) {
    const dir = join(WEB, "build/client/assets");
    cssFile = existsSync(dir) ? readdirSync(dir).filter((n) => /^root-.*\.css$/.test(n)).map((n) => join(dir, n))[0] : undefined;
  }
  if (!cssFile || !existsSync(cssFile)) {
    if (args.includes("--css")) failures.push(`css: 파일 없음 ${cssFile ?? "(미지정)"}`);
    else console.warn("warn: 빌드 CSS 없음 — --css 검사 건너뜀");
  }
  else {
    const css = readFileSync(cssFile, "utf8");
    for (const sel of ["bg-surface-container-low\\/50", "border-outline-variant\\/70", "bg-primary-container\\/10"]) {
      if (!css.includes(sel)) failures.push(`css: ${relative(WEB, cssFile)} 에 .${sel} 없음`);
    }
  }
}

if (failures.length) {
  console.log(failures.join("\n"));
  console.log(`\nFAIL: ${failures.length}건`);
  process.exit(1);
}
console.log("PASS");
