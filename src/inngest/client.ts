import { Inngest, eventType, staticSchema } from "inngest";
import type { ExplanationMode } from "@prisma/client";

/**
 * Typed event contract for the background pipeline.
 *
 * document/uploaded   -> extract & segment questions from the PDF
 * document/solve-all  -> fan out question/solve for every approved question
 * question/solve      -> generate a worked solution + study notes for one question
 * export/requested    -> render and store an export file
 */
export const documentUploaded = eventType("document/uploaded", {
  schema: staticSchema<{ documentId: string }>(),
});

export const documentSolveAll = eventType("document/solve-all", {
  schema: staticSchema<{ documentId: string; mode: ExplanationMode }>(),
});

export const questionSolve = eventType("question/solve", {
  schema: staticSchema<{ questionId: string; mode: ExplanationMode }>(),
});

export const exportRequested = eventType("export/requested", {
  schema: staticSchema<{ exportId: string }>(),
});

export const inngest = new Inngest({
  id: "study-forge",
});
