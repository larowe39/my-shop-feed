import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const STAGE = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const FIXTURE_LOGIN = "penchant-staging-search-viewer@example.com";
const RPC = "/rest/v1/rpc/search_sellers_by_name";
const INDEX_RPC = "/rest/v1/rpc/search_sellers_by_name_index_trial";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const READ = new Set(["/auth/v1/user", ...["products", "user_profiles", "seller_blocks", "product_likes",
  "product_saves", "user_follows", "user_taste_onboarding", "user_taste_affinities", "catalog_products", "catalog_aliases", "taste_entities"]
  .map((name) => "/rest/v1/" + name)]);
const NO_WRITE = new Set(["/rest/v1/user_profiles", "/rest/v1/user_events"]);
const root = fileURLToPath(new URL("../..", import.meta.url));
const plan = "Plan only: no network started. --staging checks the current search; --index-trial compares current and indexed staging app builds with an explicitly pinned synthetic viewer.";
const normalize = (value) => value.normalize("NFKD").toLowerCase().replace(/\p{M}+/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const check = (ok) => { if (!ok) throw new Error("Acceptance check failed."); };

export function stagingInputs(env) {
  const { PENCHANT_STAGING_URL: url, PENCHANT_STAGING_PUBLIC_KEY: key, PENCHANT_SEARCH_FIXTURE_EMAIL: email,
    PENCHANT_SEARCH_FIXTURE_PASSWORD: password, PENCHANT_SEARCH_SELLER_NAME: name,
    PENCHANT_SEARCH_SELLER_ID: sellerId, PENCHANT_SEARCH_PLAIN_QUERY: plain } = env;
  check(url === STAGE && email === FIXTURE_LOGIN && typeof password === "string" && password.length > 0 &&
    typeof name === "string" && typeof plain === "string" && typeof sellerId === "string" && UUID.test(sellerId));
  check(plain.length >= 2 && plain.length <= 80 && normalize(name) === plain && normalize(plain) === plain &&
    /\p{M}/u.test(name.normalize("NFKD")) && name !== plain);
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key ?? "");
  if (!publicKey) {
    try {
      const parts = key.split(".");
      const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      publicKey = parts.length === 3 && parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part)) &&
        claims.role === "anon" && claims.ref === "vmyxehlsuxkgfebbbzmv";
    } catch { publicKey = false; }
  }
  check(publicKey);
  return { email, password, key, name, sellerId, plain };
}

export function indexTrialInputs(env, fixture) {
  const viewerId = env.PENCHANT_SELLER_INDEX_TRIAL_VIEWER_ID;
  check(env.PENCHANT_SELLER_INDEX_TRIAL_ACK === "COMPARE-APP-INDEX-STAGING" &&
    UUID.test(viewerId ?? "") && fixture.sellerId !== viewerId);
  return { ...fixture, viewerId };
}

export function requestDecision({ url, method, body, redirected }, local, fixture) {
  if (redirected) return "deny";
  if (url.origin === local) return ["GET", "HEAD"].includes(method) ? "allow" : "deny";
  if (url.origin !== STAGE) return "deny";
  const selectedRpc = fixture.indexed ? INDEX_RPC : RPC;
  const isRead = READ.has(url.pathname) || (url.pathname === selectedRpc &&
    url.searchParams.size === 1 && url.searchParams.get("search_query") === fixture.plain);
  if (["GET", "HEAD"].includes(method) && isRead) return "allow";
  if (method === "OPTIONS" && (isRead || NO_WRITE.has(url.pathname) ||
    url.pathname === "/auth/v1/token")) return "preflight";
  if (method === "POST" && NO_WRITE.has(url.pathname)) return "simulate";
  if (method === "POST" && url.pathname === "/auth/v1/token" && url.search === "?grant_type=password" &&
      body?.email === fixture.email && body.password === fixture.password) return "allow";
  return "deny";
}

