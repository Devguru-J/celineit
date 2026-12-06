# Beauty Radar 개편 2단계 — 요약 브리핑 + 매거진 커버 로그인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 요약(`/`) 화면을 "최근 수집 기준 신규 광고·신규 게시물·꺼진 광고·장기 집행 + 이번 주 트렌드" 브리핑으로 바꾸고, 로그인 화면을 매거진 커버(A안)로 만든다.

**Architecture:** 브리핑 데이터는 새 모듈 `briefing.server.ts`의 `getBriefing(db, now)` 한 함수가 만든다(DB를 인자로 받아 pglite로 테스트). 정의는 스펙 §7을 그대로 따른다: "신규"는 `ad_presence_daily` 최초 관측일, 기준일은 매체별 최근 성공 수집일. 요약 라우트는 이 결과로 새 UI를 그리고, 기존 팔로워 성장·브랜드 경쟁력은 하단 보조 영역으로 내린다. 로그인은 DB 없이 정적 브랜드 배너로 표지를 구성한다.

**Tech Stack:** React Router 8, Tailwind 4, drizzle-orm 0.45, vitest 5 + `@celine/db/testing`(pglite), Cloudflare Workers.

**Spec:** `docs/superpowers/specs/2026-12-06-beauty-radar-redesign-design.md` (§5.1, §5.4, §5.5, §6 "2단계", §7)

## Global Constraints

- 스펙 §7 정의를 정확히 따른다 — 신규 광고 = `min(ad_presence_daily.date)` == Meta 기준일; 꺼진 광고 = 기준일에 `was_active=false` 행; 장기 집행 = `is_active` && `days_active >= 14`; 기준일 = 매체별 `collection_runs.status='done'` 최신 `finished_at`의 JST 날짜; "오늘" 시간대 JST.
- 신규 게시물 = Instagram·TikTok·X 게시물 중 `posted_at` > 해당 매체 **직전** 성공 수집 시각(최신 성공 수집일보다 이전 날짜의 마지막 `finished_at`), 없으면 최신 성공 수집 − 48시간, 그것도 없으면 `now` − 48시간.
- 신규 광고 정렬: 변형 수 내림차순(없음은 뒤) → 집행 일수 내림차순 → `first_seen` 최신순. 신규 게시물 정렬: 최신 `likes+comments+views` 내림차순.
- 할인 언급 정규식(스펙 고정): `/\d+%\s*OFF|割引|セール|限定|半額|ポイント/i`.
- 수집기(collector)·스키마·마이그레이션 변경 금지.
- Meta가 공개하지 않는 지표(노출·지출·CTR) 추정 표기 금지. 로그인 화면은 DB 조회 금지, 수치 캡션 금지(스펙 §5.5).
- 1단계 규칙 유지: `node apps/web/scripts/visual/check-theme.mjs` PASS(다크 색·대문자 라벨·이모지 신규 추가 금지), 새 Material Symbols 아이콘 금지(서브셋에 있는 것만: `public/fonts/ICONS.txt`).
- 라우트 URL 불변. 요약 loader의 반환 형태는 바뀌어도 됨(사용처는 `summary.tsx` 한 곳).

## Review Focus

1. **수집이 한 번도 없거나 Meta 수집이 실패만 한 상태** — 기준일이 없으면 신규 광고 0, 화면은 빈 상태 문구 + 데이터 품질 배너(크래시·NaN 금지) → Task 1 테스트 `empty database`·`no done run`.
2. **이틀 주기 Meta에서 "오늘" 수집이 없는 아침** — 기준일이 전날이어도 신규 광고가 보여야 함 → Task 1 테스트 `meta base is previous done day`.
3. **변형 수가 없는(null) 오래된 광고가 다수** — 정렬에서 뒤로, 배지 미표시 → Task 1 `sort` 테스트, Task 2 카드에서 null이면 배지 생략.
4. **이미지 없는 광고/게시물 카드** — 브리핑의 큰 소재 카드가 비어 보이지 않게 카피를 크게 보여주는 폴백 → Task 2 스크린샷 확인(시드에 미디어 없는 행 포함).
5. **모바일 390px** — 4개 숫자·카드 그리드·로그인 표지가 깨지지 않음 → Task 2·3 모바일 스크린샷 확인.

