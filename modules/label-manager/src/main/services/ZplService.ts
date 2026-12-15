export class ZplService {
  assertRenderable(content: Buffer): void {
    if (!this.isZpl(content)) throw new Error('Estrutura ZPL inválida.');
    // Conservative subset: unknown commands cannot silently disappear from a preview.
    const supported = new Set([
      '^XA', '^XZ', '^FO', '^FT', '^FS', '^FD', '^FH', '^FX', '^CF', '^CI', '^CW',
      '^PW', '^LL', '^LH', '^LT', '^LS', '^FW', '^FR', '^FB', '^FP', '^FV', '^FN',
      '^BY', '^BC', '^BQ', '^B3', '^B8', '^BE', '^BU', '^B2', '^B7', '^BX', '^BA', '^BI',
      '^GB', '^GC', '^GD', '^GE', '^GF', '^GS', '^XG', '~DG', '^ID', '^PQ', '^PO', '^PM', '^LR',
      '^PF', '^PR', '^MD', '~SD', '^MN', '^MM', '^MT', '^MU', '^JM', '^JU', '^MC',
      '^A@', '^A0', '^A1', '^A2', '^A3', '^A4', '^A5', '^A6', '^A7', '^A8', '^A9',
      '^AA', '^AB', '^AC', '^AD', '^AE', '^AF', '^AG', '^AH', '^AQ'
    ]);
    const text = content.toString('latin1').replace(/\^(?:FD|FX|FV)[\s\S]*?\^FS/g, '^FS');
    for (const match of text.matchAll(/[~^][A-Z][A-Z0-9@]/g)) {
      if (!supported.has(match[0])) throw new Error(`Comando ${match[0]} não habilitado para pré-visualização segura. O TXT original foi preservado.`);
    }
  }

  // Structural validation only. Rendering compatibility belongs to the conversion stage.
  isZpl(content: Buffer): boolean {
    if (content.includes(0)) return false;
    const text = content.toString('latin1');
    const markers = text.match(/\^XA|\^XZ/g);
    if (!markers?.length || markers.length % 2 !== 0) return false;
    return markers.every((marker, index) => marker === (index % 2 === 0 ? '^XA' : '^XZ'));
  }
}
