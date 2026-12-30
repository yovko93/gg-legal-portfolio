# Working on GG Legal Portfolio

- Read [Plan.md](Plan.md) and work on the requested milestone. Mark tasks complete after verifying their acceptance criteria. Leave unmet checks open.
- Start short-lived feature branches from `main` and use pull requests for subsequent changes. Preserve unrelated edits.
- Keep project documentation and identifiers in English and visitor-facing text in Bulgarian. Keep the approved Variant 2 preview as the design reference. Do not copy deployment IDs or Git history from the prototype.
- Use the pinned Node.js and npm versions. Keep `package-lock.json` in sync. Edit source files and Wrangler settings, never generated output.
- Keep DOM logic in `src/` and provider calls in `worker/`. Validate untrusted input on the server. Keep shared code independent of browser and Worker globals.
- Use synthetic inquiry data for tests. Keep local development and CI isolated from live email, production credentials and private customer data.
- Never record inquiry bodies, visitor addresses, credentials or validation tokens in logs, screenshots or test fixtures. Keep real settings out of version control.
- Run `npm test` and `npm run build` before handoff. Test changed routes in development and preview. For UI changes, run `npm run test:e2e`. Check mobile layout, keyboard focus and Bulgarian copy in both themes. Keep the light theme as the initial view.
- Report verification limits. A successful build, a provider response and confirmed inbox receipt are separate outcomes.
