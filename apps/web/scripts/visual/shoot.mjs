// 시각 회귀 촬영: node shoot.mjs <baseUrl> <outDir>
// desktop(1440×900) / mobile(390×844) 로 고정 페이지 목록 + 첫 피드 아이템 상세를 fullPage 캡처.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const [, , base, outDir] = process.argv;
const PAGES = ["/", "/feed", "/winning-ads", "/trends", "/calendar", "/brands", "/brands/anua", "/admin/runs", "/admin/users", "/login", "/signup"];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const FREEZE = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
const nameOf = (p) => (p === "/" ? "home" : p.slice(1).replace(/\//g, "_"));

const browser = await chromium.launch();
for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
  const dir = `${outDir}/${vp}`;
  mkdirSync(dir, { recursive: true });
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" })).newPage();
  const shot = async (path, name) => {
    await page.goto(base + path, { waitUntil: "networkidle" });
    await page.addStyleTag({ content: FREEZE });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  };
  for (const p of PAGES) await shot(p, nameOf(p));
  await page.goto(base + "/feed", { waitUntil: "networkidle" });
  const href = await page.getAttribute('a[href^="/item/"]', "href");
  if (href) await shot(href, "item");
}
await browser.close();
