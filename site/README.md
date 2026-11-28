# Landing page seam

Statyczna strona bez kroku budowania (HTML, CSS, JS, `assets/` w webp). Plan treści i decyzje:
[docs/LANDING-PLAN.md](../docs/LANDING-PLAN.md); plan wydania komercyjnego 3.0 (Faza 4) opisuje wersje językowe, cennik
i deploy. Źródła PNG i prompty: `assets/landing/`; obiekty funkcji i ikona pochodzą z `assets/seam/`.

Podgląd lokalny:

```sh
python3 -m http.server 4173 --directory site
```

## Struktura

| Ścieżka | Co to |
|---|---|
| `index.html` | strona główna po angielsku (język główny) |
| `pl/index.html` | ta sama strona po polsku; wspólne CSS/JS/assety przez `../` |
| `legal/{privacy,eula,refunds,imprint}/index.html` | dokumenty prawne EN (adresy `/legal/eula/` itd.) |
| `pl/legal/.../index.html` | dokumenty prawne PL |
| `styles.css`, `nav.css`, `gallery.css`, `legal.css` | style; `legal.css` tylko na stronach prawnych i 404 |
| `main.js`, `nav.js`, `gallery.js` | zachowanie strony głównej; teksty dla czytników ekranu wg `<html lang>` |
| `lang.js` | przełącznik EN/PL i podpowiedź „Polska wersja?” |
| `analytics.js` | statystyki bez ciasteczek: wejście i klik „Buy Pro” → `/a`, źródło ruchu do linków pobierania, przełącznika języka i Stripe |
| `worker/` | Worker strony: licznik pobrań `/download/…`, zdarzenia `/a`, cron czyszczący (testy: `node --test "site/worker/*.test.js"`) |
| `robots.txt`, `sitemap.xml` | dla wyszukiwarek; nowa strona = nowe wpisy w `sitemap.xml` (oba języki z hreflang) |
| `assets/og.jpg`, `assets/pl/og.jpg` | obrazek do udostępnień 1200×630 (og:image, twitter:card) |
| `checkout.js` | przycisk „Buy Pro” → Stripe Payment Link; strona `buy/` (otwierana z aplikacji) przekierowuje do Stripe |
| `license.js`, `license/`, `pl/license/` | klucz po zakupie (z `api.seamdesk.app`) i „Wyślij klucz ponownie” |
| `fonts/` | Inter (zmienna grubość, łacina + łacina rozszerzona) z `@fontsource-variable/inter` 5.3.0, licencja `OFL.txt` |
| `404.html` | strona błędu Cloudflare; ścieżki od korzenia, bo podawana pod dowolnym adresem |
| `_headers` | nagłówki bezpieczeństwa i cache czcionek (Cloudflare czyta, nie publikuje) |
| `wrangler.jsonc`, `.assetsignore` | deploy na Cloudflare Workers (static assets) |

Wszystkie odnośniki między stronami są względne, więc strona działa z `python3 -m http.server` i pod dowolną
domeną. Wyjątki: `canonical`, `hreflang`, `og:url`, `og:image` i JSON-LD muszą mieć pełny adres, a pobieranie
(`download/mac`) działa tylko z Workerem: `npx wrangler@4 dev -c site/wrangler.jsonc --persist-to <katalog>` po
`npx wrangler@4 d1 migrations apply seam-licenses --local --persist-to <katalog>` w `license-server/`.

## Wersje językowe

- Angielski pod `/`, polski pod `/pl/`, bez automatycznego przekierowania. Każda strona ma `hreflang` (en, pl,
  x-default) i przełącznik EN/PL na końcu nawigacji oraz w stopce.
- `lang.js`: na angielskiej stronie, gdy `navigator.languages` zawiera polski, u dołu pojawia się pigułka
  „Polska wersja? / Przejdź na polski / ×”. Wybór (przełącznik, przejście, zamknięcie) trafia do
  `localStorage["seam-lang"]` i podpowiedź już nie wraca. To jedyne, co strona zapisuje w przeglądarce.
- Kotwice: EN `#features #app #start #security #pricing #faq #download`, PL `#funkcje #aplikacja #start
  #bezpieczenstwo #cennik #pytania #pobierz`.
- Zmiana treści: popraw oba pliki (`index.html` i `pl/index.html`), układ jest identyczny linia w linię.

## Cennik i zakup

- Sekcja Pricing/Cennik: tabela Free vs Pro zgodna z podziałem w aplikacji (`LicenseSettingsPane.swift`,
  `ProGate.swift`): Free = klawiatura i mysz (+ układ ekranów) i tekst w schowku; Pro = obrazy w schowku, dźwięk
  Maca, okna Maca na PC, aplikacje Windows na Macu. $10 jednorazowo, 7 dni próby, do 3 komputerów, jedna licencja
  na parę, offline do 30 dni. Na telefonie przyciski są pod tabelą (`.compare__mobile-cta`).