---

### Task 1: `getBriefing(db, now)` 데이터 모듈 + 테스트

**Files:**
- Create: `apps/web/app/lib/briefing.server.ts`
- Create: `apps/web/test/briefing.test.ts`
- Create: `apps/web/vitest.config.ts` (alias `~` → `./app`, include `test/**/*.test.ts`, timeout 30000)
- Modify: `apps/web/package.json` (devDependency `vitest` `^5.1.2`, script `"test": "vitest run"`)
- Modify: `apps/web/app/lib/queries.server.ts:58` — `firstMediaByOwner`에 `db: Database = getDb()` 3번째 인자 추가 후 `export`

**Interfaces:**
- Produces (from `briefing.server.ts`):
```ts
export type BriefAd = { id: string; brand: string; brandSlug: string; platform: Platform; copy: string | null;
  format: "image" | "video" | "carousel" | null; imageUrl: string | null; daysActive: number;
  variantCount: number | null; firstSeenByUs: string; isActive: boolean };
export type BriefPost = { id: string; brand: string; platform: Platform; caption: string | null;
  format: "image" | "video" | "carousel" | null; imageUrl: string | null; postedAt: string;
  likes: number | null; comments: number | null; views: number | null };
export type Briefing = {
  today: string;                                    // JST YYYY-MM-DD
  base: Partial<Record<Platform, string>>;          // 매체별 기준일(JST YYYY-MM-DD), 성공 수집 없으면 키 없음
  counts: { newAds: number; newPosts: number; stoppedAds: number; longRunning: number };
  newAds: BriefAd[];       // 최대 12
  newPosts: BriefPost[];   // 최대 12
  stoppedAds: BriefAd[];   // 최대 6
  longRunning: BriefAd[];  // 최대 6, days_active 내림차순
  trends: { formatShare: { format: "image" | "video" | "carousel"; pct: number }[];   // 합 100(반올림 오차 허용), 최근 7일 활성 광고
            discount: { matched: number; total: number };                            // 같은 모집단
            hashtags: { tag: string; count: number }[] };                            // 최근 7일 게시물 상위 8
  stale: { platform: Platform; lastDone: string | null }[];  // ACTIVE_PLATFORMS 중 기준일이 없거나 meta_ads는 3일, 그 외 2일보다 오래된 것
};
export async function getBriefing(db: Database, now?: Date): Promise<Briefing>;
```
- 변형 수는 `ads.raw.collationCount`(숫자이고 > 1일 때만, `queries.server.ts:1320`과 같은 규칙).

