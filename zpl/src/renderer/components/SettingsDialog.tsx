import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PdfSettings } from '../../shared/types';

interface Props {
  open: boolean;
  settings: PdfSettings;
  storagePath: string | null;
  onClose(): void;
  onSave(settings: PdfSettings): Promise<void>;
  onChooseFolder(): Promise<void>;
}

export function SettingsDialog({ open, settings, storagePath, onClose, onSave, onChooseFolder }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) { setDraft(settings); setError(''); dialog.current?.showModal(); }
    else dialog.current?.close();
  }, [open, settings]);
  const sizes = [{ value: '100x150', text: '10 × 15 cm', width: 100, height: 150 }, { value: '100x100', text: '10 × 10 cm', width: 100, height: 100 }, { value: '60x40', text: '6 × 4 cm', width: 60, height: 40 }];

  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('');
    try { await onSave(draft); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setSaving(false); }
  }

  return <dialog ref={dialog} className="settings-dialog" aria-labelledby="settings-title" onCancel={(event) => { if (saving) event.preventDefault(); else onClose(); }} onClose={onClose}>
    <form onSubmit={(event) => void save(event)}>
      <header className="dialog-header"><div><h2 id="settings-title">Configurações</h2><p>Ajuste uma vez e continue usando suas preferências.</p></div><button type="button" className="icon-button" aria-label="Fechar configurações" disabled={saving} onClick={onClose}>×</button></header>
      <div className="dialog-body">
        <fieldset disabled={saving}>
          <legend>Tamanho da etiqueta</legend><p className="field-help">Confira o tamanho indicado no seu rolo ou papel de etiquetas.</p>
          <div className="size-options" role="group" aria-label="Tamanhos de etiqueta">{sizes.map((item) => {
            const chosen = item.width === draft.widthMm && item.height === draft.heightMm;
            return <button type="button" key={item.value} className={`size-option ${chosen ? 'chosen' : ''}`} aria-pressed={chosen} onClick={() => setDraft({ ...draft, widthMm: item.width, heightMm: item.height })}>{item.text}</button>;
          })}</div>
          <details className="custom-size"><summary>Informar outro tamanho</summary><div className="field-row"><label className="field">Largura em milímetros<input required type="number" min="5" max="381" step="0.1" value={draft.widthMm} onChange={(event) => setDraft({ ...draft, widthMm: Number(event.target.value) })} /></label><span aria-hidden="true">×</span><label className="field">Altura em milímetros<input required type="number" min="5" max="381" step="0.1" value={draft.heightMm} onChange={(event) => setDraft({ ...draft, heightMm: Number(event.target.value) })} /></label></div></details>
          <p className="field-help">Tamanho escolhido: {draft.widthMm} × {draft.heightMm} mm.</p>
        </fieldset>
        <fieldset disabled={saving}><legend>Qualidade da etiqueta</legend><label className="field"><span className="sr-only">Escolher qualidade</span><select value={draft.dpmm} onChange={(event) => setDraft({ ...draft, dpmm: Number(event.target.value) as PdfSettings['dpmm'] })}><option value="6">Básica</option><option value="8">Padrão</option><option value="12">Alta</option><option value="24">Muito alta</option></select></label><p className="field-help">Use a qualidade correspondente à sua impressora. Se não souber, mantenha Padrão.</p></fieldset>
        <fieldset disabled={saving}><legend>Ao adicionar etiquetas</legend><label className="check-setting"><input type="checkbox" checked={draft.autoConvert} onChange={(event) => setDraft({ ...draft, autoConvert: event.target.checked })} /><span><strong>Preparar a visualização automaticamente</strong><small>As etiquetas ficam prontas para você conferir. É necessário acesso à internet.</small></span></label></fieldset>
        <fieldset disabled={saving}><legend>Onde guardar suas etiquetas</legend><p className="field-help">Esta pasta mantém suas etiquetas disponíveis quando você abrir o aplicativo novamente.</p><div className="folder-setting"><span>{storagePath ?? 'Você escolherá uma pasta ao adicionar o primeiro arquivo.'}</span><button type="button" className="btn btn-secondary" onClick={() => {
          setSaving(true); setError('');
          void onChooseFolder().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause))).finally(() => setSaving(false));
        }}>{storagePath ? 'Trocar pasta' : 'Escolher pasta'}</button></div><p className="field-help">A pasta escolhida é usada imediatamente para as próximas etiquetas. As anteriores continuam no local atual.</p></fieldset>
        <details className="privacy-note"><summary>Sobre a preparação das visualizações</summary><p>O conteúdo das etiquetas é enviado ao serviço Labelary para gerar os PDFs. Os arquivos já preparados ficam guardados para você abrir novamente sem internet.</p></details>
        {error && <p role="alert" className="inline-error">{error}</p>}
      </div>
      <footer className="dialog-footer"><button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar preferências'}</button></footer>
    </form>
  </dialog>;
}
