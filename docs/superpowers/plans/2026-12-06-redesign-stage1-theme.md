# Beauty Radar 개편 1단계 — 라이트 에디토리얼 테마 전환 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/web` 전 화면을 다크 골드에서 라이트 에디토리얼(미색 + 로즈)로 전환하고 템플릿성 장식을 걷어낸다. 레이아웃·기능·라우트는 바꾸지 않는다.

**Architecture:** 색은 이미 `app/app.css`의 `@theme` 시맨틱 토큰(`surface`, `on-surface`, `primary` …) 633곳으로 쓰이므로, 토큰 **이름은 유지하고 값만** 라이트로 바꾼다. 토큰을 우회하는 다크 전제 스타일(하드코딩 hex, `text-white`·`bg-white/x`·`border-white/x`, CSS "다크 가드레일" 블록, 격자 배경)을 토큰으로 치환한다. 회귀는 저장소로 옮긴 스크린샷 도구와 테마 검사 스크립트로 잡는다.

**Tech Stack:** React Router 8, Tailwind CSS 4(`@tailwindcss/postcss`), Vite 8, Cloudflare Workers, Playwright(스크린샷), ImageMagick(비교), Postgres 17(로컬 시드).

**Spec:** `docs/superpowers/specs/2026-12-06-beauty-radar-redesign-design.md` (1단계 = §6 "1단계 — 테마 전환")

## Global Constraints

- 토큰 이름 변경 금지 — 값만 바꾼다(633곳 일괄 전환 전제).
- 라우트 URL·loader/action·폼 동작 변경 금지(스펙 반목표: "기존 URL 변경으로 북마크/링크가 깨지는 것").
- 성과 지표 추정치 표기 금지(이 단계엔 해당 없음, 문구 수정 시 유의).
- AI 대시보드 클리셰 금지: 보라 그라데이션, 글로우, 그라데이션 텍스트, 이모지 라벨, "New ✨" 배지, 대문자+자간 라벨.
- 본문 텍스트 대비 **4.5:1 이상**(스펙 §8 `web-design-guidelines`).
- `word-break: keep-all` 유지(한·일 혼용). 아이콘 span의 `notranslate` 유지.
- 새 Material Symbols 아이콘을 쓰면 서브셋 재생성 필수(`app/app.css` 주석의 URL 절차, `public/fonts/ICONS.txt`). **이 단계에서는 새 아이콘을 쓰지 않는다.**
- 플랫폼 식별색(`app/lib/platform.ts`의 Meta `#1877F2`, IG `#E1306C`, TikTok `#00BFA5`)은 유지. X 점(`bg-[#F4F4F4]`)만 라이트 바탕에서 보이도록 `bg-on-surface`로 바꾼다.
- 이미지/영상 위 오버레이(썸네일 위 배지, 모달 백드롭)의 `bg-black/x` + `text-white` 조합은 유지(미디어 위 가독성용).
- 팔레트(스펙 §5.2 + 대비 검증 반영, 모두 `@theme` 값):

