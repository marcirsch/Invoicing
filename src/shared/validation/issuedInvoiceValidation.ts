import { z } from 'zod';
import { invoiceDraftSchema } from './invoiceValidation';
import type { InvoiceDraft } from '../domain/invoice';

const issuedLinesSchema = invoiceDraftSchema.shape.lines.element.omit({
  rateManuallyEdited: true,
});

export const issuedInvoiceSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().min(1).default(1),
  revisionOfInvoiceId: z.string().uuid().nullable().default(null),
  id: z.string().uuid(),
  transactionId: z.string().uuid(),
  sourceDraftId: z.string().uuid(),
  invoiceNumber: z.string().min(1).max(80),
  issuedAt: z.string().datetime(),
  invoiceDate: z.string(),
  dueDate: z.string(),
  currency: z.enum(['CHF', 'EUR']),
  sender: invoiceDraftSchema.shape.sender,
  recipient: invoiceDraftSchema.shape.customer.unwrap(),
  lines: issuedLinesSchema.array().max(500),
  lineTotalsCents: z.array(z.string().regex(/^\d+$/)),
  totalCents: z.string().regex(/^\d+$/),
  template: z.enum(['classic', 'simple']),
  notes: z.string().max(4000),
  invoiceClosingLine: z.string().max(500).default(''),
  invoiceFooter: z.string().max(2000),
  pdfPath: z.string().min(1),
  replacesInvoiceId: z.string().uuid().nullable(),
});
export const persistedInvoiceArchiveSchema = z.object({
  version: z.literal(1),
  invoices: z.array(issuedInvoiceSchema),
});
export const issueInvoiceInputSchema = z.object({
  draft: invoiceDraftSchema,
  numberOverride: z.string().max(80).optional(),
  replacesInvoiceId: z.string().uuid().nullable().optional(),
  transactionId: z.string().uuid(),
  confirmRevision: z.boolean().optional().default(false),
});
export interface IssueInvoiceInput {
  draft: InvoiceDraft;
  numberOverride?: string;
  replacesInvoiceId?: string | null;
  transactionId: string;
  confirmRevision?: boolean;
}
