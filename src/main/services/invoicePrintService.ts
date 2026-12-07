import { BrowserWindow } from 'electron';
import type { IssuedInvoice } from '../../shared/domain/issuedInvoice';
import { sortInvoicesForPrint } from '../../shared/invoice/invoicePrintOrder';

export type InvoicePrintResult = 'printed' | 'cancelled';

/** Renders archived snapshots in a restricted window and opens one native print dialog. */
export class InvoicePrintService {
  constructor(private readonly rendererUrl: string) {}

  async printInvoices(
    invoices: readonly IssuedInvoice[],
  ): Promise<InvoicePrintResult> {
    if (invoices.length === 0)
      throw new Error('Choose at least one invoice to print.');
    const sortedInvoices = sortInvoicesForPrint(invoices);
    const url = new URL(this.rendererUrl);
    url.searchParams.set('printInvoices', '1');
    const printWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });

    try {
      printWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      printWindow.webContents.on('will-navigate', (event, destination) => {
        if (new URL(destination).origin !== url.origin) event.preventDefault();
      });
      await printWindow.loadURL(url.toString());
      await printWindow.webContents.executeJavaScript(
        `(async () => { const deadline = Date.now() + 15000; while (typeof window.__setPrintInvoices !== 'function' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25)); if (typeof window.__setPrintInvoices !== 'function') throw new Error('Invoice print route did not initialize.'); return true; })()`,
      );
      await printWindow.webContents.executeJavaScript(
        `window.__setPrintInvoices(${JSON.stringify(JSON.stringify(sortedInvoices))})`,
      );
      await printWindow.webContents.executeJavaScript(
        `(async () => { const expected = ${sortedInvoices.length}; const deadline = Date.now() + 15000; while (document.querySelectorAll('.invoice-paper').length < expected && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25)); if (document.querySelectorAll('.invoice-paper').length < expected) throw new Error('Invoice print view did not render.'); await document.fonts.ready; await Promise.all(Array.from(document.images, image => image.decode().catch(() => undefined))); return true; })()`,
      );
      return await new Promise<InvoicePrintResult>((resolve, reject) => {
        printWindow.webContents.print(
          { silent: false, printBackground: true },
          (success, failureReason) => {
            if (success) resolve('printed');
            else if (/print job canceled/i.test(failureReason))
              resolve('cancelled');
            else
              reject(
                new Error('The selected printer could not print the invoices.'),
              );
          },
        );
      });
    } finally {
      if (!printWindow.isDestroyed()) printWindow.destroy();
    }
  }
}
