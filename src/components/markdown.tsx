"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

/**
 * Shared markdown renderer for questions and solutions: GitHub-flavored
 * markdown plus LaTeX math ($..$ / $$..$$) rendered with KaTeX. Typography
 * is tuned for the "annotated notebook" look — headings in the display
 * serif, restrained color, readable measure.
 */

const components: Components = {
  h1: (props) => (
    <h1 className="font-display mt-6 mb-3 text-2xl font-semibold tracking-tight text-ink-950">
      {props.children}
    </h1>
  ),
  h2: (props) => (
    <h2 className="font-display mt-6 mb-3 text-xl font-semibold tracking-tight text-ink-950">
      {props.children}
    </h2>
  ),
  h3: (props) => (
    <h3 className="font-display mt-5 mb-2 text-lg font-semibold text-ink-900">
      {props.children}
    </h3>
  ),
  h4: (props) => (
    <h4 className="font-display mt-4 mb-2 text-base font-semibold text-ink-900">
      {props.children}
    </h4>
  ),
  h5: (props) => (
    <h5 className="mt-4 mb-2 text-sm font-bold text-ink-900">
      {props.children}
    </h5>
  ),
  h6: (props) => (
    <h6 className="mt-4 mb-2 text-sm font-semibold tracking-wide text-ink-700 uppercase">
      {props.children}
    </h6>
  ),
  p: (props) => <p className="my-3 leading-relaxed">{props.children}</p>,
  a: (props) => (
    <a
      href={props.href}
      className="font-medium text-ink-700 underline decoration-accent-400 underline-offset-2 transition-colors hover:text-ink-950 hover:decoration-accent-600"
      target="_blank"
      rel="noreferrer"
    >
      {props.children}
    </a>
  ),
  ul: (props) => (
    <ul className="my-3 list-disc space-y-1.5 pl-6 marker:text-accent-500">
      {props.children}
    </ul>
  ),
  ol: (props) => (
    <ol className="my-3 list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-ink-500">
      {props.children}
    </ol>
  ),
  li: (props) => <li className="leading-relaxed">{props.children}</li>,
  blockquote: (props) => (
    <blockquote className="my-4 border-l-2 border-accent-400 bg-paper-soft px-4 py-2 text-ink-700 italic">
      {props.children}
    </blockquote>
  ),
  code: (props) => (
    <code
      className={`rounded border border-ink-100 bg-ink-50 px-1.5 py-0.5 font-mono text-[0.875em] text-ink-800 ${props.className ?? ""}`}
    >
      {props.children}
    </code>
  ),
  pre: (props) => (
    <pre className="my-4 overflow-x-auto rounded-lg bg-ink-950 p-4 font-mono text-[13px] leading-relaxed text-ink-100">
      {props.children}
    </pre>
  ),
  table: (props) => (
    <div className="my-4 overflow-x-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-sm">{props.children}</table>
    </div>
  ),
  thead: (props) => (
    <thead className="border-b-2 border-ink-200 bg-paper-soft">
      {props.children}
    </thead>
  ),
  th: (props) => (
    <th className="px-3 py-2 text-left font-semibold text-ink-900">
      {props.children}
    </th>
  ),
  td: (props) => (
    <td className="border-b border-line px-3 py-2 align-top">
      {props.children}
    </td>
  ),
  hr: () => <hr className="my-6 border-line" />,
  strong: (props) => (
    <strong className="font-semibold text-ink-950">{props.children}</strong>
  ),
};

export function Markdown({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <div
      className={`md-prose text-[15px] leading-relaxed text-ink-800 ${className ?? ""}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
