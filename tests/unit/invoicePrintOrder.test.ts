import { describe, expect, it } from 'vitest';
import { sortInvoicesForPrint } from '../../src/shared/invoice/invoicePrintOrder';

const invoice = (id: string, invoiceNumber: string, revision = 1) => ({
  id,
  invoiceNumber,
  revision,
});

describe('sortInvoicesForPrint', () => {
  it('sorts naturally across groups and puts the latest revision first', () => {
    expect(
      sortInvoicesForPrint([
        invoice('ten', 'RE-10'),
        invoice('two', 'RE-2'),
        invoice('one', 'RE-1'),
        invoice('two-v2', 'RE-2', 2),
      ]).map(({ id }) => id),
    ).toEqual(['one', 'two-v2', 'two', 'ten']);
  });

  it('deduplicates IDs and does not mutate the input', () => {
    const entries = [
      invoice('two', 'RE-2'),
      invoice('two', 'RE-2'),
      invoice('one', 'RE-1'),
    ];
    expect(sortInvoicesForPrint(entries).map(({ id }) => id)).toEqual([
      'one',
      'two',
    ]);
    expect(entries.map(({ id }) => id)).toEqual(['two', 'two', 'one']);
  });
});
