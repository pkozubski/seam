// Testy Workera strony: node --test site/worker/ (namiastka D1 z license-server/test/d1.js, te same migracje).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { DOWNLOADS } from "./index.js";
import { attribution, clean, isBot, purge, visitor } from "./analytics.js";
import { createD1 } from "../../license-server/test/d1.js";

const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WIN_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
// Nagłówki prawdziwej przeglądarki przy kliknięciu linku na stronie
const BROWSER = { "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Site": "same-origin" };

let env;
let pending;
const ctx = { waitUntil: p => pending.push(p) };

beforeEach(() => {
  pending = [];
  env = { DB: createD1(), ASSETS: { fetch: async () => new Response("asset") } };
});

async function call(path, { method = "GET", ua = MAC_SAFARI, headers = {}, body, country = "PL" } = {}) {
  const request = new Request(`https://seamdesk.app${path}`, { method, body, headers: { "User-Agent": ua, ...BROWSER, ...headers } });
  Object.defineProperty(request, "cf", { value: { country } });
  const response = await worker.fetch(request, env, ctx);
  await Promise.all(pending);
  return response;
}

const events = () => env.DB.raw.prepare("SELECT * FROM site_events ORDER BY id").all();

test("download redirects to the GitHub asset and records the source", async () => {
  const response = await call("/download/mac?from=hero&lang=en&utm_source=Reddit&utm_medium=social&utm_campaign=launch-week");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), DOWNLOADS.mac);
  const [row] = events();
  assert.equal(row.type, "download");
  assert.equal(row.target, "mac");
  assert.equal(row.placement, "hero");
  assert.equal(row.source, "reddit");
  assert.equal(row.medium, "social");
  assert.equal(row.campaign, "launch-week");
  assert.equal(row.country, "PL");
  assert.equal(row.os, "mac");
  assert.equal(row.device, "desktop");
});

test("download without JS takes utm tags from the same-site Referer", async () => {
  await call("/download/windows/", { ua: WIN_CHROME, headers: { Referer: "https://seamdesk.app/pl/?utm_source=newsletter&utm_campaign=nov" } });
  const [row] = events();
  assert.equal(row.target, "windows");
  assert.equal(row.path, "/pl/");
  assert.equal(row.source, "newsletter");
  assert.equal(row.medium, "campaign");
  assert.equal(row.campaign, "nov");
});

test("a direct link from another site counts that site as the referrer", async () => {
  await call("/download/mac", { headers: { Referer: "https://old.reddit.com/", "Sec-Fetch-Site": "cross-site" } });
  const [row] = events();
  assert.equal(row.source, "reddit");
  assert.equal(row.medium, "social");
  assert.equal(row.referrer, "reddit.com");
});

test("/download picks the visitor's system and sends phones to the download section", async () => {
  assert.equal((await call("/download", { ua: WIN_CHROME })).headers.get("Location"), DOWNLOADS.windows);
  assert.equal((await call("/download?lang=pl", { ua: IPHONE })).headers.get("Location"), "https://seamdesk.app/pl/#pobierz");
  assert.equal((await call("/download/linux")).headers.get("Location"), "https://seamdesk.app/#download");
  assert.equal(events().length, 1);
});

