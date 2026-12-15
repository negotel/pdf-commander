import { useEffect, useRef, useState } from 'react';
import type { InstalledPrinter, PdfSettings, PrintRequest } from '../../shared/types';

interface Props { open: boolean; ids: number[]; onClose(): void; onPrint(request: PrintRequest): void }

export function PrintDialog({ open, ids, onClose, onPrint }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [printers, setPrinters] = useState<InstalledPrinter[]>([]);
  const [printerName, setPrinterName] = useState('');
  const [copies, setCopies] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paper, setPaper] = useState<PdfSettings | null>(null);
  const refresh = async () => {
    setLoading(true); setError('');
    try {
      const [list, settings] = await Promise.all([window.desktop.getPrinters(), window.desktop.getPdfSettings()]);
      setPaper(settings);
      setPrinters(list);
      setPrinterName((previous) => list.some((printer) => printer.name === previous) ? previous : '');
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    if (open) { dialog.current?.showModal(); void refresh(); }
    else dialog.current?.close();
  }, [open]);

  return <dialog ref={dialog} className="settings-dialog" aria-labelledby="print-title" onCancel={onClose} onClose={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); onPrint({ ids, printerName, copies }); }}>
      <header className="dialog-header"><div><h2 id="print-title">Imprimir selecionados</h2><p>{ids.length} {ids.length === 1 ? 'arquivo selecionado' : 'arquivos selecionados'}</p></div><button type="button" className="icon-button" aria-label="Fechar escolha da impressora" onClick={onClose}>×</button></header>
      <div className="dialog-body">
        <label className="field">Em qual impressora?<select required disabled={loading} value={printerName} onChange={(event) => setPrinterName(event.target.value)}><option value="">{loading ? 'Buscando impressoras…' : 'Escolha uma impressora'}</option>{printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.displayName}</option>)}</select></label>
        <button type="button" className="btn btn-secondary btn-small print-refresh" disabled={loading} onClick={() => void refresh()}>Atualizar lista de impressoras</button>
        {!loading && !printers.length && <p className="field-help">Nenhuma impressora encontrada. Instale ou conecte sua impressora no Windows e atualize a lista.</p>}
        <label className="field print-copies">Quantas cópias de cada arquivo?<input required type="number" min="1" max="100" step="1" value={copies} onChange={(event) => setCopies(Number(event.target.value))} /></label>
        <div className="print-summary"><strong>Confira antes de enviar</strong><p>Serão enviados {ids.length} {ids.length === 1 ? 'arquivo selecionado' : 'arquivos selecionados'}, com {copies} {copies === 1 ? 'cópia' : 'cópias'} de cada. O que ainda não estiver pronto será preparado automaticamente.</p>{paper && <p><strong>Papel: {paper.widthMm} × {paper.heightMm} mm.</strong> Cada página será ajustada a esse tamanho, sem cortes ou distorção.</p>}<p>Se um arquivo tiver várias páginas, todas serão impressas. Para mudar o papel, volte às Configurações e escolha o tamanho da etiqueta.</p></div>
        {error && <p role="alert" className="inline-error">{error}</p>}
      </div>
      <footer className="dialog-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={loading || !printerName || !ids.length || !paper}>Imprimir agora</button></footer>
    </form>
  </dialog>;
}
