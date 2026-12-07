/** Groups an IBAN into four-character blocks for invoice display. */
export function formatInvoiceIban(value: string): string {
  const compact = value.replace(/\s+/g, '').toLocaleUpperCase('en');
  return compact.match(/.{1,4}/g)?.join(' ') ?? '';
}
