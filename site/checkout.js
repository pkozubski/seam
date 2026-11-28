// Seam Pro: zakup przez Stripe Payment Link (Managed Payments, Stripe jest sprzedawcą). Bez skryptu Stripe na
// tej stronie: przycisk to zwykły link do checkout.stripe.com / buy.stripe.com. Po zapłacie Stripe przekierowuje na
// /license/?session_id=… (pl: /pl/license/), gdzie license.js pokazuje klucz z api.seamdesk.app.
// Aplikacje otwierają /buy/ (wydania) i /buy/?test (kanał dev), więc link zmienia się tylko tutaj.

// Stripe (konto SeamDesk) → Payment Links: live plink_1Ub7b1BANigsTD5abZ0s0sWm, test plink_1Ub6zCBANigsTD5a1ggqykzE.
// Oba przekierowują po zapłacie na https://seamdesk.app/license/?session_id={CHECKOUT_SESSION_ID}.
const PAYMENT_LINK = "https://buy.stripe.com/6oU00ialu1I1cP73vVfbq00";
const TEST_PAYMENT_LINK = "https://buy.stripe.com/test_6oU00ialu1I1cP73vVfbq00";

(() => {
  const pl = document.documentElement.lang === "pl";
  const ready = link => !link.includes("PLACEHOLDER");

  /// Link Stripe w języku strony (Stripe Checkout przyjmuje ?locale=) ze źródłem ruchu w client_reference_id:
  /// webhook zapisuje je w licenses.source, więc widać, skąd przyszli kupujący (analytics.js, npm run stats).
  const checkoutUrl = (link, reference, locale = true) => {
    const url = new URL(link);
    if (locale) url.searchParams.set("locale", pl ? "pl" : "en");
    if (reference) url.searchParams.set("client_reference_id", reference);
    return url.href;
  };

  // Strona /buy/ (otwierana z aplikacji): od razu do Stripe.
  const redirect = document.querySelector("[data-buy-redirect]");
  if (redirect) {
    const link = new URLSearchParams(location.search).has("test") ? TEST_PAYMENT_LINK : PAYMENT_LINK;
    if (ready(link)) {
      // /buy/ otwierają aplikacje; bez locale: Stripe weźmie język przeglądarki
      window.seamStats?.track("buy_click", { from: "app" });
      location.replace(checkoutUrl(link, "app", false));
    } else {
      redirect.querySelector("[data-buy-soon]").hidden = false;
      redirect.querySelector("[data-buy-going]").hidden = true;
    }
    return;
  }

  const soon = pl ? "Sklep ruszy razem z Seam 3.0." : "The store opens with Seam 3.0.";
  document.querySelectorAll("[data-checkout]").forEach(button => {
    if (ready(PAYMENT_LINK)) {
      // bez JS przycisk prowadzi do cennika, z JS prosto do Stripe
      button.href = checkoutUrl(PAYMENT_LINK, window.seamStats?.reference);
      button.addEventListener("click", () => window.seamStats?.track("buy_click", { from: button.dataset.checkout || "pricing" }));
      return;
    }
    button.addEventListener("click", e => {
      e.preventDefault();
      document.querySelectorAll("[data-checkout-status]").forEach(el => { el.textContent = soon; el.hidden = false; });
    });
  });
})();
