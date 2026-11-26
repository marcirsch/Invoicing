import { z } from 'zod';
import { BrowserWindow } from 'electron';
import type { CsvDelimiter } from '../../shared/csv/dialect';
import { customerSchema } from '../../shared/validation/customerValidation';
import type { Customer } from '../../shared/domain/customer';
import type { CustomerCsvService } from '../services/customerCsvService';
import type { SettingsStore } from '../services/settingsStore';
import type { HandlerRegistrar } from './registerHandlers';
import { createCsvPath } from '../services/fileDialogService';

type CsvLoader = (
  path: string,
  delimiter?: CsvDelimiter,
) => Promise<Customer[]>;
export function registerCustomerHandlers(
  register: HandlerRegistrar,
  store: SettingsStore,
  customers: CustomerCsvService,
  loadCsv: CsvLoader,
  getPendingPath: () => string | null,
): void {
  register('customers:select', async (_event, delimiter) => {
    const settings = await store.load();
    const filePath = getPendingPath() ?? settings.csvPath;
    if (!filePath)
      return { customers: [], requiresDefaultRateMigration: false };
    const selectedDelimiter =
      delimiter === undefined
        ? undefined
        : (z.enum([',', ';', '\t']).parse(delimiter) as CsvDelimiter);
    const loaded = await loadCsv(filePath, selectedDelimiter);
    return customerResult(customers, loaded);
  });
  register('customers:list', async () => {
    if (!customers.path) {
      const settings = await store.load();
      if (settings.csvPath)
        return customerResult(customers, await loadCsv(settings.csvPath));
    }
    return customerResult(customers, customers.customers());
  });
  register('customers:reload', async () => {
    const filePath = customers.path ?? getPendingPath();
    if (!filePath) throw new Error('Select a customer CSV file first.');
    return customerResult(customers, await loadCsv(filePath));
  });
  register('customers:save', async (_event, payload) =>
    customerResult(
      customers,
      await customers.save(customerSchema.parse(payload)),
    ),
  );
  register('customers:delete', async (_event, payload) =>
    customerResult(
      customers,
      await customers.delete(z.string().min(1).parse(payload)),
    ),
  );
  register('customers:migrate-default-rate', async () =>
    customerResult(customers, await customers.migrateDefaultRate()),
  );
  register('customers:create-csv', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw new Error('The application window is unavailable.');
    const filePath = await createCsvPath(window);
    if (!filePath) return null;
    await customers.createEmptyFile(filePath);
    await loadCsv(filePath);
    return filePath;
  });
  register('customers:initialize-empty-csv', async () => {
    const filePath = getPendingPath() ?? (await store.load()).csvPath;
    if (!filePath)
      throw new Error('Select an empty customer CSV before initializing it.');
    await customers.initializeEmptyFile(filePath);
    await loadCsv(filePath);
    return filePath;
  });
}

function customerResult(
  service: CustomerCsvService,
  loaded: Customer[],
): { customers: Customer[]; requiresDefaultRateMigration: boolean } {
  return {
    customers: loaded,
    requiresDefaultRateMigration: service.requiresDefaultRateMigration,
  };
}
