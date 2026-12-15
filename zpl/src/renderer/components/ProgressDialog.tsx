import { useEffect, useRef } from 'react';
import type { ConversionProgress, ImportProgress, PrintProgress } from '../../shared/types';
import { ConversionProgressPanel } from './ConversionProgressPanel';
import { PrintProgressPanel } from './PrintProgressPanel';

interface Props {
  open: boolean;
  progress: ImportProgress | null;
  conversion: ConversionProgress | null;
  printing: PrintProgress | null;
  onClose(): void;
  onCancelConversion(): void;
  onResumeConversion(): void;
  onCancelPrint(): void;
}

export function ProgressDialog({ open, progress, conversion, printing, onClose, onCancelConversion, onResumeConversion, onCancelPrint }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  const running = progress?.phase === 'extracting' || conversion?.phase === 'converting' || conversion?.phase === 'waiting' || printing?.phase === 'preparing' || printing?.phase === 'printing';
  return <dialog ref={dialog} className="settings-dialog progress-dialog" aria-labelledby="progress-title" onCancel={onClose} onClose={onClose}>
    <header className="dialog-header"><div><span className="eyebrow">ACOMPANHE POR AQUI</span><h2 id="progress-title">Andamento das etiquetas</h2><p>{running ? 'Você pode continuar usando o aplicativo enquanto aguarda.' : 'Confira o resultado do processamento.'}</p></div><button className="icon-button" aria-label={running ? 'Minimizar andamento' : 'Fechar andamento'} onClick={onClose}>×</button></header>
    <div className="progress-dialog-content">
      {progress && <section aria-label="Progresso ao abrir arquivo" className="activity-card">
        <div className="activity-heading"><span className={`step-number ${progress.phase === 'completed' ? 'step-complete' : ''}`}>{progress.phase === 'completed' ? '✓' : '1'}</span><div><h2>{progress.phase === 'completed' ? 'Arquivo aberto' : progress.phase === 'failed' ? 'Abertura interrompida' : 'Abrindo seu arquivo'}</h2><p>{progress.archive}</p></div><strong>{progress.archivePercent ?? 0}%</strong></div>
        <progress aria-label="Abertura do arquivo atual" value={progress.archiveProcessed ?? 0} max={progress.archiveEntries || 1} />
        <p className="activity-summary">{progress.phase === 'completed' ? `${progress.saved} etiquetas adicionadas · ${progress.duplicates} já estavam guardadas` : `${progress.processed} arquivos lidos · ${progress.saved} etiquetas adicionadas`}</p>
        {progress.phase === 'extracting' && <p className="current-file">{progress.file || 'Localizando suas etiquetas…'}</p>}
        <details className="activity-details"><summary>Detalhes da abertura</summary><p>{progress.archiveProcessed ?? 0} de {progress.archiveEntries ?? 0} itens no arquivo atual. Arquivos dentro de outros arquivos são abertos em seguida.</p>{progress.error && <p className="inline-error">{progress.error}</p>}</details>
      </section>}
      {conversion && <ConversionProgressPanel progress={conversion} onCancel={onCancelConversion} onResume={onResumeConversion} />}
      {printing && <PrintProgressPanel progress={printing} onCancel={onCancelPrint} />}
      {!progress && !conversion && !printing && <p className="field-help">Aguardando o início do processamento…</p>}
    </div>
    <footer className="dialog-footer"><span className="progress-footer-note">{running ? 'Fechar esta janela não interrompe o processamento.' : 'As etiquetas concluídas continuam disponíveis na lista.'}</span><button className="btn btn-primary" onClick={onClose}>{running ? 'Continuar em segundo plano' : 'Concluir'}</button></footer>
  </dialog>;
}
