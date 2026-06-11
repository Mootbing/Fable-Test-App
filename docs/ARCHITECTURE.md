# Study Forge — Architecture

Study Forge is a Next.js 15 App Router application deployed on Vercel. The web tier handles auth, uploads, review UI, and export downloads; everything slow — Claude extraction, solution generation, export rendering — runs as Inngest background functions invoked through the `/api/inngest` route. PostgreSQL (via Prisma) is the source of truth for pipeline state; Vercel Blob holds the binary artifacts (uploaded PDFs and rendered exports); the Anthropic Claude API does all extraction and solving.

The pipeline is a state machine over `Document.status`:

```
UPLOADED → EXTRACTING → REVIEW → PROCESSING → COMPLETED
                 ↘ FAILED            ↘ FAILED
```

Each transition is driven by exactly one of four typed Inngest events (defined in `src/inngest/client.ts`): `document/uploaded`, `document/solve-all`, `question/solve`, and `export/requested`.

## System context

```mermaid
flowchart LR
    B[Browser<br/>dashboard · review · exports] -->|HTTPS| N[Next.js App Router<br/>on Vercel]

    N -->|Prisma| PG[(PostgreSQL<br/>pipeline state, users,<br/>questions, solutions)]
    N -->|put / fetch| BLOB[(Vercel Blob<br/>documents/userId/...<br/>exports/userId/...)]
    N -->|send events| ING[Inngest<br/>job orchestration]
    ING -->|invokes /api/inngest<br/>signed requests| N
    N -->|Messages API<br/>claude-opus-4-8| CL[Anthropic Claude API]

    B -->|download export| BLOB
```

Key property: Inngest does not run our code — it *schedules* it. Every function executes inside the Next.js deployment via signed HTTP calls to `/api/inngest`, so all functions share the same Prisma client, Blob token, and Anthropic key as the web tier.

## Lifecycle sequence

```mermaid
sequenceDiagram
    actor U as User
    participant W as Next.js (web)
    participant DB as PostgreSQL
    participant BL as Vercel Blob
    participant IN as Inngest
    participant FN as Inngest functions (/api/inngest)
    participant AI as Claude API

    U->>W: drop PDF on dashboard (POST /api/upload)
    W->>BL: put documents/{userId}/...
    W->>DB: create Document (UPLOADED)
    W->>IN: send "document/uploaded" {documentId}
    W-->>U: { documentId }

    IN->>FN: run process-document
    FN->>BL: fetch PDF
    FN->>FN: unpdf pre-pass (pageCount, isScanned heuristic)
    FN->>DB: Document → EXTRACTING (pageCount, isScanned)
    loop per 20-page range (docs > 25 pages)
        FN->>AI: full PDF + page-range extraction prompt (structured output)
        AI-->>FN: questions beginning in range (+ context, subject)
    end
    FN->>DB: replace Question rows, Document → REVIEW

    U->>W: review: edit/exclude questions, pick mode, solve all
    W->>IN: send "document/solve-all" {documentId, mode}

    IN->>FN: run solve-all-questions
    FN->>DB: Document → PROCESSING
    FN->>IN: fan out "question/solve" {questionId, mode} per approved question
    par concurrency 4
        IN->>FN: run solve-question
        FN->>AI: question + mode prompt (structured output)
        AI-->>FN: GeneratedSolution
        FN->>DB: upsert Solution (questionId, mode), record UsageEvent
    end
    FN->>DB: all non-excluded questions done → Document COMPLETED

    U->>W: request export (POST /api/exports)
    W->>DB: create Export (PENDING)
    W->>IN: send "export/requested" {exportId}
    IN->>FN: run generate-export
    FN->>DB: load questions + solutions (ownership-scoped)
    FN->>FN: render MD / DOCX / HTML→KaTeX→Chromium PDF
    FN->>BL: put exports/{userId}/...
    FN->>DB: Export → COMPLETED (blobUrl)
    U->>W: download from /exports
```

## Data model

