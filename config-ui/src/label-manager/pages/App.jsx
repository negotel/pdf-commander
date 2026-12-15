import { useEffect, useRef, useState } from 'react';
import { PdfViewer } from '../components/PdfViewer';
import { SettingsDialog } from '../components/SettingsDialog';
import { PrintDialog } from '../components/PrintDialog';
import { HistoryDialog } from '../components/HistoryDialog';
import { ProgressDialog } from '../components/ProgressDialog';
import { WorkspaceHome } from '../components/WorkspaceHome';
function labelStatus(label) {
    if (label.fileStatus !== 'available')
        return { text: 'Arquivo indisponível', tone: 'attention' };
    return {
        ready: { text: 'Pronta para visualizar', tone: 'ready' },
        pending: { text: 'Aguardando preparação', tone: 'pending' },
        converting: { text: 'Preparando visualização', tone: 'working' },
        error: { text: 'Precisa de atenção', tone: 'attention' }
    }[label.conversionStatus];
}
export function App({ isDarkMode: dark }) {
    const [library, setLibrary] = useState({ storagePath: null, labels: [], imports: [], memberships: [] });
    const [busy, setBusy] = useState(false);
    const [workspace, setWorkspace] = useState({ folder: null, files: [], recent: [], error: null });
    const [openedFile, setOpenedFile] = useState(null);
    const openContext = useRef(null);
    const conversionContext = useRef(null);
    const [error, setError] = useState('');
    const [progress, setProgress] = useState(null);
    const [search, setSearch] = useState('');
    const [documentKind, setDocumentKind] = useState('zpl');
    const selectAll = useRef(null);
    const [selected, setSelected] = useState(new Set());
    const [activeId, setActiveId] = useState(null);
    const [conversion, setConversion] = useState(null);
    const [settings, setSettings] = useState(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [printOpen, setPrintOpen] = useState(false);
    const [printIds, setPrintIds] = useState([]);
    const [printing, setPrinting] = useState(null);
    const [printHistory, setPrintHistory] = useState([]);
    const [queueView, setQueueView] = useState('pending');
    const [historyOpen, setHistoryOpen] = useState(false);
    const [progressOpen, setProgressOpen] = useState(false);
    const revealNextProgress = useRef(false);
    const processing = busy || conversion?.phase === 'converting' || conversion?.phase === 'waiting' || (printing?.phase === 'preparing' || printing?.phase === 'printing');
    const active = library.labels.find((label) => label.id === activeId);
    const groupLabels = library.labels.filter((label) => label.sourceType === documentKind);
    const labelsToConvert = groupLabels.filter((label) => label.canConvert === 1 && (!selected.size || selected.has(label.id)));
    const visible = groupLabels.filter((label) => (queueView === 'all' || label.printStatus === queueView) &&
        `${label.originalName} ${label.storedName}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    const activeIndex = visible.findIndex((label) => label.id === activeId);
    const selectedVisible = visible.filter((label) => selected.has(label.id)).length;
    function revealProgress() {
        if (!revealNextProgress.current)
            return;
        revealNextProgress.current = false;
        setHistoryOpen(false);
        setProgressOpen(true);
    }
    async function refresh() {
        const context = openContext.current;
        if (context && context.importId === null)
            return;
        const value = await window.desktop.getLibrary(context?.importId ?? undefined);
        if (openContext.current === context)
            setLibrary(value);
    }
    async function execute(action) {
        setBusy(true);
        setError('');
        try {
            await action();
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
        finally {
            setBusy(false);
        }
    }
    async function convert(ids, force = false) {
        setProgress(null);
        setPrinting(null);
        setConversion(null);
        revealNextProgress.current = true;
        try {
            const importId = openContext.current?.importId ?? conversionContext.current;
            if (!ids && !importId)
                throw new Error('Abra um arquivo da pasta antes de converter as etiquetas.');
            const result = await window.desktop.convertLabels({ ...(ids ? { ids } : { importId: importId }), force });
            setConversion(result);
            await refresh();
        }
        finally {
            revealNextProgress.current = false;
        }
    }
    function returnHome() {
        openContext.current = null;
        setOpenedFile(null);
        setSelected(new Set());
        setActiveId(null);
        setSearch('');
    }
    function chooseFolder() {
        void execute(async () => {
            const result = await window.desktop.chooseWorkspace();
            if (!result)
                return;
            setWorkspace(result);
            returnHome();
            await refresh();
        });
    }
    function openFile(file) {
        void execute(async () => {
            const context = { fileId: file.id, importId: null };
            openContext.current = context;
            setOpenedFile(file);
            setSelected(new Set());
            setActiveId(null);
            setQueueView('pending');
            setDocumentKind('zpl');
            setSearch('');
            setLibrary((previous) => ({ ...previous, labels: [], imports: [], memberships: [] }));
            setProgress(null);
            setConversion(null);
            setPrinting(null);
            setProgressOpen(false);
            revealNextProgress.current = true;
            try {
                const result = await window.desktop.openWorkspaceFile(file.id);
                context.importId = result.importId;
                conversionContext.current = result.importId;
                setOpenedFile(result.file);
                await refresh();
                setWorkspace(await window.desktop.getWorkspace());
                if (result.error)
                    setError(result.error);
            }
            catch (cause) {
                returnHome();
                throw cause;
            }
            finally {
                revealNextProgress.current = false;
            }
        });
    }
    function choosePrinter() { setPrintIds([...selected]); setPrintOpen(true); }
    function markPrinted(printed) {
        void execute(async () => {
            await window.desktop.setPrintedState([...selected], printed);
            await refresh();
            setSelected(new Set());
        });
    }
    function print(request) {
        setPrintOpen(false);
        void execute(async () => {
            setProgress(null);
            setConversion(null);
            setPrinting(null);
            revealNextProgress.current = true;
            try {
                setPrinting(await window.desktop.printLabels(request));
                setPrintHistory(await window.desktop.getPrintHistory());
                await refresh();
            }
            finally {
                revealNextProgress.current = false;
            }
        });
    }
    useEffect(() => {
        void window.desktop.getWorkspace().then(setWorkspace).catch((cause) => setError(String(cause)));
        void refresh().catch((cause) => setError(String(cause)));
        void window.desktop.getPdfSettings().then(setSettings).catch((cause) => setError(String(cause)));
        void window.desktop.getConversionProgress().then(setConversion).catch((cause) => setError(String(cause)));
        void window.desktop.getPrintProgress().then(setPrinting).catch((cause) => setError(String(cause)));
        void window.desktop.getPrintHistory().then(setPrintHistory).catch((cause) => setError(String(cause)));
        let lastProcessed = -1;
        const unsubscribeImport = window.desktop.onImportProgress((value) => {
            revealProgress();
            setProgress(value);
            if (value.importId && openContext.current) {
                openContext.current.importId = value.importId;
                conversionContext.current = value.importId;
            }
            if (value.phase !== 'extracting')
                void refresh().catch((cause) => setError(String(cause)));
        });
        const unsubscribeConversion = window.desktop.onConversionProgress((value) => {
            revealProgress();
            setConversion(value);
            if (value.labelId)
                setActiveId((current) => current ?? value.labelId);
            if (value.processed !== lastProcessed || !['converting', 'waiting'].includes(value.phase)) {
                lastProcessed = value.processed;
                void refresh().catch((cause) => setError(String(cause)));
            }
        });
        const unsubscribePrint = window.desktop.onPrintProgress((value) => {
            revealProgress();
            setPrinting(value);
            if (value.sentLabelId) {
                setSelected((previous) => { const next = new Set(previous); next.delete(value.sentLabelId); return next; });
                void refresh().catch((cause) => setError(String(cause)));
            }
            if (value.phase !== 'printing' && value.phase !== 'preparing')
                void window.desktop.getPrintHistory().then(setPrintHistory).catch((cause) => setError(String(cause)));
        });
        return () => { unsubscribeImport(); unsubscribeConversion(); unsubscribePrint(); };
    }, []);
    useEffect(() => {
        setActiveId((current) => visible.some((label) => label.id === current) ? current : visible[0]?.id ?? null);
    }, [library.labels, queueView, documentKind, search]);
    useEffect(() => {
        if (selectAll.current)
            selectAll.current.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
    }, [selectedVisible, visible.length]);
    useEffect(() => {
        if (library.labels.length && !library.labels.some((label) => label.sourceType === 'zpl'))
            setDocumentKind('pdf');
    }, [library.labels]);
    return <main data-theme={dark ? 'dark' : 'light'} className="app-shell">
    <header className="app-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h9l7 7-8 8-8-8V5Z" strokeLinejoin="round"/><circle cx="8" cy="9" r="1"/></svg></span><div><h1>Minhas etiquetas</h1><p>{openedFile ? openedFile.name : 'Sua pasta, seus arquivos e suas etiquetas.'}</p></div></div>
      <div className="header-actions">
        {(progress || conversion || printing) && <button className="btn btn-secondary" onClick={() => { setHistoryOpen(false); setProgressOpen(true); }}>{processing && <span className="activity-indicator" aria-hidden="true"/>}Andamento</button>}
        <button className="btn btn-secondary" disabled={processing || !settings} onClick={() => setSettingsOpen(true)}>Configurações</button>
        <details className="app-options"><summary className="btn btn-secondary">Mais opções</summary><div className="app-options-list"><button onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setProgressOpen(false); setHistoryOpen(true); }}>Histórico</button></div></details>
        {!openedFile && <button disabled={processing} onClick={chooseFolder} className="btn btn-primary">{workspace.folder ? 'Trocar pasta' : 'Abrir pasta'}</button>}
      </div>
    </header>
    <div className={`workspace ${openedFile ? 'workspace-documents' : ''}`}>
      {error && <div role="alert" className="notice notice-error"><div><strong>Não foi possível concluir esta ação.</strong><details><summary>Ver o motivo</summary><p>{error}</p></details></div><button className="icon-button" aria-label="Fechar aviso" onClick={() => setError('')}>×</button></div>}
      {openedFile && <div className="file-breadcrumb"><button className="btn btn-secondary btn-small" disabled={processing} onClick={returnHome}>← Arquivos da pasta</button><span aria-hidden="true">/</span><strong>{openedFile.name}</strong></div>}
      {!openedFile ? <WorkspaceHome workspace={workspace} busy={processing} onChoose={chooseFolder} onOpen={openFile} onUpdate={setWorkspace}/> : <div className="document-layout">
        <aside aria-label="Arquivos para imprimir" className="library-panel">
          <div className="document-kind-tabs" role="group" aria-label="Tipo de arquivo">
            {[{ value: 'zpl', title: 'Etiquetas' }, { value: 'pdf', title: 'Notas e declarações' }].map((tab) => <button key={tab.value} aria-pressed={documentKind === tab.value} disabled={processing} onClick={() => { setDocumentKind(tab.value); setSelected(new Set()); setActiveId(null); setSearch(''); }}><span>{tab.title}</span><b>{library.labels.filter((label) => label.sourceType === tab.value).length}</b></button>)}
          </div>
          <div className="library-tools"><label className="search-field"><span className="sr-only">Pesquisar pelo nome</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input placeholder="Pesquisar pelo nome" value={search} onChange={(event) => setSearch(event.target.value)}/></label>
            <label className="queue-filter"><span className="sr-only">Mostrar arquivos</span><select value={queueView} disabled={processing} onChange={(event) => { setQueueView(event.target.value); setSelected(new Set()); }}><option value="pending">A imprimir</option><option value="printed">Já impressos</option><option value="all">Todos</option></select></label>
          </div>
          <div className="selection-toolbar simple-selection"><label className="select-all-label"><input ref={selectAll} type="checkbox" disabled={processing || !visible.length} checked={visible.length > 0 && selectedVisible === visible.length} onChange={(event) => setSelected(event.target.checked ? new Set(visible.map((label) => label.id)) : new Set())}/><span>Selecionar todos</span></label><span className="selected-count">{selected.size} selecionados</span>
            {selected.size > 0 && <details className="selection-options"><summary>Outras ações</summary><div className="queue-mark-actions"><button className="btn btn-secondary btn-small" disabled={processing} onClick={() => markPrinted(true)}>Marcar como impressos</button>{queueView !== 'pending' && <button className="btn btn-secondary btn-small" disabled={processing} onClick={() => markPrinted(false)}>Voltar para a fila</button>}</div></details>}
          </div>
          <ul className="label-list">{visible.map((label) => {
                const status = labelStatus(label);
                return <li key={label.id} className={`label-item ${activeId === label.id ? 'active' : ''} ${selected.has(label.id) ? 'selected' : ''}`}>
            <label className="label-checkbox"><input type="checkbox" disabled={processing} aria-label={`Selecionar ${label.originalName}`} checked={selected.has(label.id)} onChange={(event) => setSelected((previous) => { const value = new Set(previous); if (event.target.checked)
                    value.add(label.id);
                else
                    value.delete(label.id); return value; })}/></label>
            <button className="label-open" onClick={() => setActiveId(label.id)} aria-pressed={activeId === label.id} aria-label={`${label.originalName} — ${status.text}${label.printStatus === 'printed' ? ' — já impresso' : ''}`} title={`${label.originalName} — ${status.text}${label.printStatus === 'printed' ? ' · Já impresso' : ''}`}><span className={`file-status-dot ${status.tone}`} aria-hidden="true"/><span className="label-name">{label.originalName}</span></button><span className="label-chevron" aria-hidden="true">›</span>
          </li>;
            })}{!visible.length && <li className="empty-list"><strong>{queueView === 'pending' && !search ? 'Nada aguardando impressão' : 'Nenhum arquivo encontrado'}</strong><p>{queueView === 'pending' ? 'Use Mostrar para consultar os já impressos.' : 'Tente outro nome ou altere Mostrar.'}</p></li>}</ul>
          <div className="library-footer document-actions">
            {documentKind === 'zpl' && <button className="btn btn-secondary" disabled={processing || !settings || !labelsToConvert.length} onClick={() => void execute(() => convert(labelsToConvert.map((label) => label.id)))} title="Converte as etiquetas que ainda não estão prontas.">Converter</button>}
            <button className="btn btn-primary" disabled={processing || !selected.size} onClick={choosePrinter}>Imprimir ({selected.size})</button>
            <p>{documentKind === 'zpl' ? 'Ao imprimir, preparamos automaticamente o que faltar.' : 'Estes documentos não precisam de conversão.'}</p>
          </div>
        </aside>
        <section aria-label="Visualização da etiqueta" className="preview-panel"><div className="preview-heading"><div><span className="eyebrow">VISUALIZAÇÃO</span><h2>{active?.originalName ?? 'Confira sua etiqueta'}</h2></div>{active && <div className="label-navigation"><button className="btn btn-secondary btn-small" disabled={activeIndex <= 0} onClick={() => setActiveId(visible[activeIndex - 1].id)}>← Anterior</button><button className="btn btn-secondary btn-small" disabled={activeIndex < 0 || activeIndex >= visible.length - 1} onClick={() => setActiveId(visible[activeIndex + 1].id)}>Próxima →</button></div>}</div>
          {active?.conversionStatus === 'ready' ? <PdfViewer label={active}/> : <div className="preview-placeholder"><div className="paper-outline" aria-hidden="true"><span /><span /><span /><b /></div><h3>{!active ? 'Escolha uma etiqueta na lista' : active.conversionStatus === 'converting' ? 'Sua etiqueta está sendo preparada' : active.conversionStatus === 'error' ? 'Esta etiqueta precisa de atenção' : 'Vamos preparar sua etiqueta?'}</h3><p>{!active ? 'Clique no nome para conferir a visualização aqui.' : active.conversionStatus === 'converting' ? 'Acompanhe pelo botão Andamento.' : 'Use Converter para visualizar ou Imprimir selecionados para preparar e imprimir em seguida.'}</p>{active?.conversionError && <details className="problem-details"><summary>Ver detalhes do problema</summary><p>{active.conversionError}</p></details>}</div>}
          {active && <footer className="preview-footer"><span>{active.pdfWidthMm && active.pdfHeightMm ? `Tamanho: ${active.pdfWidthMm} × ${active.pdfHeightMm} mm` : `Adicionada em ${new Date(active.importedAt).toLocaleDateString('pt-BR')}`}</span></footer>}
        </section>
      </div>}
    </div>
    <footer className="app-footer"><span>{openedFile ? `${library.labels.filter((label) => label.printStatus === 'pending').length} etiquetas na fila deste arquivo` : `${workspace.files.length} arquivos na pasta`}</span><span>{processing ? 'Processando · acompanhe em Andamento' : 'Pronto'}</span></footer>
    {settings && <SettingsDialog open={settingsOpen} settings={settings} storagePath={library.storagePath} onClose={() => setSettingsOpen(false)} onSave={async (value) => { setSettings(await window.desktop.savePdfSettings(value)); }} onChooseFolder={async () => { await window.desktop.chooseStorage(); await refresh(); }}/>}
    <PrintDialog open={printOpen} ids={printIds} onClose={() => setPrintOpen(false)} onPrint={print}/>
    <HistoryDialog open={historyOpen} imports={library.imports} prints={printHistory} onClose={() => setHistoryOpen(false)}/>
    <ProgressDialog open={progressOpen} progress={progress} conversion={conversion} printing={printing} onClose={() => setProgressOpen(false)} onCancelConversion={() => void window.desktop.cancelConversion().catch((cause) => setError(String(cause)))} onResumeConversion={() => void execute(() => convert())} onCancelPrint={() => void window.desktop.cancelPrinting().catch((cause) => setError(String(cause)))}/>
  </main>;
}