- [ ] **Step 1: 테스트 작성** — `apps/web/test/briefing.test.ts`, 각 테스트는 `createTestDb()`로 새 DB, 고정 `now = new Date("2026-12-06T03:00:00Z")`(JST 12:00). 행 삽입 헬퍼(브랜드·계정·광고·presence·run·게시물·지표)는 테스트 파일 안에 둔다.
  - `empty database`: `counts` 전부 0, 배열 빈 값, `stale` 길이 4(ACTIVE_PLATFORMS 전부, `lastDone: null`).
  - `new ad is first observed on meta base day, not Meta start date`: Meta 성공 run `finished_at 2026-12-06T02:00Z`; 광고 X는 `first_seen 2026-12-01`(Meta 시작일)인데 presence 첫 행이 `2026-12-06` → `newAds`에 X 포함, `firstSeenByUs === "2026-12-06"`; 광고 Y는 presence가 `2026-12-04`부터 → 미포함. `counts.newAds === 1`.
  - `meta base is previous done day`: Meta 성공 run이 `2026-12-04T03:10Z`뿐이고 `2026-12-06` run은 `status='error'` → `base.meta_ads === "2026-12-04"`, presence 첫 행이 `2026-12-04`인 광고가 신규로 잡힘.
  - `stopped ad`: 기준일 `2026-12-06`에 `was_active=false` presence → `counts.stoppedAds === 1`, `stoppedAds[0].isActive === false`.
  - `long running threshold`: 활성 `days_active` 13 → 제외, 14 → 포함, 비활성 30 → 제외.
  - `new ad sort`: 같은 기준일 신규 광고 3개 — collationCount 4 / 2 / 없음 → 순서 4, 2, null; collationCount 같은 둘은 days_active 큰 쪽 먼저. `variantCount` 1인 광고는 `null`로 노출.
  - `new posts use previous done run`: Instagram 성공 run `2026-12-05T03:00Z`, `2026-12-06T03:00Z` → 기준 시각 `2026-12-05T03:00Z`; `posted_at 2026-12-05T10:00Z`(반응 합 500) 포함, `2026-12-04T23:00Z` 제외; 두 번째 포함 게시물(반응 합 900)이 첫 번째로 정렬.
  - `trends`: 최근 7일 활성 광고 4개(image 2, video 1, carousel 1, 카피 중 "20%OFF", "限定" 2건) → `formatShare` image 50 / video 25 / carousel 25, `discount {matched:2,total:4}`; 게시물 caption `#鎮静 #毛穴`, `#鎮静` → hashtags 첫 항목 `{tag:"#鎮静",count:2}`.
  - `stale platforms`: meta_ads 성공 run `2026-12-02`(4일 전) → stale에 포함(`lastDone "2026-12-02"`), instagram `2026-12-05` → 미포함.
