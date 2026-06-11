# Study Forge

Study Forge is an AI-powered study assistant: upload a PDF problem set, and it extracts every individual question (including OCR for scanned documents via Claude vision), lets you review and edit them, then generates worked solutions and study notes per question with Claude — exportable as PDF, handwritten-style PDF, Markdown, or DOCX. It is built for learning and revision: every generated document is clearly labeled as AI-generated.

<!-- screenshot: docs/assets/screenshot-dashboard.png — dashboard with dropzone, document list, and review interface -->

## Features

- **PDF upload & question extraction** — drag-and-drop a problem set; Claude segments it into individual questions, preserving original numbering, LaTeX math, table contents, and shared context (preambles, figure descriptions).
- **Scanned-PDF support** — a text-extraction pre-pass detects scanned documents; Claude's native PDF vision acts as the OCR layer, so photographed and scanned problem sets work without a separate OCR service.
- **Review before solving** — edit question text, exclude irrelevant items, and pick an explanation mode (Concise / Standard / Detailed) before any solutions are generated.
- **Worked solutions & study notes** — per question, Claude produces a step-by-step solution plus key concepts, common mistakes, and a summary, all in Markdown + LaTeX.
- **Four export formats** — Markdown, DOCX, print-quality PDF (KaTeX-rendered math), and a handwritten-style PDF with configurable fonts, paper styles, ink colors, and sizing.
- **Background processing** — extraction, solving, and export rendering run as Inngest jobs with retries and bounded concurrency; the UI never blocks on a long Claude call.
- **Accounts & ownership** — email/password and optional Google sign-in; every document, solution, and export is private to its owner.
- **Usage tracking** — token usage per extraction, solution, and export is recorded for auditing and cost visibility.

## Tech stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router, `src/` directory, TypeScript) |
| Styling | Tailwind CSS v4 |
| Database | PostgreSQL via Prisma 6 |
| Auth | Auth.js (next-auth v5) with Prisma adapter, JWT sessions, bcrypt passwords |
| Background jobs | Inngest 4 |
| Object storage | Vercel Blob |
| AI | Anthropic Claude API (`@anthropic-ai/sdk`, model `claude-opus-4-8`, structured outputs via zod) |
| PDF text pre-pass | unpdf |
| Math rendering | KaTeX (remark-math / rehype-katex pipeline) |
| PDF rendering | puppeteer-core + @sparticuz/chromium (serverless Chromium on Vercel) |
| DOCX rendering | docx |

## How it works

1. **Upload** — the dashboard dropzone POSTs the file to `/api/upload`, which stores it in Vercel Blob under `documents/{userId}/...`, creates a `Document` row (`UPLOADED`), and sends the Inngest event `document/uploaded`.
2. **Extraction** — the `process-document` Inngest function fetches the PDF, runs an unpdf pre-pass (page count + scanned-PDF heuristic: fewer than 200 extractable characters per page), then asks Claude (`claude-opus-4-8`, native PDF vision, structured outputs) to segment individual questions — preserving numbering, LaTeX, tables, figure descriptions, and shared context. Documents over 25 pages are chunked into 20-page extraction steps. Questions are saved and the document moves to `REVIEW`.
3. **Review** — you edit or exclude questions, choose an explanation mode (`CONCISE` / `STANDARD` / `DETAILED`), and trigger solve-all.
4. **Solving** — `solve-all-questions` fans out one `question/solve` event per approved question (concurrency 4). Each run generates a structured solution (`solutionMd`, `keyConceptsMd`, `commonMistakesMd`, `summaryMd`); solutions are unique per (question, mode). When all non-excluded questions complete, the document becomes `COMPLETED`. Token usage is recorded in `UsageEvent`.
5. **Export** — `generate-export` renders Markdown directly, DOCX via the `docx` package, and PDF / handwritten PDF via HTML → server-side KaTeX → Chromium print-to-PDF. Files land in Blob under `exports/{userId}/...` and are downloadable from `/exports`.

For the full design (diagrams, data model, failure handling, limits), see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Responsible use

- **Everything is labeled.** Every page of every generated PDF — including handwritten-style PDFs — carries the label `AI-generated study notes · Study Forge`. Markdown and DOCX exports carry the same notice.
- **No handwriting cloning.** The handwritten style uses built-in Google handwriting fonts (Caveat, Kalam, Patrick Hand, Shadows Into Light, Indie Flower) combined with paper styles, ink colors, and slight per-line jitter. There is deliberately no way to upload a handwriting sample or train a personal handwriting model.
- **Academic integrity.** Study Forge is positioned as a learning and revision tool — for checking your own work, understanding solution methods, and building study notes. Submitting AI-generated solutions as your own work may violate your institution's academic-integrity policy; that responsibility lies with the user, and the persistent labeling exists to make misrepresentation harder, not easier.