- `checkout.js` ma stałe `PAYMENT_LINK` i `TEST_PAYMENT_LINK` (**placeholdery**). Dopóki zawierają `PLACEHOLDER`,
  „Buy Pro” pokazuje tylko „The store opens with Seam 3.0.”, a `buy/` to samo. Po wstawieniu linków przyciski są
  zwykłymi linkami do Stripe (z `?locale=en|pl`), bez skryptu Stripe na stronie. Aplikacje otwierają `/buy/`
  (wydania) albo `/buy/?test` (kanał dev, tryb testowy Stripe), więc link zmienia się tylko w `checkout.js`.
- Stripe Payment Link (Managed Payments): „After payment → Redirect” na
  `https://seamdesk.app/license/?session_id={CHECKOUT_SESSION_ID}`. `license.js` przenosi osoby z polskim
  językiem na `/pl/license/`, odpytuje `api.seamdesk.app/v1/checkout/<sesja>` aż webhook Stripe wyda klucz
  i pokazuje go z przyciskiem Kopiuj. Formularz niżej wysyła klucze ponownie (`/v1/licenses/resend`).
  Serwer i konfiguracja Stripe: [license-server/README.md](../license-server/README.md).

## Pobieranie

Przyciski wskazują `/download/mac` i `/download/windows` (`rel="nofollow"`, `data-download` = miejsce przycisku:
`nav`, `hero`, `download`). Worker liczy pobranie i przekierowuje 302 do
`github.com/pkozubski/seam-releases/releases/latest/download/Seam-macOS.zip` / `Seam-Windows-x64.exe` (publiczne
repo wydań). `/download` bez systemu wybiera plik wg user agenta, a telefon kieruje do sekcji pobierania: to adres do
podawania w promocji. Główny przycisk w hero wybiera `main.js` według systemu odwiedzającego. Strona nie linkuje do repo źródłowego (będzie prywatne): dokumenty są w `legal/`, lista zmian
to strona wydań w `seam-releases`.

Zrzuty aplikacji w `assets/app-*.webp` pochodzą z `Seam --ui-preview <plik> --ui-section <sekcja>`; po zmianach
wyglądu aplikacji zrób je ponownie i przekonwertuj (maks. 1600 px szerokości). Na razie są polskie na obu wersjach.

## Statystyki (promocja)

Własne, bez ciasteczek i zewnętrznych usług (opis w polityce prywatności, sekcja „This website”). Tabela
`site_events` w bazie D1 `seam-licenses` (migracja `license-server/migrations/0002_site_events.sql`):

| Zdarzenie | Skąd | Co zapisuje |
|---|---|---|
| `pageview` | `analytics.js` → `POST /a` (strona główna EN/PL, `buy/`, `license/`) | strona, język, źródło, kraj, system, telefon/komputer |
| `download` | Worker przy `GET /download/…` (działa też bez JS) | to samo + plik (`mac`/`windows`) i przycisk (`from`) |
| `buy_click` | `checkout.js` → `/a`; `buy/` z aplikacji jako `from=app` | to samo + przycisk |

- Źródło: `utm_source`/`utm_medium`/`utm_campaign` albo `?ref=` z adresu, a bez nich host odsyłacza zamieniony na
  nazwę (google, reddit, hackernews, producthunt, chatgpt…) z medium `organic`/`social`/`ai`/`referral`; bez
  odsyłacza `direct`. Lista w `worker/analytics.js` (`KNOWN_HOSTS`).
- Linki w promocji oznaczaj: `https://seamdesk.app/?utm_source=reddit&utm_medium=social&utm_campaign=launch` albo
  krócej `https://seamdesk.app/?ref=macrumors`; link prosto do pliku: `https://seamdesk.app/download?ref=…`.
- Nie liczymy robotów, podglądów linków (Slack, Discord…), prefetchu ani `HEAD`. Pobranie liczy się tylko jako
  przejście w przeglądarce (`Sec-Fetch-Mode: navigate` i `Accept-Language`), bo skanery z UA przeglądarki wchodzą
  prosto na `/download/…` bez tych nagłówków; beacon tylko z tej samej strony (`Sec-Fetch-Site: same-origin`). Nie zapisujemy IP, pełnego UA ani
  identyfikatora; zdarzenia starsze niż 400 dni usuwa cron Workera (`17 3 * * *`).
