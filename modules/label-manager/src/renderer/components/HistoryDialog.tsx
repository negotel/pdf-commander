import { useEffect, useRef, useState } from 'react';
import type { ImportHistory, PrintHistory } from '../../shared/types';

interface Props { open: boolean; imports: ImportHistory[]; prints: PrintHistory[]; onClose(): void }

export function HistoryDialog({ open, imports, prints, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'imports' | 'prints'>('imports');
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return <dialog ref={dialog} className="settings-dialog history-dialog" aria-labelledby="history-title" onCancel={onClose} onClose={onClose}>
    <header className="dialog-header"><div><span className="eyebrow">SUAS ATIVIDADES</span><h2 id="history-title">Histórico</h2><p>Consulte arquivos adicionados e envios para impressão.</p></div><button className="icon-button" aria-label="Fechar histórico" onClick={onClose}>×</button></header>
    <div className="history-switch" role="group" aria-label="Tipo de histórico"><button aria-pressed={view === 'imports'} onClick={() => setView('imports')}>Arquivos adicionados <span>{imports.length}</span></button><button aria-pressed={view === 'prints'} onClick={() => setView('prints')}>Impressões <span>{prints.length}</span></button></div>
    <div className="history-dialog-content">
      {view === 'imports' ? <><h3 className="sr-only">Arquivos adicionados</h3>{!imports.length ? <div className="history-empty"><strong>Você ainda não adicionou arquivos</strong><p>Seus arquivos aparecerão aqui depois da primeira importação.</p></div> : <ul className="history-timeline">{imports.map((item) => <li key={item.id}>
        <span className={`history-symbol ${item.status === 'failed' ? 'history-symbol-warning' : ''}`} aria-hidden="true">{item.status === 'completed' ? '✓' : item.status === 'failed' ? '!' : '…'}</span>
        <div className="history-record"><div className="history-record-heading"><strong>{item.archive}</strong><span className={`history-state ${item.status === 'failed' ? 'attention' : ''}`}>{item.status === 'completed' ? 'Concluído' : item.status === 'failed' ? 'Interrompido' : 'Em andamento'}</span></div><time dateTime={item.startedAt}>{new Date(item.startedAt).toLocaleString('pt-BR')}</time><p>{item.saved} etiquetas adicionadas{item.duplicates > 0 && ` · ${item.duplicates} já estavam guardadas`}</p>{item.error && <details className="history-error"><summary>Ver motivo da interrupção</summary><p>{item.error}</p></details>}</div>
      </li>)}</ul>}</> : <><h3 className="sr-only">Envios para impressão</h3>{!prints.length ? <div className="history-empty"><strong>Nenhum envio para impressão</strong><p>Quando você enviar etiquetas, acompanhe o registro por aqui.</p></div> : <ul className="history-timeline">{prints.map((item) => <li key={item.id}>
        <span className={`history-symbol ${['failed', 'interrupted'].includes(item.status) ? 'history-symbol-warning' : ''}`} aria-hidden="true">{item.status === 'completed' ? '✓' : item.status === 'printing' ? '…' : '!'}</span>
        <div className="history-record"><div className="history-record-heading"><strong>{item.printerName}</strong><span className={`history-state ${['failed', 'interrupted'].includes(item.status) ? 'attention' : ''}`}>{item.status === 'completed' ? 'Enviado à fila' : item.status === 'printing' ? 'Enviando' : item.status === 'cancelled' ? 'Cancelado' : 'Interrompido'}</span></div><time dateTime={item.startedAt}>{new Date(item.startedAt).toLocaleString('pt-BR')}</time><p>{item.sentCount} de {item.labelCount} arquivos enviados · {item.copies} {item.copies === 1 ? 'cópia de cada' : 'cópias de cada'}</p>{item.error && <details className="history-error"><summary>Ver o que aconteceu</summary><p>{item.error}</p></details>}</div>
      </li>)}</ul>}</>}
    </div>
    <footer className="dialog-footer"><button className="btn btn-primary" onClick={onClose}>Fechar histórico</button></footer>
  </dialog>;
}
