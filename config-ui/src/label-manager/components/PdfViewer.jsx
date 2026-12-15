import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
const workerUrl = `${process.env.PUBLIC_URL}/pdfjs/pdf.worker.min.mjs`;
GlobalWorkerOptions.workerSrc = workerUrl;
export function PdfViewer({ label }) {
    const canvas = useRef(null);
    const [document, setDocument] = useState(null);
    const [page, setPage] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        let disposed = false;
        let task;
        setDocument(null);
        setError('');
        setLoading(true);
        setPage(1);
        setZoom(1);
        void (async () => {
            const bytes = await window.desktop.readPdf(label.id);
            if (disposed)
                return;
            if (!bytes)
                throw new Error('PDF ainda não disponível. Converta a etiqueta.');
            const assets = new URL('./pdfjs/', window.location.href).href;
            task = getDocument({
                data: new Uint8Array(bytes), useSystemFonts: false,
                cMapUrl: `${assets}cmaps/`, cMapPacked: true,
                standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`
            });
            const pdf = await task.promise;
            if (!disposed) {
                setDocument(pdf);
                setLoading(false);
            }
        })().catch((cause) => {
            if (!disposed) {
                setError(cause instanceof Error ? cause.message : String(cause));
                setLoading(false);
            }
        });
        return () => { disposed = true; if (task)
            void task.destroy().catch(() => { }); };
    }, [label.id, label.pdfPath]);
    useEffect(() => {
        if (!document || !canvas.current)
            return;
        let disposed = false;
        let renderTask;
        void document.getPage(page).then((pdfPage) => {
            if (disposed || !canvas.current)
                return;
            const viewport = pdfPage.getViewport({ scale: zoom });
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const target = canvas.current;
            target.width = Math.ceil(viewport.width * ratio);
            target.height = Math.ceil(viewport.height * ratio);
            target.style.width = `${viewport.width}px`;
            target.style.height = `${viewport.height}px`;
            renderTask = pdfPage.render({ canvas: target, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
            return renderTask.promise;
        }).catch((cause) => {
            if (!disposed)
                setError(cause instanceof Error ? cause.message : String(cause));
        });
        return () => { disposed = true; renderTask?.cancel(); };
    }, [document, page, zoom]);
    const button = 'btn btn-secondary btn-small';
    return <div className="pdf-viewer">
    <div className="pdf-toolbar">
      <button className={button} disabled={!document || page <= 1} onClick={() => setPage(page - 1)} aria-label="Página anterior">←</button>
      <span>Página {document ? page : 0} de {document?.numPages ?? 0}</span>
      <button className={button} disabled={!document || page >= document.numPages} onClick={() => setPage(page + 1)} aria-label="Próxima página">→</button>
      <button className={button} disabled={zoom <= 0.25} onClick={() => setZoom(Math.max(0.25, zoom - 0.25))} aria-label="Reduzir zoom">−</button>
      <span className="zoom-value">{Math.round(zoom * 100)}%</span>
      <button className={button} disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, zoom + 0.25))} aria-label="Ampliar zoom">+</button>
    </div>
    {loading && <p role="status" className="viewer-message">Abrindo sua etiqueta…</p>}
    {error && <div role="alert" className="viewer-message"><p>Não foi possível abrir a visualização. Consulte o motivo abaixo.</p><details><summary>Ver o motivo</summary><p>{error}</p></details></div>}
    <div className="pdf-stage"><canvas ref={canvas} aria-label={`Visualização de ${label.originalName}`} hidden={!document || !!error}/></div>
  </div>;
}