- Zakupy: przycisk „Buy Pro” dodaje do linku Stripe `client_reference_id=web_<źródło>[__<kampania>]`, `buy/` z
  aplikacji `app`; webhook zapisuje to w `licenses.source`.
- Raport: `cd license-server && npm run stats` (30 dni) albo `npm run stats -- 7`: wejścia, pobrania, konwersja wg
  źródła, kampanie, kraje, przyciski, zakupy wg źródła, aktywne komputery z Pro i liczniki plików na GitHubie
  (te ostatnie obejmują też auto-aktualizacje, więc rosną z każdym wydaniem).

## SEO

- `<title>` i `description` z frazami, których ludzie szukają („share keyboard and mouse between Mac and PC”,
  „klawiatura i mysz dla Maca i PC”); `og:title` zostaje hasłem marki.
- JSON-LD `SoftwareApplication` (ceny Free/Pro, systemy, `downloadUrl`) w `<head>` obu stron głównych.
- `robots.txt` wyklucza `/download`, `/buy/`, `/license/`; `buy/` i `license/` mają też `noindex`.
- Obrazek `og.jpg`: niebieski gradient, hasło i `stage-scene.webp` wtopiona z prawej (Chrome headless 1200×630, JPEG 85).
- Po zmianie treści: zaktualizuj `<lastmod>` w `sitemap.xml`.

## Strony prawne

Treść na bazie `docs/EULA-DRAFT.md` i `PRIVACY.md` (zaktualizowana o licencjonowanie). Pola do uzupełnienia przez
prawnika lub sprzedawcę są w `<mark class="todo">[…]</mark>` (żółte), a nad treścią jest ramka „Draft for legal
review” (`.legal__draft`, komentarz `TODO(launch)`). Po akceptacji usuń ramkę i znaczniki w obu językach.

## Deploy (Cloudflare Workers, static assets)

- `wrangler.jsonc`: worker `seam-site`, `main: worker/index.js`, `assets.directory: "."`,
  `run_worker_first` tylko dla `/download`, `/download/*`, `/a` (reszta to pliki statyczne bez Workera),
  `html_handling: "auto-trailing-slash"` (`/legal/eula` → `/legal/eula/`), `not_found_handling: "404-page"`,
  wiązanie D1 `DB` do tej samej bazy co serwer licencji, cron czyszczący statystyki.
- `.assetsignore` pomija `wrangler.jsonc`, `README.md`, `.wrangler/`, `worker/`.
- Tabela `site_events` musi istnieć przed pierwszym zapisem: migrację stosuje `license-server.yml`. Bez niej Worker
  nadal przekierowuje, tylko loguje błąd zapisu.
- `.github/workflows/site.yml`: testy Workera, potem `cloudflare/wrangler-action` uruchamia `wrangler deploy` w
  `site/` przy pushu ze zmianami w `site/**` (albo ręcznie). Sekrety: `CLOUDFLARE_API_TOKEN` (szablon „Edit Cloudflare
  Workers”), opcjonalnie `CLOUDFLARE_ACCOUNT_ID`.
- Sprawdzenie konfiguracji bez wysyłki: `cd site && npx wrangler deploy --dry-run` (potem usuń `site/.wrangler/`).

## Do uzupełnienia przed startem (`grep -rn "TODO(launch)\|seamdesk.app\|PLACEHOLDER" site`)

1. `seamdesk.app` → docelowa domena (canonical, hreflang, og:url, `support@seamdesk.app`), trasa w `wrangler.jsonc`.
2. `PAYMENT_LINK` i `TEST_PAYMENT_LINK` w `checkout.js` oraz kroki z `license-server/README.md`.
3. Pola `[…]` na stronach prawnych (sprzedawca, kontakt, okres zwrotu, prawo właściwe, rękojmia).
4. FAQ „Will macOS or Windows warn me…” mówi o podpisie Developer ID i Authenticode: prawdziwe dopiero po Fazie 5.
5. Angielskie zrzuty aplikacji (`assets/app-*.webp`, `stage-scene.webp`, `step-pairing-photo.webp`).

## Galeria funkcji (`gallery.css`, `gallery.js`)

Jasna wersja galerii „Co go wyróżnia.” z apple.com/pl/iphone-18-pro (komponenty `MediaCardGallery` i
`MediaCardGalleryControl`). Klasy jak w oryginale; wartości odczytane z `overview.built.css` i `main.built.js`
(listopad 2026), kolory z wariantu jasnego (`body`, `.theme-light`). Ikony play/pauza/od nowa są własne.

