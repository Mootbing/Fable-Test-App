import fs from "node:fs";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

/**
 * Chromium-based HTML → PDF rendering.
 *
 * On Vercel / AWS Lambda the binary comes from @sparticuz/chromium; locally
 * we look for a system Chrome/Chromium install (overridable via the
 * CHROME_EXECUTABLE_PATH environment variable).
 */

const LOCAL_CHROME_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
] as const;

function resolveLocalExecutablePath(): string {
  const fromEnv = process.env.CHROME_EXECUTABLE_PATH;
  if (fromEnv) {
    if (!fs.existsSync(fromEnv)) {
      throw new Error(
        `CHROME_EXECUTABLE_PATH is set to "${fromEnv}" but no file exists there. ` +
          "Point it at a Chrome/Chromium binary.",
      );
    }
    return fromEnv;
  }

  for (const candidate of LOCAL_CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    "No Chrome/Chromium executable found for PDF rendering. Looked for: " +
      LOCAL_CHROME_CANDIDATES.join(", ") +
      ". Install Chrome/Chromium or set CHROME_EXECUTABLE_PATH to your browser binary.",
  );
}

export interface HtmlToPdfOptions {
  /**
   * Render with 0 page margins so backgrounds (e.g. the handwritten paper
   * rules) cover the entire sheet. The HTML template's own @page padding is
   * then responsible for keeping content off the page edges.
   */
  fullBleed?: boolean;
}

/**
 * Renders a standalone HTML document to an A4 PDF buffer with Chromium.
 * `printBackground: true` keeps paper textures and the fixed per-page
 * AI-generated label visible in the output.
 */
export async function htmlToPdf(
  html: string,
  options: HtmlToPdfOptions = {},
): Promise<Buffer> {
  const isServerless =
    !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;

  const executablePath = isServerless
    ? await chromium.executablePath()
    : resolveLocalExecutablePath();

  const browser = await puppeteer.launch({
    args: isServerless
      ? chromium.args
      : ["--no-sandbox", "--disable-dev-shm-usage"],
    executablePath,
    headless: true,
  });

  try {
    const page = await browser.newPage();
    // waitForNetworkIdle waits for the KaTeX stylesheet and any Google Fonts
    // CSS (puppeteer no longer accepts networkidle0 in setContent options);
    // document.fonts.ready additionally waits for the font files themselves
    // so handwriting fonts never fall back in the rendered PDF.
    await page.setContent(html, {
      waitUntil: "load",
      timeout: 60000,
    });
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 60000 });
    await page.evaluateHandle("document.fonts.ready");

    const margin = options.fullBleed
      ? { top: "0", right: "0", bottom: "0", left: "0" }
      : { top: "12mm", right: "12mm", bottom: "12mm", left: "12mm" };

    const pdf = await page.pdf({
      format: "a4",
      printBackground: true,
      margin,
    });

    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
