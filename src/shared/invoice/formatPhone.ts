/** Formats Swiss phone numbers consistently in the invoice address blocks. */
export function formatInvoicePhone(value: string): string {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');

  if (/^0\d{9}$/.test(digits)) {
    const national = digits.slice(1);
    return `${digits.slice(0, 3)} ${national.slice(0, 3)} ${national.slice(3, 5)} ${national.slice(5)}`;
  }

  const internationalDigits = digits.startsWith('00')
    ? digits.slice(2)
    : digits;
  if (/^41\d{9}$/.test(internationalDigits)) {
    const national = internationalDigits.slice(2);
    return `+41 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5, 7)} ${national.slice(7)}`;
  }

  return trimmed;
}
