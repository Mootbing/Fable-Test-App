# Study Forge — Deploying to Vercel

This guide takes the app from a local checkout to a working production deployment on Vercel, including database, blob storage, background jobs, auth, and migrations.

## 1. Push to GitHub and import into Vercel

```bash
git remote add origin git@github.com:<you>/study-forge.git
git push -u origin main
```

In the [Vercel dashboard](https://vercel.com/new), **Add New → Project → Import** the repository. Vercel auto-detects Next.js; keep the default build settings. The project's `build` script already runs `prisma generate && next build`, so the Prisma client is generated on every build — no extra build configuration needed.

Don't deploy yet (or accept that the first deploy fails) — the environment variables below must exist first.

## 2. Database — Vercel Postgres or Neon

Create a Postgres database and attach it to the project:

- **Vercel Postgres:** Project → **Storage → Create Database → Postgres**. Connecting it injects `DATABASE_URL` (and friends) automatically.
- **Neon:** create a project at [neon.tech](https://neon.tech) and set `DATABASE_URL` manually under Project → **Settings → Environment Variables**.

Either way, **use the pooled connection string** for `DATABASE_URL` (Neon: the `-pooler` host; Vercel Postgres: the default pooled URL). Serverless functions open many short-lived connections; the direct/unpooled string will exhaust connection limits under load.

## 3. Blob storage

Project → **Storage → Create Database → Blob**. Attaching the Blob store auto-injects `BLOB_READ_WRITE_TOKEN` into the project's environment. Nothing else to configure — uploads go to `documents/{userId}/...` and exports to `exports/{userId}/...` under this store.

## 4. Inngest integration

Install the [Inngest Vercel integration](https://vercel.com/integrations/inngest) and connect it to the project. The integration:

- sets `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` in the project environment, and
- syncs the app's `/api/inngest` endpoint with Inngest on every deploy, so the four functions (`process-document`, `solve-all-questions`, `solve-question`, `generate-export`) register automatically.

After the first successful deploy, confirm in the [Inngest dashboard](https://app.inngest.com) → **Apps** that the app shows as synced with 4 functions.

## 5. Remaining environment variables

Set these under Project → **Settings → Environment Variables** (Production, and Preview if you use preview deploys):

| Variable | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | API key from [console.anthropic.com](https://console.anthropic.com) |
| `AUTH_SECRET` | Output of `openssl rand -base64 32` |
| `AUTH_URL` | The deployed URL, e.g. `https://study-forge.vercel.app` (update if you add a custom domain) |
| `AUTH_GOOGLE_ID` | Optional — Google OAuth client ID |
| `AUTH_GOOGLE_SECRET` | Optional — Google OAuth client secret |

### Optional: Google OAuth

1. In [console.cloud.google.com](https://console.cloud.google.com) → **APIs & Services → Credentials**, create an **OAuth client ID** of type *Web application*.
2. Authorized redirect URI: `https://{your-domain}/api/auth/callback/google` (add one per domain, including `localhost:3000` for local dev if desired).
3. Copy the client ID/secret into `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`. If both are empty, the app runs email/password only — no code change required.

## 6. Run migrations

The build does **not** run migrations (it only runs `prisma generate`). Apply committed migrations against the production database with `prisma migrate deploy`:

**Option A — CI step (recommended).** Run it in GitHub Actions before/alongside the deploy:

```yaml
- run: npx prisma migrate deploy
  env:
    DATABASE_URL: ${{ secrets.PROD_DATABASE_URL }}
```

**Option B — one-off from your machine:**

```bash
DATABASE_URL="postgresql://...production-url..." npx prisma migrate deploy
```

`migrate deploy` only applies migration files already committed under `prisma/migrations/` — it never generates or drops anything, so it is safe against production. For Neon, you can point migrations at the **direct** (non-pooled) connection string; the app itself keeps using the pooled one.

## 7. Deploy

Trigger a deploy (push to `main` or **Redeploy** in the dashboard). The build runs `prisma generate && next build`; the Inngest integration syncs functions after the deploy goes live.

### What `vercel.json` configures and why

```json
{
  "functions": {
    "src/app/api/inngest/route.ts": { "maxDuration": 300, "memory": 1769 },
    "src/app/api/upload/route.ts":  { "maxDuration": 60 }
  }
}
```

- `/api/inngest` — every Inngest function step executes inside this route. `maxDuration: 300` gives Claude extraction/solving steps and PDF rendering up to 5 minutes per step; `memory: 1769` MB is required for `@sparticuz/chromium` — headless Chromium gets OOM-killed at the default 1024 MB on large exports. (1769 MB also maps to a full vCPU on Vercel, which speeds up rendering.)
- `/api/upload` — `maxDuration: 60` covers streaming a 20 MB PDF to Blob on slow client connections.

These are checked into the repo, so they apply automatically — no dashboard configuration needed.

## 8. Post-deploy checklist

1. **Sign up** with email/password at `https://{your-domain}` (and via Google, if configured).
2. **Upload a sample PDF** problem set from the dashboard — the document should appear with status *Uploaded*, then progress to *Review*.
3. **Watch the Inngest dashboard** (Runs view) while it processes: `process-document` should run and complete; on failure, the run's step output shows the exact error.
4. **Review and solve**: exclude a question, pick a mode, trigger solve-all; verify `solve-question` runs fan out (up to 4 concurrent) and the document reaches *Completed*.
5. **Test all four export formats** — Markdown, DOCX, PDF, and Handwritten PDF — and download each from `/exports`. Verify the PDFs carry the `AI-generated study notes · Study Forge` label on every page.
6. **Check usage rows**: confirm `UsageEvent` rows were written for extraction and each solution (e.g. via `npx prisma studio` pointed at the production `DATABASE_URL`).

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| PDF/handwritten exports fail; Inngest run shows the function crashed or Vercel logs show an out-of-memory kill during `generate-export` | Chromium needs more memory than the function default | Ensure `vercel.json` sets `"memory": 1769` on `src/app/api/inngest/route.ts` and that the file wasn't overridden by dashboard function settings; redeploy |
| Inngest dashboard shows the app unsynced, or calls to `/api/inngest` return **401** | Missing/rotated `INNGEST_SIGNING_KEY` — the deployed app can't verify Inngest's signed requests | Re-install or re-connect the Inngest Vercel integration (or copy the current signing key from the Inngest dashboard into `INNGEST_SIGNING_KEY`), then redeploy and re-sync the app |
| Prisma error **P1001** ("Can't reach database server") or intermittent connection timeouts under load | Using the direct (unpooled) connection string, or connection limit exhausted by serverless concurrency | Set `DATABASE_URL` to the **pooled** connection string (Neon `-pooler` host / Vercel Postgres pooled URL) |
| NextAuth **UntrustedHost** error on sign-in in production | Auth.js doesn't trust the serving host — `AUTH_URL` missing or wrong for the deployed domain | Set `AUTH_URL` to the exact production URL (scheme + host). The app's Auth.js config already sets `trustHost: true` (Vercel's host header is trustworthy), so if the error still appears, verify `AUTH_URL` wasn't overridden per-environment with a stale domain |
| Uploads of large PDFs return 413/timeout | File exceeds the 20 MB cap, or upload exceeded the route's 60 s window | The 20 MB / 100-page cap keeps the base64-encoded PDF under the Claude API's 32 MB request limit — split the document. For slow connections, the 60 s `maxDuration` on `/api/upload` can be raised in `vercel.json` |
| Extraction or solving fails with Anthropic 429/529 in the Inngest run logs | Anthropic rate limit / overload | Inngest retries with backoff automatically; if persistent, lower the `solve-question` concurrency or raise your Anthropic rate-limit tier |