```mermaid
erDiagram
    User ||--o{ Account : "OAuth accounts"
    User ||--o{ Session : "sessions"
    User ||--o{ Document : "owns"
    User ||--o{ Export : "owns"
    User ||--o{ UsageEvent : "accrues"
    Document ||--o{ Question : "contains"
    Document |o--o{ Export : "source of"
    Question ||--o{ Solution : "has per mode"

    User {
        string id PK
        string email UK
        string passwordHash "nullable; bcrypt"
    }
    Document {
        string id PK
        string userId FK
        string blobUrl
        int pageCount
        boolean isScanned
        enum status "UPLOADED..FAILED"
    }
    Question {
        string id PK
        string documentId FK
        int index "unique with documentId"
        string number "as printed, e.g. 3(b)(ii)"
        text contentMd "markdown + LaTeX"
        text contextMd "shared preamble"
        boolean excluded
        enum status "EXTRACTED..FAILED"
    }
    Solution {
        string id PK
        string questionId FK
        enum mode "unique with questionId"
        text solutionMd
        text keyConceptsMd
        text commonMistakesMd
        text summaryMd
        int inputTokens
        int outputTokens
    }
    Export {
        string id PK
        string userId FK
        string documentId FK "nullable, SetNull"
        enum format "PDF | HANDWRITTEN_PDF | MARKDOWN | DOCX"
        enum mode
        json styleConfig "HandwritingStyle"
        enum status
    }
    UsageEvent {
        string id PK
        string userId FK
        string kind "extraction | solution | export"
        int inputTokens
        int outputTokens
    }
```

Walkthrough:

- **User / Account / Session** are the standard Auth.js Prisma-adapter trio, extended with `passwordHash` for credentials login. Sessions are JWT-based at runtime; the `Session` table exists for adapter compatibility.
- **Document** tracks one uploaded PDF: blob location, size, page count, the scanned-PDF flag from the pre-pass, an optional subject hint inferred during extraction, and the pipeline `status` with an `error` column for failure diagnostics. Cascade-deletes its questions.
- **Question** is one extracted question. `index` (unique per document) preserves order; `number` keeps the original printed numbering; `contentMd` and `contextMd` are Markdown + LaTeX (`$..$` / `$$..$$`); `pageStart`/`pageEnd` locate it in the source; `excluded` records the user's review decision. The unique `(documentId, index)` constraint guarantees a stable order; extraction persists by replacing the document's question set in one transaction, so a retried save cannot duplicate rows.
- **Solution** is unique on `(questionId, mode)` — one solution per explanation mode per question, so re-solving in a different mode adds rather than overwrites, and retries upsert safely. The four Markdown sections mirror `GeneratedSolution` in `src/lib/types.ts`. Token counts and the model id are stored on the row for cost attribution.
- **Export** records a render request: format, mode, the `HandwritingStyle` JSON for handwritten PDFs, and the final blob URL. `documentId` is nullable with `onDelete: SetNull`, so deleting a document keeps the export history (the rendered file remains downloadable).
- **UsageEvent** is an append-only ledger of token usage keyed by kind (`extraction` / `solution` / `export`), always scoped to a user.

## AI pipeline design

**Model.** Everything uses `claude-opus-4-8` (the `AI_MODEL` constant in `src/lib/types.ts`) through `@anthropic-ai/sdk`.

**Why structured outputs.** Extraction and solving both feed directly into Prisma writes, so free-form text is not acceptable — a missing field or stray prose would corrupt the pipeline. Both calls constrain the response to a zod schema mirroring `ExtractionResult` / `GeneratedSolution`, which guarantees parseable, type-checked JSON before anything touches the database and removes an entire class of "the model added a preamble" failures.

**OCR by vision, not a separate OCR service.** The unpdf pre-pass extracts whatever text layer exists and computes a heuristic: fewer than 200 extractable characters per page means the document is effectively scanned. Either way the PDF itself is sent to Claude as a native PDF document block — for digital PDFs the model reads the text layer; for scanned ones its vision pathway performs the OCR. This keeps one code path for both cases and handles mixed documents (scanned pages inside a digital PDF) for free. The cost is that Claude's PDF limits become ours: 100 pages (`MAX_PDF_PAGES`), and a 20 MB raw-file cap (`MAX_PDF_BYTES`) so the base64-encoded document block stays under the API's 32 MB total-request limit.

**Chunking strategy.** Documents over 25 pages are split into 20-page extraction passes (pages 1–20, 21–40, ...), each its own `step.run` in `process-document`. This keeps every individual Claude call comfortably inside the function's 300-second window, makes each pass independently retryable (a failure on pages 41–60 doesn't re-run pages 1–40 — Inngest memoizes completed steps), and bounds per-request output size. Every pass attaches the *full* PDF; the prompt restricts it to questions that **begin** in its page range — a question starting on page 39 and running onto page 42 belongs entirely to the 21–40 pass, and the 41–60 pass is told to skip it — so boundary-straddling questions are extracted exactly once, with neighboring pages still readable for shared context. Results are concatenated in document order and saved in a single transaction that replaces the document's question set, keeping the save idempotent under retry.

