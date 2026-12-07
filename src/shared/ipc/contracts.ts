import type { Customer } from '../domain/customer';
import type { Settings } from '../domain/settings';
import type { CsvDelimiter } from '../csv/dialect';
import type { InvoiceDraft } from '../domain/invoice';
import type {
  InvoiceArchiveEntry,
  IssuedInvoice,
} from '../domain/issuedInvoice';
import type { IssueInvoiceInput } from '../validation/issuedInvoiceValidation';
export interface StructuredError {
  code: string;
  message: string;
  issues?: import('../invoice/issueValidation').IssueIssue[];
}
export type Result<T> =
  { ok: true; value: T } | { ok: false; error: StructuredError };
export interface CustomerLoadResult {
  customers: Customer[];
  requiresDefaultRateMigration: boolean;
}
export interface IpcApi {
  loadDraft(): Promise<Result<InvoiceDraft | null>>;
  saveDraft(draft: InvoiceDraft): Promise<Result<InvoiceDraft>>;
  getSettings(): Promise<Result<Settings>>;
  saveSettings(settings: Settings): Promise<Result<Settings>>;
  setAppearance(
    appearance: Settings['appearance'],
  ): Promise<Result<Settings['appearance']>>;
  selectCsv(): Promise<Result<string | null>>;
  createCustomerCsv(): Promise<Result<string | null>>;
  initializeEmptyCustomerCsv(): Promise<Result<string | null>>;
  selectArchiveFolder(): Promise<Result<string | null>>;
  openRepository(): Promise<Result<boolean>>;
  selectInvoiceLogo(): Promise<Result<string | null>>;
  loadCustomers(delimiter?: CsvDelimiter): Promise<Result<CustomerLoadResult>>;
  listCustomers(): Promise<Result<CustomerLoadResult>>;
  saveCustomer(customer: Customer): Promise<Result<CustomerLoadResult>>;
  deleteCustomer(id: string): Promise<Result<CustomerLoadResult>>;
  reloadCustomers(): Promise<Result<CustomerLoadResult>>;
  migrateCustomerDefaultRate(): Promise<Result<CustomerLoadResult>>;
  issueInvoice(input: IssueInvoiceInput): Promise<Result<IssuedInvoice>>;
  listInvoices(): Promise<Result<InvoiceArchiveEntry[]>>;
  clearInvoiceArchive(): Promise<Result<boolean>>;
  deleteInvoice(id: string, deletePdf: boolean): Promise<Result<boolean>>;
  readInvoice(id: string): Promise<Result<IssuedInvoice>>;
  openInvoicePdf(id: string): Promise<Result<boolean>>;
  revealInvoicePdf(id: string): Promise<Result<boolean>>;
  recreateInvoicePdf(
    id: string,
  ): Promise<Result<'restored' | 'already_available'>>;
  printInvoices(ids: string[]): Promise<Result<'printed' | 'cancelled'>>;
}