## Getting started

### Prerequisites

- Node.js 20+
- A PostgreSQL database. Quickest local option:

```bash
docker run -d --name studyforge-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=studyforge -p 5432:5432 postgres:16
```

### Setup

```bash
cp .env.example .env.local   # then fill in the values (see table below)
npm install                   # also runs prisma generate (postinstall)
npx prisma migrate dev        # create the schema
```

With the Docker database above, `DATABASE_URL` is `postgresql://postgres:postgres@localhost:5432/studyforge`.

### Run

Two terminals:

```bash
npm run dev          # Next.js on http://localhost:3000
npm run inngest:dev  # Inngest dev server (discovers /api/inngest, runs background jobs)
```

The Inngest dev server needs no keys locally — leave `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` empty in `.env.local`.

> **Local PDF exports need Chrome/Chromium.** On Vercel, `@sparticuz/chromium` provides the browser binary. Locally, point `CHROME_EXECUTABLE_PATH` at an installed Chrome or Chromium (e.g. `/usr/bin/chromium` or `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`). Markdown and DOCX exports work without it.

## Environment variables

Mirrors [.env.example](.env.example):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string. On Vercel Postgres / Neon, use the **pooled** connection string. |
| `AUTH_SECRET` | Yes | Auth.js JWT/session secret. Generate with `openssl rand -base64 32`. |
| `AUTH_URL` | Yes | Canonical app URL — `http://localhost:3000` locally, your deployed URL in production. |
| `AUTH_GOOGLE_ID` | No | Google OAuth client ID. Leave empty to use email/password only. |
| `AUTH_GOOGLE_SECRET` | No | Google OAuth client secret. |
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key used for question extraction and solution generation. |
| `BLOB_READ_WRITE_TOKEN` | Yes | Vercel Blob read/write token. Auto-injected when you add a Blob store to the Vercel project; create a token manually for local dev. |
| `INNGEST_EVENT_KEY` | Prod only | Inngest event key. Empty in local dev (the dev server needs no keys). |
| `INNGEST_SIGNING_KEY` | Prod only | Inngest signing key that authenticates calls to `/api/inngest`. Empty in local dev. |
| `CHROME_EXECUTABLE_PATH` | Local only | Path to a local Chrome/Chromium binary for PDF exports in development. Not needed on Vercel. |

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start Next.js with Turbopack on port 3000 |
| `npm run inngest:dev` | Start the Inngest dev server (background job runner) |
| `npm run build` | `prisma generate` + production Next.js build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run db:migrate` | `prisma migrate dev` — create/apply migrations in development |
| `npm run db:deploy` | `prisma migrate deploy` — apply committed migrations (production/CI) |
| `npm run db:studio` | Prisma Studio database browser |

## Project structure

```
prisma/
└── schema.prisma            # User/Account/Session, Document, Question, Solution, Export, UsageEvent
src/
├── app/
│   ├── dashboard/           # upload dropzone + document list (protected)
│   ├── documents/[id]/      # question review, mode picker, solutions view (protected)
│   ├── exports/             # export history + downloads (protected)
│   ├── settings/            # account settings (protected)
│   └── api/
│       ├── auth/            # Auth.js route handlers
│       ├── upload/          # POST /api/upload → Blob + Document row + document/uploaded event
│       ├── exports/         # POST /api/exports → Export row + export/requested event
│       └── inngest/         # Inngest serve endpoint (300s maxDuration, 1769 MB)
├── inngest/
│   ├── client.ts            # typed Inngest client + the 4 event contracts
│   └── functions.ts         # process-document, solve-all-questions, solve-question, generate-export
├── lib/
│   ├── db.ts                # Prisma client singleton
│   ├── types.ts             # shared contracts: handwriting styles, extraction/solution shapes, limits
│   └── ...                  # auth config, Claude helpers, markdown/export rendering
└── middleware.ts            # protects /dashboard, /documents, /exports, /settings
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, data model, AI pipeline, background jobs, export rendering, security, scalability, and known limitations.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — step-by-step Vercel deployment, migrations, and troubleshooting.

## License

MIT.
