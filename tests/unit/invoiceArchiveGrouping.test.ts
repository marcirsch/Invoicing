import { describe, expect, it } from 'vitest';
import type { InvoiceArchiveEntry } from '../../src/shared/domain/issuedInvoice';
import {
  groupInvoiceArchiveEntries,
  isValidInvoiceArchiveDateRange,
  type InvoiceArchiveDateFilter,
} from '../../src/renderer/components/invoiceArchiveGrouping';

const entries: InvoiceArchiveEntry[] = [
  {
    id: 'older-one',
    invoiceNumber: 'RE-3',
    revision: 1,
    customerLabel: 'Kunde Alpha',
    issuedAt: '2025-12-31T10:00:00.000Z',
    issueDate: '2025-12-31',
    dueDate: '2026-01-30',
    totalCents: '3100',
    currency: 'CHF',
    pdfAvailable: true,
  },
  {
    id: 'newer-two',
    invoiceNumber: 'RE-2',
    revision: 1,
    customerLabel: 'Kunde Alpha',
    issuedAt: '2026-10-24T10:00:00.000Z',
    issueDate: '2026-10-24',
    dueDate: '2026-11-23',
    totalCents: '2000',
    currency: 'EUR',
    pdfAvailable: false,
  },
  {
    id: 'newer-ten',
    invoiceNumber: 'RE-10',
    revision: 1,
    customerLabel: 'Kunde Alpha',
    issuedAt: '2026-10-24T11:00:00.000Z',
    issueDate: '2026-10-24',
    dueDate: '2026-12-01',
    totalCents: '10000',
    currency: 'CHF',
    pdfAvailable: true,
  },
  {
    id: 'middle-one',
    invoiceNumber: 'RE-1',
    revision: 1,
    customerLabel: 'Kunde Gamma',
    issuedAt: '2026-03-15T10:00:00.000Z',
    issueDate: '2026-03-15',
    dueDate: '2026-04-14',
    totalCents: '1000',
    currency: 'CHF',
    pdfAvailable: true,
  },
];

