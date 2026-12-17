import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<{
  text: string;
  pageCount: number;
}> {
  const data = new Uint8Array(buffer);
  const loadingTask = getDocument({
    data,
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const parts: string[] = [];

      for (const rawItem of content.items) {
        const item = rawItem as TextItemLike;
        if (typeof item.str === "string") {
          parts.push(item.str);
          parts.push(item.hasEOL ? "\n" : " ");
        }
      }

      const pageText = parts
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      if (pageText) {
        pages.push(pageText);
      }
      page.cleanup();
    }
  } finally {
    if (typeof loadingTask.destroy === "function") {
      await loadingTask.destroy();
    }
  }

  return {
    text: pages.join("\n\n"),
    pageCount: pdf.numPages,
  };
}
