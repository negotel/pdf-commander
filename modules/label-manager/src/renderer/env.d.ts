import type { DesktopApi, PrintWorkerApi } from '../shared/types';

declare global {
  interface Window {
    desktop: DesktopApi;
    desktopPrint: PrintWorkerApi;
  }
}
