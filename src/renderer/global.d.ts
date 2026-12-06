import type { IpcApi } from '../shared/ipc/contracts';
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
declare global {
  interface Window {
    invoicing: IpcApi;
    __setPrintInvoice?: (serialized: string) => void;
  }
}
export {};
