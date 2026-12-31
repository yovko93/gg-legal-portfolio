<a name="top"></a>

![GG Legal Portfolio — the Bulgarian homepage in light mode and all four services in dark mode on mobile](docs/portfolio.jpg)

<h1 align="center">GG Legal Portfolio</h1>

<p align="center">
  A Bulgarian-language legal services portfolio for Georgi Garkov (Георги Гърков).
</p>

<p align="center">
  <a href="https://github.com/yovko93/gg-legal-portfolio/actions/workflows/release-checks.yml"><img src="https://github.com/yovko93/gg-legal-portfolio/actions/workflows/release-checks.yml/badge.svg?branch=main" alt="Release checks on main" /></a>
  <a href=".nvmrc"><img src="https://img.shields.io/badge/Node.js-24-387A41?logo=nodedotjs&amp;logoColor=white" alt="Node.js 24" /></a>
  <a href="tsconfig.base.json"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
  <a href="vite.config.ts"><img src="https://img.shields.io/badge/Vite-6546C8?logo=vite&amp;logoColor=white" alt="Vite" /></a>
  <a href="wrangler.jsonc"><img src="https://img.shields.io/badge/Cloudflare_Workers-B84E0E?logo=cloudflare&amp;logoColor=white" alt="Cloudflare Workers" /></a>
</p>

<p align="center">
  <a href="#run-locally"><strong>Quick start</strong></a> ·
  <a href="#try-the-inquiry-flow"><strong>Try an inquiry</strong></a> ·
  <a href="#tech-stack"><strong>Tech stack</strong></a> ·
  <a href="#edit-website-content"><strong>Edit content</strong></a> ·
  <a href="#automated-release-checks"><strong>Checks</strong></a> ·
  <a href="Operations.md"><strong>Operations</strong></a>
</p>

## About

Each service starts with a question a client might ask. In **Договори**, a web designer wants a contract for a project with three payments. The example explains how the contract would cover milestones, acceptance and payment dates. It lists the details to gather and opens the inquiry form with **Договори** already selected.

The other examples cover **administrative appeals**, **procurement documents for contracting authorities** and **bids for suppliers**. Visitors can read both the portfolio and the privacy notice without JavaScript. Enabling JavaScript adds theme switching, interactive examples and a two-step inquiry form.