| 토큰 | 값 | 비고 |
|---|---|---|
| `background` | `#FAF8F5` | |
| `surface`, `surface-bright` | `#FFFFFF` | |
| `surface-container-lowest` | `#F6F3EE` | 인셋(입력칸·표 헤더) |
| `surface-container-low` | `#F3EFE9` | |
| `surface-container`, `secondary-container`, `surface-variant` | `#EFEAE3` | |
| `surface-container-high` | `#E9E3DA` | |
| `surface-container-highest` | `#E2DBD0` | |
| `surface-dim` | `#F1EDE7` | |
| `on-surface`, `on-background` | `#1D1B19` | |
| `on-surface-variant` | `#625B53` | 목업의 `#8A837B`는 대비 3.5:1로 탈락 |
| `outline` | `#766F67` | 텍스트로도 쓰임 |
| `outline-variant` | `#ECE7E0` | 테두리 |
| `primary`, `primary-fixed-dim`, `surface-tint`, `tertiary-fixed-dim` | `#B4495A` | 로즈 |
| `primary-fixed` | `#9E3B4C` | hover |
| `on-primary`, `on-secondary`, `on-tertiary`, `on-error` | `#FFFFFF` | |
| `primary-container`, `inverse-primary` | `#F6E3E5` | 로즈 틴트 |
| `on-primary-container`, `on-primary-fixed`, `on-primary-fixed-variant` | `#8E3445` | 틴트 위 텍스트 |
| `secondary`, `secondary-fixed` | `#9E3B4C` | |
| `secondary-fixed-dim` | `#625B53` | |
| `tertiary` | `#1D1B19` | |
| `tertiary-container`, `tertiary-fixed` | `#EFEAE3` | |
| `on-*-container`/`on-*-fixed*` 중 위에 없는 것 | `#1D1B19` | |
| `inverse-surface` | `#1D1B19`, `inverse-on-surface` `#FAF8F5` | |
| `success` | `#2F6B47` | |
| `warning` | `#8A5A12` | |
| `danger`, `error` | `#B3261E` | |
| `error-container` | `#FBE9E7`, `on-error-container` `#8C1D18` | |
| `--font-display`(신규) | `Georgia, "Times New Roman", serif` | 로고 워드마크 전용 |
| `--text-label-caps--letter-spacing` | `0` | 자간 제거 |

## Review Focus

1. **이미지 없는 카드·로고 플레이트** — 라이트 바탕에서 흰 로고 플레이트(`brand-assets.ts`의 `bg-[#F4F4F4]`)가 배경에 묻혀 경계가 사라지면 안 된다 → Task 3에서 플레이트에 `border-outline-variant` 확인(스크린샷 `brands`, `home`).
2. **포커스 링·입력칸** — 다크에서 `input { color:#fff }` 전역 규칙이 남으면 라이트 입력칸 글자가 안 보인다 → Task 2에서 전역 규칙을 `on-surface`로, 로그인 스크린샷에서 입력 글자 확인.
3. **반투명 토큰 변형(`bg-surface-container-low/92` 등)** — 가드레일 블록 삭제 후에도 Tailwind가 정상 생성해야 한다 → Task 2 검사 스크립트가 빌드 CSS에 해당 클래스 존재를 확인.
4. **모바일(390px) 하단 내비·상단바** — 데스크톱만 보고 넘기면 모바일 내비가 다크로 남는다 → Task 1 도구가 모바일도 찍고, Task 6에서 확인.
5. **상태색 칩(완료/실패/fresh)** — `success/warning/danger`를 `/10` 틴트 배경 위 글자로 쓸 때 대비 → Task 2 대비 검사에 틴트 쌍 포함.

---

### Task 1: 스크린샷 비교 도구를 저장소로 이관 + 다크 기준 캡처

**Files:**
- Create: `apps/web/scripts/visual/seed.sql` (현행 스크래치 시드와 동일 내용: 브랜드 3·계정 12·게시물 126·광고 24·수집 72)
- Create: `apps/web/scripts/visual/shoot.mjs`
- Create: `apps/web/scripts/visual/run.sh`
- Modify: `apps/web/package.json` (devDependency `playwright`, script `"visual": "bash scripts/visual/run.sh"`)
- Modify: `.gitignore` (`apps/web/.visual/`)

**Interfaces:**
- Produces: `bash apps/web/scripts/visual/run.sh <label>` → 빌드 → 로컬 Postgres(5543 포트, `postgresql@17`) 기동·마이그레이션·시드 → `wrangler dev`(8798, `--var SUPABASE_URL:` 로 게이트 off, `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`로 시드 DB 연결) → `apps/web/.visual/<label>/{desktop,mobile}/<page>.png` 저장 → 서버·DB 정리.
- Produces: `bash apps/web/scripts/visual/run.sh compare <a> <b>` → 페이지별 `높이 a→b`와 diff 픽셀 수 출력, diff 이미지 `apps/web/.visual/diff-<a>-<b>/`.
- 페이지 목록(고정): `/ /feed /winning-ads /trends /calendar /brands /brands/anua /admin/runs /admin/users /login /signup` + 첫 피드 아이템 상세(`item`).
- 뷰포트: desktop 1440×900, mobile 390×844, 애니메이션·트랜지션 off, fullPage.

