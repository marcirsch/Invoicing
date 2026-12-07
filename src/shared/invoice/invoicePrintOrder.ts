import type { IssuedInvoice } from '../domain/issuedInvoice';

const invoiceNumberCollator = new Intl.Collator('de-CH', {
  numeric: true,
  sensitivity: 'base',
});

/** Sorts archived invoices globally by natural number order without mutating input. */
export function sortInvoicesForPrint<
  T extends Pick<IssuedInvoice, 'id' | 'invoiceNumber' | 'revision'>,
>(invoices: readonly T[]): T[] {
  return [
    ...new Map(invoices.map((invoice) => [invoice.id, invoice])).values(),
  ].sort(
    (left, right) =>
      invoiceNumberCollator.compare(left.invoiceNumber, right.invoiceNumber) ||
      right.revision - left.revision,
  );
}
