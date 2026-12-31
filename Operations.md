# Production launch and support

**Current state** · Production is unpublished. The approved public phone and email are in [appsettings.json](appsettings.json). The form uses local simulation. There is no approved production domain, final privacy notice, routing mailbox or live test. The [manual release workflow](.github/workflows/production.yml) has no push or pull request trigger.

## 1. Prepare the environments

1. Confirm the domain with the practice. Set `seo.origin` to the canonical HTTPS origin with no port, path or trailing slash. Complete the [privacy review](README.md#review-the-privacy-notice) and the [manual release checks](Plan.md#manual-release-checks). Keep access-controlled staging on a different hostname. Use separate widgets, secrets, sender addresses and recipients. Verify staging restrictions signed out.
2. Check the Cloudflare zone, existing records, rate limit namespaces and inbound mail before attaching the [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). The Vite build derives one production hostname and the Worker origin from `seo.origin`. Production disables `workers.dev` and preview URLs. Resolve any DNS conflict with the domain owner before proceeding.
3. Require [HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) at the edge. If the zone is shared, use a redirect rule scoped to this hostname. Send approved aliases to the same canonical host and preserve paths. Keep the API HTTPS-only. Exclude the site from [email obfuscation](https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/) and script rewrites so the direct email link and hashed theme script remain intact.
4. Configure the GitHub [production environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) before any dispatch. Restrict deployments to `main`, require the designated reviewer, and require **Portfolio checks** in the branch rules. Record owner approval for the specific commit and mode. Never share credentials in PRs or workflow inputs.
5. Assign a release operator and a mailbox owner with a backup. Agree on the alert channel, response times and who may authorize emergency contact-only mode. Keep names and operational evidence in a private record.

| Location | Settings |
| --- | --- |
| GitHub production environment variables | `PRODUCTION_ORIGIN` must exactly match the approved origin. Set the hostname-restricted public `VITE_TURNSTILE_SITE_KEY` for live mode. |
| GitHub production environment secrets | `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` only. Scope [deployment access](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) to the required Worker deployment operations in the target account and zone. Only the publish step receives these values. |
| Cloudflare production Worker secrets | `TURNSTILE_SECRET_KEY`, domain-scoped sending-only `RESEND_API_KEY`, `MAIL_FROM` and `INQUIRY_TO`. Confirm routing separately from public contact links. Store values through the Worker secret controls. Keep the values outside GitHub. |

## 2. Rehearse and publish

From a clean checkout of the reviewed commit, run the [release checks](README.md#automated-release-checks). To rehearse the real configuration locally after content approval, run the following in PowerShell.

```powershell
$env:PORTFOLIO_REVISION = git rev-parse HEAD
npm run prepare:production -- --mode=disabled
```

Preparation builds the site and Worker, inspects the generated routing, asset and mail settings, then runs Wrangler with `--dry-run`. A successful rehearsal does not verify remote secrets, DNS ownership or approval. Keep the production configuration out of local development. Remove `Env:PORTFOLIO_REVISION` and run `npm run build` to restore the loopback preview. Never publish an isolated CI fixture.

1. For the first authorized deployment, use **Actions → Production release → Run workflow** on `main`. Enter the full approved SHA and select **disabled**. This publishes a real, indexable contact-only site. Obtain approval for this public step. If publication must wait for live delivery, keep the site offline and provision the Worker privately first.
2. The workflow checks the input, reruns the release suite without deployment credentials and waits for the configured environment reviewer. Review the origin, SHA and mode. The publish job rebuilds that commit, checks the current branch tip, and deploys the generated Worker and assets together. Investigate configuration conflicts before retrying.
3. Save the Cloudflare version ID, execution time, commit and result. Keep a known working contact-only version available. If a post-deploy check fails, the new deployment may already be serving traffic. Inspect the active version before deciding to retry or roll back.
4. After the approved [staging inbox exercise](README.md#future-staging-verification), provision the production Worker secrets and verify provider settings. A live deployment expects all four [required secret names](https://developers.cloudflare.com/workers/configuration/secrets/#validate-secrets-before-deploy) to exist. Obtain approval for **resend** and repeat the workflow in that mode. Switching modes rebuilds both the HTML and Worker.

## 3. Verify the release

The workflow performs unauthenticated HTTPS GETs only. To repeat the check outside CI, use the matching checkout and set `PORTFOLIO_REVISION` to the deployed SHA. Choose the active mode.

```powershell
npm run check:public -- --mode=disabled
```

Use `--mode=resend` for live mail. The check rejects redirects, stale revisions on the two pages or the health endpoint, missing assets, broken public links, mismatched modes and draft content. A health response confirms local configuration only.

- Check the certificate, HTTP and alias redirects, canonical links and public access in a signed-out browser. Verify the homepage, privacy notice, navigation, both themes, keyboard focus, contacts and form on desktop and a physical phone. Test email and phone links with JavaScript off.
- In contact-only mode, confirm direct links before typing, draft review and copy, no send action and no challenge. An old form posting to the disabled endpoint must receive HTTP 503 without reaching either provider.
- In live mode, obtain separate approval for one synthetic submission. Use a controlled reply address, a Bulgarian sample and a future date. Confirm the reference, one provider acceptance, one delivery event, one inbox copy, sender authentication, readable text and date. Check spam placement and open Reply to verify the intended address. Close the draft without sending a reply. Investigate an uncertain result before submitting again.

Use this private release record. Never include contact addresses, tokens, message bodies, form screenshots or raw provider responses.

| UTC time | Commit | Worker version | Mode | Approval | Web and phone | Provider | Inbox and Reply | Previous good version | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pending | — | — | — | — | — | — | — | — | — |

## 4. Monitor and respond

- The mailbox owner checks remaining daily and monthly quota, failed deliveries, bounces and suppressions each working day and after incidents. Escalate a threatened limit or a blocked destination to the release operator. Do not retry a suppressed address automatically.
- Production emits structured warnings for `mail_quota`, `mail_conflict`, `mail_rejected`, `mail_unconfirmed` and `submission_unconfirmed`. A timeout may involve verification or delivery. The only application fields are reference, outcome and duration. Log retention and tracing remain off by default.
- After privacy approval, verify available [Workers Logs and Monitors](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#alert-on-warning-queries-with-monitors). Check metadata and retention in staging before enabling any collection. Keep invocation logs and traces disabled. Filter by production Worker, warning level and the outcomes above. Start with three failures in 15 minutes and a separate first-occurrence quota alert. Test the approved destination and recovery. If those monitors are unavailable, arrange an equivalent approved alert channel before enabling live mail.
- After a DNS, email or form change, repeat the read-only checks and arrange a new authorized synthetic receipt test. Never schedule automatic submissions to the practice.

## 5. Restore service

1. Pause releases. Record the current version, last working version, commit, mode and incident time. If delivery is uncertain, check existing provider events before asking anyone to retry.
2. **Mail outage** · Restore the known contact-only version or dispatch the reviewed current commit in **disabled** mode with emergency approval. This requires no delivery secrets. Verify both direct contacts and the disabled health mode. A previous client keeps its draft on failure.
3. **Broken release** · In Cloudflare, select `gg-legal-portfolio` → **Deployments** → the last known working version → **Rollback**. Confirm the intended version and traffic. Check compatibility with the current bindings first. A [Worker rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) leaves external resources unchanged. Review DNS, redirects, provider settings and credentials separately.
4. Verify the restored version, revision headers and mode, then recheck both pages, assets and contact links from a new session. Check an existing tab for stale assets. Record the outcome and root cause. Restore live sending only after the fix, staging checks and renewed approval.
