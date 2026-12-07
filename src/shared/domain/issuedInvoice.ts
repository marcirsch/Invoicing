import type {
  InvoiceCurrency,
  InvoiceLineItem,
  InvoiceTemplate,
} from './invoice';
import type { Customer } from './customer';
import type { CompanySettings } from './companySettings';

export type IssuedInvoiceLineItem = Omit<InvoiceLineItem, 'rateManuallyEdited'>;

/** Immutable values captured when an invoice is issued. Monetary values are cents. */
export interface IssuedInvoice {
  schemaVersion: 1;
  /** Starts at 1; each same-number reissue increments this value. */
  revision: number;
  revisionOfInvoiceId: string | null;
  id: string;
  transactionId: string;
  sourceDraftId: string;
  invoiceNumber: string;
  issuedAt: string;
  invoiceDate: string;
  dueDate: string;
  currency: InvoiceCurrency;
  sender: CompanySettings;
  recipient: Customer;
  lines: IssuedInvoiceLineItem[];
  lineTotalsCents: string[];
  totalCents: string;
  template: InvoiceTemplate;
  notes: string;
  invoiceClosingLine: string;
  invoiceFooter: string;
  pdfPath: string;
  replacesInvoiceId: string | null;
}

export interface InvoiceArchiveEntry {
  id: string;
  invoiceNumber: string;
  revision: number;
  customerLabel: string;
  issuedAt: string;
  issueDate: string;
  dueDate: string;
  totalCents: string;
  currency: InvoiceCurrency;
  pdfAvailable: boolean;
}
