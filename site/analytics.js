// Statystyki strony bez ciasteczek i bez zapisu w przeglądarce: wejście na stronę i klik „Buy Pro” trafiają do /a,
// a linki pobierania (/download/…) dostają źródło ruchu, żeby Worker strony je policzył (site/worker/).
// Źródło to utm_* albo ?ref= z adresu, a bez nich odsyłacz (sam origin). Ładuj przed lang.js i checkout.js.
(() => {
  const here = new URL(location.href);
  const tags = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "ref"]) {
    const value = here.searchParams.get(key);
    if (value) tags.set(key, value.slice(0, 80));
  }
  // ?r= niesie odsyłacz przez przełącznik języka; z paska adresu znika od razu
  let referrer = here.searchParams.get("r") || "";
  if (here.searchParams.has("r")) {
    here.searchParams.delete("r");
    history.replaceState(history.state, "", here.href);
  }
  try {
    const from = document.referrer && new URL(document.referrer);
    if (!referrer && from && from.host !== location.host) referrer = from.origin;
  } catch { /* zły odsyłacz */ }
  const carry = new URLSearchParams(tags);
  if (referrer) carry.set("r", referrer);

  const lang = document.documentElement.lang === "pl" ? "pl" : "en";
  const send = (type, extra = {}) => {
    const body = JSON.stringify({ type, path: location.pathname, lang, query: tags.toString(), referrer, ...extra });
    try {
      if (!navigator.sendBeacon?.("/a", body)) fetch("/a", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch { /* bez statystyk */ }
  };

  // Źródło dla Stripe (client_reference_id: litery, cyfry, - i _, do 200 znaków), np. web_reddit__launch
  const source = (tags.get("utm_source") || tags.get("ref") || (referrer && new URL(referrer).hostname.replace(/^www\./, "")) || "direct");
  const campaign = tags.get("utm_campaign");
  const reference = `web_${source}${campaign ? `__${campaign}` : ""}`.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 200);

  // Pobieranie: system, miejsce przycisku (data-download), język i źródło
  document.querySelectorAll("a[data-download]").forEach(a => {
    const url = new URL(a.href);
    carry.forEach((value, key) => url.searchParams.set(key, value));
    url.searchParams.set("lang", lang);
    if (a.dataset.download) url.searchParams.set("from", a.dataset.download);
    a.href = url.href;
  });
  // Przełącznik języka zabiera źródło na drugą wersję strony
  if (carry.size) {
    document.querySelectorAll("a[data-lang-switch]").forEach(a => {
      const url = new URL(a.href);
      carry.forEach((value, key) => url.searchParams.set(key, value));
      a.href = url.href;
    });
  }

  window.seamStats = { track: send, reference };
  send("pageview");
})();