- [ ] **Step 1:** 위 세 파일 작성. 시드 SQL은 `/private/tmp/claude-501/s/179398879718/scratchpad/pgv4/seed-vis.sql`, 촬영 로직은 같은 폴더 `shoot.mjs`를 기반으로 하되 playwright는 `import { chromium } from "playwright"`로, 모바일 뷰포트 추가. Postgres 데이터 디렉터리는 `apps/web/.visual/pg/`(매 실행 새로 initdb).
- [ ] **Step 2:** `npm install -D playwright -w @celine/web` 후 `npx playwright install chromium` (이미 캐시돼 있으면 생략됨).
- [ ] **Step 3:** 기준 캡처 실행: `bash apps/web/scripts/visual/run.sh before`
  Expected: `apps/web/.visual/before/desktop/*.png` 12장, `mobile/*.png` 12장. 각 PNG 높이 > 0, `home.png`에 "경쟁 브랜드 활동 현황" 렌더(눈으로 1장 확인).
- [ ] **Step 4:** 같은 빌드로 두 번 찍어 잡음 수준 확인: `run.sh before2` → `run.sh compare before before2`
  Expected: 모든 페이지 높이 동일. diff 픽셀은 피드 순서(동일 시각 데이터) 외 수백 px 이하. 피드 순서가 흔들리면 `seed.sql`에서 게시물 `posted_at`에 `i*37분` 외 계정별 오프셋을 더해 동률 제거.
- [ ] **Step 5: Commit**
```bash
git add apps/web/scripts/visual apps/web/package.json package-lock.json .gitignore
git commit -m "chore(web): 스크린샷 비교 도구를 저장소로 이관 (데스크톱+모바일)"
```

### Task 2: 테마 검사 스크립트 + `@theme` 토큰 교체

**Files:**
- Create: `apps/web/scripts/visual/check-theme.mjs`
- Modify: `apps/web/app/app.css` (전체 `@theme` 색 값, `body`, `body::before`, 스크롤바, `.timeline-line::before`, 가드레일 블록 L214–313, `.surface-grid`)
- Modify: `apps/web/package.json` (script `"check:theme": "node scripts/visual/check-theme.mjs"`)

**Interfaces:**
- Produces: `node scripts/visual/check-theme.mjs [--contrast|--classes|--css <built.css>]`, 인자 없으면 셋 다. 실패 시 위반 목록 출력 후 exit 1.
  - `--contrast`: `app.css`의 `@theme`에서 `--color-*` 값을 읽어 WCAG 대비 계산. 필수 쌍(전부 ≥ 4.5):
    `on-surface`·`on-surface-variant` × {`background`,`surface`,`surface-container-low`};
    `outline` × {`background`,`surface`}; `primary` × {`background`,`surface`};
    `on-primary` × `primary`; `on-primary` × `primary-fixed`;
    `on-primary-container` × `primary-container`; `on-error-container` × `error-container`;
    `success`·`warning`·`danger` × `surface`; `success` × `#E7F1EA`, `warning` × `#FBF1DF`, `danger` × `#FBE9E7`(각 색의 /10 틴트를 흰 바탕에 합성한 근사값).
  - `--classes`: `app/**/*.{ts,tsx}`에서 금지 패턴 검색. 금지: `#D8C28A`, `#C8A45D`, `#1C1C1C`, `#17171A`, `#141416`, `#111113`, `#0F0F11`, `#1E1C18`, `#221A06`, `#2C2C2C`, `#3A3A3A`, `#5F5F5F`, `#B8B8B8`, `#E7E2DC`, `#F4F4F4`(대소문자 무시), `border-white/`, `divide-white/`, `bg-white/`, `text-white/`, `surface-grid`, `\buppercase\b`, `tracking-widest`. 허용 예외: `app/lib/platform.ts`의 플랫폼 식별색 3개; 같은 className 문자열 안에 `bg-black/`가 있는 `text-white`(미디어 오버레이). `text-white` 단독은 금지.
  - `--css <file>`: 빌드된 CSS에 `bg-surface-container-low\/92`, `border-outline-variant\/70`, `bg-primary-container\/10` 선택자가 존재하는지 확인(가드레일 삭제 후 반투명 변형 생성 보장).

