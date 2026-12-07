import { ipcMain } from 'electron';
import { z } from 'zod';
import type { CsvDelimiter } from '../../shared/csv/dialect';
import { validateIpcSender } from '../security/validateIpcSender';
import { CustomerCsvService } from '../services/customerCsvService';
import { SettingsStore } from '../services/settingsStore';
import { registerCustomerHandlers } from './customerHandlers';
import { registerSettingsHandlers } from './settingsHandlers';
import { DraftStore } from '../services/draftStore';
import { invoiceDraftSchema } from '../../shared/validation/invoiceValidation';
import { InvoiceArchiveStore } from '../services/invoiceArchiveStore';
import {
  InvoiceIssueError,
  InvoiceIssuanceService,
} from '../services/invoiceIssuanceService';
import { registerInvoiceHandlers } from './invoiceHandlers';
import type { InvoicePrintService } from '../services/invoicePrintService';
import { registerAppHandlers } from './appHandlers';

function safeFailure(error: unknown, fallback: string, channel: string) {
  const errorCode = (error as NodeJS.ErrnoException | null)?.code;
  if (
    error instanceof Error &&
    error.message.startsWith('The selected archive folder cannot be written')
  )
    return {
      ok: false,
      error: { code: 'archive_folder_unwritable', message: error.message },
    };
  if (
    errorCode &&
    (channel === 'invoice:issue' || channel.startsWith('archive:')) &&
    [
      'EACCES',
      'EPERM',
      'EROFS',
      'ENOSPC',
      'EDQUOT',
      'ENOENT',
      'ENOTDIR',
      'EBUSY',
    ].includes(errorCode) &&
    error instanceof Error
  )
    return {
      ok: false,
      error: {
        code: 'archive_write_failed',
        message:
          errorCode === 'ENOSPC' || errorCode === 'EDQUOT'
            ? 'Could not save the invoice because the archive folder has no available storage.'
            : 'Could not save the invoice in the selected archive folder. Check that the folder still exists and that you can edit it.',
      },
    };
  if (error instanceof InvoiceIssueError)
    return {
      ok: false,
      error: { code: error.code, message: error.message, issues: error.issues },
    };
  if (error instanceof z.ZodError)
    return {
      ok: false,
      error: {
        code: 'invalid_input',
        message: 'Some fields are invalid. Check the form and try again.',
      },
    };
  if (error instanceof Error && /^CSV file is empty\./.test(error.message))
    return {
      ok: false,
      error: { code: 'csv_empty', message: error.message },
    };
  if (error instanceof Error && /delimiter is ambiguous/.test(error.message))
    return {
      ok: false,
      error: {
        code: 'dialect_ambiguous',
        message:
          'The CSV delimiter is unclear. Choose the character used to separate columns.',
      },
    };
  if (error instanceof Error && /saved invoice draft/.test(error.message))
    return {
      ok: false,
      error: { code: 'draft_recovery', message: error.message },
    };
  if (error instanceof Error && /changed outside the app/.test(error.message))
    return { ok: false, error: { code: 'conflict', message: error.message } };
  if (
    error instanceof Error &&
    /^(The selected logo|Choose a valid PNG)/.test(error.message)
  )
    return {
      ok: false,
      error: { code: 'invalid_logo', message: error.message },
    };
  if (
    error instanceof Error &&
    /^(Select a customer|Choose a customer|The customer CSV|The selected CSV|A CSV file already exists|CSV is missing|required columns|CSV contains duplicate|CSV customer records|This file is not valid|CSV content|CSV rows)/.test(
      error.message,
    )
  )
    return { ok: false, error: { code: 'data_error', message: error.message } };
  return { ok: false, error: { code: 'operation_failed', message: fallback } };
}

export function registerHandlers(
  store: SettingsStore,
  customers: CustomerCsvService,
  drafts: DraftStore,
  archive?: InvoiceArchiveStore,
  issuance?: InvoiceIssuanceService,
  printService?: Pick<InvoicePrintService, 'printInvoices'>,
): void {
  const register = (
    channel: string,
    operation: (
      event: Electron.IpcMainInvokeEvent,
      ...args: unknown[]
    ) => Promise<unknown>,
  ) => {
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        validateIpcSender(event);
        return { ok: true, value: await operation(event, ...args) };
      } catch (error) {
        const fallback = channel.startsWith('customers:')
          ? 'Could not complete the customer operation. Check the selected file and its permissions.'
          : channel === 'archive:clear'
            ? 'Could not delete the issued invoice list. Check access to the selected archive folder and try again.'
            : channel === 'archive:delete'
              ? 'Could not delete the invoice. Check archive file access and try again.'
              : channel === 'invoice:issue'
                ? 'Could not issue the invoice. Your draft is retained; check the archive folder and try again.'
                : channel === 'archive:recreate-pdf'
                  ? 'Could not recreate the archived PDF. Check the archive folder and try again.'
                  : channel === 'archive:print'
                    ? 'Could not print the selected invoices. Check the printer and try again.'
                    : channel === 'app:open-repository'
                      ? 'Could not open the repository page. Check your internet connection and try again.'
                      : 'Could not read or save settings.';
        return safeFailure(error, fallback, channel);
      }
    });
  };
  let pendingCsvPath: string | null = null;
  const loadCsv = async (filePath: string, delimiter?: CsvDelimiter) => {
    const loaded = await customers.load(filePath, delimiter);
    const settings = await store.load();
    if (settings.csvPath !== filePath)
      await store.savePreferences({ ...settings, csvPath: filePath });
    pendingCsvPath = null;
    return loaded;
  };
  registerSettingsHandlers(
    register,
    store,
    loadCsv,
    (path) => {
      pendingCsvPath = path;
    },
    archive,
  );
  registerCustomerHandlers(
    register,
    store,
    customers,
    loadCsv,
    () => pendingCsvPath,
  );
  register('draft:load', async () => drafts.load());
  register('draft:save', async (_event, payload) =>
    drafts.save(invoiceDraftSchema.parse(payload)),
  );
  if (archive && issuance)
    registerInvoiceHandlers(register, archive, issuance, printService);
  registerAppHandlers(register);
}

export type HandlerRegistrar = (
  channel: string,
  operation: (
    event: Electron.IpcMainInvokeEvent,
    ...args: unknown[]
  ) => Promise<unknown>,
) => void;
