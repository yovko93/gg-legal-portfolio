# GG Portfolio — Variant 2 implementation plan

**Release goal** · A Bulgarian legal services portfolio that sends an inquiry to Georgi’s inbox and lets him reply directly to the visitor.

**Design baseline** · Approved Variant 2. The private prototype stays separate from the public source tree. Its light palette is the reference for the first visit.

**Status** · M8 launch preparation is in progress. The public phone and email are configured. [Automated checks](README.md#automated-release-checks) run on PRs and `main`. Inquiries remain in [local simulation](README.md#try-the-inquiry-flow). No site has been published. The domain, approved privacy text, [manual checks](#manual-release-checks), monitoring owner and launch approval are outstanding. See the [editing guide](README.md#edit-website-content) and [production runbook](Operations.md).

## 1. Architecture decision

Reuse the existing HTML, CSS, local Manrope fonts, WebP images and SVG illustrations. Convert the small interactive scripts to TypeScript. Deploy the site and a single server-side endpoint together under one domain.

| Component | Choice | Responsibility |
| --- | --- | --- |
| Public site | Semantic HTML, CSS, TypeScript, Vite | Render the Bulgarian content immediately. Use JavaScript for navigation, dialogs and form state. |
| Hosting and API | Cloudflare Workers with Static Assets | Serve files and handle `POST /api/inquiries` on the same origin. |
| Email | `InquiryEmailService` with a Resend REST adapter | Deliver one plain-text notification to the configured mailbox and set the visitor as the reply address. |
| Abuse prevention | Cloudflare Turnstile and Worker rate limiting | Verify submissions on the server and limit repeated attempts. |
| Verification | Vitest, Workers test integration and Playwright | Test validation, email construction, provider errors, keyboard interaction and responsive layouts. |
| Delivery | Public GitHub repository, GitHub Actions and Wrangler | Run checks on pull requests, test a preview and release a reviewed commit. |

The initial site has four services, one form and no signed-in area. One repository and one deployment are sufficient. Keep the mailbox as the working record for v1. A separate .NET API, database, queue and admin interface would add maintenance without meeting an additional launch requirement. Revisit ASP.NET Core if an existing .NET host, client accounts or a case management workflow changes that calculation.

### Operating assumptions

- At low volume, the proposed hosting, bot checks and transactional sending can fit the free tiers. Budget separately for domain registration and renewal, a mailbox if needed, and CI usage beyond the account allowance.
- Cloudflare lists free static asset requests and 100,000 Worker requests per day on Free. Turnstile has a free plan. Resend Free allows 100 emails per day and 3,000 per month across the account. Each successful inquiry uses one outgoing email. Check limits again at launch.
- Resend is a proposed provider. Its Trust Center reports US storage and 30-day retention of email and log data on Free, including when using an EU sending region. Confirm that this is acceptable for the practice before taking live inquiries. If EU-only handling is required, review the entire processing chain and replace any incompatible providers before launch.
- There is no durable application queue. A failed submission stays in the open page for correction or retry. A later bounce needs operational follow-up. If every inquiry must be recoverable independently of mail delivery, plan secured storage, retention and a retry worker before promising that guarantee.

## 2. Delivery roadmap

Estimates assume one developer, access to the approved source and existing artwork, and one language. The revised **22–35 engineering hours** include configurable content in M2.1 and exclude waiting for DNS changes, account provisioning, content approval and privacy review. Re-estimate if the provider or data-storage requirements change.

| Milestone | Outcome | Hours | Depends on |
| --- | --- | ---: | --- |
| M1 | Project foundation and local development | 2–3 | Approved source |
| M2 | Responsive Variant 2 with light and dark themes | 3–4 | M1 |
| M2.1 | Configurable website content in one JSON file | 2–3 | M2 |
| M3 | Inquiry form with review and editing | 3–5 | M2.1 |
| M4 | Validated API and abuse prevention | 3–5 | M1 and agreed field names |
| M5 | Email service and real inbox verification | 3–5 | M3, M4 and approved test infrastructure |
| M6 | Final copy, privacy and search visibility | 2–3 | M2.1 and owner inputs |
| M7 | Automated tests and release checks | 3–4 | M3–M6 |
| M8 | Production deployment and support | 2–3 | M7 and launch approval |

Start the domain, mailbox and provider review alongside M1. Agree on the request contract before splitting work between M3 and M4. Write each feature’s tests alongside it. M7 brings them together.

### M1 — Project foundation

- [x] **M1.1** Maintain a public repository named `gg-legal-portfolio`. Use short feature branches with pull requests to `main`. Keep the approved prototype unchanged.
- [x] **M1.2** Create a Vite vanilla TypeScript project. Pin a supported Node.js LTS version, commit the npm lockfile and enable strict type checking. Keep browser types separate from Worker bindings.
- [x] **M1.3** Add the Cloudflare Vite plugin. Set the Worker entry to `worker/index.ts` and route `/api/*` to the Worker first. Return a real 404 for unknown paths.
- [x] **M1.4** Define local, staging and production settings. Ignore `.dev.vars`, secrets, generated output and test artifacts. Commit an example file with dummy values only.
- [x] **M1.5** Add a README with setup commands, a short AGENTS.md covering secrets and test boundaries, and this plan as `Plan.md`. Provide scripts for development, type checks, tests, build and preview.

**Acceptance** · From a clean checkout, `npm ci`, `npm run dev` and `npm run build` work using simulated mail. No live credentials are needed.

#### Running the project

Use the [README](README.md#run-locally) from a fresh checkout. The repository already contains the Vite and Worker configuration. The commands below run the tests and preview the build without sending email.

```powershell
npm ci
npm test
npm run build
npm run preview
```

| Proposed location | Contents |
| --- | --- |
| `index.html`, `privacy/index.html` | Portfolio and privacy notice. Configure the build to emit both pages. |
| `public/assets/` | Portrait, desk photo, logo, fonts and font license |
| `appsettings.json`, `build/` | Public Bulgarian content, validation and static HTML generation |
| `src/` | Page styles, navigation, service dialogs, inquiry form and review state |
| `shared/inquiry.ts` | Stable service identifiers, Bulgarian labels, field limits and validation |
| `worker/index.ts`, `worker/inquiries.ts` | Route, request checks, response mapping and orchestrating a send |
| `worker/email/`, `worker/abuse/` | Notification builder, Resend adapter, test double, Turnstile and rate limiting |
| `tests/`, `.github/workflows/` | Unit, integration and browser tests, CI and release workflows |
| `vite.config.ts`, `wrangler.jsonc` | Build, routes, bindings and environment configuration |

### M2 — Preserve Variant 2 and add a theme switch

- [x] **M2.A** Import the prototype’s `dist/index.html`, `dist/style.css`, `dist/app.js` and `dist/assets/` as editable source. Exclude prior hosting identifiers, Git metadata and deployment archives.
- [x] **M2.B** Keep the mint background, gold underline, arched portrait, scales emblem, four illustrated services and “Как работя” photo. Preserve the Bulgarian type forms.
- [x] **M2.C** Keep navigation in the header and end the page with the contact section. Preserve active section links, the mobile menu, FAQ and service examples. Use stable IDs instead of array positions for service selection.
- [x] **M2.D** Test the layout at 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels. Check keyboard navigation, focus restoration after dialogs, zoom, reduced motion and readable errors.
- [x] **M2.E** Start in light mode. Add a keyboard-accessible moon/sun button to the header for switching between light and dark. Keep the same layout, images and service illustrations in both themes. Apply theme colors to the menu, dialogs, controls, errors and focus indicators.
- [x] **M2.F** Restore the chosen theme before first paint when storage is available. If storage is blocked, keep the switch functional for the open page. Persist only `gg-theme` (`light` or `dark`). Keep inquiry drafts in memory.

**Acceptance** · The approved desktop and mobile layouts remain recognisable. No text or control is clipped. Each service opens its own example and selects the corresponding inquiry type. A first visit uses the approved light palette. Selecting dark survives a reload when the browser permits storage.

**Verification** · Chromium layout checks cover both themes at all seven widths, keyboard navigation, focus restoration, blocked storage and reflow at the effective viewport of 200% zoom. M7 adds Firefox coverage. A physical phone check remains open.

### M2.1 — Configurable website content

- [x] **M2.1.1** Move the profile, hero, contact details, page title and meta description to one public `appsettings.json`. Reuse the profile in the header, seal, portrait description and inquiry greeting.
- [x] **M2.1.2** Configure all four cards, service examples, required materials, field hints and inquiry descriptions. Keep the four existing IDs and their illustrations fixed.
- [x] **M2.1.3** Configure the “Как работя” heading, ordered steps and button. Let editors add, remove, reorder and temporarily hide FAQ entries. Omit the FAQ and its header link when disabled or empty.
- [x] **M2.1.4** Validate the settings during development and build. Render escaped public copy into HTML so it works without JavaScript. Keep delivery settings and credentials on the server.
- [x] **M2.1.5** Document editing and publication. Check edited content, invalid settings, FAQ visibility, both themes, service selection and the production build.

**Acceptance** · Editing one JSON file updates the built page and dialogs. Invalid fields identify the error before publication. The initial text and layout match Variant 2. A content change takes effect on the hosted site after a new build and deployment.

**Verification** · The default copy produced identical full-page screenshots at eight viewport widths in both themes. Browser tests also passed on a preview with a longer profile, an edited service, an additional step and the FAQ disabled. A malformed file and a blank FAQ answer each blocked the build.

### M3 — Visitor inquiry flow

- [x] **M3.1** Keep “Направете запитване” and all service-specific entry points. Require a reply email and a name. Show field errors in Bulgarian.
- [x] **M3.2** Keep “Преглед на запитването” as a local preview. Display the exact service, name, address, description and deadline before sending. Include “Редактирайте”, “Копирайте текста” and one explicit “Изпрати запитването” action.
- [x] **M3.3** Keep drafts in page memory only. Isolate them per service. When changing services, restore that service’s draft or start empty. Returning to the original service restores its text and date.
- [x] **M3.4** Show “Изпращане…” while waiting. Block repeated submits and edits during the request. Announce results to assistive technology. Clear only the accepted draft.
- [x] **M3.5** Keep the draft and provide retry and direct contact options on failure. If scripts or bot verification cannot load, the public email and phone should remain reachable in the HTML.

**Acceptance** · Opening, previewing, copying, editing or closing a draft sends zero emails. A single explicit send starts at most one inquiry POST after verification. A failed request retains the text and deadline.

**Verification** · Chromium tests passed against both local development and the production build served locally. The tests cover all four services, separate drafts, local review and copy, single submission, recovery after network failure and throttling, and deadline validation at Sofia midnight. The local Worker returned HTTP 503. Intercepted HTTP 202 responses verified the reference display and clearing only the accepted draft. No email was sent.

#### Request contract

For live delivery the browser submits the reviewed fields, a stable `submissionId` and a fresh `turnstileToken` on each confirmed attempt. A cancelled or failed challenge leaves the draft in the browser. The client never supplies a sender or recipient. Local simulation uses a fresh loopback-only marker in the verification field. Remote Workers reject it.

Send JSON over HTTPS to `POST /api/inquiries`. Never place form values in URLs. Field limits below are project defaults.

| Field | Required | Rule |
| --- | --- | --- |
| `service` | Yes | `appeal` → Жалби, `contract` → Договори, `authority` → За възложители, `bidder` → За участници |
| `email` | Yes | One trimmed reply address, up to 254 characters. Reject header line breaks and multiple recipients. |
| `name` | Yes | 1–100 characters after trimming. Accept Bulgarian names on a single line. |
| `message` | Yes | 1–2,000 characters after trimming. Preserve internal line breaks. |
| `deadline` | No | Valid calendar date in `YYYY-MM-DD` format, today or later in `Europe/Sofia`. Omit if empty. |
| `submissionId` | Yes | Random UUID v4, reused for an unchanged retry. Generate a new one after a material edit or new inquiry. |
| `turnstileToken` | Yes | Fresh token for the current attempt, up to 2,048 characters. Exclude it from email content and logs. |

### M4 — Inquiry API and protection

- [x] **M4.1** Allow POST with JSON from the expected origin. Enforce a 32 KiB request limit, including streamed bodies. Validate the schema again in the Worker. Reject unknown mail headers, recipients and attachments.
- [x] **M4.2** Start with a configurable limit of five attempts per minute per source IP for this endpoint. Use trusted edge metadata and keep raw IPs out of application logs. Treat this limit as approximate per Cloudflare location.
- [x] **M4.3** Request a Turnstile token at final submission. Verify it through Siteverify in the Worker and check the expected hostname and action. On expiry or failure, obtain a fresh token before another attempt.
- [x] **M4.4** Call the email service only after the checks pass. Use bounded timeouts. Respond with JSON, `Cache-Control: no-store`, a safe status code and an opaque reference. Exclude provider error details.
- [x] **M4.5** Log only the reference, outcome, duration and, if useful for support, provider message ID. Disable request body logging and prevent monitoring tools from collecting form contents.

| Response | Visitor experience |
| --- | --- |
| `202` after provider acceptance | “Запитването е прието за изпращане.” Show a reference. |
| `400`, `413`, `415`, `422` | Correct invalid input or show a safe request error. No email. |
| `403` | Explain that verification failed and refresh the challenge when appropriate. |
| `429` from local throttling | Ask the visitor to wait and respect `Retry-After`. |
| `503` or timeout | Explain that sending could not be confirmed. Preserve the draft, offer retry and show direct contacts. |

**Acceptance** · Invalid or throttled requests make zero external calls. A failed bot check makes zero email calls. No credential appears in client assets or logs.

**Verification** · Local development and preview checks exercised the Worker, including a sixth attempt returning 429. Tests covered streamed bodies, mandatory names, rejected origins, wrong challenge hostnames and actions, expiry, cancellation, late responses, safe logs and simulated email acceptance. Local builds for staging and production included the public site key and excluded synthetic secret markers. Live Turnstile verification and mailbox receipt remain staging checks.

**Delivery boundary** · In the default local build, a loopback request can only invoke the simulator. Remote builds require a public site key, a verified challenge, explicit mail configuration and server secrets. Missing settings keep delivery disabled. A successful response and the email subject share a short reference. The full submission ID remains the retry key.

### M5 — Inquiry email service

**Current scope** · Local simulation only. The Worker builds the notification and discards it without external network access. The browser displays a test reference and preserves the draft. The remote adapter is implemented and tested with mocked HTTPS responses. Staging and production remain disabled.

**Launch requirement** · When a valid inquiry is submitted, send one notification to Georgi’s designated mailbox. A normal Reply in his mail client should address the visitor. A visitor confirmation email is outside v1.

- [x] **M5.1** Implement a fake for local development and CI using the M4 `InquiryEmailService.send(inquiry, signal)` interface. The production adapter calls the provider’s HTTPS API from the Worker.
- [ ] **M5.2** Configure a verified sending subdomain. Publish the exact SPF, DKIM and return-path records supplied by the provider. Review DMARC alignment and preserve the existing incoming mailbox’s MX records.
- [ ] **M5.3** Use a sending-only key scoped to the domain. Store `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` as Worker secrets. Set `MAIL_FROM`, `INQUIRY_TO` and `ALLOWED_ORIGIN` on the server per environment. Only the public Turnstile site key belongs in the client.
- [x] **M5.4** Build the subject from an allowlisted Bulgarian service label and a short reference. Use plain text and keep the reply address separate from the sender.
  - [ ] Disable open and click tracking in the verified sending domain settings before live tests.
- [x] **M5.5** Send `Idempotency-Key: inquiry/<submissionId>`. Reuse the same email payload and key on uncertain retries within Resend’s 24-hour window. A fresh verification token must never change that payload. Do not retry blindly after the window.
- [x] **M5.6** Await provider acceptance and a valid message ID before returning success. Map timeouts, quota exhaustion and provider failures to safe errors.
  - [ ] Check the provider’s event history for delivery, suppression and bounces after an approved staging send.
- [ ] **M5.7** Send a synthetic inquiry to an approved staging inbox. Check actual receipt, Bulgarian text, date, spam placement, sender authentication and the Reply recipient. Keep real customer information out of testing.

**Local verification** · Tests cover all four Bulgarian messages, single-recipient routing, the Reply address, aborts, bad receipts, quota exhaustion and a simulated lost response. An unchanged retry with a new challenge kept the same payload and key. The mock provider recorded one delivery. Browser checks cover double clicks, the local test notice, draft preservation and blocking stale retries. The retry window is tracked only while the page is open.

#### Example notification

All addresses are illustrative. The server controls the first two fields. The visitor supplies the reply address.

```text
From: Георги | Уебсайт <forms@notify.example.com>
To: office@example.com
Reply-To: visitor@example.org
Subject: Ново запитване — Договори · 73A1F209

Име: Мария
Имейл: visitor@example.org
Услуга: Изготвяне на договор
Желан срок: 15.02.2027 г.

Нужен ми е договор за изработка на сайт с плащане на три етапа.
```

**Acceptance** · The staging inbox receives one correct email. A double-click and a simulated lost response followed by an unchanged retry do not create a second message. Provider acceptance, delivery to a mail server and inbox placement are separate checks.

### M6 — Content, privacy and SEO

- [x] **M6.1** Finalize public content.
  - [x] Owner confirmed Георги Гърков, Юрист, the portrait and all four services.
  - [x] Label sample contacts clearly and verify `mailto:` and `tel:` rendering with synthetic data. Keep the masked phone as text.
  - [x] Replace the sample heading, email and phone with approved values. Verify both links with JavaScript off on mobile and desktop. Keep the delivery mailbox separate.
- [x] **M6.2** Put this warning beside the message field. “Опишете случая накратко. Не изпращайте ЕГН, номера на лични документи, здравни данни или поверителни материали.” Keep file uploads disabled.
- [ ] **M6.3** Have the practice review the Bulgarian privacy notice and provider terms. Document who handles inquiries, purpose, legal basis, recipients, transfers, retention, rights and a contact for requests. Include mailbox deletion and access controls.
  - [x] Prepare the editable Bulgarian draft at `/privacy/` describing the local test and open decisions. See the [review checklist](README.md#review-the-privacy-notice).
  - [ ] Confirm the controller, provider arrangements, applicable legal basis, mailbox controls and retention. Replace the draft after review.
- [x] **M6.4** Link the privacy notice beside the final send control and in the contact section. Ensure it opens without losing a draft. Keep advertising and analytics out of the first release.
- [ ] **M6.5** Prepare both pages for search and sharing.
  - [x] Render Bulgarian HTML, distinct titles, descriptions, sharing metadata and favicon. Return helpful Bulgarian HTML for unknown pages and JSON for unknown API routes.
  - [x] Exclude previews from indexing. Disable the public Workers subdomain and preview URLs for staging. Generate canonical links and a two-page sitemap only for reviewed production builds.
  - [ ] Set the confirmed public domain, verify final URLs and sharing previews, and check signed-out access restrictions before opening any staging route.

**Verification** · Local development and built preview checks covered both themes, keyboard navigation, the field warning, the new tab and draft preservation. Both pages are readable without JavaScript. Checked privacy layouts from 320 to 1440 CSS pixels. Verified the staging configuration locally. The named production build rejected the draft and sample contacts. An isolated synthetic build verified direct contact fallback, canonical URLs, sitemap and robots rules. No domain, provider or access policy was configured remotely.

**Acceptance** · The owner has reviewed the copy and data handling. Production contains no example contacts or demo-only instructions. Public contact options work without JavaScript.

### M7 — Testing and release checks

- [x] **M7.1** Unit-test all four service mappings, empty messages, Bulgarian characters, 2,000/2,001 character boundaries, malformed emails, impossible dates and midnight in Sofia in winter and summer.
- [x] **M7.2** Test the Worker with simulated Siteverify and mail responses. Cover rejection, expiry, throttling, quota exhaustion, delayed replies, connectivity loss, idempotency and redaction.
- [x] **M7.3** Run Playwright flows for navigation, each service, draft isolation, edit, copy, send, retry, keyboard focus and the mobile menu. Use synthetic data and fake email in CI.
- [ ] **M7.4** Check the design and interaction on desktop and mobile.
  - [x] Compare screenshots against Variant 2. Services through FAQ matched at 390 and 1440 CSS pixels. At 320 pixels the longer name adds one line to the introduction. Keep the approved theme control, privacy links and footer removal.
  - [x] Verify visible keyboard focus, contrast and saved theme on both pages, including the form and final review. Check the header around the 900-pixel navigation breakpoint.
  - [x] Run the built local site in Chromium and Firefox. Verify that the form sends the correct origin without disclosing the page path or query.
  - [ ] Complete the physical phone check before release.
- [ ] **M7.5** Require a clean install, type check, tests and production build on pull requests. Verify the deployed staging site separately.
  - [x] Add a read-only [GitHub Actions workflow](.github/workflows/release-checks.yml) with pinned actions, Node.js, npm and the lockfile. Run `npm run check:release` without deployment or live mail.
  - [x] Inspect both pages, assets and response headers in local staging and production builds. Load the intercepted challenge script and frame under the built policy. Exercise the production path with synthetic content in a separate directory.
  - [ ] Require **Portfolio checks** in the repository rules for `main`.
  - [ ] Check the protected staging route with the real Turnstile configuration.

**Local verification** · A clean install passed the type check, all 82 unit and Worker tests and 118 browser test executions. Chromium ran 36 development checks and both Chromium and Firefox ran 38 local preview checks each. The isolated staging and production builds passed three Chromium checks each.

**Acceptance** · All critical checks pass. PRs cannot send real mail. The staging inbox test is recorded separately from automated tests, with no private message content in CI artifacts.

#### Manual release checks

Record only the date, build commit, environment and outcome. Keep personal information, addresses, tokens and message contents out of the evidence.

| Check | Evidence needed | Status |
| --- | --- | --- |
| Physical phone | Phone and browser, both themes, keyboard, menu, inquiry review and draft after closing the privacy tab | Pending |
| Protected staging | Signed-out restriction, both pages and assets, security headers, real Turnstile challenge, cancellation and server verification | Pending setup |
| M5 staging inbox | Approved synthetic send, one receipt, sender authentication, Bulgarian text, date, spam placement and Reply recipient | Deferred by owner. Local simulation only |

### M8 — Production launch and support

- [ ] **M8.1** Configure a separate production deployment, custom domain, HTTPS and one canonical hostname. Keep staging keys and mailboxes separate. Restrict CI credentials to their required deployment scope.
  - [x] Generate one Custom Domain and matching API origin from approved HTTPS settings. Disable public preview URLs and the Workers subdomain. Verify the generated configuration and static assets with Wrangler in dry-run mode.
  - [ ] Configure the real zone, HTTPS redirects, production environment protections and scoped deployment credentials. Verify distinct staging and production resources.
- [ ] **M8.2** Release the tested commit after owner approval. Confirm that the public URL works signed out and that links, assets, privacy notice and form load on mobile and desktop.
  - [x] Add a [manual release workflow](.github/workflows/production.yml) that validates the selected commit on `main`, reruns the release suite, targets the production environment and checks the public version after deployment.
  - [ ] Obtain approval, run the workflow and confirm the hosted result on desktop and a physical phone.
- [ ] **M8.3** Run an approved production smoke test with synthetic text. Confirm receipt in Georgi’s inbox and check the Reply target. Record the deployment version, time and result.
  - [x] Test the read-only public check against a local build. Prepare a [private record template](Operations.md#3-verify-the-release) separating site checks, provider response and inbox receipt.
  - [ ] Run the approved live exercise after staging and record the results privately.
- [ ] **M8.4** Assign an owner to review quota usage and bounces. Alert on repeated provider errors and check a known test submission after DNS, email or form changes.
  - [x] Add redacted production warnings and document monitoring, escalation and post-change checks.
  - [ ] Assign the primary and backup contacts, review log handling, configure alerts and verify receipt and recovery.
- [x] **M8.5** Document [rollback to the last working version](Operations.md#5-restore-service). Provide a tested contact-only fallback that rejects stale posts before reading the form, shows both contacts without JavaScript and keeps draft review and copy available with JavaScript.

**Local verification** · A clean install passed type checks, builds, 101 unit and Worker tests and 124 browser test executions. Both workflow files passed lint and the branch, SHA and mode checks were exercised locally. The real settings still block publication on the domain and unfinished privacy notice. A synthetic deployment dry run used no provider credentials. No live release, alert or inbox test has run.

**Release gate** · Georgi can receive and answer a real test inquiry. Failures never produce a false confirmation. The original Variant 2 preview remains available for comparison.

## 3. Inputs and decisions

| Needed | Responsible party | Timing |
| --- | --- | --- |
| Chosen domain and access to DNS | Owner or domain administrator | Required for live M5 testing |
| Approved test recipient and actual destination mailbox | Georgi | Before any live mail test |
| Public email and phone | Georgi | Confirmed and configured |
| Final privacy copy and contact for rights requests | Georgi | Before publication |
| Data location, retention, privacy notice and provider acceptance | Practice owner | Before handling live inquiries |
| Release approval and mailbox monitoring contact | Practice owner | M8 |

The first review covers both themes and all four service examples in the new repository. The second review should demonstrate a complete send and reply through the staging inbox.

## 4. Technical references

Initial review on 30 December 2026. Resend documentation rechecked on 31 December 2026. Recheck provider terms, quotas and documentation before launch.

- [Vite project setup](https://vite.dev/guide/) and [Cloudflare Vite integration](https://developers.cloudflare.com/workers/vite-plugin/get-started/)
- [Static asset routing](https://developers.cloudflare.com/workers/static-assets/binding/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Turnstile verification](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/) and [rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Resend sending API](https://resend.com/docs/api-reference/emails/send-email), [domain configuration](https://resend.com/docs/guides/dns/cloudflare) and [account quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
- [Resend retry keys](https://resend.com/docs/dashboard/emails/idempotency-keys), [delivery events](https://resend.com/docs/webhooks/event-types) and [data storage and retention](https://trust.resend.com/faq)
- [Workers testing](https://developers.cloudflare.com/workers/testing/vitest-integration/) and [GitHub Actions deployment](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [European Commission guidance on data minimisation and retention](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/principles-gdpr_en) and [information for individuals](https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en)
- [GDPR in Bulgarian](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=BG) and [Bulgarian Commission for Personal Data Protection](https://cpdp.bg/)
- [Vite multi-page builds](https://vite.dev/guide/build#multi-page-app), [Workers route access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) and [Google guidance on noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
