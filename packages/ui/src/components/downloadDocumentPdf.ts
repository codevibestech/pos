import { toCanvas } from 'html-to-image';
import { PDFDocument, PageSizes, StandardFonts } from 'pdf-lib';

const documentWidth = 740;
const margin = 24;

function contentSpans(element: HTMLElement) {
  const top = element.getBoundingClientRect().top;
  const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const boxes: DOMRect[] = [];
  for (let node = text.nextNode(); node; node = text.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    boxes.push(...range.getClientRects());
  }
  for (const row of element.querySelectorAll('tr, [data-pdf-keep-together]')) boxes.push(row.getBoundingClientRect());
  return boxes.filter(box => box.height > 0).map(box => ({ start: box.top - top, end: box.bottom - top }));
}

function pageEnd(start: number, limit: number, spans: ReturnType<typeof contentSpans>) {
  let end = limit;
  while (end > start) {
    const crossing = spans.filter(span => span.start < end && span.end > end);
    if (!crossing.length) return end;
    const boundary = Math.min(...crossing.map(span => span.start));
    if (boundary <= start || boundary < limit - (limit - start) / 3) break;
    end = boundary;
  }
  return limit;
}

function triggerDownload(bytes: Uint8Array<ArrayBuffer>, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try { link.click(); } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

/** Export a browser-rendered document at a stable width, with page breaks clear of normal rows and text. */
export async function downloadDocumentPdf(element: HTMLElement, title: string, filename: string) {
  const staging = document.createElement('div');
  staging.setAttribute('aria-hidden', 'true');
  Object.assign(staging.style, { position: 'fixed', left: '-10000px', top: '0', width: documentWidth + 'px' });
  const paper = element.cloneNode(true) as HTMLElement;
  Object.assign(paper.style, { width: '100%', minWidth: '0', minHeight: '0', maxWidth: 'none', margin: '0', border: '0', borderRadius: '0', padding: '0', fontFamily: 'Arial, "Nirmala UI", sans-serif', fontSize: '13px' });
  staging.append(paper);
  document.body.append(staging);
  try {
    const height = paper.scrollHeight;
    const spans = contentSpans(paper);
    const canvas = await toCanvas(paper, { width: documentWidth, height, pixelRatio: 2, skipFonts: true, backgroundColor: '#fff' });
    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    const [width, pageHeight] = PageSizes.A4;
    const printableWidth = width - 2 * margin;
    const scale = printableWidth / canvas.width;
    const canvasScale = canvas.height / height;
    const pageCapacity = (pageHeight - 2 * margin) / scale / canvasScale;
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    const context = slice.getContext('2d');
    if (!context || !canvas.height) throw new Error('Could not render the document. Try Print PDF.');

    for (let top = 0; top < canvas.height;) {
      const first = top / canvasScale;
      const limit = first + pageCapacity;
      const next = limit >= height ? canvas.height : Math.max(top + 1, Math.floor(pageEnd(first, limit, spans) * canvasScale));
      slice.height = next - top;
      context.drawImage(canvas, 0, top, canvas.width, slice.height, 0, 0, slice.width, slice.height);
      const image = await pdf.embedPng(slice.toDataURL('image/png'));
      const page = pdf.addPage(PageSizes.A4);
      const outputHeight = slice.height * scale;
      page.drawImage(image, { x: margin, y: pageHeight - margin - outputHeight, width: printableWidth, height: outputHeight });
      top = next;
    }
    const pages = pdf.getPages();
    if (pages.length > 1) {
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      pages.forEach((page, index) => {
        const label = (index + 1) + ' / ' + pages.length;
        page.drawText(label, { x: width - margin - font.widthOfTextAtSize(label, 9), y: 10, font, size: 9 });
      });
    }
    triggerDownload(Uint8Array.from(await pdf.save()), filename);
  } finally {
    staging.remove();
  }
}