- [ ] **Step 1:** `check-theme.mjs` 작성.
- [ ] **Step 2:** `node apps/web/scripts/visual/check-theme.mjs --contrast` 실행 → Expected: FAIL (현재 다크 값: `on-surface #FFFFFF` × `background #111111`는 통과하지만 `on-primary #000000` 등 라이트 기준 쌍 다수 실패 — 실패 목록이 출력되면 됨).
- [ ] **Step 3:** `app.css` 수정:
  - `@theme` 색을 Global Constraints 표 값으로 교체, `--font-display` 추가, `--text-label-caps--letter-spacing: 0`.
  - 가드레일 블록(주석 "Dark L'Oreal palette guardrails"부터 파일 끝 `input, select, textarea {color:#fff}`까지) 삭제. 전역 입력 색은 `input, select, textarea { color: var(--color-on-surface); }`로 대체.
  - `body { background: var(--color-background) }`, `body::before`의 금색·흰색 radial 그라데이션 제거(규칙 삭제).
  - `.surface-grid` 규칙 삭제(사용처는 Task 3·4에서 제거).
  - 스크롤바 thumb `var(--color-outline-variant)`, hover `var(--color-outline)`; `.timeline-line::before` 배경 `var(--color-outline-variant)`.
  - 상단 v4 호환 블록의 `border-color: var(--color-gray-200, currentcolor)`는 `var(--color-outline-variant)`로.
- [ ] **Step 4:** `node apps/web/scripts/visual/check-theme.mjs --contrast` → Expected: PASS. 실패 쌍이 있으면 해당 전경색만 같은 색상(hue) 안에서 어둡게 조정 후 표 값도 갱신.
- [ ] **Step 5:** `npm run build -w @celine/web && node apps/web/scripts/visual/check-theme.mjs --css apps/web/build/client/assets/root-*.css` → Expected: PASS.
- [ ] **Step 6: Commit**
```bash
git add apps/web/app/app.css apps/web/scripts/visual/check-theme.mjs apps/web/package.json
git commit -m "feat(web): 라이트 에디토리얼 토큰으로 교체, 다크 가드레일·격자 장식 제거"
```

### Task 3: 공통 셸·컴포넌트 전환 (사이드바·상단바·카드·로고)

**Files:**
- Modify: `apps/web/app/components/Sidebar.tsx`, `TopBar.tsx`, `ui.tsx`, `feed-card.tsx`, `radar/cards.tsx`, `radar/PlayerModal.tsx`, `radar/AccountManager.tsx`
- Modify: `apps/web/app/lib/brand-assets.ts`, `apps/web/app/lib/platform.ts`(X 점만), `apps/web/app/root.tsx`

**Interfaces:**
- Consumes: Task 2 토큰.
- Produces: 사이드바 로고 = `font-display` 세리프 "Beauty Radar"(서브타이틀 "Intelligence Platform" 줄 삭제), 아이콘 박스는 `bg-surface border-outline-variant text-primary`.

