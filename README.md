# GG Legal Portfolio

Bulgarian legal services portfolio for Georgi. [Plan.md](Plan.md) tracks the work from the approved design through launch.

**M3** · The approved Variant 2 runs with Vite, TypeScript and Cloudflare Workers. Visitors can prepare a draft for each service, review the details and explicitly submit an inquiry. The form is in test mode. The local Worker returns HTTP 503 and sends no email. The public contact details are examples.

The first visit uses the original light design. The moon/sun button switches the whole page, menu and dialogs. Only the theme choice is saved in local storage. With blocked storage, the switch works until reload. Inquiry drafts are held in memory per service and disappear on reload.

## Try the inquiry flow

Use synthetic data only. Open “Направете запитване” or choose an example on a service card.

1. Select the service, enter a reply email and describe the request. Name and deadline are optional. A deadline must be today or later in Sofia.
2. Select “Преглед на запитването”. Review, copy and edit are local actions. Switching services restores the corresponding draft. Closing the dialog retains it until reload.
3. Only “Изпрати запитването” posts JSON to `/api/inquiries`. The dialog blocks edits and duplicate sends while waiting, with a 15-second request timeout.
4. On failure, copy the text, edit the draft or retry. A retry of the same normalized fields reuses the submission ID. A changed request gets a new ID. The form respects `Retry-After` on HTTP 429 and never retries automatically.

The browser clears just the accepted draft after HTTP 202 with a valid reference. Playwright simulates acceptance. M4 will add a fresh Turnstile token per attempt and server validation. M5 will connect the email provider and verify inbox receipt. Keep the test notice until the release checks pass.

## Edit website content

Edit [appsettings.json](appsettings.json) in the repository root. You can use the GitHub file editor on a feature branch or a local editor. Save UTF-8 JSON with double quotes, no comments and no trailing commas. Use plain text. The page escapes HTML characters.

| Setting | What changes |
| --- | --- |
| `profile.name`, `profile.profession` | Header, footer, portrait description and seal. The name also appears in the draft greeting. |
| `hero` | Intro, both headline lines and button labels. The last word of `highlightedTitle` gets the gold underline. `inquiryLabel` also labels the contact button. |
| `services.items` | Each card and its example. Keep the four IDs `appeal`, `contract`, `authority` and `bidder`. Edit `name` and `summary` for the card, `question`, `result` and `materials` for the example, `tip` for the input hint and `description` for the draft. |
| `process` | “Как работя” heading, navigation label, steps and button. Add, remove or move whole objects in `steps`. Keep at least one step. |
| `faq` | Heading, questions, answers, display order and visibility. |
| `contact` | Section heading, description, contact block title, email and phone. A numeric phone creates a call link. The masked sample stays plain text. |
| `seo` | Browser title and meta description. |

In `hero.description`, `seo.title` and `seo.description`, use `{name}`, `{profession}` or `{professionLower}` to reuse profile values. The last placeholder uses lowercase. You can also write out those fields in full. Keep brand and navigation labels short for small screens.

To add a question, insert another object in `faq.items`. Separate adjacent objects with a comma.

```json
{
  "question": "Какво да приложа?",
  "answer": "Опишете с какви документи разполагате.",
  "enabled": true
}
```

Move the object to change its position, delete it to remove the question or set its `enabled` to `false` to hide it. Set `faq.enabled` to `false` to hide the whole section. The section and both navigation links disappear when there are no active questions.

**All settings are public**, including disabled questions in Git history. Keep credentials, private correspondence and the actual inquiry routing settings out of this file. Changing `contact.email` changes the public link only. The Worker will use `INQUIRY_TO` for delivery.

Run `npm run check:content` after installing dependencies to locate invalid fields. Preview changes with `npm run dev` and check both themes. Submit the edit through a pull request. Vite generates the HTML during the build, so the hosted page changes after the updated build is deployed. Automated deployment is still planned.

## Run locally

Use Node.js 24.24.0 (see [.nvmrc](.nvmrc)) and npm 11.21.3. Run the following in the project root. No Cloudflare login, email account or environment file is needed.

```powershell
npm ci
npm run dev
```

