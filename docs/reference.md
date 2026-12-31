# Technical reference

[Quick start](../README.md#run-locally) · [Project structure](#structure) · [Commands](#development-commands) · [Release checks](#release-checks) · [Inquiry API](#inquiry-api-and-protection) · [Environments](#environments) · [Email](#email-and-secrets) · [Privacy](#privacy-review)

## Structure

The site follows the approved Variant 2 design. The initial view uses the light palette. Only `gg-theme` persists in local storage. With blocked storage, theme switching works until reload.

- [appsettings.json](../appsettings.json) supplies public content. [build/](../build/) contains the Zod schema, HTML renderer and content tests.
- [index.html](../index.html), [privacy/index.html](../privacy/index.html) and [src/](../src/) contain the two templates, responsive styles, theme switch, navigation and dialogs.
- [shared/inquiry.ts](../shared/inquiry.ts) defines service IDs, field types, Sofia date handling and validation without DOM or Worker dependencies.
- [src/inquiry.ts](../src/inquiry.ts) manages form steps and in-memory drafts. [src/submission.ts](../src/submission.ts) handles request IDs, the same-origin POST and safe responses. [src/turnstile.ts](../src/turnstile.ts) owns the widget lifecycle.
- [public/assets/](../public/assets/) contains the two WebP images, logo, Manrope fonts and their [font license](../public/assets/manrope-license.txt).
- [worker/index.ts](../worker/index.ts) routes the API. [worker/inquiries.ts](../worker/inquiries.ts) coordinates the rate limit, [request validation](../worker/request.ts), [Siteverify](../worker/turnstile.ts) and the email adapter. Existing static files are served directly.
- [worker/email/](../worker/email/) contains the notification builder, simulation and Resend HTTPS adapter.
- [tests/](../tests/) covers Worker responses. [e2e/](../e2e/) covers the browser experience at 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels.
- [vite.config.ts](../vite.config.ts) and [wrangler.jsonc](../wrangler.jsonc) configure the build, static asset routing and Worker. The Cloudflare Vite plugin reads the Wrangler configuration directly.
- Separate TypeScript projects keep DOM types out of the Worker and Worker bindings out of the browser. Run `npm run cf-typegen` once if your editor is missing the generated `Env` type.

## Development commands

After [installing dependencies](../README.md#run-locally), run these commands from the repository root. Leave `CLOUDFLARE_ENV` unset for everyday development.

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
| `npm run prepare:production -- --mode=disabled` | Build and dry-run a contact-only release with [reviewed settings and a revision](../Operations.md#2-rehearse-and-publish). No upload. Use `--mode=resend` only with the approved public widget key. |
| `npm run check:public -- --mode=disabled` | After publication, make [read-only HTTPS checks](../Operations.md#3-verify-the-release) with the deployed revision. Use `--mode=resend` for live mail. No form submission. |

### Verify a change

Install Chromium with `npx playwright install chromium` for focused development checks. The browser tests start an isolated Vite server on port 5188 by default.

```powershell
npm test
npm run test:e2e
npm run build
npm run preview
```

To test the built site, leave the preview running and set `$env:BASE_URL` to its local origin in another PowerShell window. Run `npm run test:e2e` there and clear the override with `Remove-Item Env:BASE_URL`. Use only synthetic data. To use an existing compatible Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the full executable path.

**Windows troubleshooting** · If Vite reports `No matching HTML proxy module` for `/privacy/` during development, the theme switch on that page may fail to load. Run `npm run build` followed by `npm run preview` and check the same page in the built preview. The release suite checks both paths separately.

| Request | Expected local result |
| --- | --- |
| `GET /` | 200 and the Bulgarian homepage |
| `GET /privacy/` | 200 and the full Bulgarian notice with its own title, description and theme switch |
| `GET /robots.txt` | 200 with a rule for API paths and no local sitemap |
| `GET /sitemap.xml` | 404 until a named production build with reviewed content |
| `GET /api/health` | 200 with a JSON status and the configured mail mode |
| `POST /api/inquiries` | 200 with a simulation marker and a reference for a valid local test. A non-simulated send is unavailable. |
| `GET /api/missing` | 404 with JSON |
| `GET /missing` | Bulgarian 404 page with links to the homepage and contacts |

## Release checks

Follow the [release check instructions](../README.md#automated-release-checks) from a clean checkout. The [release workflow](../.github/workflows/release-checks.yml) runs the **Portfolio checks** job on pull requests targeting `main`, pushes to `main` and manual dispatch. The job has read-only repository access. It does not deploy, use provider secrets or upload test artifacts. To enforce a successful run at merge time, the repository ruleset for `main` must require this check.

| Step | What it checks |
| --- | --- |
| Unit and Worker tests | Input boundaries, Sofia dates, validation, challenge expiry, timeouts, rate limiting, simulated delivery, retries and log redaction |
| TypeScript and build | Public settings, generated bindings, strict type checks, both HTML pages, static assets and Worker bundle |
| Development server | Chromium navigation, dialogs, mobile layout, form lifecycle and accessibility |
| Built local preview | The full browser suite in Chromium and Firefox, including a real POST to the local simulator. Each engine starts a new server with independent rate counters. |
| Isolated staging build | Disabled delivery and public preview routes, search exclusion, local assets, response headers, intercepted Turnstile script and iframe |
| Isolated production build | Synthetic settings, Wrangler dry run, single domain, revision headers, sitemap, public checks redirected to loopback and direct contact with JavaScript on or off |

The [release runner](../build/check-release.ts) creates temporary subdirectories for the two named builds, removes them on completion and keeps the original build in `dist/`. The production fixture exercises the release path while leaving the real settings and publication checks intact. Do not deploy the fixture.

Playwright uses loopback HTTP only. Provider requests are intercepted in memory. An unhandled off-site browser request fails the test. Traces, screenshots, videos and retained failure output are disabled. Use only synthetic inquiries and keep any manual screenshots free of form values.

The built site uses Cloudflare Static Assets `_headers` rules. The Worker sets its own headers on API responses and missing pages. The content security policy allows local assets, the exact early theme script by hash and the Turnstile script and frame origin. The form only posts to its own origin. Firefox requires an explicit request referrer policy here so the Worker can verify the origin. No page path or query accompanies the POST.

### Checks before launch

Record a date, build commit, test environment and pass or fail for each manual check in the [release checklist](../Plan.md#manual-release-checks). Keep mailbox addresses, inquiry text, tokens and message screenshots out of evidence.

1. Compare desktop and mobile layouts against the approved design. Use a physical phone for the mobile menu, focus, on-screen keyboard, review, privacy tab, draft restoration and both themes.
2. On the access-controlled staging site, confirm signed-out restrictions, then inspect response headers and asset requests while authorized. Confirm the real Turnstile widget renders, can be cancelled and can pass verification under the deployed policy.
3. Keep the approved inbox exercise separate. Follow [staging verification](#staging-inbox-test) only after the owner approves testing. Record receipt and Reply routing independently of provider acceptance.

## Inquiry API and protection

The [request contract](../Plan.md#request-contract) lists the allowed fields. The Worker accepts only POST with a matching `Origin` header and UTF-8 JSON. It rejects query strings, unknown fields, recipient overrides, attachments and bodies over 32 KiB. Both declared and streamed sizes are checked. Name, reply email, service and description are required. The server independently checks the optional deadline against the date in Sofia.

| Status | Meaning |
| --- | --- |
| 400, 413, 415, 422 | Malformed request, oversized body, unsupported media type or invalid fields |
| 403, 405 | Origin or verification rejected, or a method other than POST |
| 429 | Rate limit reached. Wait 60 seconds before retrying. |
| 503 | Configuration or service unavailable, timeout or unconfirmed submission |
| 200 | Local simulation only. The draft stays available. |
| 202 | The configured email provider accepted a verified request and returned a valid message ID. |

The local simulator returns `simulated: true`. Only HTTP 202 with a matching reference clears the accepted draft. The browser respects `Retry-After` on HTTP 429 and never retries automatically. A change to the normalized fields creates a new submission ID.

Every inquiry response uses JSON, `Cache-Control: no-store` and a reference. Successful submissions use the first eight hexadecimal characters of the normalized UUID in uppercase, matching the email subject. This short code is for support, never for authorization or deduplication. Only the reference, outcome and duration reach the application log. Workers Logs, invocation logs and traces are disabled in Wrangler. Keep request bodies, tokens, submitted fields and raw IPs out of monitoring and test artifacts.

### Configure each remote environment

1. For staging, set `ALLOWED_ORIGIN` in [wrangler.jsonc](../wrangler.jsonc) to the protected HTTPS origin, with no path or trailing slash. An empty value disables submissions. Production derives `ALLOWED_ORIGIN` and its Custom Domain from `seo.origin`. Use distinct origins.
2. Restrict the Turnstile widget to the correct hostname. Set `VITE_TURNSTILE_SITE_KEY` in the Vite build environment and store the matching `TURNSTILE_SECRET_KEY` as a Worker secret for that environment. Keep both out of `appsettings.json`. Only the site key belongs in the browser. Rebuild when changing it.
3. The browser requests the widget only on explicit send. The Worker checks [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) for success, the exact hostname and the `inquiry` action. It sends only the secret and token to Siteverify. The email adapter receives validated fields and the submission ID.
4. The [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) uses `CF-Connecting-IP` at the Cloudflare edge. Each environment has its own namespace. Confirm these IDs are unused by other Workers on the account before deployment. Tune `simple.limit` in the matching `INQUIRY_LIMIT` binding. The initial setting is five same-origin attempts per 60 seconds per source, approximate per Cloudflare location.
5. Use only a loopback address in local development. Local requests share a counter within a running server. Restarting Vite resets it. The local Worker calls only the simulated adapter. The local preview marker is rejected by both remote environments. Browser tests intercept Turnstile and Worker tests use synthetic responses. Live widget verification and delivery require separate staging checks.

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

An explicit `CLOUDFLARE_ENV=production` build stops while launch content is outstanding. Set `seo.origin` to the final HTTPS origin without a port, trailing slash, credentials, path, query or fragment. Complete the [privacy review](#privacy-review). The build catches the supplied sample values and test wording. Human approval is still required.

The production build adds canonical and social URLs, references the existing desk image and lists only `/` and `/privacy/` in the sitemap. In the default contact-only mode the public email and phone are visible before typing, even without JavaScript. Visitors can prepare and copy text. The Worker rejects stale posts before reading the form. A live build requires an explicit mail mode and a public verification key. Changing public content does not enable email.

## Email and secrets

This repository is public. The `private` flag in [package.json](../package.json) prevents accidental publication to the npm registry. It does not control GitHub visibility.

[.dev.vars.example](../.dev.vars.example) lists the server-only mail settings and contains no credentials. Keep real values in ignored local files or the appropriate Worker secret store. Browser variables prefixed with `VITE_` are public. Keep API keys, the destination mailbox and bot verification secrets on the server.

The Worker builds a single notification for Georgi. A fixed Bulgarian service label and a short reference form the subject. The visitor's name, address, service, optional date and description appear in the plain-text body. The validated visitor address is used for `Reply-To`. The visitor receives no automatic confirmation.

### Retry behavior

Resend requests use [an idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) of `inquiry/<submissionId>`. The same normalized draft reuses the full ID and the same email payload. A new Turnstile token is verified separately on each remote attempt. The Worker supplies a five-second send deadline. Quota errors, conflicts, timeouts and invalid receipts cannot produce a success response.

After an uncertain send, the open page stops unchanged retries 15 seconds before the 24-hour key window ends, or if the clock moves before the attempt. The visitor can still copy the draft and contact the practice. This protection is limited to the open page. Reloading discards the in-memory draft and ID. Check whether the original arrived before creating another inquiry.

### Staging inbox test

Keep `MAIL_MODE` set to `disabled` on both remote Workers until the owner approves testing.

1. Verify a dedicated sending subdomain in Resend. Use its exact DNS records, preserve existing inbound MX records and check DMARC alignment. Disable [open and click tracking](https://resend.com/docs/api-reference/domains/update-domain) in the sending domain settings.
2. Follow the [remote configuration](#configure-each-remote-environment) for staging. Store `RESEND_API_KEY` with sending-only access to the verified domain, plus `MAIL_FROM` and the approved staging `INQUIRY_TO` as Worker secrets. Use one bare mailbox address per setting. The Worker adds the display name. Keep the public contact address independent.
3. For an approved staging run, select `MAIL_MODE` of `resend` on staging only. Use synthetic input, verify one provider event and check actual receipt, spam placement, sender authentication, Bulgarian text, date and the Reply recipient. Check delivery, bounce and suppression events separately. Record only the outcome and reference. Restore `disabled` to stop mail.

See [the email milestone](../Plan.md#m5--inquiry-email-service) for remaining launch checks.

## Privacy review

Start the [local site](../README.md#run-locally) and open **Поверителност** in the contact section or the final inquiry review. The notice opens at `/privacy/` in a separate tab. Close that tab to return to the original draft. Both pages work as static HTML for reading and share the theme preference. The notice does not load the inquiry code, analytics or a verification widget.

The Bulgarian draft describes the local simulation and identifies outstanding decisions.

Before receiving real inquiries, the practice should replace the draft in [appsettings.json](../appsettings.json) and review the actual arrangements.

- Identify the controller and the contact for rights requests. Confirm whether the public email can receive these requests. The reviewed notice uses `contact.email`.
- Record the purpose and legal basis for each use, including inquiry handling and abuse prevention. Describe mandatory and optional fields, recipients, applicable rights and how to complain.
- Check the hosting, verification, delivery and mailbox providers. Record processing locations, retention and any transfers outside the EEA and applicable safeguards.
- Decide who may read mail, how access is granted and revoked, and how to secure accounts. Set retention and deletion procedures for inbox, sent items, trash, backups, logs and provider copies. Assign a person to handle requests and check deletion.

Review the [Bulgarian GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=BG) and [Bulgarian data protection authority](https://cpdp.bg/) with the practice. After approval, update the summary and sections and set `privacy.draft` to `false`.

[Back to the README](../README.md) · [Production operations](../Operations.md)