> [!NOTE]
> **Pre-launch** · The site is unpublished. Local inquiries send no email. Pushing to `main` runs [checks](#automated-release-checks). Publishing requires a separate [manual release](Operations.md#2-rehearse-and-publish).

## Run locally

Use [Node.js 24.24.0](.nvmrc) and [npm 11.21.3](package.json). The default setup needs no accounts, credentials or environment files.

```sh
git clone https://github.com/yovko93/gg-legal-portfolio.git
cd gg-legal-portfolio
npm ci
npm run dev
```

Open the local URL printed by Vite. At the same origin, `/api/health` should return `{"status":"ok","mailMode":"simulated"}`. Stop the server with Ctrl+C.

### Try the inquiry flow

Use only fictional details on `localhost` or a loopback IP.

1. Under **Услуги**, open **Вижте пример** on the **Договори** card and choose **Запитване за услугата**. You can also start from **Направете запитване** on the homepage.
2. Enter a name, reply email and short description. If you add a deadline, it must be today or later in Sofia.
3. Choose **Преглед на запитването**. You can copy the text or return to editing. Switching services restores the draft for each one.
4. Choose **Изпрати запитването**. The local Worker validates the request, builds the notification and discards it. Look for an eight-character reference and **Имейл не е изпратен.**

The simulated result leaves the draft available. Reloading clears all drafts. Only the theme choice persists when browser storage is available.

## Tech stack

| Layer | How it works |
| --- | --- |
| [Content and build](build/) | Zod validates the Bulgarian copy in [appsettings.json](appsettings.json). Vite renders the [homepage](index.html) and [privacy page](privacy/index.html) as static HTML. |
| [Browser](src/) | TypeScript handles the menu, keyboard focus, service examples and in-memory drafts. CSS provides responsive layouts and two themes, with light as the default. |
| [Shared validation](shared/inquiry.ts) | The browser and Worker use the same service IDs, field limits and Sofia date rules. The Worker validates every submission independently. |
| [API](worker/inquiries.ts) | A Cloudflare Worker on the same origin checks the request and applies rate limits. Live mode also requires Turnstile verification before calling [Resend](worker/email/resend.ts). |
| [Tests](tests/) | Vitest exercises the application and Worker. [Playwright](e2e/) checks layouts, accessibility, keyboard navigation and recovery from failed submissions. |

See the [technical reference](docs/reference.md) for the [request and response rules](docs/reference.md#inquiry-api-and-protection), [retry behavior](docs/reference.md#retry-behavior) and [environment settings](docs/reference.md#environments).

## Edit website content

Edit [appsettings.json](appsettings.json) as UTF-8 JSON. Use plain text, double quotes and no trailing commas. The renderer escapes HTML. Run `npm run check:content` to catch invalid fields, then preview both themes with `npm run dev`. Changes go live after a new build and deployment.

**Everything in this file is public**, including disabled questions in Git history. Changing `contact.email` updates the visible email link. The Worker uses the separate `INQUIRY_TO` secret for delivery. Keep routing, credentials and correspondence out of the repository.

<details>
<summary><strong>Content fields, service IDs and a sample FAQ entry</strong></summary>

| Setting | What changes |
| --- | --- |
| `profile.name`, `profile.profession` | Header, portrait description and seal. The name also appears in the draft greeting. |
| `hero` | Intro, both headline lines and button labels. The last word of `highlightedTitle` gets the gold underline. `inquiryLabel` also labels the contact button. |
| `services.items` | Each card and its example. Keep the four IDs `appeal`, `contract`, `authority` and `bidder`. Edit `name` and `summary` for the card, `question`, `result` and `materials` for the example, `tip` for the input hint and `description` for the draft. |
| `process` | “Как работя” heading, navigation label, steps and button. Add, remove or move whole objects in `steps`. Keep at least one step. |
| `faq` | Heading, questions, answers, display order and visibility. |
| `contact` | Section heading, description, contact block title, email and phone. A numeric phone creates a call link. The masked sample stays plain text. |
| `privacy` | Draft status, page title, description, introduction and ordered sections. Each section has a heading and one or more plain-text paragraphs. The contents list follows the same order. |
| `seo` | Home title and description. Leave `origin` blank until the public HTTPS domain is confirmed. |

In `hero.description`, `seo.title`, `seo.description`, the privacy description, summary and paragraphs, use `{name}`, `{profession}` or `{professionLower}` to reuse profile values. The last placeholder uses lowercase. You can also write out those fields in full. Keep brand and navigation labels short for small screens.

To add a question, insert an object like this in `faq.items`. Separate adjacent objects with a comma.

```json
{
  "question": "Какво да приложа?",
  "answer": "Опишете с какви документи разполагате.",
  "enabled": true
}
```

Move the object to change its position, delete it to remove the question or set its `enabled` to `false` to hide it. Set `faq.enabled` to `false` to hide the whole section. The section and its header link disappear when there are no active questions.

</details>

## Automated release checks

For everyday changes, run `npm test` and `npm run build`. Use `npm run preview` to serve the resulting site and Worker locally.

To run the same suite as [GitHub Actions](.github/workflows/release-checks.yml), start from a clean checkout with `BASE_URL` and `CLOUDFLARE_ENV` unset and no provider credentials.

```sh
npm ci
npx playwright install chromium firefox
npm run check:release
```

Every push and pull request to `main` runs the full suite on **Ubuntu 24.04** and **Windows Server 2025**. Each platform tests the development server in Chromium, the built preview in Chromium and Firefox, and isolated staging and production builds. **Portfolio checks** passes only when both platforms pass.

[Command reference](docs/reference.md#development-commands) · [Test coverage](docs/reference.md#release-checks) · [Manual release checks](Plan.md#manual-release-checks)

## Before launch

The public phone and email are configured. The [project plan](Plan.md) tracks the outstanding domain, content approval, device checks and monitoring responsibilities. Use the [operations guide](Operations.md) for deployment, verification and rollback.

### Review the privacy notice

Open **Поверителност** from the contact section or inquiry review. The draft at `/privacy/` opens in a separate tab so the inquiry stays intact. Complete the [privacy checklist](docs/reference.md#privacy-review) with the practice before setting `privacy.draft` to `false`.

### Future staging verification

Staging and production default to **disabled** delivery. After approval, follow the [staging inbox procedure](docs/reference.md#staging-inbox-test) with synthetic data. Check provider acceptance, actual inbox receipt and the Reply address separately.

## Contributing

Start a short-lived branch from `main` and open a pull request. Keep visitor-facing text in Bulgarian and documentation in English. Follow [AGENTS.md](AGENTS.md) for test and data handling guidelines. [Report issues](https://github.com/yovko93/gg-legal-portfolio/issues) with reproduction steps and omit personal details, message contents and tokens.

[Back to top ↑](#top)