async function verify(fixture, browserPath, report) {
  const { chromium } = await import("playwright-core");
  const work = await mkdtemp(join(tmpdir(), "penchant-stage-seller-search-"));
  const dist = join(work, "dist");
  let browser;
  let local;
  let fail = false;
  const selectedRpc = fixture.indexed ? INDEX_RPC : RPC;
  let step = "bundling the web app";
  const problems = new Set();
  const server = createServer(async (req, res) => {
    try {
      check(["GET", "HEAD"].includes(req.method));
      const path = new URL(req.url, local).pathname;
      const file = ["/", "/profile", "/sign-in", "/search"].includes(path)
        ? join(dist, "index.html") : resolve(dist, "." + decodeURIComponent(path));
      check(file.startsWith(dist + sep));
      const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2",
        ".ttf": "font/ttf", ".json": "application/json" };
      res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
      res.end(await readFile(file));
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  try {
    const child = spawn(process.execPath, [join(root, "node_modules/expo/bin/cli"), "export", "--platform", "web",
      "--output-dir", dist, "--max-workers", "2", "--clear"], {
      cwd: root, stdio: "ignore", env: {
        PATH: process.env.PATH, HOME: work, TMPDIR: work, CI: "1", EXPO_OFFLINE: "1", EXPO_NO_TELEMETRY: "1",
        EXPO_NO_DOTENV: "1", EXPO_PUBLIC_SUPABASE_URL: STAGE, EXPO_PUBLIC_SUPABASE_ANON_KEY: fixture.key,
        EXPO_PUBLIC_ENABLE_ACCENT_SELLER_SEARCH: "1",
        ...(fixture.indexed ? {
          EXPO_PUBLIC_ENABLE_STAGING_SELLER_INDEX_TRIAL: "1",
          EXPO_PUBLIC_STAGING_SELLER_INDEX_TRIAL_VIEWER_ID: fixture.viewerId,
        } : {}),
      },
    });
    const timer = setTimeout(() => child.kill(), 150_000);
    try { check((await once(child, "close"))[0] === 0); } finally { clearTimeout(timer); }
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    local = "http://127.0.0.1:" + server.address().port;

    step = "starting the test browser";
    browser = await chromium.launch({ executablePath: browserPath || undefined });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      let body;
      if (url.pathname === "/auth/v1/token" && req.method() === "POST") {
        try { body = req.postDataJSON(); } catch { body = null; }
      }
      const action = requestDecision({ url, method: req.method(), body, redirected: !!req.redirectedFrom() }, local, fixture);
      const cors = { "access-control-allow-origin": local, "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
        "access-control-allow-headers": "apikey, authorization, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile, range" };
      if (action === "simulate") return route.fulfill({ status: 201, headers: cors });
      if (action === "preflight") return route.fulfill({ status: 204, headers: cors });
      if (action === "deny") {
        if (url.origin === STAGE && !["image", "font"].includes(req.resourceType())) { fail = true; problems.add("Denied stage endpoint: " + req.method() + " " + url.pathname); }
        return route.abort();
      }
      if (url.origin === STAGE) {
        // Use the host's ordinary network transport for the explicitly allowed
        // staging requests. Never forward cookies or follow redirects.
        try {
          const inbound = await req.allHeaders();
          const headers = new Headers();
          for (const name of ["apikey", "authorization", "content-type", "x-client-info", "x-supabase-api-version",
            "prefer", "accept", "accept-profile", "content-profile", "range", "origin"]) {
            if (inbound[name]) headers.set(name, inbound[name]);
          }
          const res = await fetch(url, {
            method: req.method(), headers, body: req.postDataBuffer() ?? undefined,
            redirect: "manual", signal: AbortSignal.timeout(18_000),
          });
          if (res.status >= 300 && res.status < 400) { fail = true; return route.abort(); }
          const browserHeaders = { ...cors };
          const contentType = res.headers.get("content-type");
          if (contentType) browserHeaders["content-type"] = contentType;
          const contentRange = res.headers.get("content-range");
          if (contentRange) browserHeaders["content-range"] = contentRange;
          browserHeaders["access-control-expose-headers"] = "content-range";
          return await route.fulfill({
            status: res.status, headers: browserHeaders, body: Buffer.from(await res.arrayBuffer()),
          });
        } catch (err) {
          fail = true; problems.add("Stage request failed: " + url.pathname + " " + (String(err?.message).match(/ENOTFOUND|ERR_\w+|ECONN\w+|ETIMEDOUT|EAI_AGAIN/)?.[0] ?? ""));
          return route.abort().catch(() => {});
        }
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", () => { fail = true; });
    step = "opening the web sign-in";
    await page.goto(local + "/sign-in");
    await page.getByPlaceholder("Email", { exact: true }).fill(fixture.email);
    await page.getByPlaceholder("Password", { exact: true }).fill(fixture.password);
    step = "signing in the synthetic viewer";
    const [auth] = await Promise.all([page.waitForResponse((res) =>
      res.url() === STAGE + "/auth/v1/token?grant_type=password" && res.request().method() === "POST"),
      page.getByRole("button", { name: "Sign in", exact: true }).click()]);
    if (auth.status() !== 200) problems.add("Staging auth HTTP " + auth.status());
    check(auth.status() === 200);
    const authResult = await auth.json();
    check(authResult.user?.email === fixture.email && authResult.user?.email_confirmed_at &&
      (!fixture.viewerId || authResult.user?.id === fixture.viewerId));
    step = "waiting for the app to open after sign-in";
    await page.waitForURL(local + "/");
    await page.getByLabel("For You feed", { exact: true }).waitFor();
    report("Verified synthetic staging sign-in.");

    step = "checking the staging RPC and visible seller";
    const spellings = [fixture.name, fixture.plain];
    const times = [];
    let orderedIds;
    const loops = fixture.viewerId ? 4 : 1; // one warmup per spelling, three timed passes
    await page.goto(local + "/search");
    const search = page.getByPlaceholder(/^(?:Products, brands, sellers, categories|Photos, creators, categories, brands)$/);
    const visible = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
    for (let i=0; i<loops; ++i) for (const input of spellings) {
      await search.fill("");
      await visible("EXPLORE").waitFor();
      const start = performance.now();
      const [res] = await Promise.all([page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === STAGE && url.pathname === selectedRpc && url.searchParams.get("search_query") === fixture.plain &&
          response.request().method() === "GET";
      }), search.fill(input)]);
      if (res.status() !== 200) problems.add("Staging seller RPC HTTP " + res.status());
      check(res.status() === 200);
      const rows = await res.json();
      check(Array.isArray(rows) && rows.length <= 20 &&
        rows.some((row) => row.user_id === fixture.sellerId && row.display_name === fixture.name));
      const ids = rows.map((row) => row.user_id).join(",");
      check(orderedIds === undefined || orderedIds === ids);
      orderedIds = ids;
      await visible("SELLERS").waitFor();
      await visible(fixture.name).waitFor();
      if (i > 0) times.push(Math.round(performance.now() - start));
    }
    check(!fail);
    report(`Verified both spellings return HTTP 200 and render the expected synthetic seller (${fixture.indexed ? "indexed" : "current"}). No app data written.`);
    return { orderedIds, times };
  } catch (err) {
    const line = String(err?.stack).match(/seller-search-app-acceptance\.mjs:\d+/)?.[0];
    report(`Stopped while ${step}.${line ? " " + line : ""}`);
    for (const problem of problems) report(problem);
    if (typeof err?.message === "string" && err.message.includes("Timeout")) report("Browser step timed out.");
    throw err;
  } finally {
    await browser?.close();
    if (server.listening) await new Promise((done) => server.close(done));
    await rm(work, { recursive: true, force: true });
  }
}

export async function main(args, env, report = console.log) {
  if (!args.length || (args.length === 1 && args[0] === "--plan")) { report(plan); return 0; }
  const trial = args[0] === "--index-trial";
  if (args.length !== 1 || (!trial && args[0] !== "--staging") || env.PENCHANT_SELLER_SEARCH_ACK !== "DISPOSABLE-STAGING-READS") {
    report("Blocked: exact staging mode and acknowledgement are required. No requests sent.");
    return 1;
  }
  let fixture;
  try {
    fixture = stagingInputs(env);
    if (trial) fixture = indexTrialInputs(env, fixture);
  }
  catch { report("Blocked: invalid staging or synthetic fixture configuration. No requests sent."); return 1; }
  try {
    const current = await verify(fixture, env.PENCHANT_CHROMIUM_PATH, report);
    if (trial) {
      const indexed = await verify({ ...fixture, indexed: true }, env.PENCHANT_CHROMIUM_PATH, report);
      if (current.orderedIds !== indexed.orderedIds) {
        report("FAIL: staging RPCs returned different seller IDs or order. Do not switch traffic.");
        return 1;
      }
      const summarize = (values) => {
        check(values.length === 6);
        const sorted = [...values].sort((a,b) => a-b);
        return { samples: values.length, median_ms: Math.round((sorted[2] + sorted[3]) / 2), slowest_ms: sorted[5] };
      };
      report(JSON.stringify({ sameOrderedSellerIds: true, current: summarize(current.times), indexed: summarize(indexed.times),
        scope: "typing to visible seller; one fixture and two spellings; not a load test" }));
    }
    return 0;
  } catch {
    report("Not verified: Expo export, synthetic sign-in, restricted browser traffic, or seller results check failed.");
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
