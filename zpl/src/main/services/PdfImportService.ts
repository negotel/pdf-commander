import { PDFDocument } from 'pdf-lib';

export class PdfImportService {
  async inspect(content: Buffer): Promise<{ widthMm: number; heightMm: number }> {
    if (content.length > 32 * 1024 * 1024 || content.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('PDF inválido ou maior que o limite de 32 MB.');
    }
    try {
      const document = await PDFDocument.load(content, { ignoreEncryption: false, updateMetadata: false, throwOnInvalidObject: true });
      const pages = document.getPages();
      if (document.isEncrypted || !pages.length || pages.length > 1000) throw new Error('PDF protegido ou com quantidade de páginas não permitida.');
      for (const page of pages) {
        const { width, height } = page.getSize();
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width > 14400 || height > 14400) throw new Error('Dimensões de página inválidas.');
      }
      const first = pages[0];
      const rotated = Math.abs(first.getRotation().angle % 180) === 90;
      return { widthMm: (rotated ? first.getHeight() : first.getWidth()) / 72 * 25.4, heightMm: (rotated ? first.getWidth() : first.getHeight()) / 72 * 25.4 };
    } catch (cause) {
      throw new Error(`Não foi possível ler o PDF. Verifique se está íntegro e sem senha. ${cause instanceof Error ? cause.message : ''}`);
    }
  }
}
