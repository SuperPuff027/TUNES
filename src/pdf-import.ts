import { OPS, Util, getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { tabFromPdf, type PdfLine, type PdfPage, type PdfText } from './music/pdftab';
import type { Tab } from './music/tab';

export async function readPdf(data: Uint8Array, fileName: string): Promise<Tab> {
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({ data });
  try {
    return tabFromPdf(await readPages(await task.promise), fileName);
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    if (name === 'PasswordException') throw new Error('Dieses PDF ist mit einem Passwort geschützt.');
    if (name === 'InvalidPDFException') throw new Error('Dieses PDF ist beschädigt und lässt sich nicht öffnen.');
    throw e;
  } finally {
    await task.destroy();
  }
}

const multiply = (a: number[], b: number[]): number[] => Util.transform(a, b) as number[];
const apply = (m: number[], x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Texte und gerade Linien jeder Seite. */
export async function readPages(doc: PDFDocumentProxy): Promise<PdfPage[]> {
  const pages: PdfPage[] = [];
  for (let n = 1; n <= Math.min(60, doc.numPages); n++) {
    const page = await doc.getPage(n);
    const view = page.getViewport({ scale: 1 }).transform as number[];
    const [content, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
    const texts: PdfText[] = [];
    for (const i of content.items) {
      if (!('str' in i) || !i.str) continue;
      const m = multiply(view, i.transform);
      // Gedrehter Text gehört nicht zum Tab
      if (Math.abs(m[1]) < 0.01 * Math.abs(m[0])) texts.push({ str: i.str, x: m[4], y: m[5], width: i.width, size: Math.hypot(m[2], m[3]) });
    }

    const lines: PdfLine[] = [];
    let images = false;
    let m = view;
    const stack: number[][] = [];
    ops.fnArray.forEach((fn, k) => {
      const args = ops.argsArray[k];
      if (fn === OPS.save) stack.push(m);
      else if (fn === OPS.restore) m = stack.pop() ?? view;
      else if (fn === OPS.transform) m = multiply(m, args);
      else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (args[0]) m = multiply(m, args[0]); }
      else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() ?? view;
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) images = true;
      else if (fn === OPS.constructPath && args[0] !== OPS.endPath && args[1][0]) segments(args[1][0], m, lines);
    });
    pages.push({ texts, lines, images });
    page.cleanup();
  }
  return pages;
}

/** Zerlegt einen Pfad: 0 Bewegen, 1 Linie, 2 Kurve, 3 quadratische Kurve, 4 Schließen. */
function segments(d: ArrayLike<number>, m: number[], out: PdfLine[]): void {
  let start: [number, number] = [0, 0];
  let at = start;
  const line = (to: [number, number]): void => { out.push({ x0: at[0], y0: at[1], x1: to[0], y1: to[1] }); at = to; };
  for (let i = 0; i < d.length;) {
    switch (d[i++]) {
      case 0: start = at = apply(m, d[i], d[i + 1]); i += 2; break;
      case 1: line(apply(m, d[i], d[i + 1])); i += 2; break;
      case 2: at = apply(m, d[i + 4], d[i + 5]); i += 6; break;
      case 3: at = apply(m, d[i + 2], d[i + 3]); i += 4; break;
      case 4: line(start); break;
      default: return;
    }
  }
}
