# GG Legal Portfolio

Bulgarian legal services portfolio for Georgi. [Plan.md](Plan.md) tracks the work from the approved design through launch.

**M8 · Production launch and support** · The approved Variant 2 uses Vite, TypeScript and Cloudflare Workers. Public contacts are configured. The [privacy notice](#review-the-privacy-notice) is a draft and the domain is pending. Local testing uses simulated mail. [Release checks](#automated-release-checks) run without credentials. A merge to `main` does not publish the site. See [production operations](Operations.md) for owner approval, deployment, monitoring and recovery.

The first visit uses the original light design. The moon/sun button switches the whole page, menu and dialogs. Only the theme choice is saved in local storage. With blocked storage, the switch works until reload. Inquiry drafts are held in memory per service and disappear on reload.

## Try the inquiry flow

Use synthetic data only. Open “Направете запитване” or choose an example on a service card.

1. Select a service, enter a reply email and your name, and describe the request. The deadline is optional. If provided, it must be today or later in Sofia.
2. Select “Преглед на запитването”. Review, copy and edit are local actions. Switching services restores the corresponding draft. Closing the dialog retains it until reload.
3. On `localhost` or a loopback IP, press “Изпрати запитването”. One JSON POST goes to the local Worker. The local build skips the external challenge. The Worker validates the request and runs the same notification builder as the Resend adapter with example routing.
4. Look for an eight-character test reference followed by “Имейл не е изпратен.” You can still copy or edit the draft. The simulation neither stores the message nor calls Turnstile or Resend.
5. On failure, copy the text, edit the draft or retry. The browser respects `Retry-After` on HTTP 429 and never retries automatically. A changed request gets a new ID.

Only a verified HTTP 202 response with a matching reference clears an accepted draft. The local simulation uses HTTP 200 with `simulated: true`. Keep the test notice until the release checks pass.

## Edit website content

Edit [appsettings.json](appsettings.json) in the repository root. You can use the GitHub file editor on a feature branch or a local editor. Save UTF-8 JSON with double quotes, no comments and no trailing commas. Use plain text. The page escapes HTML characters.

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

To add a question, insert another object in `faq.items`. Separate adjacent objects with a comma.

```json
{
  "question": "Какво да приложа?",
  "answer": "Опишете с какви документи разполагате.",
  "enabled": true
}
```

Move the object to change its position, delete it to remove the question or set its `enabled` to `false` to hide it. Set `faq.enabled` to `false` to hide the whole section. The section and its header link disappear when there are no active questions.

**All settings are public**, including disabled questions in Git history. Keep credentials, private correspondence and the actual inquiry routing settings out of this file. Changing `contact.email` changes the public link only. The Worker will use `INQUIRY_TO` for delivery.

Run `npm run check:content` after installing dependencies to locate invalid fields. Preview changes with `npm run dev` and check both themes. Submit the edit through a pull request. Vite generates the HTML during the build, so the hosted page changes after the [manual release workflow](.github/workflows/production.yml) deploys the reviewed commit.

## Review the privacy notice

Start the [local site](#run-locally) and open **Поверителност** in the contact section or the final inquiry review. The notice opens at `/privacy/` in a separate tab. Close that tab to return to the original draft. Both pages work as static HTML for reading and share the theme preference. The notice does not load the inquiry code, analytics or a verification widget.

The owner confirmed the name, profession, portrait, four services, public phone and public email. The Bulgarian notice describes the local simulation and identifies outstanding decisions. It is a draft for review.

Before receiving real inquiries, the practice should replace the draft in [appsettings.json](appsettings.json) and review the actual arrangements.

- Identify the controller and the contact for rights requests. Confirm whether the public email can receive these requests. The reviewed notice uses `contact.email`.
- Record the purpose and legal basis for each use, including inquiry handling and abuse prevention. Describe mandatory and optional fields, recipients, applicable rights and how to complain.
- Check the hosting, verification, delivery and mailbox providers. Record processing locations, retention and any transfers outside the EEA and applicable safeguards.
- Decide who may read mail, how access is granted and revoked, and how to secure accounts. Set retention and deletion procedures for inbox, sent items, trash, backups, logs and provider copies. Assign a person to handle requests and check deletion.

Review the [Bulgarian GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=BG) and [Bulgarian data protection authority](https://cpdp.bg/) with the practice. After approval, update the summary and sections and set `privacy.draft` to `false`.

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
| `npm test` | Check content and browser logic, then exercise the Worker with a local rate limiter and simulated providers. |
| `npm run test:e2e` | Run Chromium tests for layouts, themes, navigation, drafts, submission and recovery. Use a loopback URL only. |
| `npm run build` | Type-check and build the static client and Worker in `dist/`. |
| `npm run preview` | Serve the last build locally. Run the build first. |
| `npm run check:release` | Run unit and Worker tests, the type-checked build, development tests and isolated browser checks of built environments. |
| `npm run prepare:production -- --mode=disabled` | Build and dry-run a contact-only release with reviewed settings. No upload. Use `--mode=resend` only with the approved public widget key. |
| `npm run check:public -- --mode=disabled` | After publication, make read-only HTTPS requests to the configured site. Use `--mode=resend` for live mail. No form submission. |

### Verify a change

Install Chromium with `npx playwright install chromium` for focused development checks. The browser tests start an isolated Vite server on port 5188 by default.

```powershell
npm test
npm run test:e2e
npm run build
npm run preview
```

To test the built site, leave the preview running and set `$env:BASE_URL` to its local origin in another PowerShell window. Run `npm run test:e2e` there and clear the override with `Remove-Item Env:BASE_URL`. Use only synthetic data. To use an existing compatible Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the full executable path.

| Request | Expected local result in M6 |
| --- | --- |
| `GET /` | 200 and Variant 2 in Bulgarian |
| `GET /privacy/` | 200 and the full Bulgarian notice with its own title, description and theme switch |
| `GET /robots.txt` | 200 with a rule for API paths and no local sitemap |
| `GET /sitemap.xml` | 404 until a named production build with reviewed content |
| `GET /api/health` | 200 with a JSON status and the configured mail mode |
| `POST /api/inquiries` | 200 with a simulation marker and a reference for a valid local test. A non-simulated send is unavailable. |
| `GET /api/missing` | 404 with JSON |
| `GET /missing` | Bulgarian 404 page with links to the homepage and contacts |

## Automated release checks

Start from a clean checkout with the pinned Node.js and npm versions. Leave `BASE_URL` and `CLOUDFLARE_ENV` unset. Keep Cloudflare and mail credentials out of the test environment.

```powershell
npm ci
npx playwright install chromium firefox
npm run check:release
```

The [release workflow](.github/workflows/release-checks.yml) runs the **Portfolio checks** job on pull requests targeting `main`, pushes to `main` and manual dispatch. The job has read-only repository access. It does not deploy, use provider secrets or upload test artifacts. To enforce a successful run at merge time, the repository ruleset for `main` must require this check.

| Step | What it checks |
| --- | --- |
| Unit and Worker tests | Input boundaries, Sofia dates, validation, challenge expiry, timeouts, rate limiting, simulated delivery, retries and log redaction |
| TypeScript and build | Public settings, generated bindings, strict type checks, both HTML pages, static assets and Worker bundle |
| Development server | Chromium navigation, dialogs, mobile layout, form lifecycle and accessibility |
| Built local preview | The full browser suite in Chromium and Firefox, including a real POST to the local simulator. Each engine starts a new server with independent rate counters. |
| Isolated staging build | Disabled delivery and public preview routes, search exclusion, local assets, response headers, intercepted Turnstile script and iframe |
| Isolated production build | Synthetic settings, Wrangler dry run, single domain, revision headers, sitemap, public checks redirected to loopback and direct contact with JavaScript on or off |

The [release runner](build/check-release.ts) creates temporary subdirectories for the two named builds, removes them on completion and keeps the original build in `dist/`. The production fixture exercises the release path without approving the public content or changing the M6 publication checks. Do not deploy the fixture.

Playwright uses loopback HTTP only. Provider requests are intercepted in memory. An unhandled off-site browser request fails the test. Traces, screenshots, videos and retained failure output are disabled. Use only synthetic inquiries and keep any manual screenshots free of form values.

The built site uses Cloudflare Static Assets `_headers` rules. The Worker sets its own headers on API responses and missing pages. The content security policy allows local assets, the exact early theme script by hash and the Turnstile script and frame origin. The form only posts to its own origin. Firefox requires an explicit request referrer policy here so the Worker can verify the origin. No page path or query accompanies the POST.

### Checks before launch

Record a date, build commit, test environment and pass or fail for each manual check in the [release checklist](Plan.md#manual-release-checks). Keep mailbox addresses, inquiry text, tokens and message screenshots out of evidence.

1. Compare desktop and mobile layouts against the approved design. Use a physical phone for the mobile menu, focus, on-screen keyboard, review, privacy tab, draft restoration and both themes.
2. On the access-controlled staging site, confirm signed-out restrictions, then inspect response headers and asset requests while authorized. Confirm the real Turnstile widget renders, can be cancelled and can pass verification under the deployed policy.
3. Keep the approved inbox exercise separate. Follow [staging verification](#future-staging-verification) only after M5 approval. Record receipt and Reply routing independently of provider acceptance.

## Inquiry API and protection

The [request contract](Plan.md#request-contract) lists the allowed fields. The Worker accepts only POST with a matching `Origin` header and UTF-8 JSON. It rejects query strings, unknown fields, recipient overrides, attachments and bodies over 32 KiB. Both declared and streamed sizes are checked. Name, reply email, service and description are required. The server independently checks the optional deadline against the date in Sofia.

| Status | Meaning |
| --- | --- |
| 400, 413, 415, 422 | Malformed request, oversized body, unsupported media type or invalid fields |
| 403, 405 | Origin or verification rejected, or a method other than POST |
| 429 | Rate limit reached. Wait 60 seconds before retrying. |
| 503 | Configuration or service unavailable, timeout or unconfirmed submission |
| 200 | Local simulation only. The draft stays available. |
| 202 | The configured email provider accepted a verified request and returned a valid message ID. |

Every inquiry response uses JSON, `Cache-Control: no-store` and a reference. Successful submissions use the first eight hexadecimal characters of the normalized UUID in uppercase, matching the email subject. This short code is for support, never for authorization or deduplication. Only the reference, outcome and duration reach the application log. Workers Logs, invocation logs and traces are disabled in Wrangler. Keep request bodies, tokens, submitted fields and raw IPs out of monitoring and test artifacts.

### Configure each remote environment

1. For staging, set `ALLOWED_ORIGIN` in [wrangler.jsonc](wrangler.jsonc) to the protected HTTPS origin, with no path or trailing slash. Empty values disable the route. Production derives `ALLOWED_ORIGIN` and its Custom Domain from `seo.origin`. Use distinct origins.
2. Restrict the Turnstile widget to the correct hostname. Set `VITE_TURNSTILE_SITE_KEY` in the Vite build environment and store the matching `TURNSTILE_SECRET_KEY` as a Worker secret for that environment. Keep both out of `appsettings.json`. Only the site key belongs in the browser. Rebuild when changing it.
3. The browser requests the widget only on explicit send. The Worker checks [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) for success, the exact hostname and the `inquiry` action. It sends only the secret and token to Siteverify. The email adapter receives validated fields and the submission ID.
4. The [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) uses `CF-Connecting-IP` at the Cloudflare edge. Each environment has its own namespace. Confirm these IDs are unused by other Workers on the account before deployment. Tune `simple.limit` in the matching `INQUIRY_LIMIT` binding. The initial setting is five same-origin attempts per 60 seconds per source, approximate per Cloudflare location.
5. Use only a loopback address in local development. Local requests share a counter within a running server. Restarting Vite resets it. The local Worker calls only the simulated adapter. The local preview marker is rejected by both remote environments. Browser tests intercept Turnstile and Worker tests use synthetic responses. Live widget verification and delivery require separate staging checks.

## Structure

- [appsettings.json](appsettings.json) supplies public content. [build/](build/) contains the Zod schema, HTML renderer and content tests.
- [index.html](index.html), [privacy/index.html](privacy/index.html) and [src/](src/) contain the two templates, responsive styles, theme switch, navigation and dialogs.
- [shared/inquiry.ts](shared/inquiry.ts) defines service IDs, field types, Sofia date handling and validation without DOM or Worker dependencies.
- [src/inquiry.ts](src/inquiry.ts) manages form steps and in-memory drafts. [src/submission.ts](src/submission.ts) handles request IDs, the same-origin POST and safe responses. [src/turnstile.ts](src/turnstile.ts) owns the widget lifecycle.
- [public/assets/](public/assets/) contains the two WebP images, logo, Manrope fonts and their [font license](public/assets/manrope-license.txt).
- [worker/index.ts](worker/index.ts) routes the API. [worker/inquiries.ts](worker/inquiries.ts) coordinates the rate limit, [request validation](worker/request.ts), [Siteverify](worker/turnstile.ts) and the email adapter. Existing static files are served directly.
- [worker/email/](worker/email/) contains the notification builder, simulation and Resend HTTPS adapter.
- [tests/](tests/) covers Worker responses. [e2e/](e2e/) covers the browser experience at 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels.
- [vite.config.ts](vite.config.ts) and [wrangler.jsonc](wrangler.jsonc) configure the build, static asset routing and Worker. The Cloudflare Vite plugin is pinned to 1.72.4 to use Wrangler configuration directly. Its v2 configuration format is different.
- Separate TypeScript projects keep DOM types out of the Worker and Worker bindings out of the browser. Run `npm run cf-typegen` once if your editor is missing the generated `Env` type.

## Environments

| Selection at build time | Worker | Mail mode |
| --- | --- | --- |
| Default, no `CLOUDFLARE_ENV` | `gg-legal-portfolio-local` | `simulated` |
| `staging` | `gg-legal-portfolio-staging` | `disabled` |
| `production` | `gg-legal-portfolio` | `disabled` |

The local Worker cannot send real mail even with credentials present. The health endpoint checks the running Worker and, in live mode, the origin and server settings. Missing live configuration returns HTTP 503 without identifying a secret. It cannot confirm inbox delivery.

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

### Search and publication

The default `npm run build` creates an optimized local preview. Local and staging HTML include `noindex, nofollow`. The robots file excludes the API and allows crawlers to read the page directives. There is no sitemap or guessed canonical URL in previews. Staging disables both the public Workers subdomain and preview URLs. Before adding a staging route, protect it with an access policy and verify that signed-out visitors cannot reach either HTML page or the API. Search directives alone do not control access.

An explicit `CLOUDFLARE_ENV=production` build stops while launch content is outstanding. Set `seo.origin` to the final HTTPS origin without a port, trailing slash, credentials, path, query or fragment. Review the notice as described above. The build catches the supplied sample values and test wording. Human approval is still required.

The production build adds canonical and social URLs, references the existing desk image and lists only `/` and `/privacy/` in the sitemap. In the default contact-only mode the public email and phone are visible before typing, even without JavaScript. Visitors can prepare and copy text. The Worker rejects stale posts before reading the form. A live build requires an explicit mail mode and a public verification key. Changing public content does not enable email.

## Email and secrets

This repository is public. The `private` flag in [package.json](package.json) prevents accidental publication to the npm registry. It does not control GitHub visibility.

[.dev.vars.example](.dev.vars.example) lists the server-only mail settings and contains no credentials. Keep real values in ignored local files or the appropriate Worker secret store. Browser variables prefixed with `VITE_` are public. Keep API keys, the destination mailbox and bot verification secrets on the server.

The Worker builds a single notification for Georgi. A fixed Bulgarian service label and a short reference form the subject. The visitor's name, address, service, optional date and description appear in the plain-text body. The validated visitor address is used for `Reply-To`. The visitor receives no automatic confirmation.

### Retry behavior

Resend requests use [an idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) of `inquiry/<submissionId>`. The same normalized draft reuses the full ID and the same email payload. A new Turnstile token is verified separately on each remote attempt. The Worker supplies a five-second send deadline. Quota errors, conflicts, timeouts and invalid receipts cannot produce a success response.

After an uncertain send, the open page stops unchanged retries 15 seconds before the 24-hour key window ends, or if the clock moves before the attempt. The visitor can still copy the draft and contact the practice. This protection is limited to the open page. Reloading discards the in-memory draft and ID. Check whether the original arrived before creating another inquiry.

### Future staging verification

Live delivery is outside the current local simulation. Keep `MAIL_MODE` set to `disabled` on both remote Workers until the owner approves testing.

1. Verify a dedicated sending subdomain in Resend. Use its exact DNS records, preserve existing inbound MX records and check DMARC alignment. Disable [open and click tracking](https://resend.com/docs/api-reference/domains/update-domain) in the sending domain settings.
2. Follow the [remote configuration](#configure-each-remote-environment) for staging. Store `RESEND_API_KEY` with sending-only access to the verified domain, plus `MAIL_FROM` and the approved staging `INQUIRY_TO` as Worker secrets. Use one bare mailbox address per setting. The Worker adds the display name. Keep the public contact address independent.
3. For an approved staging run, select `MAIL_MODE` of `resend` on staging only. Use synthetic input, verify one provider event and check actual receipt, spam placement, sender authentication, Bulgarian text, date and the Reply recipient. Check delivery, bounce and suppression events separately. Record only the outcome and reference. Restore `disabled` to stop mail.

See [the email milestone](Plan.md#m5--inquiry-email-service) for remaining launch checks.
