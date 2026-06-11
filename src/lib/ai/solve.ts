import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ExplanationMode } from "@prisma/client";
import { anthropic } from "@/lib/ai/anthropic";
import { AI_MODEL, type GeneratedSolution } from "@/lib/types";

// ---------- Structured output schema (mirrors GeneratedSolution exactly) ----------

const generatedSolutionSchema = z.object({
  solutionMd: z
    .string()
    .describe(
      "The complete worked solution in GitHub-flavored markdown with LaTeX math ($...$ inline, $$...$$ display): step-by-step reasoning, all formulas and derivations, intermediate results, and a clearly stated final answer."
    ),
  keyConceptsMd: z
    .string()
    .describe(
      "A markdown bulleted list of the concepts, theorems, and formulas used in the solution, each with a one-line explanation."
    ),
  commonMistakesMd: z
    .string()
    .describe(
      "A markdown bulleted list of realistic mistakes students make on this specific problem and how to avoid them."
    ),
  summaryMd: z
    .string()
    .describe(
      "A 2-4 sentence markdown recap of the approach and result, written for quick revision."
    ),
});

// ---------- Prompts ----------

const SOLVER_SYSTEM_PROMPT = `You are an expert tutor across mathematics, physics, chemistry, computer science, economics, and general academic subjects, writing study notes for a student preparing from this problem set.

For the question you are given, produce:

1. "solutionMd" — a complete worked solution in GitHub-flavored markdown with LaTeX math ($...$ inline, $$...$$ display). Show step-by-step reasoning, state every formula before using it, include all derivations and intermediate results with units where relevant, and end with a clearly stated final answer (e.g. a bolded "**Final answer:** ..." line).
2. "keyConceptsMd" — a bulleted list of the concepts, theorems, and formulas the solution relies on, each with a one-line explanation of what it says and why it applies here.
3. "commonMistakesMd" — a bulleted list of realistic mistakes students make on this specific problem (sign errors, misapplied formulas, dropped units, off-by-one errors, misread conditions) and how to avoid each one.
4. "summaryMd" — a 2-4 sentence recap of the approach and result for quick revision.

These notes are study material: explain so the reader actually learns the method and could solve a similar problem alone. Never just state answers without showing how to reach them. If the question is ambiguous or under-specified, state the most reasonable interpretation and assumptions explicitly, then solve under them.

Output must follow the provided JSON schema exactly.`;

const MODE_INSTRUCTIONS: Record<ExplanationMode, string> = {
  CONCISE:
    "Explanation mode: CONCISE. Give the essential steps and the final answer with minimal prose. Keep each step to a short line of math plus at most a brief phrase of justification — no extended discussion — while still showing enough work that the path to the answer is clear.",
  STANDARD:
    "Explanation mode: STANDARD. Give full reasoning for each step: why the step is taken, which formula or principle it uses, and how it leads to the next step, at the level of a well-written textbook worked example.",
  DETAILED:
    "Explanation mode: DETAILED. In addition to full step-by-step reasoning, include derivations of the formulas you use (not just their statements), explain why each approach was chosen over alternatives, and present one complete alternative solution method when applicable.",
};

function buildQuestionPrompt(input: {
  number: string | null;
  contentMd: string;
  contextMd: string | null;
  subject: string | null;
}): string {
  const sections: string[] = [];

  if (input.subject) {
    sections.push(`Subject: ${input.subject}`);
  }
  if (input.number) {
    sections.push(`Question number (as printed): ${input.number}`);
  }
  if (input.contextMd) {
    sections.push(
      `Shared context this question depends on:\n\n${input.contextMd}`
    );
  }
  sections.push(`Question:\n\n${input.contentMd}`);

  return sections.join("\n\n---\n\n");
}

/**
 * Generate a worked solution + study notes for a single question using Claude
 * with structured output.
 */
export async function generateSolution(input: {
  number: string | null;
  contentMd: string;
  contextMd: string | null;
  subject: string | null;
  mode: ExplanationMode;
}): Promise<{
  result: GeneratedSolution;
  inputTokens: number;
  outputTokens: number;
}> {
  let response;
  try {
    response = await anthropic.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      system: `${SOLVER_SYSTEM_PROMPT}\n\n${MODE_INSTRUCTIONS[input.mode]}`,
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: buildQuestionPrompt(input) }],
        },
      ],
      output_config: {
        format: zodOutputFormat(generatedSolutionSchema),
      },
    });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      throw new Error(
        `Claude solution generation failed${error.status ? ` (HTTP ${error.status})` : ""}: ${error.message}`
      );
    }
    throw error;
  }

  const parsed = response.parsed_output;
  if (!parsed) {
    throw new Error(
      `Claude solution generation returned no parseable structured output (stop_reason: ${response.stop_reason})`
    );
  }

  return {
    result: parsed,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}
