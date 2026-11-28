// Statystyki strony: zdarzenia w D1 (tabela site_events, migracja w license-server/migrations/).
// Bez ciasteczek, bez adresu IP, bez pełnego user agenta i bez identyfikatora odwiedzającego.

const MAX = 80;

// Znane źródła po hoście odsyłacza → [nazwa, medium]
const KNOWN_HOSTS = [
  [/(^|\.)google\.[a-z.]+$/, "google", "organic"],
  [/(^|\.)bing\.com$/, "bing", "organic"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo", "organic"],
  [/(^|\.)search\.brave\.com$/, "brave", "organic"],
  [/(^|\.)ecosia\.org$/, "ecosia", "organic"],
  [/(^|\.)yahoo\.com$/, "yahoo", "organic"],
  [/(^|\.)yandex\.[a-z.]+$/, "yandex", "organic"],
  [/(^|\.)kagi\.com$/, "kagi", "organic"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "chatgpt", "ai"],
  [/(^|\.)perplexity\.ai$/, "perplexity", "ai"],
  [/(^|\.)claude\.ai$/, "claude", "ai"],
  [/(^|\.)gemini\.google\.com$/, "gemini", "ai"],
  [/(^|\.)copilot\.microsoft\.com$/, "copilot", "ai"],
  [/(^|\.)reddit\.com$/, "reddit", "social"],
  [/^news\.ycombinator\.com$/, "hackernews", "social"],
  [/(^|\.)producthunt\.com$/, "producthunt", "social"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x", "social"],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, "facebook", "social"],
  [/(^|\.)instagram\.com$/, "instagram", "social"],
  [/(^|\.)threads\.net$/, "threads", "social"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin", "social"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube", "social"],
  [/(^|\.)tiktok\.com$/, "tiktok", "social"],
  [/(^|\.)bsky\.app$/, "bluesky", "social"],
  [/(^|\.)mastodon\.[a-z.]+$/, "mastodon", "social"],
  [/(^|\.)wykop\.pl$/, "wykop", "social"],
  [/(^|\.)github\.com$/, "github", "referral"],
];

/// Krótki, bezpieczny tekst: małe litery, cyfry i . _ -
export function clean(value, max = MAX) {
  const text = String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return text ? text.slice(0, max) : null;
}

function hostOf(referrer) {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.toLowerCase().replace(/^(www|m|l|lm|old|mobile)\./, "");
  } catch {
    return null;
  }
}

/// Źródło ruchu: utm_* albo ?ref=, a bez nich host odsyłacza (z pominięciem samej strony).
export function attribution(query, referrer, selfHost) {
  const params = new URLSearchParams(query ?? "");
  let host = hostOf(referrer);
  const self = String(selfHost ?? "").replace(/^www\./, "");
  if (host && self && (host === self || host.endsWith(`.${self}`))) host = null;
  const campaign = clean(params.get("utm_campaign"));
  const tagged = clean(params.get("utm_source") ?? params.get("ref"));
  if (tagged) {
    return { source: tagged, medium: clean(params.get("utm_medium")) ?? "campaign", campaign, referrer: host };
  }
  if (!host) return { source: "direct", medium: "direct", campaign, referrer: null };
  const known = KNOWN_HOSTS.find(([pattern]) => pattern.test(host));
  return { source: known ? known[1] : clean(host), medium: known ? known[2] : "referral", campaign, referrer: clean(host) };
}

/// Klasa systemu i urządzenia z user agenta (sam UA nie jest zapisywany).
export function visitor(ua) {
  const s = String(ua ?? "");
  const os = /iPhone|iPad|iPod/i.test(s) ? "ios"
    : /Android/i.test(s) ? "android"
    : /Windows/i.test(s) ? "windows"
    : /Mac OS X|Macintosh/i.test(s) ? "mac"
    : /Linux|CrOS/i.test(s) ? "linux"
    : "other";
  return { os, device: os === "ios" || os === "android" || /Mobile/i.test(s) ? "mobile" : "desktop" };
}

/// Roboty, podglądy linków i narzędzia: przekierowanie działa, ale nie liczymy ich.
/// `navigation`: pobranie liczy się tylko jako przejście w przeglądarce (Sec-Fetch-Mode: navigate, od Safari 16.4
/// wysyłają je wszystkie przeglądarki). Skanery z UA przeglądarki wchodzą na /download/… bez tych nagłówków.
export function isBot(request, { navigation = false } = {}) {
  const headers = request.headers;
  const ua = headers.get("User-Agent") ?? "";
  if (!ua || ua.length < 20) return true;
  if (!headers.get("Accept-Language")) return true;
  if (navigation && headers.get("Sec-Fetch-Mode") !== "navigate") return true;
  // beacon z /a: sendBeacon zawsze z tej samej strony
  const site = headers.get("Sec-Fetch-Site");
  if (!navigation && site && site !== "same-origin") return true;
  if (/prefetch|prerender/i.test(headers.get("Sec-Purpose") ?? headers.get("Purpose") ?? "")) return true;
  return /bot|crawl|spider|slurp|preview|fetch|scan|monitor|curl|wget|python|httpclient|okhttp|go-http|java\/|node|axios|headless|lighthouse|pagespeed|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|skype|vkshare|bitly|feed|rss/i.test(ua);
}

/// Zapis zdarzenia. Błąd bazy nie może zepsuć przekierowania ani strony.
export async function record(env, request, event) {
  if (!env.DB) return false;
  const { os, device } = visitor(request.headers.get("User-Agent"));
  const host = new URL(request.url).hostname;
  const from = attribution(event.query, event.referrer, host);
  try {
    await env.DB.prepare(`INSERT INTO site_events
        (created_at, type, path, lang, target, placement, source, medium, campaign, referrer, country, os, device)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(
        new Date().toISOString(), event.type,
        cleanPath(event.path), event.lang === "pl" ? "pl" : event.lang === "en" ? "en" : null,
        event.target ?? null, clean(event.placement, 30),
        from.source, from.medium, from.campaign, from.referrer,
        clean(request.cf?.country, 2)?.toUpperCase() ?? null, os, device,
      ).run();
    return true;
  } catch (e) {
    console.error("site_events insert failed", e);
    return false;
  }
}

function cleanPath(path) {
  const text = String(path ?? "");
  return /^\/[A-Za-z0-9/_.-]{0,100}$/.test(text) ? text : null;
}

/// Usuwa zdarzenia starsze niż `days` dni (cron Workera).
export async function purge(env, days = 400, now = Date.now()) {
  const cutoff = new Date(now - days * 86400000).toISOString();
  return env.DB.prepare("DELETE FROM site_events WHERE created_at < ?").bind(cutoff).run();
}