| Element | Wyzwalacz | Efekt | Wartości |
|---|---|---|---|
| Szerokość kropek | `--autoplay-progress` = scrollLeft / przesunięcie jednego slajdu (ostatni slajd z własnego zakresu) | `min-width = (48 − 8) · min(1 − |indeks − postęp|, 1) · --progress-intro + 8` | aktywna 48 px (≤734: 32), kropka 8 px, odstęp 8+8 px |
| Pasek postępu | klasa `.current` na kropce | `::after` szerokość 0 → 115% (start −15%, min 15%) | `--autoplay-persist-duration` 6,15 s, linear; `paused`/`ended` zatrzymują |
| Zmiana slajdu | koniec czasu slajdu, kropka, klik w kartę, strzałki | `scrollLeft` do środka slajdu, snap wyłączony na czas animacji | 1 s easeInOutQuad; bieżący slajd zmienia się w połowie |
| Autoplay | wejście galerii w widok | po 6,15 s od końca przejścia następny slajd; po ostatnim stan `ended` | klik w kropkę/kartę lub gest = pauza |
| Podpis karty | `--autoplay-progress` − `--progress` karty | przesunięcie `ease · 120px · −0,45`, przezroczystość `1 − (1 − (1 − |Δ|)³)` | `--transition-ease-factor` 3 |
| Wejście pigułki | 60% galerii w oknie (`a0t − 100vh + 60a0h`) | kropla → kółko → pigułka, bańki zjeżdżają do pozycji, kropki wjeżdżają z prawej | sprężyny (masa 1, krok 1/60 s), czasy niżej |
| Pigułka przy przewijaniu | `position: sticky; bottom: 32px` (≤734: 20) | pigułka pływa nad kartami, w spoczynku 46 px pod nimi | kontener absolutny na całą sekcję, `margin-bottom` 120/80/56 |

Kolejność wejścia (s od startu): 0 `activated`, kropla scale 1,3→0,8 · 0,03 pasek y 180→0 (k100 d8) ·
0,05 kropla x −15→−28, szer. 30→56 · 0,15 wys. 80→56 · 0,3 tło kropek scale 1,3→1 (0,3 s, bez odbicia) ·
0,5 kropki x→0, szer. tła 40→pełna (k100 d10) · 0,52 kropla znika · 0,54 przycisk x→0, scale 0→1 (0,65 s) ·
0,7 wysokości teł 36→56 · 0,74+0,02·n kropka n x 36→0 (k200 d20), `--progress-intro` 0→1 · 1,0 `--alpha` 0→1
(tło z pełnego na 72% z rozmyciem 7 px). CSS: kropki opacity 100 ms po 740 ms, przycisk opacity 100 ms i scale
200 ms po 940 ms.

## Nawigacja z mega menu (`nav.css`, `nav.js`)

Układ i zachowanie globalnej nawigacji apple.com (`globalheader.css`, `globalheader.umd.js`, listopad 2026), wariant
jasny „scrim”. Klasy jak w oryginale (`#globalnav`, `globalnav-submenu-*`). Zmiany: pasek `position: fixed` (u Apple
absolute + osobny pasek lokalny), ikona i nazwa Seam zamiast logo Apple, na telefonie bez podmenu (linki prowadzą do
sekcji), krzyżyk przycisku menu robiony w CSS zamiast animacji SVG (ten sam czas .24s).

| Element | Wyzwalacz | Efekt | Wartości |
|---|---|---|---|
| Pasek | — | matowe tło | `rgba(250,250,252,.8)`, `saturate(180%) blur(20px)`, 44 px, linki 12 px |
| Otwarcie menu | najechanie na pozycję | opóźnienie, potem panel rośnie od 44 px do treść + 44 px | 120 ms; czas = min(480, max(240, wys. treści / 2)) ms, `cubic-bezier(.4,0,.6,1)` |
| Pozycje menu | otwarcie | z opacity 0 i −4 px | .32s, opóźnienie = grupa + nr pozycji · 20 ms + 80 ms; grupa = min(wyróżnione · 80 ms + reszta · 40 ms, nr grupy · 80 ms) |
| Zamknięcie | zjechanie z paska, przewinięcie, Esc, kurtyna | pozycje znikają, potem panel zjeżdża | pozycje min(.16s + 20 ms · (suma − nr), .24s); panel z opóźnieniem .12s |
| Zmiana menu | najechanie na inną pozycję | wysokość poprzednia → nowa, treść przenika | .12s |
| Kurtyna | menu otwarte | rozmycie strony | `rgba(232,232,237,.4)`, `blur(20px)`, .32s z opóźnieniem 80 ms |
| Telefon (≤ 833 px) | przycisk menu | panel na cały ekran, duże linki 28 px | czas = min(480, max(240, wys. okna / 2)) ms; linki .24s, opóźnienie .2s + nr · 20 ms |