치환 규칙(이 Task와 Task 4·5 공통):
| 다크 전제 | 라이트 |
|---|---|
| `bg-[#1C1C1C]`, `bg-[#111111]`, `bg-[#17171A]` 등 어두운 면 | `bg-surface`(카드·패널) / `bg-background`(페이지·바) |
| `text-white`(일반 글자) | `text-on-surface` |
| `text-white/70~90` | `text-on-surface-variant` |
| `text-white/40~60` | `text-outline` |
| `bg-white/2~10` | `bg-surface-container-low` (hover는 `hover:bg-surface-container`) |
| `border-white/5~20`, `border-[#2C2C2C]`, `border-[#3A3A3A]` | `border-outline-variant` |
| `divide-white/5` | `divide-outline-variant` |
| `[#C8A45D]`, `[#D8C28A]`(텍스트·테두리·링·배경) | `primary`(배경 위 글자는 `on-primary`), 틴트 배경은 `primary-container` + `on-primary-container` |
| `text-black`(금색 위 글자) | `text-on-primary` |
| `bg-[#F4F4F4]` 로고 플레이트 | `bg-surface border border-outline-variant` |
| `text-[#1C1C1C]`(플레이트 위 이니셜) | `text-on-surface` |
| `.surface-grid` + 그라데이션 장식 | 제거, `bg-surface-container-low` 단색 |
| 큰 그림자 `shadow-[0_10px_24px_rgba(0,0,0,0.28)]` 류 | `shadow-xs` 또는 제거 |
| `uppercase`, `tracking-widest` | 제거(문장형) |

- [ ] **Step 1:** 위 파일에 치환 규칙 적용. `ui.tsx`의 그라데이션 썸네일 배경(`bg-linear-to-br ${g}` + `surface-grid`)은 단색 `bg-surface-container-low` + 가운데 형식 아이콘(기존 아이콘만 사용).
- [ ] **Step 2:** `node apps/web/scripts/visual/check-theme.mjs --classes` 실행 → Expected: 이 Task 파일들에서 위반 0건(나머지 파일 위반은 남아 있어도 됨 — 출력에서 이 Task 파일 경로가 없어야 함).
- [ ] **Step 3:** `npm run typecheck -w @celine/web` → Expected: 에러 0.
- [ ] **Step 4:** `bash apps/web/scripts/visual/run.sh t3` → `desktop/home.png`·`mobile/home.png`를 열어 사이드바·상단바·모바일 하단 내비가 라이트, 로고가 세리프인지 확인. `run.sh compare before t3`에서 모든 페이지 **높이 동일**(로고 서브타이틀 삭제로 사이드바 내부만 변화, 페이지 높이엔 영향 없음).
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/components apps/web/app/lib/brand-assets.ts apps/web/app/lib/platform.ts apps/web/app/root.tsx
git commit -m "feat(web): 셸·공통 컴포넌트 라이트 전환, 세리프 워드마크"
```

### Task 4: 페이지 전환 + 대문자 라벨 제거

**Files:**
- Modify: `apps/web/app/routes/summary.tsx`, `brands.tsx`, `brand-detail.tsx`, `winning-ads.tsx`, `feed.tsx`, `item.tsx`, `trends.tsx`, `calendar.tsx`, `radar.tsx`, `admin-runs.tsx`, `admin-users.tsx`

**Interfaces:**
- Consumes: Task 3 치환 규칙.

- [ ] **Step 1:** 치환 규칙 적용. `uppercase`/`tracking-*`가 붙어 있던 영문 라벨은 한국어 문장형으로: `Summary Dashboard`→`요약`, `Priority Alerts`→`우선 확인`, `Format Mix`→`콘텐츠 형식`, `Activity Mix`→`주간 게시 빈도`, `크로스 플랫폼` 등 이미 한국어인 라벨은 대문자 클래스만 제거. 표 헤더(`th`)도 대문자 클래스 제거.
- [ ] **Step 2:** `node apps/web/scripts/visual/check-theme.mjs --classes` → Expected: `login.tsx`, `signup.tsx` 외 위반 0건.
- [ ] **Step 3:** `npm run typecheck -w @celine/web` → 에러 0.
- [ ] **Step 4:** `bash apps/web/scripts/visual/run.sh t4` → `compare before t4`: 모든 페이지 높이 차이 **±24px 이내**(라벨 한 줄 높이 변화 허용). 초과 페이지는 diff 이미지로 원인 확인 후 수정. `desktop/{home,feed,winning-ads,admin_runs}.png`를 열어 다크 잔재(검은 패널·흰 글자 대비 반전) 없는지 확인.
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/routes
git commit -m "feat(web): 페이지 라이트 전환, 대문자·자간 라벨을 문장형으로"
```

