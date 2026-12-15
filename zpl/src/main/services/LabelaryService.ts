import type { DatabaseSync } from 'node:sqlite';
import type { PdfSettings } from '../../shared/types';

const WINDOW_MS = 24 * 60 * 60 * 1000;
const REQUEST_LIMIT = 4500; // Leave headroom below the provider's 5,000/day free quota.
const MAX_PDF_BYTES = 32 * 1024 * 1024;

export class QueuePausedError extends Error {
  constructor(message: string, readonly retryAt: number) { super(message); }
}

export class LabelaryService {
  private nextRequestAt = 0;
  constructor(private readonly db: DatabaseSync) {
    const previous = Number(this.db.prepare('SELECT max(requestedAt) AS last FROM labelary_requests').get()?.last ?? 0);
    this.nextRequestAt = previous + 1100;
  }

  get requestCount(): number {
    return Number(this.db.prepare('SELECT count(*) AS count FROM labelary_requests WHERE requestedAt>?').get(Date.now() - WINDOW_MS)?.count ?? 0);
  }

  private blockedUntil(): number {
    const setting = this.db.prepare("SELECT value FROM settings WHERE key='labelaryBlockedUntil'").get();
    return Number(setting?.value ?? 0);
  }

  private blockUntil(timestamp: number): void {
    this.db.prepare("INSERT INTO settings(key,value) VALUES ('labelaryBlockedUntil',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .run(String(Math.max(timestamp, this.blockedUntil())));
  }

  private async waitUntil(timestamp: number, message: string, signal: AbortSignal,
    onWait: (until: number, message: string) => void): Promise<void> {
    if (timestamp <= Date.now()) return;
    onWait(timestamp, message);
    while (Date.now() < timestamp) {
      signal.throwIfAborted();
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => signal.removeEventListener('abort', abort);
        const timer = setTimeout(() => { cleanup(); resolve(); }, Math.min(timestamp - Date.now(), 1000));
        const abort = () => { clearTimeout(timer); cleanup(); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) abort();
      });
    }
  }

  async render(content: Buffer, settings: PdfSettings, signal: AbortSignal,
    onWait: (until: number, message: string) => void): Promise<Buffer> {
    if (content.length > 1_000_000) throw new Error('O TXT excede o limite de 1 MB do Labelary.');
    const formats = content.toString('latin1').match(/\^XA/g)?.length ?? 0;
    const copies = [...content.toString('latin1').matchAll(/\^PQ(\d+)/g)].reduce((sum, match) => sum + Math.max(0, Number(match[1]) - 1), 0);
    if (!formats || formats + copies > 50) throw new Error('O TXT excede o limite de 50 etiquetas por requisição (incluindo ^PQ).');

    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      if (this.requestCount >= REQUEST_LIMIT) {
        const oldest = Number(this.db.prepare('SELECT min(requestedAt) AS oldest FROM labelary_requests WHERE requestedAt>?').get(Date.now() - WINDOW_MS)?.oldest);
        const retryAt = oldest + WINDOW_MS + 1000;
        this.blockUntil(retryAt);
        throw new QueuePausedError('Limite preventivo de 4.500 tentativas nas últimas 24h atingido.', retryAt);
      }
      const blockedUntil = this.blockedUntil();
      if (blockedUntil - Date.now() > 60_000) throw new QueuePausedError('Labelary temporariamente bloqueado. Retome após o horário indicado.', blockedUntil);
      await this.waitUntil(Math.max(blockedUntil, this.nextRequestAt), 'Aguardando intervalo de segurança do Labelary…', signal, onWait);
      signal.throwIfAborted();
      onWait(0, 'Convertendo no Labelary…');
      this.db.prepare('INSERT INTO labelary_requests(requestedAt) VALUES (?)').run(Date.now());
      this.nextRequestAt = Date.now() + 1100;
      const timeout = AbortSignal.timeout(45_000);
      const requestSignal = AbortSignal.any([signal, timeout]);
      let response: Response;
      try {
        response = await fetch(`https://api.labelary.com/v1/printers/${settings.dpmm}dpmm/labels/${Number((settings.widthMm / 25.4).toFixed(6))}x${Number((settings.heightMm / 25.4).toFixed(6))}/`, {
          method: 'POST',
          redirect: 'error',
          headers: { Accept: 'application/pdf', 'Content-Type': 'application/x-www-form-urlencoded', 'X-Linter': 'On' },
          body: new Uint8Array(content),
          signal: requestSignal
        });
      } catch (error) {
        signal.throwIfAborted();
        const retryAt = Date.now() + 30_000;
        this.blockUntil(retryAt);
        throw new QueuePausedError(timeout.aborted ? 'Tempo limite do Labelary excedido. Retome para tentar novamente.' : `Falha de conexão com o Labelary. Retome para tentar novamente. ${error instanceof Error ? error.message : ''}`, retryAt);
      }
      if (response.status === 429 || response.status >= 500) {
        const text = (await this.readBody(response, 16_384)).toString('utf8').slice(0, 500);
        const header = response.headers.get('retry-after');
        const seconds = header !== null && /^\d+(?:\.\d+)?$/.test(header) ? Number(header) : NaN;
        const parsed = header ? Date.parse(header) : NaN;
        const supplied = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Number.isFinite(parsed) ? parsed : 0;
        const daily = /daily|per day|day quota/i.test(text);
        const retryAt = Math.max(Date.now() + 5_000 * 2 ** attempt, supplied, daily && !supplied ? Date.now() + WINDOW_MS : 0);
        this.blockUntil(retryAt);
        if (daily || retryAt - Date.now() > 60_000 || attempt === 2) {
          throw new QueuePausedError(`Fila pausada pelo Labelary (HTTP ${response.status}). ${text}`, retryAt);
        }
        await this.waitUntil(retryAt, `Labelary retornou HTTP ${response.status}. Aguardando para tentar novamente…`, signal, onWait);
        continue;
      }
      if (!response.ok) {
        const text = (await this.readBody(response, 16_384)).toString('utf8').slice(0, 1000);
        throw new Error(`Labelary HTTP ${response.status}: ${text}`);
      }
      const warnings = response.headers.get('x-warnings');
      if (warnings?.trim()) {
        // Linter records have five fields. An empty field draws nothing and can
        // safely remain in the original ZPL; all other warnings still block.
        const fields = warnings.split('|');
        const count = fields.length / 5;
        const onlyHarmlessWarnings = Number.isInteger(count) && count > 0 && count < 20 &&
          Array.from({ length: count }, (_, index) => fields.slice(index * 5, index * 5 + 5)).every((record) =>
            /^\d+$/.test(record[0]) && /^\d+$/.test(record[1]) && record[3] === '' && (
              (record[2] === '' && record[4].trim() === 'Field without content') ||
              (record[2] === '^FS' && record[4].trim() === 'This ZPL command is not necessary')
            ));
        // Twenty is the provider's warning cap: additional warnings may be hidden.
        if (!onlyHarmlessWarnings) {
          await response.body?.cancel();
          throw new Error(`Labelary indicou incompatibilidade; PDF não utilizado: ${warnings.slice(0, 2000)}`);
        }
      }
      if (!response.headers.get('content-type')?.toLowerCase().includes('application/pdf')) {
        await response.body?.cancel();
        throw new Error('O Labelary não retornou um PDF.');
      }
      const pdf = await this.readBody(response, MAX_PDF_BYTES);
      if (pdf.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('Resposta PDF inválida.');
      return pdf;
    }
    throw new Error('Não foi possível concluir a conversão.');
  }

  private async readBody(response: Response, limit: number): Promise<Buffer> {
    if (!response.body) throw new Error('Resposta vazia do Labelary.');
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new Error('Resposta do Labelary excede o tamanho permitido.');
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks, size);
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
}
