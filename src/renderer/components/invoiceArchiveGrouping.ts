import type { InvoiceArchiveEntry } from '../../shared/domain/issuedInvoice';

export interface InvoiceArchiveDateGroup {
  issueDate: string;
  entries: InvoiceArchiveEntry[];
}

export type InvoiceArchiveDateFilter =
  | { type: 'all' }
  | { type: 'current-month' }
  | { type: 'last-month' }
  | { type: 'today' }
  | { type: 'custom'; startDate: string; endDate: string };

const ALL_INVOICES_FILTER: InvoiceArchiveDateFilter = { type: 'all' };
const invoiceNumberCollator = new Intl.Collator('de-CH', {
  numeric: true,
  sensitivity: 'base',
});

function toMonthPrefix(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-`;
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year!, month! - 1, day!);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month! - 1 &&
    date.getDate() === day
  );
}

/** Returns whether both inclusive date bounds are valid and ordered. */
export function isValidInvoiceArchiveDateRange(
  startDate: string,
  endDate: string,
): boolean {
  return (
    isValidDateOnly(startDate) &&
    isValidDateOnly(endDate) &&
    startDate <= endDate
  );
}

function matchesDateFilter(
  entry: InvoiceArchiveEntry,
  filter: InvoiceArchiveDateFilter,
  now: Date,
): boolean {
  if (filter.type === 'all') return true;

  const year = now.getFullYear();
  const month = now.getMonth();
  if (filter.type === 'current-month') {
    return entry.issueDate.startsWith(toMonthPrefix(year, month));
  }
  if (filter.type === 'last-month') {
    const lastMonth = new Date(year, month - 1, 1);
    return entry.issueDate.startsWith(
      toMonthPrefix(lastMonth.getFullYear(), lastMonth.getMonth()),
    );
  }
  if (filter.type === 'custom') {
    return (
      isValidInvoiceArchiveDateRange(filter.startDate, filter.endDate) &&
      entry.issueDate >= filter.startDate &&
      entry.issueDate <= filter.endDate
    );
  }

  const startOfToday = new Date(year, month, now.getDate()).getTime();
  const startOfTomorrow = new Date(year, month, now.getDate() + 1).getTime();
  const issuedAt = Date.parse(entry.issuedAt);
  return (
    Number.isFinite(issuedAt) &&
    issuedAt >= startOfToday &&
    issuedAt < startOfTomorrow
  );
}

/** Filters and orders archive entries for the date-grouped archive view. */
export function groupInvoiceArchiveEntries(
  entries: readonly InvoiceArchiveEntry[],
  query: string,
  dateFilter: InvoiceArchiveDateFilter = ALL_INVOICES_FILTER,
  now: Date = new Date(),
): InvoiceArchiveDateGroup[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('de-CH');
  const groups = new Map<string, InvoiceArchiveEntry[]>();

  for (const entry of entries) {
    const matchesQuery =
      normalizedQuery.length === 0 ||
      entry.invoiceNumber
        .toLocaleLowerCase('de-CH')
        .includes(normalizedQuery) ||
      entry.customerLabel.toLocaleLowerCase('de-CH').includes(normalizedQuery);
    if (!matchesQuery || !matchesDateFilter(entry, dateFilter, now)) continue;

    const group = groups.get(entry.issueDate);
    if (group) group.push(entry);
    else groups.set(entry.issueDate, [entry]);
  }

  return [...groups.entries()]
    .sort(([leftDate], [rightDate]) =>
      leftDate === rightDate ? 0 : leftDate > rightDate ? -1 : 1,
    )
    .map(([issueDate, groupEntries]) => ({
      issueDate,
      entries: groupEntries.sort(
        (left, right) =>
          invoiceNumberCollator.compare(
            right.invoiceNumber,
            left.invoiceNumber,
          ) || right.revision - left.revision,
      ),
    }));
}