### Task 5: 로그인·가입 화면 전환

**Files:**
- Modify: `apps/web/app/routes/login.tsx`, `apps/web/app/routes/signup.tsx`

**Interfaces:**
- Consumes: Task 3 치환 규칙, `font-display`.

- [ ] **Step 1:** `const GOLD = "#C8A45D"`와 `style={{ color: GOLD }}` 사용처를 토큰 클래스(`text-primary`)로 치환하고 상수 삭제. 좌측 다크 패널(`#0F0F11`·`#141416` 등)은 `bg-surface-container-low` 단색, 우측 폼은 `bg-background`. 로고는 `<span class="font-display">Beauty Radar</span>` 단일 워드마크(금색/흰색 2톤 → "Beauty"만 `text-primary`). 폼 로직·`name` 속성·action 불변.
- [ ] **Step 2:** `node apps/web/scripts/visual/check-theme.mjs` (인자 없음, 셋 다) → Expected: PASS(`--css`는 빌드 후 경로 자동 탐색: `build/client/assets/root-*.css`, 없으면 건너뛰고 경고).
- [ ] **Step 3:** `npm run typecheck -w @celine/web` → 에러 0.
- [ ] **Step 4:** `bash apps/web/scripts/visual/run.sh t5` → `desktop/login.png`, `mobile/login.png`, `signup.png` 확인: 입력칸 placeholder·입력 글자 보임, 버튼 로즈+흰 글자, 높이 `compare before t5`에서 동일.
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/routes/login.tsx apps/web/app/routes/signup.tsx
git commit -m "feat(web): 로그인·가입 화면 라이트 전환"
```

### Task 6: 전체 검증 → 사용자 확인 → 배포

**Files:** 없음(검증·배포만). 문제 발견 시 해당 Task 파일 수정 후 그 Task의 커밋 규칙으로 커밋.

- [ ] **Step 1:** `npm run typecheck -w @celine/web && (cd apps/collector && npx tsc --noEmit -p .) && npm test -w @celine/collector && npm run build -w @celine/web && node apps/web/scripts/visual/check-theme.mjs`
  Expected: 타입 에러 0, `Tests 32 passed`, 빌드 성공, 테마 검사 PASS.
- [ ] **Step 2:** `bash apps/web/scripts/visual/run.sh final && bash apps/web/scripts/visual/run.sh compare before final`
  Expected: 모든 페이지 높이 차이 ±24px 이내(Task 4 허용치). 데스크톱·모바일 24장 전부 육안 검토: 다크 잔재 없음, 로고 플레이트 경계 보임, 상태 칩 읽힘, 한국어 어절 중간 줄바꿈 없음.
- [ ] **Step 3:** `cd apps/web && npx wrangler deploy --dry-run --config build/server/wrangler.json` → Expected: `Total Upload` 출력, 에러 없음.
- [ ] **Step 4:** 사용자에게 `final/desktop/home.png`, `final/desktop/feed.png`, `final/mobile/home.png`, `final/desktop/login.png`를 보여주고 배포 승인 요청. **승인 전 배포 금지.**
- [ ] **Step 5:** 승인 후 `git push origin main` → `CLOUDFLARE_ACCOUNT_ID=9a77643c4c0fb6cdb49bacdfbdcda1d5 npm run deploy -w @celine/web` → 운영 `/login` 200, 제목 "Beauty Radar · 로그인", CSS에 `#faf8f5`(또는 `--color-background:#faf8f5`) 포함 확인.
