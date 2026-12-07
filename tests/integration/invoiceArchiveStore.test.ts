import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { IssuedInvoice } from '../../src/shared/domain/issuedInvoice';
import { InvoiceArchiveStore } from '../../src/main/services/invoiceArchiveStore';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('InvoiceArchiveStore', () => {
  it('moves the archive index with the selected folder and carries records forward', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    const firstFolder = path.join(
      path.dirname(fixture.record.pdfPath),
      'first',
    );
    const secondFolder = path.join(
      path.dirname(fixture.record.pdfPath),
      'second',
    );
    const sourceIndex = path.join(
      path.dirname(fixture.journalPath),
      'issued-invoices.json',
    );
    const firstIndex = path.join(firstFolder, 'issued-invoices.json');
    const secondIndex = path.join(secondFolder, 'issued-invoices.json');

    await fixture.store.setArchiveDirectory(firstFolder);

    expect(JSON.parse(await readFile(firstIndex, 'utf8')).invoices).toEqual([
      fixture.record,
    ]);
    await expect(readFile(sourceIndex)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(fixture.store.read(fixture.record.id)).resolves.toEqual(
      fixture.record,
    );

    await fixture.store.setArchiveDirectory(secondFolder);

    expect(JSON.parse(await readFile(secondIndex, 'utf8')).invoices).toEqual([
      fixture.record,
    ]);
    await expect(readFile(firstIndex)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(fixture.store.list()).resolves.toHaveLength(1);
  });

  it('preserves the source archive when the destination has a conflicting record', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    const destination = path.join(
      path.dirname(fixture.record.pdfPath),
      'conflict',
    );
    const sourceIndex = path.join(
      path.dirname(fixture.journalPath),
      'issued-invoices.json',
    );
    const conflictingRecord = {
      ...fixture.record,
      notes: 'different snapshot',
    };
    await mkdir(destination, { recursive: true });
    await writeFile(
      path.join(destination, 'issued-invoices.json'),
      JSON.stringify({ version: 1, invoices: [conflictingRecord] }),
    );

    await expect(
      fixture.store.setArchiveDirectory(destination),
    ).rejects.toThrow(/conflicting invoice records/);

    await expect(readFile(sourceIndex, 'utf8')).resolves.toContain(
      fixture.record.id,
    );
    await expect(fixture.store.read(fixture.record.id)).resolves.toEqual(
      fixture.record,
    );
  });

  it('commits immutable snapshot metadata and does not overwrite PDF files', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);

    expect(await fixture.store.read(fixture.record.id)).toEqual(fixture.record);
    expect(await fixture.store.list()).toMatchObject([
      {
        id: fixture.record.id,
        invoiceNumber: fixture.record.invoiceNumber,
        customerLabel: fixture.record.recipient.name,
        issuedAt: fixture.record.issuedAt,
        issueDate: fixture.record.invoiceDate,
        dueDate: fixture.record.dueDate,
        totalCents: fixture.record.totalCents,
        currency: fixture.record.currency,
        pdfAvailable: true,
      },
    ]);
    await expect(
      fixture.store.commit(
        {
          ...fixture.record,
          id: 'c0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
          transactionId: 'd0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
          sourceDraftId: 'e0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
        },
        new Uint8Array([9]),
      ),
    ).rejects.toThrow(/already exists/);
    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
  });

  it('restores a missing PDF at the same path without changing archive metadata', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    await rm(fixture.record.pdfPath);
    const before = await readFile(
      path.join(path.dirname(fixture.journalPath), 'issued-invoices.json'),
      'utf8',
    );

    await expect(
      fixture.store.restorePdf(fixture.record.id, fixture.pdfBytes),
    ).resolves.toBe('restored');

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
    expect(
      await readFile(
        path.join(path.dirname(fixture.journalPath), 'issued-invoices.json'),
        'utf8',
      ),
    ).toBe(before);
    await expect(fixture.store.list()).resolves.toMatchObject([
      { id: fixture.record.id, pdfAvailable: true },
    ]);
    await expect(
      fixture.store.restorePdf(fixture.record.id, new Uint8Array([9, 9])),
    ).resolves.toBe('already_available');
    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
  });

  it('serializes concurrent repairs and preserves the first installed PDF', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    await rm(fixture.record.pdfPath);
    const laterBytes = new Uint8Array([9, 8, 7]);

    await expect(
      Promise.all([
        fixture.store.restorePdf(fixture.record.id, fixture.pdfBytes),
        fixture.store.restorePdf(fixture.record.id, laterBytes),
      ]),
    ).resolves.toEqual(['restored', 'already_available']);
    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
    await expect(fixture.store.list()).resolves.toHaveLength(1);
  });

  it('recovers a journaled PDF repair without changing archive rows', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    await rm(fixture.record.pdfPath);
    const repairBytes = new Uint8Array([4, 8, 15, 16, 23, 42]);
    const repairPath = path.join(
      path.dirname(fixture.record.pdfPath),
      `.${fixture.record.id}.restore.tmp`,
    );
    await writeFile(repairPath, repairBytes);
    const repairJournalPath = path.join(
      path.dirname(fixture.journalPath),
      'invoice-pdf-repair-journal.json',
    );
    await writeFile(
      repairJournalPath,
      JSON.stringify({
        version: 1,
        state: 'pdf-written',
        recordId: fixture.record.id,
        pdfPath: fixture.record.pdfPath,
        pdfSha256: createHash('sha256').update(repairBytes).digest('hex'),
      }),
    );

    await fixture.store.recover();

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...repairBytes,
    ]);
    await expect(fixture.store.list()).resolves.toMatchObject([
      { id: fixture.record.id, pdfAvailable: true },
    ]);
    await expect(readFile(repairJournalPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('loads pre-revision archive records as version 1', async () => {
    const fixture = await createFixture();
    const legacyRecord = { ...fixture.record };
    delete (legacyRecord as Partial<IssuedInvoice>).revision;
    delete (legacyRecord as Partial<IssuedInvoice>).revisionOfInvoiceId;
    await writeFile(
      path.join(path.dirname(fixture.journalPath), 'issued-invoices.json'),
      JSON.stringify({ version: 1, invoices: [legacyRecord] }),
    );

    await expect(fixture.store.read(fixture.record.id)).resolves.toMatchObject({
      revision: 1,
      revisionOfInvoiceId: null,
    });
    await expect(fixture.store.list()).resolves.toMatchObject([
      { revision: 1 },
    ]);
  });

  it('recovers a later revision without replacing the earlier PDF', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    const revision: IssuedInvoice = {
      ...fixture.record,
      id: 'f0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
      transactionId: 'a1b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
      revision: 2,
      revisionOfInvoiceId: fixture.record.id,
      pdfPath: path.join(path.dirname(fixture.record.pdfPath), 'RE-001-v2.pdf'),
    };
    const revisionBytes = new Uint8Array([8, 9, 10]);
    const tempPath = path.join(
      path.dirname(revision.pdfPath),
      `.${revision.id}.tmp`,
    );
    await writeFile(tempPath, revisionBytes);
    await writeFile(
      fixture.journalPath,
      JSON.stringify({
        version: 1,
        state: 'pdf-written',
        record: revision,
        pdfSha256: createHash('sha256').update(revisionBytes).digest('hex'),
      }),
    );

    await fixture.store.recover();

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
    expect([...(await readFile(revision.pdfPath))]).toEqual([...revisionBytes]);
    expect(await fixture.store.list()).toMatchObject([
      { revision: 1 },
      { revision: 2 },
    ]);
  });

  it('cleans a prepared transaction with no final PDF', async () => {
    const fixture = await createFixture();
    await writeFile(fixture.tempPath, fixture.pdfBytes);
    await fixture.writeJournal('prepared');

    await fixture.store.recover();

    await expect(readFile(fixture.tempPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(readFile(fixture.journalPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(fixture.store.list()).resolves.toEqual([]);
  });

  it('recovers a pdf-written transaction from its temporary PDF idempotently', async () => {
    const fixture = await createFixture();
    await writeFile(fixture.tempPath, fixture.pdfBytes);
    await fixture.writeJournal('pdf-written');

    await fixture.store.recover();
    await fixture.store.recover();

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...fixture.pdfBytes,
    ]);
    expect(await fixture.store.read(fixture.record.id)).toEqual(fixture.record);
    expect(await fixture.store.list()).toHaveLength(1);
    await expect(readFile(fixture.journalPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('indexes a verified final PDF when the archive index write was interrupted', async () => {
    const fixture = await createFixture();
    await writeFile(fixture.record.pdfPath, fixture.pdfBytes);
    await fixture.writeJournal('pdf-written');

    await fixture.store.recover();

    expect(await fixture.store.read(fixture.record.id)).toEqual(fixture.record);
    expect(await fixture.store.list()).toHaveLength(1);
  });

  it('recovers a legacy journal when its temporary and final PDFs match', async () => {
    const fixture = await createFixture();
    await writeFile(fixture.tempPath, fixture.pdfBytes);
    await writeFile(fixture.record.pdfPath, fixture.pdfBytes);
    await fixture.writeJournal('pdf-written', false);

    await fixture.store.recover();

    expect(await fixture.store.read(fixture.record.id)).toEqual(fixture.record);
    expect(await fixture.store.list()).toHaveLength(1);
  });

  it('removes a stale journal when the record is already indexed', async () => {
    const fixture = await createFixture();
    await fixture.store.commit(fixture.record, fixture.pdfBytes);
    await fixture.writeJournal('record-committed');

    await fixture.store.recover();

    expect(await fixture.store.list()).toHaveLength(1);
    await expect(readFile(fixture.journalPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('preserves malformed and invalid journal files', async () => {
    const fixture = await createFixture();
    await writeFile(fixture.journalPath, '{not json');

    await expect(fixture.store.recover()).rejects.toThrow(/unreadable/);
    expect(await readFile(fixture.journalPath, 'utf8')).toBe('{not json');

    await writeFile(
      fixture.journalPath,
      JSON.stringify({ version: 1, state: 'unknown', record: fixture.record }),
    );
    const invalidJournal = await readFile(fixture.journalPath, 'utf8');
    await expect(fixture.store.recover()).rejects.toThrow(/invalid/);
    expect(await readFile(fixture.journalPath, 'utf8')).toBe(invalidJournal);
  });

  it('preserves a conflicting PDF instead of indexing or overwriting it', async () => {
    const fixture = await createFixture();
    const conflictingBytes = new Uint8Array([7, 8, 9]);
    await writeFile(fixture.record.pdfPath, conflictingBytes);
    await fixture.writeJournal('prepared');

    await expect(fixture.store.recover()).rejects.toThrow(/conflicting PDF/);

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...conflictingBytes,
    ]);
    expect(await readFile(fixture.journalPath, 'utf8')).toContain('prepared');
    await expect(fixture.store.list()).rejects.toThrow(/conflicting PDF/);
  });

  it('preserves an incomplete pdf-written transaction when its expected PDF is missing', async () => {
    const fixture = await createFixture();
    await fixture.writeJournal('pdf-written');

    await expect(fixture.store.recover()).rejects.toThrow(/incomplete/);

    expect(await readFile(fixture.journalPath, 'utf8')).toContain(
      'pdf-written',
    );
    await expect(readFile(fixture.record.pdfPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('rejects a final PDF whose contents do not match the journal digest', async () => {
    const fixture = await createFixture();
    const conflictingBytes = new Uint8Array([1, 4, 1, 4]);
    await writeFile(fixture.record.pdfPath, conflictingBytes);
    await fixture.writeJournal('pdf-written');

    await expect(fixture.store.recover()).rejects.toThrow(/conflicting PDF/);

    expect([...(await readFile(fixture.record.pdfPath))]).toEqual([
      ...conflictingBytes,
    ]);
    await expect(fixture.store.list()).rejects.toThrow(/conflicting PDF/);
  });
});

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'invoice-archive-'));
  directories.push(root);
  const userDataPath = path.join(root, 'app');
  const target = path.join(root, 'out', 'RE-001.pdf');
  const record: IssuedInvoice = {
    schemaVersion: 1,
    revision: 1,
    revisionOfInvoiceId: null,
    id: 'a0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
    transactionId: 'b0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
    sourceDraftId: 'c0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
    invoiceNumber: 'RE-001',
    issuedAt: '2026-10-07T10:00:00.000Z',
    invoiceDate: '2026-10-07',
    dueDate: '2026-11-06',
    currency: 'CHF',
    sender: {
      name: 'Firma',
      address: {
        street: 'A',
        buildingNumber: '1',
        postalCode: '8000',
        city: 'Zürich',
        country: 'CH',
      },
      phone: '',
      email: '',
      website: '',
      iban: 'CH9300762011623852957',
      bankName: '',
      logoDataUrl: null,
    },
    recipient: {
      id: 'c0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
      name: 'Kunde',
      email: '',
      phone: '',
      defaultRate: '',
      address: {
        street: 'B',
        buildingNumber: '2',
        postalCode: '8001',
        city: 'Zürich',
        country: 'CH',
      },
    },
    lines: [
      {
        id: 'd0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
        description: 'Work',
        hours: '1',
        rate: '10',
      },
    ],
    lineTotalsCents: ['1000'],
    totalCents: '1000',
    template: 'classic',
    notes: '',
    invoiceClosingLine: '',
    invoiceFooter: '',
    pdfPath: target,
    replacesInvoiceId: null,
  };
  const pdfBytes = new Uint8Array([1, 2, 3]);
  const journalPath = path.join(userDataPath, 'invoice-issue-journal.json');
  const tempPath = path.join(path.dirname(target), `.${record.id}.tmp`);
  const store = new InvoiceArchiveStore(userDataPath);
  await Promise.all([
    mkdir(userDataPath, { recursive: true }),
    mkdir(path.dirname(target), { recursive: true }),
  ]);

  return {
    record,
    pdfBytes,
    store,
    tempPath,
    journalPath,
    writeJournal: async (
      state: 'prepared' | 'pdf-written' | 'record-committed',
      withDigest = true,
    ) => {
      const pdfSha256 = createHash('sha256').update(pdfBytes).digest('hex');
      await writeFile(
        journalPath,
        JSON.stringify({
          version: 1,
          state,
          record,
          ...(withDigest ? { pdfSha256 } : {}),
        }),
      );
    },
  };
}