Open the local URL printed by Vite. Check the Worker separately at `/api/health`. Stop the server with Ctrl+C.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the page and Worker together with local bindings. |
| `npm run check:content` | Check JSON syntax, fields, contact formats, service IDs and placeholders. |
| `npm run cf-typegen` | Regenerate local Worker declarations after editing the Wrangler config. |
| `npm run typecheck` | Generate Worker types and check browser, Worker, test and tool code. |
| `npm test` | Run content, inquiry validation and submission tests in Node and Worker tests in the local Workers runtime. |
| `npm run test:e2e` | Run Chromium tests for layouts, themes, navigation, drafts, submission and recovery. Use a loopback URL only. |
| `npm run build` | Type-check and build the static client and Worker in `dist/`. |
| `npm run preview` | Serve the last build locally. Run the build first. |

### Verify a change

Install the Playwright browser once with `npx playwright install chromium`. The browser tests start an isolated Vite server on port 5188 by default.

```powershell
npm test
npm run test:e2e
npm run build
npm run preview
```

To test the built site, leave the preview running and set `$env:BASE_URL` to its local origin in another PowerShell window. Run `npm run test:e2e` there and clear the override with `Remove-Item Env:BASE_URL`. Use only synthetic data. To use an existing compatible Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the full executable path.

| Request | Expected result in M3 |
| --- | --- |
| `GET /` | 200 and Variant 2 in Bulgarian |
| `GET /api/health` | 200 with a JSON status and the configured mail mode |
| `POST /api/inquiries` | 503 with `inquiries_unavailable`. The Worker does not read or store the message. |
| `GET /api/missing` | 404 with JSON |
| `GET /missing` | 404 without a redirect to the homepage |

## Structure

- [appsettings.json](appsettings.json) supplies public content. [build/](build/) contains the Zod schema, HTML renderer and content tests.
- [index.html](index.html) and [src/](src/) contain the page template, responsive styles, theme switch, navigation and dialogs.
- [shared/inquiry.ts](shared/inquiry.ts) defines service IDs, field types, Sofia date handling and validation without DOM or Worker dependencies.
- [src/inquiry.ts](src/inquiry.ts) manages form steps and in-memory drafts. [src/submission.ts](src/submission.ts) handles request IDs, the same-origin POST and safe responses.
- [public/assets/](public/assets/) contains the two WebP images, logo, Manrope fonts and their [font license](public/assets/manrope-license.txt).
- [worker/index.ts](worker/index.ts) handles the API and missing routes. Existing static files are served directly.
- [tests/](tests/) covers Worker responses. [e2e/](e2e/) covers the browser experience at 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels.
- [vite.config.ts](vite.config.ts) and [wrangler.jsonc](wrangler.jsonc) configure the build, static asset routing and Worker. The Cloudflare Vite plugin is pinned to 1.72.4 to use Wrangler configuration directly. Its v2 configuration format is different.
- Separate TypeScript projects keep DOM types out of the Worker and Worker bindings out of the browser. Run `npm run cf-typegen` once if your editor is missing the generated `Env` type.

## Environments

| Selection at build time | Worker | Mail mode |
| --- | --- | --- |
| Default, no `CLOUDFLARE_ENV` | `gg-legal-portfolio-local` | `simulated` |
| `staging` | `gg-legal-portfolio-staging` | `disabled` |
| `production` | `gg-legal-portfolio` | `disabled` |

The local mode reserves a setting for the simulated email service. All environments reject submissions until validation and the email adapter are implemented. The health endpoint only checks the running Worker. It cannot confirm inbox delivery.

To check a named build locally in PowerShell, select the environment before building. The command below only creates local output.

```powershell
$env:CLOUDFLARE_ENV = "staging"
try {
    npm run build
} finally {
    Remove-Item Env:CLOUDFLARE_ENV
}
npm run preview
```

Build again without `CLOUDFLARE_ENV` to restore local output. Vite uses simulated request metadata and local bindings. The Worker inspector is disabled to avoid probing host interfaces.

## Email and secrets

This repository is public. The `private` flag in [package.json](package.json) prevents accidental publication to the npm registry. It does not control GitHub visibility.

[.dev.vars.example](.dev.vars.example) documents proposed server settings for M4–M5. Keep real values in ignored local files or the appropriate Worker secret store. Browser variables prefixed with `VITE_` are public. Keep API keys, the destination mailbox and bot verification secrets on the server.

The planned email service sends a single notification to Georgi after an explicit visitor action. The verified sender and destination come from server settings. The validated visitor email belongs in `Reply-To`. See [the email milestone](Plan.md#m5--inquiry-email-service) for acceptance tests.
