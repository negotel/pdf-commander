import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

async function prepare(): Promise<void> {
  const source = await window.desktopPrint.getDocument();
  const assets = new URL('./pdfjs/', window.location.href).href;
  const task = getDocument({ data: new Uint8Array(source.bytes), useSystemFonts: false,
    cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/` });
  try {
    const pdf = await task.promise;
    if (pdf.numPages < 1 || pdf.numPages > 50) throw new Error('O documento excede o limite de páginas por envio.');
    const widthMm = source.paperWidthMm;
    const heightMm = source.paperHeightMm;
    if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm < 5 || heightMm < 5 || widthMm > 381 || heightMm > 381 || ![6, 8, 12, 24].includes(source.dpmm)) throw new Error('Escolha um tamanho de papel e uma qualidade válidos nas configurações.');
    let pixels = 0;
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const physical = page.getViewport({ scale: 1 });
      if (physical.width <= 0 || physical.height <= 0 || !Number.isFinite(physical.width) || !Number.isFinite(physical.height)) throw new Error('O PDF possui dimensões inválidas.');
      const pixelWidth = Math.ceil(widthMm * source.dpmm);
      const pixelHeight = Math.ceil(heightMm * source.dpmm);
      const fitScale = Math.min(widthMm * source.dpmm / physical.width, heightMm * source.dpmm / physical.height);
      const viewport = page.getViewport({ scale: fitScale });
      pixels += pixelWidth * pixelHeight;
      if (pixels > 96_000_000 || pixelWidth > 16000 || pixelHeight > 16000) throw new Error('O documento é grande demais para preparar de uma vez. Use arquivos com menos páginas.');
      const canvas = document.createElement('canvas');
      canvas.width = pixelWidth; canvas.height = pixelHeight;
      canvas.style.width = `${widthMm}mm`; canvas.style.height = `${heightMm}mm`;
      document.body.append(canvas);
      await page.render({ canvas, viewport, background: '#ffffff', transform: [1, 0, 0, 1, (pixelWidth - viewport.width) / 2, (pixelHeight - viewport.height) / 2] }).promise;
      page.cleanup();
    }
    const style = document.createElement('style');
    style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
    document.head.append(style);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await window.desktopPrint.ready({ ok: true, widthMm, heightMm, pages: pdf.numPages });
  } finally { await task.destroy(); }
}

void prepare().catch((error: unknown) => window.desktopPrint.ready({ ok: false, error: error instanceof Error ? error.message : 'Não foi possível preparar o documento para impressão.' }));
