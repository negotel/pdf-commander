export interface AppInfo {
  name: string;
  version: string;
}

export interface DesktopApi {
  getAppInfo(): Promise<AppInfo>;
  getLibrary(importId?: number): Promise<Library>;
  getWorkspace(): Promise<WorkspaceState>;
  chooseWorkspace(): Promise<WorkspaceState | null>;
  openWorkspaceFile(id: number): Promise<WorkspaceOpenResult>;
  chooseStorage(): Promise<string | null>;
  importZip(): Promise<ImportResult | null>;
  onImportProgress(callback: (progress: ImportProgress) => void): () => void;
  getPdfSettings(): Promise<PdfSettings>;
  savePdfSettings(settings: PdfSettings): Promise<PdfSettings>;
  convertLabels(request: ConversionRequest): Promise<ConversionProgress>;
  cancelConversion(): Promise<void>;
  getConversionProgress(): Promise<ConversionProgress | null>;
  readPdf(labelId: number): Promise<Uint8Array | null>;
  onConversionProgress(callback: (progress: ConversionProgress) => void): () => void;
  getPrinters(): Promise<InstalledPrinter[]>;
  printLabels(request: PrintRequest): Promise<PrintProgress>;
  cancelPrinting(): Promise<void>;
  getPrintProgress(): Promise<PrintProgress | null>;
  getPrintHistory(): Promise<PrintHistory[]>;
  onPrintProgress(callback: (progress: PrintProgress) => void): () => void;
  setPrintedState(ids: number[], printed: boolean): Promise<Library>;
}

export interface WorkspaceFile {
  id: number;
  name: string;
  folder: string;
  size: number;
  modifiedAt: string;
  lastOpenedAt: string | null;
  importId: number | null;
}
export interface WorkspaceState {
  folder: string | null;
  files: WorkspaceFile[];
  recent: WorkspaceFile[];
  error: string | null;
}
export interface WorkspaceOpenResult {
  file: WorkspaceFile;
  importId: number;
  reused: boolean;
  error: string | null;
}

export interface InstalledPrinter { name: string; displayName: string }
export interface PrintRequest { ids: number[]; printerName: string; copies: number }
export interface PrintProgress {
  phase: 'preparing' | 'printing' | 'completed' | 'failed' | 'cancelled';
  total: number;
  sent: number;
  file: string;
  printerName: string;
  copies: number;
  message: string;
  sentLabelId?: number;
}
export interface PrintHistory {
  id: number;
  printerName: string;
  copies: number;
  labelCount: number;
  sentCount: number;
  status: string;
  startedAt: string;
  error: string | null;
}
export interface PrintDocument { bytes: Uint8Array; dpmm: number; paperWidthMm: number; paperHeightMm: number }
export type PrintDocumentResult = { ok: true; widthMm: number; heightMm: number; pages: number } | { ok: false; error: string };
export interface PrintWorkerApi {
  getDocument(): Promise<PrintDocument>;
  ready(result: PrintDocumentResult): Promise<void>;
}

export interface Label {
  sourceType: 'zpl' | 'pdf';
  canConvert: number;
  id: number;
  originalName: string;
  storedName: string;
  path: string;
  hash: string;
  importedAt: string;
  conversionStatus: 'pending' | 'converting' | 'ready' | 'error';
  conversionError: string | null;
  pdfPath: string | null;
  pdfKey: string | null;
  pdfHash: string | null;
  pdfWidthMm: number | null;
  pdfHeightMm: number | null;
  pdfDpmm: number | null;
  fileStatus: 'available' | 'pending' | 'missing' | 'error';
  printedAt: string | null;
  printStatus: 'pending' | 'printed';
}

export interface ImportProgress {
  importId?: number;
  phase: 'extracting' | 'completed' | 'failed';
  archive: string;
  file: string;
  storedName: string;
  entries: number;
  found: number;
  processed: number;
  saved: number;
  duplicates: number;
  skipped: number;
  bytes: number;
  archiveEntries?: number;
  archiveProcessed?: number;
  archivePercent?: number;
  error?: string;
}

export interface PdfSettings {
  widthMm: number;
  heightMm: number;
  dpmm: 6 | 8 | 12 | 24;
  autoConvert: boolean;
}

export interface ConversionRequest {
  ids?: number[];
  importId?: number;
  force?: boolean;
}

export interface ConversionProgress {
  phase: 'converting' | 'waiting' | 'completed' | 'paused' | 'cancelled';
  total: number;
  processed: number;
  converted: number;
  cached: number;
  failed: number;
  percent: number;
  file: string;
  labelId: number | null;
  message: string;
  retryAt: number | null;
  requestsLast24h: number;
}

export interface ImportResult extends ImportProgress { id: number }
export interface ImportHistory {
  id: number;
  archive: string;
  startedAt: string;
  status: string;
  saved: number;
  duplicates: number;
  error: string | null;
}
export interface Library {
  storagePath: string | null;
  labels: Label[];
  imports: ImportHistory[];
  memberships: { importId: number; labelId: number }[];
}

export interface ImportLimits {
  maxDepth: number;
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
  maxArchiveBytes: number;
  maxCompressionRatio: number;
}
