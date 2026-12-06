import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DraftStore } from '../../src/main/services/draftStore';
import type { InvoiceDraft } from '../../src/shared/domain/invoice';

let directory = '';
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});
describe('DraftStore', () => {
  it('returns null when absent and round-trips saved drafts', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'invoice-draft-'));
    const store = new DraftStore(directory);
    expect(await store.load()).toBeNull();
    const draft: InvoiceDraft = {
      id: '00000000-0000-4000-8000-000000000000',
      invoiceDate: '2025-01-01',
      dueDate: '2025-01-31',
      currency: 'CHF',
      suggestedNumber: 'RE-2025-001',
      customerId: null,
      customer: null,
      sender: {
        name: '',
        address: {
          street: '',
          buildingNumber: '',
          postalCode: '',
          city: '',
          country: '',
        },
        phone: '',
        email: '',
        website: '',
        iban: '',
        bankName: '',
        logoDataUrl: null,
      },
      lines: [
        {
          id: '10000000-0000-4000-8000-000000000000',
          description: '',
          hours: '',
          rate: '10',
          rateManuallyEdited: false,
        },
      ],
      template: 'classic',
      notes: '',
      invoiceClosingLine: '',
      invoiceFooter: '',
      dueDateMode: 'automatic',
      editingInvoiceId: null,
    };
    await store.save(draft);
    expect(await store.load()).toEqual(draft);
    const savedPath = path.join(directory, 'invoice-draft.json');
    const legacy = structuredClone(draft);
    delete legacy.editingInvoiceId;
    delete legacy.lines[0]!.rateManuallyEdited;
    await writeFile(savedPath, JSON.stringify({ version: 1, draft: legacy }));
    expect((await store.load())?.lines[0]?.rateManuallyEdited).toBe(true);
    expect((await store.load())?.editingInvoiceId).toBeNull();
    await store.save(draft);
    const editedDraft = { ...draft, suggestedNumber: 'CUSTOM-2025-42' };
    await store.save(editedDraft);
    expect(await store.load()).toEqual(editedDraft);
  });
});