test("bots, link previews, prefetch and HEAD are redirected but not counted", async () => {
  await call("/download/mac", { ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
  await call("/download/mac", { ua: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)" });
  await call("/download/mac", { ua: "curl/8.7.1" });
  await call("/download/mac", { headers: { "Sec-Purpose": "prefetch" } });
  // skaner z UA przeglądarki, ale bez nagłówków nawigacji i języka
  await call("/download/mac", { ua: IPHONE, headers: { "Sec-Fetch-Mode": "", "Sec-Fetch-Site": "", "Accept-Language": "" } });
  await call("/download/windows", { headers: { "Sec-Fetch-Mode": "no-cors" } });
  const head = await call("/download/mac", { method: "HEAD" });
  assert.equal(head.status, 302);
  assert.equal(events().length, 0);
});

test("beacon records page views and buy clicks", async () => {
  const body = JSON.stringify({ type: "pageview", path: "/pl/", lang: "pl", query: "", referrer: "https://www.google.pl/" });
  assert.equal((await call("/a", { method: "POST", body, headers: { Origin: "https://seamdesk.app" } })).status, 204);
  await call("/a", { method: "POST", body: JSON.stringify({ type: "buy_click", path: "/", lang: "en", from: "pricing", query: "ref=producthunt" }) });
  const [view, click] = events();
  assert.deepEqual([view.type, view.source, view.medium, view.lang], ["pageview", "google", "organic", "pl"]);
  assert.deepEqual([click.type, click.source, click.placement], ["buy_click", "producthunt", "pricing"]);
});

test("beacon rejects other origins, unknown types and junk", async () => {
  const ok = JSON.stringify({ type: "pageview", path: "/" });
  assert.equal((await call("/a", { method: "POST", body: ok, headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await call("/a", { method: "POST", body: JSON.stringify({ type: "download" }) })).status, 400);
  assert.equal((await call("/a", { method: "POST", body: "{" })).status, 400);
  assert.equal((await call("/a", { method: "POST", body: "x".repeat(5000) })).status, 400);
  assert.equal((await call("/a")).status, 405);
  // beacon z innej strony albo bez języka nie jest liczony
  await call("/a", { method: "POST", body: ok, headers: { "Sec-Fetch-Site": "cross-site" } });
  await call("/a", { method: "POST", body: ok, headers: { "Accept-Language": "" } });
  await call("/a", { method: "POST", body: JSON.stringify({ type: "pageview", path: "/<script>", lang: "xx" }) });
  const [row] = events();
  assert.equal(row.path, null);
  assert.equal(row.lang, null);
});

test("a database failure never breaks the redirect", async () => {
  env.DB = { prepare: () => { throw new Error("no such table"); } };
  const response = await call("/download/mac");
  assert.equal(response.status, 302);
});

test("other paths are served as static assets", async () => {
  assert.equal(await (await call("/legal/privacy/")).text(), "asset");
});

test("attribution maps referrers to sources and ignores the site itself", () => {
  assert.deepEqual(attribution("", "https://news.ycombinator.com/item?id=1", "seamdesk.app"),
    { source: "hackernews", medium: "social", campaign: null, referrer: "news.ycombinator.com" });
  assert.equal(attribution("", "https://chatgpt.com/", "seamdesk.app").medium, "ai");
  assert.equal(attribution("", "https://www.seamdesk.app/pl/", "seamdesk.app").source, "direct");
  assert.equal(attribution("", "https://blog.example.org/post", "seamdesk.app").source, "blog.example.org");
  assert.equal(attribution("", "android-app://com.google", "seamdesk.app").source, "direct");
  assert.equal(attribution("?ref=MacRumors Forum", "", "seamdesk.app").source, "macrumors-forum");
});

test("helpers", async () => {
  assert.equal(clean("  Hello World!  "), "hello-world");
  assert.equal(clean(""), null);
  assert.deepEqual(visitor(IPHONE), { os: "ios", device: "mobile" });
  assert.deepEqual(visitor(WIN_CHROME), { os: "windows", device: "desktop" });
  assert.equal(isBot(new Request("https://x/", { headers: { "User-Agent": WIN_CHROME, ...BROWSER } }), { navigation: true }), false);
  assert.equal(isBot(new Request("https://x/", { headers: { "User-Agent": WIN_CHROME } })), true);
  await call("/download/mac");
  env.DB.raw.prepare("UPDATE site_events SET created_at = '2020-01-01T00:00:00.000Z'").run();
  await call("/download/mac");
  await purge(env);
  assert.equal(events().length, 1);
});
