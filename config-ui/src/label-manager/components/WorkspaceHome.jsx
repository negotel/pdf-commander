import { useEffect, useState } from 'react';
function FolderIcon() {
    return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3V7Z" strokeLinejoin="round"/></svg>;
}
export function WorkspaceHome({ workspace, busy, onChoose, onOpen, onUpdate }) {
    const [search, setSearch] = useState('');
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (busy)
            return;
        let disposed = false;
        let running = false;
        const refresh = async () => {
            if (running)
                return;
            running = true;
            try {
                const state = await window.desktop.getWorkspace();
                if (!disposed)
                    onUpdate(state);
            }
            catch { /* Manual refresh exposes errors without interrupting the explorer. */ }
            finally {
                running = false;
            }
        };
        const timer = setInterval(() => void refresh(), 5000);
        const focus = () => { void refresh(); };
        window.addEventListener('focus', focus);
        return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus', focus); };
    }, [busy, workspace.folder, onUpdate]);
    const files = workspace.files.filter((file) => file.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    const folderName = workspace.folder?.split(/[\\/]/).filter(Boolean).at(-1);
    async function refresh() {
        setRefreshing(true);
        setError('');
        try {
            onUpdate(await window.desktop.getWorkspace());
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
        finally {
            setRefreshing(false);
        }
    }
    return <div className="workspace-home">
    <section className="explorer-intro"><span className="eyebrow">SUA ÁREA DE TRABALHO</span><h2>Abra a pasta das suas etiquetas</h2><p>Coloque seus arquivos ZIP nessa pasta. Depois, escolha um arquivo para visualizar e imprimir as etiquetas.</p></section>
    <div className="explorer-layout"><aside className="folder-sidebar"><div className="folder-illustration"><FolderIcon /></div><h3>{folderName ?? 'Escolha sua pasta'}</h3><p>{workspace.folder ?? 'A pasta será lembrada na próxima vez que você abrir o aplicativo.'}</p><button className="btn btn-primary" disabled={busy} onClick={onChoose}>{workspace.folder ? 'Trocar pasta' : 'Abrir uma pasta'}</button><small>Os arquivos ZIP originais permanecem nesta pasta.</small></aside>
      <div className="explorer-content">
        {workspace.recent.length > 0 && <section className="recent-section" aria-labelledby="recent-heading"><div className="explorer-section-heading"><h3 id="recent-heading">Abertos recentemente</h3><span>Continue de onde parou</span></div><div className="recent-files">{workspace.recent.map((file) => <button key={file.id} className="recent-file" disabled={busy} onClick={() => onOpen(file)}><span className="zip-file-icon" aria-hidden="true">ZIP</span><span><strong>{file.name}</strong><small>{file.folder}</small><time>{file.lastOpenedAt ? new Date(file.lastOpenedAt).toLocaleString('pt-BR') : ''}</time></span><b aria-hidden="true">↗</b></button>)}</div></section>}
        <section className="folder-files" aria-labelledby="folder-files-heading"><div className="explorer-section-heading"><div><h3 id="folder-files-heading">Arquivos da pasta</h3><p>{workspace.folder ? `${workspace.files.length} arquivos ZIP encontrados` : 'Nenhuma pasta selecionada'}</p></div>{workspace.folder && <button className="btn btn-secondary btn-small" disabled={busy || refreshing} onClick={() => void refresh()}>{refreshing ? 'Atualizando…' : 'Atualizar lista'}</button>}</div>
          {(workspace.error || error) && <div role="alert" className="explorer-error"><strong>Não foi possível atualizar a pasta.</strong><p>Confira se ela ainda está disponível ou escolha outra pasta.</p><details><summary>Ver motivo</summary><p>{workspace.error ?? error}</p></details></div>}
          {workspace.folder && <label className="search-field explorer-search"><span className="sr-only">Pesquisar arquivo ZIP</span><input placeholder="Pesquisar arquivo pelo nome" value={search} onChange={(event) => setSearch(event.target.value)}/></label>}
          {files.length ? <ul className="workspace-file-list">{files.map((file) => <li key={file.id}><button disabled={busy} onClick={() => onOpen(file)}><span className="zip-file-icon" aria-hidden="true">ZIP</span><span className="workspace-file-info"><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} MB · Atualizado em {new Date(file.modifiedAt).toLocaleDateString('pt-BR')}</small></span><span className="workspace-file-open">Abrir etiquetas <b aria-hidden="true">→</b></span></button></li>)}</ul> : <div className="explorer-empty"><FolderIcon /><strong>{!workspace.folder ? 'Tudo começa com uma pasta' : search ? 'Nenhum arquivo com esse nome' : 'Coloque seus ZIPs aqui'}</strong><p>{!workspace.folder ? 'Escolha onde você guarda os arquivos das suas etiquetas.' : search ? 'Tente pesquisar outro nome.' : 'Os arquivos ZIP colocados diretamente nesta pasta aparecem nesta lista automaticamente.'}</p>{!workspace.folder && <button className="btn btn-secondary" disabled={busy} onClick={onChoose}>Escolher pasta</button>}</div>}
        </section>
      </div>
    </div>
  </div>;
}