- [ ] **Step 2:** `npm install -D vitest@^5.1.2 -w @celine/web`, `vitest.config.ts`·스크립트 추가 후 `npm test -w @celine/web` → Expected: FAIL (`getBriefing` 모듈 없음).
- [ ] **Step 3:** `briefing.server.ts` 구현. 기준일·신규 판정은 SQL(drizzle)로, 정렬·트렌드 집계는 TS로 해도 된다. 이미지 URL은 `firstMediaByOwner(kind, ids, db)` 재사용. JST 날짜 변환은 `queries.server.ts`의 `jstDateStr`와 같은 방식(+9h)으로 모듈 안에 둔다.
- [ ] **Step 4:** `npm test -w @celine/web` → Expected: 9 passed. `npm run typecheck -w @celine/web` → 에러 0.
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/lib/briefing.server.ts apps/web/app/lib/queries.server.ts apps/web/test apps/web/vitest.config.ts apps/web/package.json package-lock.json
git commit -m "feat(web): 브리핑 데이터 모듈 getBriefing (최근 수집 기준 신규·꺼짐·장기·트렌드)"
```

### Task 2: 요약 화면을 브리핑 UI로 교체

**Files:**
- Create: `apps/web/app/components/briefing.tsx` — `BriefingAdCard`, `BriefingPostCard`, `BriefingStat`
- Modify: `apps/web/app/routes/summary.tsx` (loader·화면 전면 교체; 브랜드 경쟁력 표·팔로워 성장 JSX는 하단 "브랜드 현황" 보조 영역으로 이동)
- Modify: `apps/web/app/lib/queries.server.ts` — `getRecentChanges`, `buildDashboardAlerts`, `getDashboardAlerts`와 그 전용 타입·상수 삭제(사용처가 `summary.tsx`뿐임을 확인함)
- Modify: `apps/web/scripts/visual/seed.sql` — 브리핑이 채워지도록: Meta 성공 run `now()-1h`, 광고 i=1,2는 presence 첫 행 = 오늘(JST), i=8은 오늘 `was_active=false`, 나머지는 기존처럼 최근 7일; IG/TikTok/X 성공 run `now()-1h`와 `now()-25h`; 광고 일부(i=3,4)는 미디어 없음 유지

**Interfaces:**
- Consumes: Task 1 `getBriefing`, `Briefing`, `BriefAd`, `BriefPost`.
- Produces: `BriefingAdCard({ ad }: { ad: BriefAd })`, `BriefingPostCard({ post }: { post: BriefPost })`, `BriefingStat({ label, value, tone }: { label: string; value: number; tone?: "primary" | "default" })`.

화면 구성(스펙 §5.1·§5.4, 위→아래):
1. 머리: `12월 6일 (토) 브리핑` + 기준 줄 `기준: Meta 12/5 수집 · SNS 12/6 수집`(기준일 없으면 "수집 기록 없음"). `stale`이 있으면 그 아래 작은 경고 배너(`bg-warning/10 text-warning`, 아이콘 `sync_problem`): "Meta 수집이 3일째 갱신되지 않았습니다" 형식.
2. 숫자 4개: 신규 광고(로즈 강조) · 신규 게시물 · 꺼진 광고 · 장기 집행 중.
3. "신규 광고" 카드 그리드(desktop 3열, mobile 1열): 소재 이미지 크게(4:5 또는 1:1), 브랜드·매체, 카피 2줄, 배지 `신규` · `N일째 집행` · `변형 N`(null이면 생략). 이미지 없으면 카피를 카드 본문에 크게(최대 4줄) + 형식 아이콘. 카드 클릭 → `/item/ad/:id`.
4. "신규 게시물" 카드 그리드(같은 규칙, 배지: 매체 · 좋아요 · 댓글 · 조회수, 클릭 → `/item/post/:id`).
5. 하단 3열: "이번 주 트렌드"(형식 비율 막대 · 할인 언급 `matched/total` · 해시태그 칩) / "오래 살아남은 광고" Top 6 목록 / "꺼진 광고" 목록. 빈 목록은 한 줄 빈 상태 문구.
6. 보조 영역 "브랜드 현황": 기존 브랜드 경쟁력 표 + 팔로워 성장(코드 이동, 동작 동일).
- 빈 상태: `counts.newAds === 0`이면 신규 광고 영역에 "기준 수집에서 새로 발견된 광고가 없습니다" 문구.

- [ ] **Step 1:** 시드 수정 후 `bash apps/web/scripts/visual/run.sh s2-before`(현재 화면, 시드 변경 반영 기준) 캡처.
- [ ] **Step 2:** `briefing.tsx` 컴포넌트와 `summary.tsx` 교체, 미사용 쿼리 삭제.
- [ ] **Step 3:** `npm run typecheck -w @celine/web && npm test -w @celine/web && node apps/web/scripts/visual/check-theme.mjs` → Expected: 에러 0, 9 passed, PASS.
- [ ] **Step 4:** `bash apps/web/scripts/visual/run.sh s2` → `desktop/home.png`, `mobile/home.png` 확인: 머리·기준 줄·숫자 4개(시드 기준 신규 광고 6 = 브랜드 3 × i=1,2)·카드 그리드·트렌드·보조 영역 렌더, 이미지 없는 카드가 카피로 채워짐, 모바일에서 가로 넘침 없음. `TOL=100000 bash apps/web/scripts/visual/run.sh compare s2-before s2`로 홈 외 페이지 높이가 동일한지(홈만 변경) 확인 — 홈 외 HEIGHT-MISMATCH 없어야 함.
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/components/briefing.tsx apps/web/app/routes/summary.tsx apps/web/app/lib/queries.server.ts apps/web/scripts/visual/seed.sql
git commit -m "feat(web): 요약을 아침 브리핑으로 — 신규 광고·게시물 큰 소재 카드, 트렌드, 장기·꺼진 광고"
```

### Task 3: 로그인 매거진 커버 (A안)

**Files:**
- Modify: `apps/web/app/routes/login.tsx` (좌측 패널 마크업 교체, 폼·action·loader 불변)

**Interfaces:**
- Consumes: 정적 이미지 `/brand-banners/anua.jpg`, `/brand-banners/vt-cosmetics.jpg`, `/brand-banners/manyo.jpg`, `/brand-banners/medicube.png`; 토큰 `font-display`, `text-primary`.
- Produces: `issueLine(now: Date): { vol: number; dateLabel: string }` — 같은 파일 안 순수 함수. `vol = JST 오늘 - 2026-06-27 일수 + 1`, `dateLabel = "2026년 12월 6일"` 형식.