**What extraction preserves.** The prompt instructs the model to keep the original numbering verbatim (`3(b)(ii)`), transcribe math as LaTeX, transcribe tables as Markdown tables, *describe* figures and diagrams in prose (they cannot be reproduced), and lift shared preambles into `contextMd` so each question is self-contained when solved in isolation.

**Prompt shaping per explanation mode.** The three modes share one solving prompt skeleton with a mode-specific instruction block:

- `CONCISE` — key steps and the final answer, minimal prose; intended for quick revision checks.
- `STANDARD` — full worked solution with reasoning attached to each step.
- `DETAILED` — in-depth derivations, the underlying theory, and alternative solution approaches.

All modes return the same four-section `GeneratedSolution` shape, so the renderers and review UI are mode-agnostic; only depth varies.

## Background-job design

Four functions, four events, all defined against the typed client in `src/inngest/client.ts`:

| Function | Trigger | Responsibility |
| --- | --- | --- |
| `process-document` | `document/uploaded` | pre-pass, chunked extraction, create questions, `REVIEW` |
| `solve-all-questions` | `document/solve-all` | mark questions, fan out one `question/solve` per approved question |
| `solve-question` | `question/solve` (concurrency 4) | generate one solution, upsert, record usage, roll up document completion |
| `generate-export` | `export/requested` | render the requested format, store in Blob, finalize the Export row |

**Events over HTTP calls.** The upload route returns as soon as the blob and DB row exist; everything else is event-driven. Vercel function timeouts therefore never bound the user-facing request, and the pipeline survives deploys mid-run (Inngest re-delivers).

**Steps and retries.** Each function decomposes into `step.run` units (analyze, extract pages N–M, persist, ...). Inngest retries failed steps with backoff and memoizes successful ones, so a transient Claude 429/529 or a DB blip retries only the failed step. Retry budgets match the cost of the work: extraction and solving retry twice, exports once. Side effects are written to be idempotent under retry: extraction replaces the document's question set in one transaction, solving upserts on `(questionId, mode)`, and each export upload gets a fresh random-suffixed blob path with the Export row recording only the final URL.

**Concurrency.** `solve-question` runs with a concurrency limit of 4. That caps parallel Claude calls (rate-limit friendliness and bounded spend) while still cutting wall-clock time roughly 4× versus serial solving. The fan-out itself is a single `step.sendEvent` batch from `solve-all-questions`.

**Failure handling.** When a step exhausts retries, the function's failure handler writes the error to the owning row (`Question.error` / `Document.error` / `Export.error`) and sets status `FAILED` — failures are visible in the UI, never silent. A single failed question does not poison the document: completion roll-up counts only non-excluded questions, and the user can retry failed questions individually. Token usage is recorded in the same persistence step as each completed generation.

## Export rendering design

**Common front end of the chain.** All formats start from the same data: the document's non-excluded questions with their solutions for the requested mode, ordered by `index`, assembled into a Markdown document (question, context, solution, key concepts, common mistakes, summary).

- **MARKDOWN** — the assembled string is uploaded as-is. LaTeX stays in `$...$` / `$$...$$` delimiters, so it renders in any math-aware Markdown viewer.
- **DOCX** — built with the `docx` package: headings, paragraphs, lists, and tables map to native Word structures. LaTeX is kept as literal text (e.g. `\frac{dy}{dx}`) rather than converted to OMML — a documented limitation, not a bug (see below).
- **PDF** — Markdown → HTML via the unified pipeline (`remark-parse` → `remark-gfm` → `remark-math` → `remark-rehype` → `rehype-katex` → `rehype-stringify`). KaTeX renders math server-side into styled HTML — no client JS in the output. The HTML, with print CSS (page margins, repeated footer), is loaded into headless Chromium (`puppeteer-core` + `@sparticuz/chromium` on Vercel; `CHROME_EXECUTABLE_PATH` locally) and printed to PDF.
- **HANDWRITTEN_PDF** — the same HTML pipeline with a styling layer driven by the `HandwritingStyle` config (validated against a zod schema before use, falling back to the default style): one of five fixed Google handwriting fonts (Caveat, Kalam, Patrick Hand, Shadows Into Light, Indie Flower; loaded from Google Fonts at render time) × paper backgrounds (ruled / grid / plain / cream, drawn with CSS gradients aligned to the line height and printed full-bleed) × ink colors (blue ballpoint, black gel, graphite) × text size × optional per-line jitter (small alternating rotations and word-spacing shifts applied via CSS `nth-of-type` patterns — deterministic, no randomness). Math is still real KaTeX — handwriting fonts apply to prose, keeping equations legible.

