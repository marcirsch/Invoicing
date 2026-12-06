import { describe, expect, it } from 'vitest';
import type { InvoiceLineItem } from '../../src/shared/domain/invoice';
import {
  createServiceLine,
  duplicateServiceLine,
  moveServiceLine,
  reconcileCustomerChangeLines,
  refreshUntouchedRatesForCustomer,
} from '../../src/renderer/invoice/serviceLineActions';

const lines: InvoiceLineItem[] = [
  {
    id: 'consulting',
    description: 'Consulting',
    serviceDate: '2026-10-02',
    hours: '4.5',
    rate: '180.00',
  },
  {
    id: 'workshop',
    description: 'Workshop',
    hours: '3',
    rate: '160',
  },
  {
    id: 'follow-up',
    description: 'Follow-up',
    serviceDate: '2026-10-09',
    hours: '1.5',
    rate: '180',
  },
];

describe('createServiceLine', () => {
  const template = {
    enabled: true,
    description: 'Consulting',
    hours: '1.5',
    rate: '180.00',
  };

  it('uses template values, a fresh ID, and the supplied current date', () => {
    const original = { ...lines[0]! };

    const created = createServiceLine(
      'new-row',
      template,
      lines[0],
      '2026-10-01',
      '2026-10-25',
    );

    expect(created).toEqual({
      id: 'new-row',
      description: 'Consulting',
      hours: '1.5',
      rate: '180.00',
      serviceDate: '2026-10-25',
      rateManuallyEdited: false,
    });
    expect(created.id).not.toBe(lines[0]?.id);
    expect(lines[0]).toEqual(original);
    template.description = 'Changed later';
    expect(created.description).toBe('Consulting');
  });

  it('preserves previous-row values when the template is disabled', () => {
    expect(
      createServiceLine('new-row', null, lines[0], '2026-10-25', '2026-10-25'),
    ).toEqual({
      id: 'new-row',
      description: 'Consulting',
      hours: '4.5',
      rate: '180.00',
      serviceDate: '2026-10-02',
      rateManuallyEdited: false,
    });
  });

  it('starts with blank values and the invoice date when there is no previous row', () => {
    expect(
      createServiceLine('new-row', null, undefined, '2026-10-25', '2026-10-25'),
    ).toEqual({
      id: 'new-row',
      description: '',
      hours: '',
      rate: '',
      serviceDate: '2026-10-25',
      rateManuallyEdited: false,
    });
  });

  it('selects customer or template rate independently of template description and hours', () => {
    const customerMode = createServiceLine(
      'customer-row',
      null,
      undefined,
      '2026-10-25',
      '2026-10-25',
      {
        useCustomerDefaultRate: true,
        customerRate: '240',
        templateRate: '180',
      },
    );
    const customMode = createServiceLine(
      'custom-row',
      template,
      undefined,
      '2026-10-25',
      '2026-10-25',
      {
        useCustomerDefaultRate: false,
        customerRate: '240',
        templateRate: '175',
      },
    );
    expect(customerMode.rate).toBe('240');
    expect(customMode).toMatchObject({
      description: 'Changed later',
      hours: '1.5',
      rate: '175',
    });
  });
});

describe('refreshUntouchedRatesForCustomer', () => {
  const rows = [
    { ...lines[0]!, rateManuallyEdited: false },
    { ...lines[1]!, rateManuallyEdited: true },
    { ...lines[1]! },
  ];
  it('updates only explicitly unedited rows on an actual customer change', () => {
    expect(
      refreshUntouchedRatesForCustomer(rows, 'a', 'b', '220', true).map(
        (line) => line.rate,
      ),
    ).toEqual(['220', '160', '160']);
  });
  it('clears unedited rates, leaves legacy protected rows, and ignores custom or same-customer changes', () => {
    expect(
      refreshUntouchedRatesForCustomer(rows, 'a', 'b', '', true)[0]?.rate,
    ).toBe('');
    expect(refreshUntouchedRatesForCustomer(rows, 'a', 'b', '220', false)).toBe(
      rows,
    );
    expect(refreshUntouchedRatesForCustomer(rows, 'a', 'a', '220', true)).toBe(
      rows,
    );
  });
});

