# GG Legal Portfolio

Bulgarian legal services portfolio for Georgi. [Plan.md](Plan.md) tracks the work from the approved design through launch.

**M1 scope** · This checkout runs a temporary Bulgarian page and a Cloudflare Worker on the same origin. The [approved Variant 2 preview](https://georgi-legal-studio.honest-boar-7629.chatgpt.site) stays separate until the M2 design import. The form, abuse controls and real email delivery follow in M3–M5.

## Run locally

Use Node.js 24.24.0 (see [.nvmrc](.nvmrc)) and npm 11.21.3. Run the following in the project root. No Cloudflare login, email account or environment file is needed.

```powershell
npm ci
npm run dev
```

Open the local URL printed by Vite. The page checks the Worker in development and shows a short status in Bulgarian. Stop the server with Ctrl+C.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the page and Worker together with local bindings. |
| `npm run cf-typegen` | Regenerate local Worker declarations after editing the Wrangler config. |
| `npm run typecheck` | Generate Worker types and check browser, Worker, test and tool code. |
| `npm test` | Run Vitest tests inside the local Workers runtime. |
| `npm run build` | Type-check and build the static client and Worker in `dist/`. |
| `npm run preview` | Serve the last build locally. Run the build first. |

### Verify a change

```powershell
npm test
npm run build
npm run preview
```

Check the same paths in development and preview. Use only synthetic data.

| Request | Expected result in M1 |
| --- | --- |
| `GET /` | 200 and a temporary page in Bulgarian |
| `GET /api/health` | 200 with a JSON status and the configured mail mode |
| `POST /api/inquiries` | 503 with `inquiries_unavailable`. The Worker does not read or store the message. |
| `GET /api/missing` | 404 with JSON |
| `GET /missing` | 404 without a redirect to the homepage |

## Structure

- [index.html](index.html) and [src/](src/) contain the browser entry point, styles and development status check.
- [worker/index.ts](worker/index.ts) handles the API and missing routes. Existing static files are served directly.
- [tests/](tests/) exercises Worker responses. Playwright is installed for later browser tests. M1 does not require browser binaries.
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

[.dev.vars.example](.dev.vars.example) documents proposed server settings for M4–M5. Keep real values in ignored local files or the appropriate Worker secret store. Browser variables prefixed with `VITE_` are public. Keep API keys, the destination mailbox and bot verification secrets on the server.

The planned email service sends a single notification to Georgi after an explicit visitor action. The verified sender and destination come from server settings. The validated visitor email belongs in `Reply-To`. See [the email milestone](Plan.md#m5--inquiry-email-service) for acceptance tests.
