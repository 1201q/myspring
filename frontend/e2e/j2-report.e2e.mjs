import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const FRONTEND_DIR = fileURLToPath(new URL("../", import.meta.url));
const REPO_ROOT = path.resolve(FRONTEND_DIR, "..");
const PORT = Number(process.env.E2E_PORT || 5183);
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function loadPlaywright() {
  for (const specifier of ["playwright", "playwright-core"]) {
    try {
      return await import(specifier);
    } catch {}
  }
  const localFallback = path.join(REPO_ROOT, "data/subway-browser/node_modules/playwright");
  if (fs.existsSync(localFallback)) {
    const require = createRequire(import.meta.url);
    return require(localFallback);
  }
  throw new Error(
    "Playwright not found. Install playwright-core/playwright or run in an environment with Playwright available.",
  );
}

function resolveBrowserExecutable() {
  if (process.env.E2E_BROWSER_PATH && fs.existsSync(process.env.E2E_BROWSER_PATH)) {
    return process.env.E2E_BROWSER_PATH;
  }
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite dev server did not respond at ${url} within ${timeoutMs}ms`);
}

function startViteServer() {
  const child = spawn(
    process.execPath,
    [path.join(FRONTEND_DIR, "node_modules/vite/bin/vite.js"), "--port", String(PORT), "--strictPort"],
    { cwd: FRONTEND_DIR, stdio: ["ignore", "pipe", "pipe"] },
  );
  let logs = "";
  child.stdout.on("data", (chunk) => (logs += chunk.toString()));
  child.stderr.on("data", (chunk) => (logs += chunk.toString()));
  return { child, getLogs: () => logs };
}

async function openDesktopPanel(page) {
  await page.waitForSelector('#rank-panel, button[aria-controls="rank-panel"]', { timeout: 20000 });
  if (!(await page.locator("#rank-panel").isVisible().catch(() => false))) {
    await page.locator('button[aria-controls="rank-panel"]').click();
  }
}

async function waitForJ2Ready(page, titlePart, timeout = 15000) {
  await page.waitForFunction(
    (expected) => {
      const panel = document.querySelector("#rank-panel");
      if (!panel || !panel.querySelector('[data-chapter="summary"]')) return false;
      if (!expected) return true;
      const heading = panel.querySelector("header h2, [class*='titleGroup'] h2");
      return Boolean(heading?.textContent?.includes(expected));
    },
    titlePart,
    { timeout },
  );
}

async function measureHorizontalOverflow(page) {
  return page.evaluate(() => {
    const panel = document.querySelector("#rank-panel");
    const scroller = panel?.querySelector(".dn-scroll[data-preserve-scroll]") || panel;
    return {
      panelWidth: Math.round(panel.getBoundingClientRect().width),
      scrollWidth: scroller.scrollWidth,
      clientWidth: scroller.clientWidth,
    };
  });
}

function attachErrorGuards(page, errors) {
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
}

let vite;
let browser;

before(async () => {
  vite = startViteServer();
  try {
    await waitForServer(BASE_URL);
  } catch (err) {
    throw new Error(`${err.message}\nVite logs:\n${vite.getLogs()}`, { cause: err });
  }
  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable();
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ["--disable-gpu-sandbox", "--no-sandbox"],
  });
});

after(async () => {
  if (browser) await browser.close();
  if (vite?.child) {
    vite.child.kill("SIGTERM");
    if (process.platform === "win32" && vite.child.pid) {
      spawn("taskkill", ["/pid", String(vite.child.pid), "/f", "/t"], { stdio: "ignore" });
    }
  }
});

test(
  "E2E: 3단계 탐색, 고정 헤더 좌표, 312px 가로 넘침 0, 일반구 3단계 뒤로가기",
  { timeout: 60000 },
  async () => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    attachErrorGuards(page, errors);
    try {
      await page.goto(`${BASE_URL}/?reportUI=j2`, { waitUntil: "domcontentloaded" });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "서울");

      const seoulKpis = await page.locator("#rank-panel dl dd").allTextContents();
      assert.equal(seoulKpis[0], "239,557곳");

      // Fixed header coordinates must stay constant across scroll 0, 30, 400px.
      const headerPositions = await page.evaluate(async () => {
        const panel = document.querySelector("#rank-panel");
        const scroller = panel.querySelector(".dn-scroll[data-preserve-scroll]");
        const h2 = panel.querySelector("header h2");
        const read = () => Math.round(h2.getBoundingClientRect().top);
        const tops = [];
        for (const y of [0, 30, 400, 0]) {
          scroller.scrollTop = y;
          scroller.dispatchEvent(new Event("scroll"));
          await new Promise((r) => requestAnimationFrame(r));
          tops.push(read());
        }
        return tops;
      });
      assert.equal(new Set(headerPositions).size, 1, `header top shifted: ${headerPositions}`);

      const overflow = await measureHorizontalOverflow(page);
      assert.equal(overflow.panelWidth, 312);
      assert.ok(overflow.scrollWidth <= overflow.clientWidth, JSON.stringify(overflow));

      // Seoul -> Jongno -> Gahoe
      const showMoreSeoul = page.locator('#rank-panel [data-chapter="하위 지역"] button', {
        hasText: "나머지",
      });
      if (await showMoreSeoul.isVisible().catch(() => false)) await showMoreSeoul.click();
      await page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "종로구" }).first().click();
      await waitForJ2Ready(page, "종로구");
      assert.equal((await page.locator("#rank-panel dl dd").allTextContents())[0], "10,230곳");

      const showMoreJongno = page.locator('#rank-panel [data-chapter="하위 지역"] button', {
        hasText: "나머지",
      });
      if (await showMoreJongno.isVisible().catch(() => false)) await showMoreJongno.click();
      await page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "가회동" }).first().click();
      await waitForJ2Ready(page, "가회동");
      assert.equal((await page.locator("#rank-panel dl dd").allTextContents())[0], "317곳");
      assert.ok(page.url().includes("report=1111060000"));

      // General gu 3-step back: Gyeonggi -> Suwon -> Yeongtong-gu -> Dong -> 3x back
      await page.goto(`${BASE_URL}/?region=gyeonggi&area=41110&reportUI=j2`, {
        waitUntil: "domcontentloaded",
      });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "수원");
      await page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "영통구" }).first().click();
      await waitForJ2Ready(page, "영통구");
      await page.locator('#rank-panel [data-chapter="하위 지역"] button').first().click();
      await page.waitForFunction(
        () => location.search.includes("report="),
        null,
        { timeout: 10000 },
      );

      await page.locator('#rank-panel button[aria-label*="돌아가기"]').click();
      await waitForJ2Ready(page, "영통구");
      await page.locator('#rank-panel button[aria-label*="돌아가기"]').click();
      await waitForJ2Ready(page, "수원");
      await page.locator('#rank-panel button[aria-label*="돌아가기"]').click();
      await waitForJ2Ready(page, "경기");

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  "E2E: 교차 권역 점프, 통합 검색, 공유 URL(temp=1) 및 무효 링크 복구",
  { timeout: 60000 },
  async () => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    attachErrorGuards(page, errors);
    try {
      await page.goto(`${BASE_URL}/?region=gyeonggi&reportUI=j2`, { waitUntil: "domcontentloaded" });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "경기");

      // Cross-region jump via Comparison chapter
      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "지역 비교" }).click();
      const firstPeer = page.locator('#rank-panel [data-chapter="지역 비교"] details').first();
      await firstPeer.locator("summary").click();
      const jumpBtn = firstPeer.locator("button", { hasText: "리포트 보기" });
      const targetName = (await jumpBtn.textContent()).replace(/\s*리포트 보기.*/, "").trim();
      await jumpBtn.click();
      await waitForJ2Ready(page, targetName);
      assert.ok(!page.url().includes("region=gyeonggi"));

      // Cross-region search jump -> 가회동
      await page.locator('button:has-text("지역 · 상호명 검색")').first().click();
      await page.locator('input[type="search"]').first().fill("가회동");
      const option = page.locator('[role="option"], [role="listbox"] button', { hasText: "가회동" }).first();
      await option.waitFor({ state: "visible", timeout: 10000 });
      await option.click();
      await waitForJ2Ready(page, "가회동");
      assert.ok(page.url().includes("report=1111060000"));

      // Shared URL with temp=1
      await page.goto(`${BASE_URL}/?region=seoul&area=11110&report=1111060000&temp=1&reportUI=j2`, {
        waitUntil: "domcontentloaded",
      });
      await waitForJ2Ready(page, "가회동");
      const flowText = await page.locator('#rank-panel [data-chapter="상권 변화"]').textContent();
      assert.ok(flowText?.includes("한시 점포 포함"));

      // Invalid dong link recovery
      await page.goto(`${BASE_URL}/?region=seoul&report=9999999999&reportUI=j2`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForFunction(() => !location.search.includes("report=9999999999"), null, {
        timeout: 15000,
      });
      assert.ok(!page.url().includes("report=9999999999"));

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  "E2E: 역·상권 순위 포털 왕복과 스크롤·패널 재열기 위치 복원",
  { timeout: 60000 },
  async () => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    attachErrorGuards(page, errors);
    try {
      await page.goto(`${BASE_URL}/?region=seoul&area=11110&reportUI=j2`, {
        waitUntil: "domcontentloaded",
      });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "종로구");

      // Enable subway and commercial-rent layers for external rank portals.
      const subwayToggle = page.locator('label:has-text("지하철 노선"), button:has-text("지하철 노선")').first();
      if (await subwayToggle.isVisible().catch(() => false)) await subwayToggle.click();
      const rentToggle = page.locator('label:has-text("상가 임대료"), button:has-text("상가 임대료")').first();
      if (await rentToggle.isVisible().catch(() => false)) await rentToggle.click();
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "종로구");

      // Scroll to 업종 구성 and nudge scrollTop.
      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "업종 구성" }).click();
      await page.waitForTimeout(200);
      const beforeRank = await page.evaluate(() => {
        const s = document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]");
        s.scrollTop += 80;
        s.dispatchEvent(new Event("scroll"));
        return Math.round(s.scrollTop);
      });
      assert.ok(beforeRank > 500, `expected scrolled position, got ${beforeRank}`);

      // Enter Rank view -> switch 역 & 상권 portals -> return to J-2.
      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "순위 보기" }).click();
      const subTabs = page.locator('#rank-panel [role="tablist"][aria-label="순위 종류"] button');
      await subTabs.first().waitFor({ state: "visible", timeout: 10000 });
      const labels = await subTabs.allTextContents();
      assert.ok(labels.includes("역"), `missing 역 tab: ${labels}`);
      assert.ok(labels.includes("상권"), `missing 상권 tab: ${labels}`);

      await subTabs.filter({ hasText: "역" }).click();
      await page.waitForTimeout(400);
      await subTabs.filter({ hasText: "상권" }).click();
      await page.waitForTimeout(400);

      await page.locator('#rank-panel button[aria-label="리포트로 돌아가기"]').click();
      await waitForJ2Ready(page, "종로구");
      const afterRank = await page.evaluate(() =>
        Math.round(document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]").scrollTop),
      );
      assert.ok(Math.abs(afterRank - beforeRank) < 30, `rank return scroll drift: ${beforeRank} -> ${afterRank}`);

      // Close panel and reopen -> scroll restored.
      await page.locator('#rank-panel button[aria-label="패널 닫기"]').click();
      await page.locator('button[aria-controls="rank-panel"]').click();
      await waitForJ2Ready(page, "종로구");
      await page.waitForTimeout(200);
      const afterReopen = await page.evaluate(() =>
        Math.round(document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]").scrollTop),
      );
      assert.ok(Math.abs(afterReopen - beforeRank) < 30, `reopen scroll drift: ${beforeRank} -> ${afterReopen}`);

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  "E2E: 모바일(390x844) 단일 헤더, 가로 넘침 0, 순위 복귀 스크롤 및 history.back() 체인",
  { timeout: 60000 },
  async () => {
    const errors = [];
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    attachErrorGuards(page, errors);
    try {
      await page.goto(`${BASE_URL}/?reportUI=j2`, { waitUntil: "domcontentloaded" });
      await page.locator('button:has-text("리포트")').first().click();
      await waitForJ2Ready(page, "서울");

      const headerAudit = await page.evaluate(() => {
        const sheet = document.querySelector("#rank-panel");
        return {
          innerHeaders: sheet.querySelectorAll("header").length,
          closeButtons: sheet.querySelectorAll('button[aria-label*="닫기"]').length,
        };
      });
      assert.equal(headerAudit.innerHeaders, 0, "모바일 바텀시트 안에 중복 <header>가 없어야 한다");
      assert.equal(headerAudit.closeButtons, 1, "모바일 바텀시트에 닫기 버튼이 하나만 있어야 한다");

      const overflow = await measureHorizontalOverflow(page);
      assert.ok(overflow.scrollWidth <= overflow.clientWidth, JSON.stringify(overflow));

      // Seoul -> Jongno -> scroll -> Rank -> browser goBack() preserves scroll.
      const more = page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "나머지" });
      if (await more.isVisible().catch(() => false)) await more.click();
      await page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "종로구" }).first().click();
      await waitForJ2Ready(page, "종로구");

      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "업종 구성" }).click();
      await page.waitForTimeout(200);
      const beforeMobRank = await page.evaluate(() => {
        const s = document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]");
        s.scrollTop += 60;
        s.dispatchEvent(new Event("scroll"));
        return Math.round(s.scrollTop);
      });

      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "순위 보기" }).click();
      await page.waitForSelector('#rank-panel [role="tab"][aria-selected="true"]', { timeout: 10000 });

      await page.goBack();
      await waitForJ2Ready(page, "종로구");
      const afterMobRank = await page.evaluate(() =>
        Math.round(document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]").scrollTop),
      );
      assert.ok(Math.abs(afterMobRank - beforeMobRank) < 30, `mobile rank back drift: ${beforeMobRank} -> ${afterMobRank}`);

      // Drill to Gahoe -> 3x goBack() -> Jongno -> Seoul -> Sheet closed.
      await page.evaluate(() => {
        document.querySelector("#rank-panel .dn-scroll[data-preserve-scroll]").scrollTop = 0;
      });
      const moreDong = page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "나머지" });
      if (await moreDong.isVisible().catch(() => false)) await moreDong.click();
      await page.locator('#rank-panel [data-chapter="하위 지역"] button', { hasText: "가회동" }).first().click();
      await waitForJ2Ready(page, "가회동");

      await page.goBack();
      await waitForJ2Ready(page, "종로구");
      await page.goBack();
      await waitForJ2Ready(page, "서울");
      await page.goBack();
      await page.waitForSelector("#rank-panel", { state: "detached", timeout: 10000 });

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  "E2E: 타 동 호버 불변성 및 네트워크 장애 주입(benchmarks·regional·semas) 복구",
  { timeout: 60000 },
  async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    try {
      // 1. Dong hover invariance
      await page.goto(`${BASE_URL}/?region=seoul&area=11110&report=1111060000&fill=dong&reportUI=j2`, {
        waitUntil: "domcontentloaded",
      });
      await waitForJ2Ready(page, "가회동");
      await page.waitForTimeout(1000);
      const flowBefore = await page.locator('#rank-panel [data-chapter="상권 변화"]').textContent();
      for (const [x, y] of [
        [520, 320],
        [640, 420],
        [760, 380],
      ]) {
        await page.mouse.move(x, y);
        await page.waitForTimeout(200);
      }
      const flowAfter = await page.locator('#rank-panel [data-chapter="상권 변화"]').textContent();
      assert.equal(flowAfter, flowBefore);

      // 2. Network fault injection & recovery
      let failBench = true;
      let failRegional = true;
      let failSemas = true;
      await page.route("**/data/report/*/benchmarks.json", (r) =>
        failBench ? r.abort("failed") : r.continue(),
      );
      await page.route("**/data/report/*/seoul/region-seoul.json", (r) =>
        failRegional ? r.abort("failed") : r.continue(),
      );
      await page.route("**/data/semas-stores/seoul.json", (r) =>
        failSemas ? r.abort("failed") : r.continue(),
      );

      await page.goto(`${BASE_URL}/?reportUI=j2`, { waitUntil: "domcontentloaded" });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "서울");

      const benchBtn = page.locator("#rank-panel button", { hasText: "전국 비교 자료 다시 시도" });
      await benchBtn.waitFor({ state: "visible", timeout: 10000 });
      failBench = false;
      await benchBtn.click();
      await page.locator('#rank-panel [role="slider"]').first().waitFor({ state: "visible", timeout: 10000 });

      await page.locator("#rank-panel summary", { hasText: "목차" }).click();
      await page.locator("#rank-panel details button", { hasText: "상권 변화" }).click();
      const regBtn = page.locator("#rank-panel button", { hasText: "추가 집계 자료 다시 시도" });
      await regBtn.waitFor({ state: "visible", timeout: 10000 });
      failRegional = false;
      await regBtn.click();
      await page.waitForFunction(
        () =>
          document.querySelector('#rank-panel [data-chapter="상권 변화"]')?.textContent?.includes(
            "영업 점포 10년 추이",
          ),
        null,
        { timeout: 10000 },
      );

      await page.locator("#rank-panel summary", { hasText: "전체 상가" }).click();
      const semasBtn = page.locator("#rank-panel button", { hasText: "다시 시도" }).first();
      await semasBtn.waitFor({ state: "visible", timeout: 10000 });
      failSemas = false;
      await semasBtn.click();
      await page.waitForFunction(
        () =>
          document.querySelector('#rank-panel [data-chapter="업종 구성"]')?.textContent?.includes(
            "10대 분류",
          ),
        null,
        { timeout: 10000 },
      );
    } finally {
      await ctx.close();
    }
  },
);

test(
  "E2E(예산 가드): 최대 권역(경기도) 초기 진입 시 전국 일괄 로드 및 강제 full 재생 로드가 발생하지 않는다",
  { timeout: 60000 },
  async () => {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    attachErrorGuards(page, errors);
    const requestedPaths = [];
    let gyeonggiManifest = null;

    page.on("response", async (res) => {
      const url = new URL(res.url());
      if (url.pathname.startsWith("/data/") || url.pathname.includes("/playback/")) {
        requestedPaths.push(url.pathname);
      }
      if (url.pathname.includes("/gyeonggi/") && url.pathname.endsWith("manifest.json") && res.ok()) {
        gyeonggiManifest = await res.json().catch(() => null);
      }
    });

    try {
      await page.goto(`${BASE_URL}/?region=gyeonggi&reportUI=j2`, { waitUntil: "domcontentloaded" });
      await openDesktopPanel(page);
      await waitForJ2Ready(page, "경기");
      await page.waitForTimeout(1500);

      // 1. Report assets: only benchmarks + gyeonggi region file.
      const reportAssets = requestedPaths.filter((p) => p.startsWith("/data/report/"));
      assert.ok(reportAssets.length <= 2, `unexpected report requests: ${reportAssets}`);
      assert.ok(
        reportAssets.every((p) => p.endsWith("/benchmarks.json") || p.includes("/gyeonggi/region-gyeonggi.json")),
        `non-gyeonggi report asset requested: ${reportAssets}`,
      );

      // 2. No other region's static datasets downloaded on initial Gyeonggi load.
      const foreignRegionFiles = requestedPaths.filter(
        (p) =>
          /^\/data\/(permit-metrics|population|dongs|sigungu|semas-stores)\//.test(p) &&
          !p.includes("gyeonggi") &&
          !p.endsWith("source.json"),
      );
      assert.deepEqual(foreignRegionFiles, [], `foreign region files loaded: ${foreignRegionFiles}`);

      // 3. If recent tier is advertised in playback manifest, full binary must NOT be forced.
      if (gyeonggiManifest?.recentBinaryUrl && gyeonggiManifest?.binaryUrl) {
        const fullPath = new URL(gyeonggiManifest.binaryUrl, BASE_URL).pathname;
        assert.ok(
          !requestedPaths.includes(fullPath),
          `forced full playback binary on initial sido entry: ${fullPath}`,
        );
      }

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);
