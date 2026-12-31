export const notFoundPage = `<!doctype html>
<html lang="bg">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>404 — Страницата не е намерена</title>
    <link rel="icon" href="/assets/mark.svg" type="image/svg+xml" />
    <style>
      @font-face {
        font-family: Manrope;
        src: url("/assets/manrope-400Regular.woff") format("woff");
        font-display: swap;
      }
      @font-face {
        font-family: Manrope;
        src: url("/assets/manrope-700Bold.woff") format("woff");
        font-weight: 700;
        font-display: swap;
      }
      :root {
        color-scheme: light;
        --ink: #142e36;
        --teal: #086c5d;
        --on-teal: #fff;
        --hero: linear-gradient(112deg, #f9fcfa, #e1f4ef);
      }
      @media (prefers-color-scheme: dark) {
        :root {
          color-scheme: dark;
          --ink: #eef9f7;
          --teal: #83dfcb;
          --on-teal: #082b28;
          --hero: linear-gradient(112deg, #0e2227, #154740);
        }
      }
      body {
        margin: 0;
        min-height: 100svh;
        display: grid;
        place-items: center;
        background: var(--hero);
        color: var(--ink);
        font: 1rem/1.6 Manrope, Arial, sans-serif;
        text-align: center;
        overflow-wrap: anywhere;
      }
      main { padding: 2rem 1.25rem; }
      img { background: #fff; padding: 0.75rem; border-radius: 50%; }
      strong { display: block; color: var(--teal); margin-top: 1rem; }
      h1 { margin: 0.5rem 0; font-size: clamp(2rem, 5vw, 3rem); line-height: 1.15; letter-spacing: -0.035em; }
      nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 1rem; margin-top: 2rem; }
      a {
        color: var(--teal);
        border: 1px solid var(--teal);
        padding: 0.8rem 1.6rem;
        border-radius: 100px;
        text-decoration: none;
        font-weight: 700;
      }
      a:first-child { background: var(--teal); color: var(--on-teal); }
      a:hover { text-decoration: underline; }
      a:focus-visible { outline: 3px solid var(--teal); outline-offset: 5px; }
    </style>
  </head>
  <body>
    <main>
      <img src="/assets/mark.svg" width="48" height="48" alt="" />
      <strong>Грешка 404</strong>
      <h1>Страницата не е намерена</h1>
      <p>Проверете адреса или изберете една от връзките по-долу.</p>
      <nav aria-label="Основна навигация">
        <a href="/">Начало</a>
        <a href="/#contact">Контакти</a>
      </nav>
    </main>
  </body>
</html>`;