구성(스펙 §5.5): 상단 날짜·호수 줄(`Vol. {vol} · {dateLabel} 브리핑` 좌 / `Japan · K-Beauty` 우) + 2px 검은 줄, 큰 세리프 워드마크(`Beauty` 줄바꿈 `Radar` — Radar는 `text-primary italic`, 약 96px, 자간 -0.03em), 카피 "경쟁사가 어젯밤 낸 광고,\n오늘 아침 가장 먼저." + 설명 한 줄, 브랜드 이미지 4장 에디토리얼 그리드(큰 1 + 정사각 2 + 가로 1), 캡션 "브랜드 · 매체"만. 우측 폼 버튼 문구 "오늘의 브리핑 보기 →"(제출 중 "확인 중…" 유지). 모바일(<lg): 그리드·큰 워드마크 숨김, 폼 위에 축약 마스트헤드(날짜 줄 + 세리프 워드마크 28px).

- [ ] **Step 1: 테스트 작성** — `apps/web/test/login-issue.test.ts`: `issueLine(new Date("2026-12-06T03:00:00Z"))` → `{ vol: 163, dateLabel: "2026년 12월 6일" }`; `issueLine(new Date("2026-06-26T16:00:00Z"))`(JST 6/27 01:00) → `vol: 1`.
- [ ] **Step 2:** `npm test -w @celine/web` → Expected: FAIL (`issueLine` 없음).
- [ ] **Step 3:** `issueLine`을 `login.tsx`에서 export하고 좌측 패널 구현.
- [ ] **Step 4:** `npm test -w @celine/web` → Expected: 11 passed; `npm run typecheck -w @celine/web && node apps/web/scripts/visual/check-theme.mjs` → 에러 0, PASS. `bash apps/web/scripts/visual/run.sh s3` → `desktop/login.png`·`mobile/login.png` 확인(이미지 4장 로드, 워드마크·폼 겹침 없음, 모바일 축약 마스트헤드), `compare s2 s3`에서 login 외 페이지 HEIGHT-MISMATCH 없음.
- [ ] **Step 5: Commit**
```bash
git add apps/web/app/routes/login.tsx apps/web/test/login-issue.test.ts
git commit -m "feat(web): 로그인 매거진 커버 — 세리프 표지·호수·브랜드 에디토리얼 그리드"
```

### Task 4: 전체 검증 → 사용자 확인 → 배포

**Files:** 없음(문제 발견 시 해당 Task 파일 수정·커밋).

- [ ] **Step 1:** `npm run typecheck -w @celine/web && (cd apps/collector && npx tsc --noEmit -p .) && npm test -w @celine/web && npm test -w @celine/collector && npm run build -w @celine/web && node apps/web/scripts/visual/check-theme.mjs` → Expected: 에러 0, web 11 passed, collector 32 passed, 빌드 성공, PASS.
- [ ] **Step 2:** `bash apps/web/scripts/visual/run.sh s2-final && TOL=0 bash apps/web/scripts/visual/run.sh compare s3 s2-final` → Expected: 높이 동일(exit 0). 데스크톱·모바일 home·login 육안 검토.
- [ ] **Step 3:** `cd apps/web && npx wrangler deploy --dry-run --config build/server/wrangler.json` → `Total Upload` 출력.
- [ ] **Step 4:** 사용자에게 `s2-final/desktop/home.png`, `s2-final/mobile/home.png`, `s2-final/desktop/login.png`, `s2-final/mobile/login.png`를 보여주고 승인 요청. **승인 전 main 병합·push·배포 금지.**
- [ ] **Step 5:** 승인 후 main fast-forward 병합 → `git push origin main` → `CLOUDFLARE_ACCOUNT_ID=9a77643c4c0fb6cdb49bacdfbdcda1d5 npm run deploy -w @celine/web` → 운영 `/login` 200·HTML에 "오늘의 브리핑 보기" 포함 확인.
