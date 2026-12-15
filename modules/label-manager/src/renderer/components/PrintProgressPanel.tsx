import type { PrintProgress } from '../../shared/types';

export function PrintProgressPanel({ progress, onCancel }: { progress: PrintProgress; onCancel(): void }) {
  const titles = { preparing: 'Preparando antes de imprimir', printing: 'Enviando para impressão', completed: 'Envio concluído', failed: 'Envio interrompido', cancelled: 'Próximos envios cancelados' };
  return <section className="activity-card" aria-label="Progresso da impressão"><div className="activity-heading"><span className={`step-number ${progress.phase === 'completed' ? 'step-complete' : ''}`}>{progress.phase === 'completed' ? '✓' : '3'}</span><div><h2>{titles[progress.phase]}</h2><p>{progress.printerName}</p></div><strong>{progress.sent}/{progress.total}</strong></div>
    <progress aria-label="Envio para a fila da impressora" value={progress.sent} max={progress.total || 1} />
    <p className="activity-summary">{progress.sent} de {progress.total} arquivos enviados · {progress.copies} {progress.copies === 1 ? 'cópia de cada' : 'cópias de cada'}</p>
    <p className="current-file">{progress.file}</p><p role="status" className="activity-message">{progress.message}</p>
    {(progress.phase === 'printing' || progress.phase === 'preparing') && <div className="activity-actions"><button className="btn btn-secondary btn-small" onClick={onCancel}>{progress.phase === 'preparing' ? 'Cancelar impressão' : 'Parar próximos envios'}</button></div>}
    <p className="field-help">O envio é confirmado pelo Windows. Confira o papel e a fila da impressora.</p>
  </section>;
}