describe('reconcileCustomerChangeLines', () => {
  it('keeps supplied archived rows and rates when the customer changes', () => {
    const archivedRows: InvoiceLineItem[] = [
      {
        id: 'archived-1',
        description: 'First',
        hours: '2',
        rate: '125',
        serviceDate: '2026-10-01',
      },
      {
        id: 'archived-2',
        description: 'Second',
        hours: '3',
        rate: '140',
        serviceDate: '2026-10-02',
      },
    ];
    expect(
      reconcileCustomerChangeLines([], archivedRows, 'old', 'new', '300', true),
    ).toEqual(archivedRows);
  });

  it('still refreshes eligible untouched rows for ordinary customer changes', () => {
    const ordinaryRows = [
      { ...lines[0]!, rateManuallyEdited: false },
      { ...lines[1]!, rateManuallyEdited: true },
      { ...lines[2]! },
    ];
    const updated = reconcileCustomerChangeLines(
      ordinaryRows,
      undefined,
      'a',
      'b',
      '220',
      true,
    );
    expect(updated.map((line) => line.rate)).toEqual(['220', '160', '180']);
  });
});

describe('duplicateServiceLine', () => {
  it('copies every service value with a new ID immediately after its source', () => {
    const original = [...lines];

    const duplicated = duplicateServiceLine(lines, 'workshop', 'workshop-copy');

    expect(duplicated.map((line) => line.id)).toEqual([
      'consulting',
      'workshop',
      'workshop-copy',
      'follow-up',
    ]);
    expect(duplicated[2]).toEqual({ ...lines[1], id: 'workshop-copy' });
    expect(duplicated[2]).not.toBe(lines[1]);
    expect(lines).toEqual(original);
  });

  it('preserves an optional missing service date when copying', () => {
    const duplicated = duplicateServiceLine(lines, 'workshop', 'copy');

    expect(duplicated[2]).not.toHaveProperty('serviceDate');
  });

  it.each([
    ['missing source', 'missing', 'copy'],
    ['duplicate ID collision', 'workshop', 'consulting'],
  ])('returns the original list for %s', (_case, sourceId, duplicateId) => {
    expect(duplicateServiceLine(lines, sourceId, duplicateId)).toBe(lines);
  });
});

describe('moveServiceLine', () => {
  it.each([
    [
      'first to last',
      'consulting',
      'follow-up',
      'after',
      ['workshop', 'follow-up', 'consulting'],
    ],
    [
      'last to first',
      'follow-up',
      'consulting',
      'before',
      ['follow-up', 'consulting', 'workshop'],
    ],
    [
      'last before middle',
      'follow-up',
      'workshop',
      'before',
      ['consulting', 'follow-up', 'workshop'],
    ],
    [
      'first after middle',
      'consulting',
      'workshop',
      'after',
      ['workshop', 'consulting', 'follow-up'],
    ],
  ] as const)(
    'moves %s by stable IDs',
    (_case, sourceId, targetId, position, expectedIds) => {
      const original = [...lines];

      const reordered = moveServiceLine(lines, sourceId, targetId, position);

      expect(reordered.map((line) => line.id)).toEqual(expectedIds);
      expect(lines).toEqual(original);
    },
  );

  it.each([
    ['same service', 'workshop', 'workshop', 'before'],
    ['already before target', 'consulting', 'workshop', 'before'],
    ['already after target', 'follow-up', 'workshop', 'after'],
    ['missing source', 'missing', 'workshop', 'before'],
    ['missing target', 'consulting', 'missing', 'after'],
  ] as const)(
    'returns the original list for %s',
    (_case, sourceId, targetId, position) => {
      expect(moveServiceLine(lines, sourceId, targetId, position)).toBe(lines);
    },
  );
});
