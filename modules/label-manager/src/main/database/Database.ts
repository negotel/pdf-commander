import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path: string): DatabaseSync {
    const db = new DatabaseSync(path);
    db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS labels (
      id INTEGER PRIMARY KEY,
      originalName TEXT NOT NULL,
      storedName TEXT NOT NULL,
      path TEXT NOT NULL UNIQUE,
      hash TEXT NOT NULL UNIQUE,
      importedAt TEXT NOT NULL,
      conversionStatus TEXT NOT NULL DEFAULT 'pending',
      fileStatus TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE IF NOT EXISTS imports (
      id INTEGER PRIMARY KEY,
      archive TEXT NOT NULL,
      startedAt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'extracting',
      saved INTEGER NOT NULL DEFAULT 0,
      duplicates INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS import_labels (
      importId INTEGER NOT NULL REFERENCES imports(id),
      labelId INTEGER NOT NULL REFERENCES labels(id),
      PRIMARY KEY (importId, labelId)
    );
    CREATE TABLE IF NOT EXISTS labelary_requests (requestedAt INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS labelary_requests_time ON labelary_requests(requestedAt);
    CREATE TABLE IF NOT EXISTS print_jobs (
      id INTEGER PRIMARY KEY,
      printerName TEXT NOT NULL,
      copies INTEGER NOT NULL,
      labelCount INTEGER NOT NULL,
      sentCount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'printing',
      startedAt TEXT NOT NULL,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS print_items (
      jobId INTEGER NOT NULL REFERENCES print_jobs(id),
      labelId INTEGER NOT NULL REFERENCES labels(id),
      state TEXT NOT NULL DEFAULT 'queued',
      error TEXT,
      PRIMARY KEY(jobId,labelId)
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      id INTEGER PRIMARY KEY,
      path TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS workspace_files (
      id INTEGER PRIMARY KEY,
      workspaceId INTEGER NOT NULL REFERENCES workspaces(id),
      name TEXT NOT NULL,
      hash TEXT,
      importId INTEGER REFERENCES imports(id),
      lastOpenedAt TEXT,
      UNIQUE(workspaceId,name)
    );
  `);
    const setDb = db
        .prepare('PRAGMA table_info(labels)')
        .all()
        .map((row) => String(row.name));
    const columns = new Set(setDb);
    const additions: Record<string, string> = {
        conversionError: 'TEXT',
        pdfPath: 'TEXT',
        pdfKey: 'TEXT',
        pdfHash: 'TEXT',
        pdfWidthMm: 'REAL',
        pdfHeightMm: 'REAL',
        pdfDpmm: 'INTEGER',
        printedAt: 'TEXT',
        sourceType: "TEXT NOT NULL DEFAULT 'zpl'",
    };
    for (const [name, type] of Object.entries(additions)) {
        if (!columns.has(name)) db.exec(`ALTER TABLE labels ADD COLUMN ${name} ${type}`);
    }
    const importColumns = new Set(
        db
            .prepare('PRAGMA table_info(imports)')
            .all()
            .map((row) => String(row.name))
    );
    if (!importColumns.has('processingVersion')) db.exec('ALTER TABLE imports ADD COLUMN processingVersion INTEGER NOT NULL DEFAULT 1');
    if (!columns.has('printedAt')) {
        db.exec(`UPDATE labels SET printedAt=(
      SELECT max(j.startedAt) FROM print_items i JOIN print_jobs j ON j.id=i.jobId
      WHERE i.labelId=labels.id AND i.state='sent'
    )`);
    }
    db.prepare(
        "UPDATE labels SET conversionStatus='pending',conversionError='Conversão interrompida; tente novamente.' WHERE conversionStatus='converting'"
    ).run();
    db.exec(`
    UPDATE print_items SET state='uncertain',error='Aplicativo interrompido durante o envio. Confira a fila do Windows antes de repetir.' WHERE state='sending';
    UPDATE print_items SET state='cancelled' WHERE state IN ('queued','preparing');
    UPDATE print_jobs SET status='interrupted',error='Envio interrompido. Confira a fila da impressora antes de repetir.' WHERE status='printing';
  `);
    return db;
}
