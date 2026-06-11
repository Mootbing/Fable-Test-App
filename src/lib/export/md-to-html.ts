import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";

/**
 * Shared, frozen processor. KaTeX renders all math ($..$ / $$..$$) to
 * HTML + MathML on the server, so the final page only needs the KaTeX
 * stylesheet — no client-side JavaScript.
 */
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype)
  .use(rehypeKatex, { output: "htmlAndMathml" })
  .use(rehypeStringify);

/** Converts GitHub-flavored Markdown (with LaTeX math) to an HTML fragment. */
export async function mdToHtml(md: string): Promise<string> {
  const file = await processor.process(md);
  return String(file);
}
