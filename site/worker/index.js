// Worker strony seamdesk.app. Pliki statyczne podaje Cloudflare bez udziału tego skryptu; Worker dostaje tylko
// adresy z assets.run_worker_first (wrangler.jsonc):
//   /download, /download/mac, /download/windows → licznik pobrań i przekierowanie 302 do GitHub Releases;
//   /a → zdarzenia ze strony (wejście, klik „Buy Pro”) wysyłane przez analytics.js.
import { isBot, purge, record, visitor } from "./analytics.js";

const RELEASES = "https://github.com/pkozubski/seam-releases/releases/latest/download/";
export const DOWNLOADS = { mac: `${RELEASES}Seam-macOS.zip`, windows: `${RELEASES}Seam-Windows-x64.exe` };
const PAGE_EVENTS = new Set(["pageview", "buy_click"]);
const MAX_BEACON_BYTES = 2048;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    if (path === "/download" || path.startsWith("/download/")) return download(request, env, ctx, url, path);
    if (path === "/a") return beacon(request, env, ctx, url);
    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(purge(env));
  },
};

function download(request, env, ctx, url, path) {
  let target = path.slice("/download/".length);
  // /download bez systemu: wg user agenta, a telefon i nieznany system trafiają do sekcji pobierania
  if (path === "/download") {
    const { os } = visitor(request.headers.get("User-Agent"));
    target = os === "mac" || os === "windows" ? os : null;
  }
  const location = DOWNLOADS[target];
  if (!location) return redirect(new URL(url.searchParams.get("lang") === "pl" ? "/pl/#pobierz" : "/#download", url).href);
  if (request.method === "GET" && !isBot(request, { navigation: true })) {
    ctx.waitUntil(record(env, request, {
      type: "download",
      target,
      placement: url.searchParams.get("from"),
      lang: url.searchParams.get("lang"),
      path: pagePath(request.headers.get("Referer"), url.hostname),
      // bez JS: utm_* strony, z której przyszło kliknięcie (Referer tej samej domeny ma pełny adres)
      query: hasAttribution(url.searchParams) ? url.search : refererQuery(request.headers.get("Referer"), url.hostname),
      // link wprost z innej strony (np. seamdesk.app/download/mac na Reddicie): odsyłaczem jest ona
      referrer: url.searchParams.get("r") ?? (sameSite(request.headers.get("Referer"), url.hostname) ? null : request.headers.get("Referer")),
    }));
  }
  return redirect(location);
}

async function beacon(request, env, ctx, url) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const origin = request.headers.get("Origin");
  if (origin && new URL(origin).hostname !== url.hostname) return new Response(null, { status: 403 });
  const text = await request.text();
  let event = null;
  try {
    if (text.length <= MAX_BEACON_BYTES) event = JSON.parse(text);
  } catch { /* zignoruj */ }
  if (!event || typeof event !== "object" || !PAGE_EVENTS.has(event.type)) return new Response(null, { status: 400 });
  if (!isBot(request)) {
    ctx.waitUntil(record(env, request, {
      type: event.type,
      path: event.path,
      lang: event.lang,
      placement: event.from,
      query: typeof event.query === "string" ? event.query : "",
      referrer: typeof event.referrer === "string" ? event.referrer : null,
    }));
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

function hasAttribution(params) {
  return ["utm_source", "utm_medium", "utm_campaign", "ref", "r"].some(k => params.has(k));
}

function sameSite(referer, host) {
  try {
    const url = new URL(referer);
    return url.hostname === host ? url : null;
  } catch {
    return null;
  }
}

function pagePath(referer, host) {
  return sameSite(referer, host)?.pathname ?? null;
}

function refererQuery(referer, host) {
  return sameSite(referer, host)?.search ?? "";
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
