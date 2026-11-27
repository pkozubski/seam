-- Statystyki strony seamdesk.app (Worker strony, site/worker/). Bez ciasteczek, bez IP i bez identyfikatorów
-- odwiedzających: każdy wiersz to jedno zdarzenie z klasą systemu, krajem z Cloudflare i źródłem ruchu.
-- Starsze niż 400 dni usuwa cron Workera strony.
CREATE TABLE site_events (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,           -- ISO 8601, UTC
  type TEXT NOT NULL CHECK (type IN ('pageview', 'download', 'buy_click')),
  path TEXT,                          -- strona, np. / albo /pl/
  lang TEXT,                          -- en | pl
  target TEXT,                        -- pobrania: mac | windows
  placement TEXT,                     -- który przycisk: hero, nav, download, pricing…
  source TEXT NOT NULL,               -- utm_source / ref / host odsyłacza, np. google, reddit; direct
  medium TEXT NOT NULL,               -- utm_medium albo organic | social | ai | referral | direct
  campaign TEXT,                      -- utm_campaign
  referrer TEXT,                      -- sam host odsyłacza
  country TEXT,                       -- request.cf.country (ISO 3166-1 alpha-2)
  os TEXT,                            -- system odwiedzającego: mac | windows | linux | ios | android | other
  device TEXT                         -- desktop | mobile
);
CREATE INDEX site_events_created ON site_events (created_at);

-- Skąd przyszedł kupujący: client_reference_id z linku Stripe (strona: źródło ruchu, aplikacja: „app”).
ALTER TABLE licenses ADD COLUMN source TEXT;
