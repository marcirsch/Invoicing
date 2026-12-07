import { shell } from 'electron';
import { z } from 'zod';
import { issueInvoiceInputSchema } from '../../shared/validation/issuedInvoiceValidation';
import type { InvoiceArchiveStore } from '../services/invoiceArchiveStore';
import type { InvoiceIssuanceService } from '../services/invoiceIssuanceService';
import type { InvoicePrintService } from '../services/invoicePrintService';
import type { HandlerRegistrar } from './registerHandlers';

export function registerInvoiceHandlers(
  register: HandlerRegistrar,
  archive: InvoiceArchiveStore,
  issuance: InvoiceIssuanceService,
  printService?: Pick<InvoicePrintService, 'printInvoices'>,
): void {
  register('invoice:issue', async (_event, payload) => {
    const input = issueInvoiceInputSchema.parse(payload);
    return issuance.issue(
      input.draft,
      input.numberOverride,
      input.replacesInvoiceId ?? null,
      input.transactionId,
      input.confirmRevision,
    );
  });
  register('archive:list', async () => archive.list());
  register('archive:clear', async () => {
    await archive.clearIndex();
    return true;
  });
  register('archive:delete', async (_event, id, deletePdf) => {
    const invoiceId = z.string().uuid().parse(id);
    const shouldDeletePdf = z.boolean().parse(deletePdf);
    await archive.deleteInvoice(invoiceId, shouldDeletePdf);
    return true;
  });
  register('archive:read', async (_event, id) =>
    archive.read(z.string().uuid().parse(id)),
  );
  register('archive:open-pdf', async (_event, id) => {
    const record = await archive.read(z.string().uuid().parse(id));
    const result = await shell.openPath(record.pdfPath);
    if (result)
      throw new Error(
        'The archived PDF could not be opened. Check that the archive folder is available.',
      );
    return true;
  });
  register('archive:reveal-pdf', async (_event, id) => {
    const record = await archive.read(z.string().uuid().parse(id));
    await shell.showItemInFolder(record.pdfPath);
    return true;
  });
  register('archive:recreate-pdf', async (_event, id) =>
    issuance.recreateArchivedPdf(z.string().uuid().parse(id)),
  );
  if (printService)
    register('archive:print', async (_event, payload) => {
      const ids = z.array(z.string().uuid()).min(1).parse(payload);
      if (new Set(ids).size !== ids.length)
        throw new Error('Invoice selections must be unique.');
      const records = await Promise.all(ids.map((id) => archive.read(id)));
      return printService.printInvoices(records);
    });
}
