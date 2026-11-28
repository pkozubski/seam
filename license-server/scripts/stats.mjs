#!/usr/bin/env node
// Raport promocji: ruch na seamdesk.app, pobrania, kliki „Buy Pro” i zakupy wg źródła (D1 seam-licenses)
// oraz liczniki plików na GitHubie. Użycie (z license-server/, wrangler zalogowany):
//   npm run stats            # ostatnie 30 dni
//   npm run stats -- 7       # ostatnie 7 dni
import { execFileSync } from "node:child_process";

const days = Math.max(1, Number.parseInt(process.argv[2] ?? "30", 10) || 30);
const since = new Date(Date.now() - days * 86400000).toISOString();

function query(sql) {
  const out = execFileSync("npx", ["--yes", "wrangler@4", "d1", "execute", "seam-licenses", "--remote", "--json", "--command", sql], {
    encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out)[0]?.results ?? [];
}

function section(title, rows) {
  console.log(`\n${title}`);
  if (rows.length) console.table(rows);
  else console.log("  (brak danych)");
}

const S = `'${since}'`;
const counts = `
  SUM(type = 'pageview') AS views,
  SUM(type = 'download') AS downloads,
  SUM(type = 'download' AND target = 'mac') AS mac,
  SUM(type = 'download' AND target = 'windows') AS win,
  SUM(type = 'buy_click') AS buy_clicks,
  ROUND(100.0 * SUM(type = 'download') / MAX(SUM(type = 'pageview'), 1), 1) AS dl_rate_pct`;

console.log(`seam: statystyki od ${since.slice(0, 10)} (${days} dni)`);

section("Razem", query(`SELECT ${counts} FROM site_events WHERE created_at >= ${S}`));
section("Dzień po dniu", query(`SELECT substr(created_at, 1, 10) AS day, ${counts}
  FROM site_events WHERE created_at >= ${S} GROUP BY day ORDER BY day DESC LIMIT 31`));
section("Źródła ruchu (konwersja wejście → pobranie)", query(`SELECT source, medium, ${counts}
  FROM site_events WHERE created_at >= ${S} GROUP BY source, medium ORDER BY views DESC, downloads DESC LIMIT 30`));
section("Kampanie (utm_campaign)", query(`SELECT campaign, source, ${counts}
  FROM site_events WHERE created_at >= ${S} AND campaign IS NOT NULL GROUP BY campaign, source ORDER BY downloads DESC LIMIT 30`));
section("Kraje", query(`SELECT country, ${counts}
  FROM site_events WHERE created_at >= ${S} GROUP BY country ORDER BY views DESC LIMIT 20`));
section("Wersja językowa i urządzenie", query(`SELECT lang, device, os, ${counts}
  FROM site_events WHERE created_at >= ${S} GROUP BY lang, device, os ORDER BY views DESC LIMIT 20`));
section("Który przycisk pobiera", query(`SELECT placement, target, COUNT(*) AS downloads
  FROM site_events WHERE created_at >= ${S} AND type = 'download' GROUP BY placement, target ORDER BY downloads DESC`));
section("Zakupy Pro wg źródła (client_reference_id; app = z aplikacji)", query(`SELECT COALESCE(source, '(brak)') AS source,
  COUNT(*) AS licenses, SUM(status = 'disabled') AS refunded, GROUP_CONCAT(DISTINCT country) AS countries
  FROM licenses WHERE test = 0 AND created_at >= ${S} GROUP BY source ORDER BY licenses DESC`));
section("Aktywne komputery z Pro (sprawdzenie licencji w ostatnich 14 dniach)", query(`SELECT COUNT(*) AS active_pro_devices
  FROM instances i JOIN licenses l ON l.key = i.license_key
  WHERE l.test = 0 AND i.last_seen_at >= '${new Date(Date.now() - 14 * 86400000).toISOString()}'`));

// GitHub liczy każde pobranie pliku, także przez auto-aktualizację, więc to instalacje + aktualizacje.
try {
  const response = await fetch("https://api.github.com/repos/pkozubski/seam-releases/releases?per_page=10", {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "seam-stats" },
  });
  const releases = await response.json();
  const rows = releases.filter(r => r.tag_name !== "dev-build").flatMap(r => r.assets
    .filter(a => /\.(zip|exe)$/.test(a.name))
    .map(a => ({ release: r.tag_name, published: r.published_at?.slice(0, 10), file: a.name, downloads: a.download_count })));
  section("GitHub: pobrania plików (instalacje + auto-aktualizacje, od początku wydania)", rows);
} catch (e) {
  console.log(`\nGitHub: nie udało się pobrać liczników (${e.message})`);
}
