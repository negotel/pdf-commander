import { useEffect, useState } from 'react';
import type { ConversionProgress } from '../../shared/types';

export function ConversionProgressPanel({ progress, onCancel, onResume }: { progress: ConversionProgress; onCancel: () => void; onResume: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!progress.retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [progress.retryAt]);
  const running = progress.phase === 'converting' || progress.phase === 'waiting';
  const title = progress.phase === 'completed' ? 'Visualizações preparadas' : progress.phase === 'paused' ? 'Preparação pausada' : progress.phase === 'cancelled' ? 'Preparação cancelada' : 'Preparando suas etiquetas';
  const message = progress.phase === 'waiting' ? 'Aguardando para continuar. Suas etiquetas já preparadas estão guardadas.' : progress.phase === 'paused' ? 'O serviço está temporariamente indisponível. Você pode continuar mais tarde.' : progress.phase === 'cancelled' ? 'As etiquetas já preparadas continuam disponíveis.' : progress.phase === 'completed' ? progress.failed ? 'Algumas etiquetas precisam de atenção. Confira as indicações na lista.' : 'Você já pode conferir as etiquetas na lista.' : 'As visualizações vão aparecendo conforme ficam prontas.';
  const blocked = !!progress.retryAt && now < progress.retryAt;
  return <section aria-label="Progresso da preparação das etiquetas" className="activity-card">
    <div className="activity-heading"><span className={`step-number ${progress.phase === 'completed' ? 'step-complete' : ''}`}>{progress.phase === 'completed' ? '✓' : '2'}</span><div><h2>{title}</h2><p>{progress.processed} de {progress.total} etiquetas conferidas</p></div><strong>{progress.percent}%</strong></div>
    <progress aria-label="Preparação das visualizações" value={progress.processed} max={progress.total || 1} />
    <p className="activity-summary">{progress.converted + progress.cached} prontas{progress.failed > 0 && ` · ${progress.failed} precisam de atenção`}</p>
    <p role="status" className="activity-message">{message}</p>
    {progress.retryAt && <p className="field-help">{progress.phase === 'waiting' ? `Continuando em ${Math.max(0, Math.ceil((progress.retryAt - now) / 1000))} segundos.` : `Você pode tentar novamente após ${new Date(progress.retryAt).toLocaleString('pt-BR')}.`}</p>}
    <div className="activity-actions">{running ? <button className="btn btn-secondary btn-small" onClick={onCancel}>Parar preparação</button> : (progress.phase === 'paused' || progress.phase === 'cancelled') && <button className="btn btn-primary btn-small" disabled={blocked} onClick={onResume}>Continuar preparação</button>}<details className="activity-details"><summary>Detalhes do andamento</summary><p>{progress.file}</p><p>{progress.message}</p><p>{progress.requestsLast24h} tentativas nas últimas 24 horas.</p></details></div>
  </section>;
}
