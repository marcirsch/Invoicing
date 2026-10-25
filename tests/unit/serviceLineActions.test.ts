import { describe, expect, it } from 'vitest';
import type { InvoiceLineItem } from '../../src/shared/domain/invoice';
import {
  createServiceLine,
  duplicateServiceLine,
  moveServiceLine,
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
    });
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