describe('groupInvoiceArchiveEntries', () => {
  it('shows later revisions before earlier revisions of the same invoice', () => {
    const revisedEntries = [
      { ...entries[0]!, revision: 1 },
      { ...entries[0]!, id: 'older-one-v2', revision: 2 },
    ];

    expect(
      groupInvoiceArchiveEntries(revisedEntries, '')[0]?.entries.map(
        (entry) => entry.revision,
      ),
    ).toEqual([2, 1]);
  });

  it('orders invoice-date groups newest first and invoice numbers descending numerically', () => {
    const groups = groupInvoiceArchiveEntries(entries, '');

    expect(groups.map((group) => group.issueDate)).toEqual([
      '2026-10-24',
      '2026-03-15',
      '2025-12-31',
    ]);
    expect(groups[0]?.entries.map((entry) => entry.invoiceNumber)).toEqual([
      'RE-10',
      'RE-2',
    ]);
  });

  it('preserves archived fields and entry identity without mutating the input', () => {
    const originalOrder = [...entries];
    const groups = groupInvoiceArchiveEntries(entries, '');
    const sortedEntries = groups.flatMap((group) => group.entries);

    expect(sortedEntries).toHaveLength(entries.length);
    expect(sortedEntries.find((entry) => entry.id === 'newer-two')).toBe(
      entries[1],
    );
    expect(
      sortedEntries.find((entry) => entry.id === 'newer-two'),
    ).toMatchObject({
      dueDate: '2026-11-23',
      totalCents: '2000',
      currency: 'EUR',
      pdfAvailable: false,
    });
    expect(entries).toEqual(originalOrder);
  });

  it('searches invoice numbers and customer names without case sensitivity', () => {
    expect(
      groupInvoiceArchiveEntries(entries, 'rE-10').flatMap((group) =>
        group.entries.map((entry) => entry.id),
      ),
    ).toEqual(['newer-ten']);
    expect(
      groupInvoiceArchiveEntries(entries, 'kUnDe aLpHa').flatMap((group) =>
        group.entries.map((entry) => entry.id),
      ),
    ).toEqual(['newer-ten', 'newer-two', 'older-one']);
  });

  it('returns no date groups when there are no matches or no entries', () => {
    expect(groupInvoiceArchiveEntries(entries, 'not found')).toEqual([]);
    expect(groupInvoiceArchiveEntries([], '')).toEqual([]);
  });

  it('keeps dates and numeric order correct after filtering', () => {
    const filteredEntries = groupInvoiceArchiveEntries(entries, 'KUNDE ALPHA');

    expect(filteredEntries).toEqual([
      {
        issueDate: '2026-10-24',
        entries: [entries[2], entries[1]],
      },
      {
        issueDate: '2025-12-31',
        entries: [entries[0]],
      },
    ]);
  });

  it('filters current and last month by the full invoice-date calendar month', () => {
    const fixedNow = new Date(2026, 0, 15, 12);
    const currentMonthEntries = [
      { ...entries[0]!, issueDate: '2026-01-31' },
      { ...entries[1]!, issueDate: '2026-01-01' },
      { ...entries[2]!, issueDate: '2025-12-31' },
    ];

    expect(
      groupInvoiceArchiveEntries(
        currentMonthEntries,
        '',
        { type: 'current-month' },
        fixedNow,
      ).flatMap((group) => group.entries.map((entry) => entry.issueDate)),
    ).toEqual(['2026-01-31', '2026-01-01']);
    expect(
      groupInvoiceArchiveEntries(
        currentMonthEntries,
        '',
        { type: 'last-month' },
        fixedNow,
      ).flatMap((group) => group.entries.map((entry) => entry.issueDate)),
    ).toEqual(['2025-12-31']);
  });

  it('includes both valid custom date bounds and rejects invalid ranges', () => {
    const customEntries = [
      { ...entries[0]!, issueDate: '2026-01-31' },
      { ...entries[1]!, issueDate: '2026-02-01' },
      { ...entries[2]!, issueDate: '2026-02-28' },
      { ...entries[3]!, issueDate: '2026-03-01' },
    ];
    const filter: InvoiceArchiveDateFilter = {
      type: 'custom',
      startDate: '2026-02-01',
      endDate: '2026-02-28',
    };

    expect(
      groupInvoiceArchiveEntries(customEntries, '', filter).flatMap((group) =>
        group.entries.map((entry) => entry.issueDate),
      ),
    ).toEqual(['2026-02-28', '2026-02-01']);
    expect(
      groupInvoiceArchiveEntries(customEntries, '', {
        type: 'custom',
        startDate: '2026-02-29',
        endDate: '2026-03-31',
      }),
    ).toEqual([]);
    expect(
      groupInvoiceArchiveEntries(customEntries, '', {
        type: 'custom',
        startDate: '2026-03-01',
        endDate: '2026-02-01',
      }),
    ).toEqual([]);
    expect(isValidInvoiceArchiveDateRange('', '2026-02-01')).toBe(false);
    expect(isValidInvoiceArchiveDateRange('2026-02-30', '2026-03-01')).toBe(
      false,
    );
    expect(isValidInvoiceArchiveDateRange('2026-03-01', '2026-02-01')).toBe(
      false,
    );
  });

  it('filters Created today using local issuance-time boundaries, including DST days', () => {
    const fixedNow = new Date(2026, 2, 29, 12);
    const start = new Date(2026, 2, 29, 0, 0, 0, 0);
    const nextStart = new Date(2026, 2, 30, 0, 0, 0, 0);
    const todayEntries = [
      { ...entries[0]!, issuedAt: new Date(start.getTime() - 1).toISOString() },
      { ...entries[1]!, issuedAt: start.toISOString() },
      {
        ...entries[2]!,
        issuedAt: new Date(nextStart.getTime() - 1).toISOString(),
      },
      { ...entries[3]!, issuedAt: nextStart.toISOString() },
    ];

    expect(nextStart.getTime() - start.getTime()).toBeLessThanOrEqual(
      25 * 60 * 60 * 1000,
    );
    expect(
      groupInvoiceArchiveEntries(
        todayEntries,
        '',
        { type: 'today' },
        fixedNow,
      ).flatMap((group) => group.entries.map((entry) => entry.id)),
    ).toEqual(['newer-ten', 'newer-two']);
  });

  it('intersects date and text filters while retaining normal ordering and input', () => {
    const candidates = [
      { ...entries[1]!, issueDate: '2026-10-01' },
      { ...entries[2]!, issueDate: '2026-10-24' },
      { ...entries[3]!, issueDate: '2026-10-24', invoiceNumber: 'RE-12' },
    ];
    const original = [...candidates];
    const groups = groupInvoiceArchiveEntries(candidates, 'Kunde Alpha', {
      type: 'custom',
      startDate: '2026-10-01',
      endDate: '2026-10-24',
    });

    expect(
      groups.flatMap((group) => group.entries.map((entry) => entry.id)),
    ).toEqual(['newer-ten', 'newer-two']);
    expect(candidates).toEqual(original);
    expect(
      groupInvoiceArchiveEntries(candidates, 'nobody', { type: 'today' }),
    ).toEqual([]);
  });
});