**The AI-label requirement is non-negotiable.** Every page of both PDF variants carries the footer `AI-generated study notes · Study Forge`, rendered as a fixed-position footer element that print CSS repeats on *every* page regardless of content flow. On handwritten pages the label is deliberately set in a neutral sans-serif (never the handwriting font) and excluded from jitter transforms, so provenance stays unmistakably machine-set. Markdown and DOCX exports embed the same notice in the document itself. There is no style option to remove it.

**Storage.** Rendered files go to Blob under `exports/{userId}/{document-slug}-notes-{mode}.{ext}` (Blob appends a random suffix); the Export row stores the URL and final filename and flips to `COMPLETED`.

## Security model

- **Ownership checks everywhere.** Every Prisma query touching user data is scoped by the authenticated user id — list queries filter `where: { userId }`, and single-row reads/writes (`/api/exports`, review mutations, Inngest functions resolving an entity from an event payload) verify the owning `userId` against the session or the row's recorded owner before acting. Inngest event payloads carry only ids; the function re-derives ownership from the database rather than trusting the payload.
- **Blob path namespacing.** Uploads live under `documents/{userId}/...` and exports under `exports/{userId}/...`, with unguessable random suffixes from Vercel Blob. The path namespace makes cross-tenant writes structurally impossible and audits trivial.
- **Auth.** Auth.js v5 with the Prisma adapter and JWT sessions. Credentials login uses bcrypt-hashed passwords (`passwordHash`); Google OAuth is optional. `middleware.ts` gates `/dashboard`, `/documents`, `/exports`, and `/settings`, redirecting unauthenticated users to sign-in; API routes additionally check the session server-side (middleware is a UX layer, not the security boundary).
- **Job endpoint integrity.** `/api/inngest` only executes signed requests — `INNGEST_SIGNING_KEY` authenticates Inngest's calls, so the endpoint cannot be used to invoke functions directly.
- **Secrets in env only.** Anthropic, Blob, Inngest, and database credentials live exclusively in environment variables (`.env.local` locally, Vercel project env in production). Nothing secret is in the repo, the client bundle, or Blob metadata.
- **Upload validation.** `/api/upload` enforces a real PDF header (magic bytes, not just the client-supplied MIME type/extension) and `MAX_PDF_BYTES` (20 MB) before writing anything; the extraction pre-pass enforces `MAX_PDF_PAGES` (100).

## Scalability notes

- **Fan-out is the unit of scale.** Solving parallelizes per question via Inngest fan-out; the concurrency limit (4) is a single config value to raise as Anthropic rate limits allow. Extraction is deliberately sequential — 20-page steps inside one `process-document` run — which bounds each Claude call's size and keeps a single large document from monopolizing rate limits.
- **Serverless limits are set in `vercel.json`.** The `/api/inngest` route runs with `maxDuration: 300` (each step must fit in 300 s — the chunk size and per-question solving are sized for this) and `memory: 1769` MB, which is what headless Chromium needs to render large PDFs without being OOM-killed. The upload route gets `maxDuration: 60` for large-file streaming to Blob.
- **The web tier stays thin.** No Claude call, render, or PDF fetch happens in a user-facing request, so web latency is independent of document size and the app scales like any stateless Next.js deployment. Postgres should use a pooled connection string (Neon / Vercel Postgres pooler) because serverless concurrency multiplies connection counts.
- **Chunked extraction bounds the worst case.** A 100-page scanned PDF becomes five 20-page Claude calls, each independently retried, rather than one giant request that fails atomically.

## Known limitations

- **DOCX math is literal LaTeX.** Equations appear as source text (`\int_0^1 x^2\,dx`), not typeset math — converting to Word's OMML is out of scope. Use the PDF export when typeset math matters.
- **100-page / 20 MB cap.** Derived from the Claude API's PDF limits (100 pages; 32 MB per request, which base64 encoding turns into ~24 MB of raw file). Larger problem sets must be split before upload; the upload route rejects oversized files with a clear error.
- **Diagrams are described, not reproduced.** Extraction produces prose descriptions of figures, graphs, and geometric diagrams in `contextMd`. Solutions reason from the description; the original image is not embedded in questions or exports.
- **Scanned-PDF quality bounds OCR quality.** Vision-based OCR on low-resolution or skewed scans can misread subscripts and small symbols — the review step exists precisely so users correct extraction before solving.
- **Handwritten style is simulated.** It is a font-and-paper aesthetic, by design — see the responsible-use stance in the README. It will not (and is not meant to) pass as any specific person's handwriting.
