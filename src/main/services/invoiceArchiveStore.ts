import { promises as fs } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import type {
  InvoiceArchiveEntry,
  IssuedInvoice,
} from '../../shared/domain/issuedInvoice';
import {
  issuedInvoiceSchema,
  persistedInvoiceArchiveSchema,
} from '../../shared/validation/issuedInvoiceValidation';

const issueJournalSchema = z.object({
  version: z.literal(1),
  state: z.enum(['prepared', 'pdf-written', 'record-committed']),
  record: issuedInvoiceSchema,
  pdfSha256: z
    .string()
    .regex(/^[a-f\d]{64}$/i)
    .optional(),
});
const pdfRepairJournalSchema = z.object({
  version: z.literal(1),
  state: z.enum(['prepared', 'pdf-written']),
  recordId: z.string().uuid(),
  pdfPath: z.string().min(1),
  pdfSha256: z.string().regex(/^[a-f\d]{64}$/i),
});

export class InvoiceArchiveStore {
  private tail: Promise<unknown> = Promise.resolve();
  private dataDirectory: string;
  private get indexPath(): string {
    return path.join(this.dataDirectory, 'issued-invoices.json');
  }
  private get journalPath(): string {
    return path.join(this.dataDirectory, 'invoice-issue-journal.json');
  }
  private get pdfRepairJournalPath(): string {
    return path.join(this.dataDirectory, 'invoice-pdf-repair-journal.json');
  }
  constructor(private readonly userDataPath: string) {
    this.dataDirectory = userDataPath;
  }

  /** Moves the archive index to the selected PDF folder, preserving all records. */
  setArchiveDirectory(directory: string | null): Promise<void> {
    const destination = directory ?? this.userDataPath;
    const operation = this.tail.then(async () => {
      if (samePath(destination, this.dataDirectory)) return;
      const source = this.dataDirectory;
      await this.recoverInternal();
      await fs.mkdir(destination, { recursive: true });
      const targetStore = new InvoiceArchiveStore(destination);
      await targetStore.recover();
      const [sourceRecords, destinationRecords] = await Promise.all([
        this.readRecords(),
        targetStore.readRecords(),
      ]);
      const merged = new Map(
        destinationRecords.map((record) => [record.id, record]),
      );
      for (const record of sourceRecords) {
        const existing = merged.get(record.id);
        if (existing && JSON.stringify(existing) !== JSON.stringify(record))
          throw new Error(
            'Archive folders contain conflicting invoice records.',
          );
        const revisionConflict = [...merged.values()].some(
          (item) =>
            item.id !== record.id &&
            item.invoiceNumber === record.invoiceNumber &&
            item.revision === record.revision,
        );
        const transactionConflict = [...merged.values()].some(
          (item) =>
            item.id !== record.id &&
            item.transactionId === record.transactionId,
        );
        if (revisionConflict || transactionConflict)
          throw new Error(
            'Archive folders contain conflicting invoice records.',
          );
        merged.set(record.id, record);
      }
      const payload = persistedInvoiceArchiveSchema.parse({
        version: 1,
        invoices: [...merged.values()],
      });
      const temp = path.join(destination, `issued-invoices.${process.pid}.tmp`);
      await fs.writeFile(temp, JSON.stringify(payload, null, 2));
      await replaceFile(temp, path.join(destination, 'issued-invoices.json'));
      const verified = await targetStore.readRecords();
      if (JSON.stringify(verified) !== JSON.stringify(payload.invoices))
        throw new Error(
          'The archive index could not be verified after migration.',
        );
      this.dataDirectory = destination;
      await Promise.all([
        fs.rm(path.join(source, 'issued-invoices.json'), { force: true }),
        fs.rm(path.join(source, 'issued-invoices.json.tmp'), { force: true }),
      ]);
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }

  async list(): Promise<InvoiceArchiveEntry[]> {
    await this.recover();
    const records = await this.readRecords();
    return Promise.all(
      records.map(async (record) => ({
        id: record.id,
        invoiceNumber: record.invoiceNumber,
        revision: record.revision,
        customerLabel: record.recipient.name,
        issuedAt: record.issuedAt,
        issueDate: record.invoiceDate,
        dueDate: record.dueDate,
        totalCents: record.totalCents,
        currency: record.currency,
        pdfAvailable: await fs
          .access(record.pdfPath)
          .then(() => true)
          .catch(() => false),
      })),
    );
  }
  async read(id: string): Promise<IssuedInvoice> {
    await this.recover();
    const record = (await this.readRecords()).find((item) => item.id === id);
    if (!record) throw new Error('Issued invoice was not found.');
    return record;
  }
  async hasNumber(number: string): Promise<boolean> {
    return (await this.readRecords()).some(
      (record) => record.invoiceNumber === number,
    );
  }
  async findNumber(number: string): Promise<IssuedInvoice | null> {
    return this.findLatestRevision(number);
  }
  async findLatestRevision(number: string): Promise<IssuedInvoice | null> {
    return (
      (await this.readRecords())
        .filter((record) => record.invoiceNumber === number)
        .sort((left, right) => right.revision - left.revision)[0] ?? null
    );
  }
  async findTransaction(transactionId: string): Promise<IssuedInvoice | null> {
    return (
      (await this.readRecords()).find(
        (record) => record.transactionId === transactionId,
      ) ?? null
    );
  }
  async commit(record: IssuedInvoice, pdfBytes: Uint8Array): Promise<void> {
    const operation = this.tail.then(async () => {
      await fs.mkdir(this.dataDirectory, { recursive: true });
      const pdfDirectory = path.dirname(record.pdfPath);
      await fs.mkdir(pdfDirectory, { recursive: true });
      if (
        await fs
          .access(record.pdfPath)
          .then(() => true)
          .catch(() => false)
      )
        throw new Error(
          'An archived PDF with that filename already exists. Choose another invoice number.',
        );
      const pdfSha256 = createHash('sha256').update(pdfBytes).digest('hex');
      await fs
        .writeFile(
          this.journalPath,
          JSON.stringify({ version: 1, state: 'prepared', record, pdfSha256 }),
          { flag: 'wx' },
        )
        .catch(async (error: NodeJS.ErrnoException) => {
          if (error.code === 'EEXIST')
            throw new Error(
              'An invoice issue needs recovery before another invoice can be issued.',
            );
          throw error;
        });
      const temporaryPdf = path.join(pdfDirectory, `.${record.id}.tmp`);
      try {
        await fs.writeFile(temporaryPdf, pdfBytes, { flag: 'wx' });
        const handle = await fs.open(temporaryPdf, 'r');
        await handle.sync();
        await handle.close();
        await fs.writeFile(
          this.journalPath,
          JSON.stringify({
            version: 1,
            state: 'pdf-written',
            record,
            pdfSha256,
          }),
        );
        await fs.copyFile(temporaryPdf, record.pdfPath, 1);
        await fs.rm(temporaryPdf, { force: true });
        const records = await this.readRecords();
        if (records.some((item) => item.id === record.id))
          throw new Error('Archive record already exists.');
        const sameNumber = records.filter(
          (item) => item.invoiceNumber === record.invoiceNumber,
        );
        const latest = sameNumber.sort(
          (left, right) => right.revision - left.revision,
        )[0];
        if (
          sameNumber.some((item) => item.revision === record.revision) ||
          (record.revision === 1
            ? latest !== undefined
            : latest?.id !== record.revisionOfInvoiceId ||
              latest.revision + 1 !== record.revision)
        )
          throw new Error(
            'Invoice revision already exists or is out of sequence.',
          );
        const payload = persistedInvoiceArchiveSchema.parse({
          version: 1,
          invoices: [...records, record],
        });
        const tempIndex = `${this.indexPath}.tmp`;
        await fs.writeFile(tempIndex, JSON.stringify(payload, null, 2), {
          flag: 'wx',
        });
        await replaceFile(tempIndex, this.indexPath);
        await fs.writeFile(
          this.journalPath,
          JSON.stringify({
            version: 1,
            state: 'record-committed',
            record,
            pdfSha256,
          }),
        );
        await fs.rm(this.journalPath, { force: true });
      } catch (error) {
        await fs.rm(temporaryPdf, { force: true }).catch(() => undefined);
        throw error;
      }
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  restorePdf(
    id: string,
    pdfBytes: Uint8Array,
  ): Promise<'restored' | 'already_available'> {
    const operation = this.tail.then(async () => {
      await this.recoverInternal();
      const record = (await this.readRecords()).find((item) => item.id === id);
      if (!record) throw new Error('Issued invoice was not found.');
      await fs.mkdir(path.dirname(record.pdfPath), { recursive: true });
      if (await pathExists(record.pdfPath)) return 'already_available';

      const pdfSha256 = createHash('sha256').update(pdfBytes).digest('hex');
      const journal = {
        version: 1 as const,
        state: 'prepared' as const,
        recordId: record.id,
        pdfPath: record.pdfPath,
        pdfSha256,
      };
      const temporaryPdf = path.join(
        path.dirname(record.pdfPath),
        `.${record.id}.restore.tmp`,
      );
      await fs
        .writeFile(this.pdfRepairJournalPath, JSON.stringify(journal), {
          flag: 'wx',
        })
        .catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'EEXIST')
            throw new Error('A PDF recovery needs attention before retrying.');
          throw error;
        });
      await fs.writeFile(temporaryPdf, pdfBytes, { flag: 'wx' });
      const handle = await fs.open(temporaryPdf, 'r');
      await handle.sync();
      await handle.close();
      const journalTempPath = `${this.pdfRepairJournalPath}.tmp`;
      await fs.writeFile(
        journalTempPath,
        JSON.stringify({ ...journal, state: 'pdf-written' }),
      );
      await fs.rename(journalTempPath, this.pdfRepairJournalPath);
      await fs.copyFile(temporaryPdf, record.pdfPath, 1);
      await fs.rm(temporaryPdf, { force: true });
      await fs.rm(this.pdfRepairJournalPath, { force: true });
      return 'restored';
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  deleteInvoice(id: string, deletePdf: boolean): Promise<void> {
    const operation = this.tail.then(async () => {
      await this.recoverInternal();
      const records = await this.readRecords();
      const record = records.find((item) => item.id === id);
      if (!record) throw new Error('Issued invoice was not found.');

      const payload = persistedInvoiceArchiveSchema.parse({
        version: 1,
        invoices: records.filter((item) => item.id !== id),
      });
      const tempIndex = `${this.indexPath}.tmp`;
      await fs.writeFile(tempIndex, JSON.stringify(payload, null, 2), {
        flag: 'wx',
      });
      await replaceFile(tempIndex, this.indexPath);

      if (deletePdf) await fs.rm(record.pdfPath, { force: true });
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  clearIndex(): Promise<void> {
    const operation = this.tail.then(async () => {
      await this.recoverInternal();
      await fs.rm(this.indexPath, { force: true });
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  recover(): Promise<void> {
    const operation = this.tail.then(() => this.recoverInternal());
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  private async recoverInternal(): Promise<void> {
    await this.recoverIssueJournal();
    await this.recoverPdfRepairJournal();
  }
  private async recoverIssueJournal(): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(await fs.readFile(this.journalPath, 'utf8')) as unknown;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new Error('Invoice recovery information is unreadable.');
    }
    const parsedJournal = issueJournalSchema.safeParse(raw);
    if (!parsedJournal.success)
      throw new Error('Invoice recovery information is invalid.');
    const journal = parsedJournal.data;
    const record = journal.record;
    const records = await this.readRecords();
    if (records.some((item) => item.id === record.id)) {
      await fs.rm(this.journalPath, { force: true });
      return;
    }
    const revisions = records.filter(
      (item) => item.invoiceNumber === record.invoiceNumber,
    );
    const latest = revisions.sort(
      (left, right) => right.revision - left.revision,
    )[0];
    if (
      revisions.some((item) => item.revision === record.revision) ||
      (record.revision === 1
        ? latest !== undefined
        : latest?.id !== record.revisionOfInvoiceId ||
          latest.revision + 1 !== record.revision)
    )
      throw new Error(
        'Invoice recovery conflicts with an existing revision and was preserved.',
      );
    const temp = path.join(path.dirname(record.pdfPath), `.${record.id}.tmp`);
    const tempExists = await fs
      .access(temp)
      .then(() => true)
      .catch(() => false);
    const finalExists = await fs
      .access(record.pdfPath)
      .then(() => true)
      .catch(() => false);
    if (journal.state === 'prepared') {
      if (finalExists)
        throw new Error(
          'Invoice recovery found a conflicting PDF and preserved it for review.',
        );
      await fs.rm(temp, { force: true });
      await fs.rm(this.journalPath, { force: true });
      return;
    }
    if (!finalExists && !tempExists)
      throw new Error(
        'An incomplete invoice issue is preserved and needs review.',
      );
    if (tempExists && journal.pdfSha256) {
      const tempHash = createHash('sha256')
        .update(await fs.readFile(temp))
        .digest('hex');
      if (tempHash !== journal.pdfSha256)
        throw new Error(
          'Invoice recovery found an invalid temporary PDF and preserved it for review.',
        );
    }
    if (finalExists) {
      if (journal.pdfSha256) {
        const finalHash = createHash('sha256')
          .update(await fs.readFile(record.pdfPath))
          .digest('hex');
        if (finalHash !== journal.pdfSha256)
          throw new Error(
            'Invoice recovery found a conflicting PDF and preserved it for review.',
          );
      } else if (tempExists) {
        const [tempBytes, finalBytes] = await Promise.all([
          fs.readFile(temp),
          fs.readFile(record.pdfPath),
        ]);
        if (!tempBytes.equals(finalBytes))
          throw new Error(
            'Invoice recovery found a conflicting PDF and preserved it for review.',
          );
      } else {
        throw new Error(
          'Legacy invoice recovery cannot verify the existing PDF and preserved it for review.',
        );
      }
    } else if (tempExists) {
      await fs.copyFile(temp, record.pdfPath, 1);
    }
    const updated = persistedInvoiceArchiveSchema.parse({
      version: 1,
      invoices: [...records, record],
    });
    const indexTemp = `${this.indexPath}.tmp`;
    await fs.writeFile(indexTemp, JSON.stringify(updated, null, 2));
    await replaceFile(indexTemp, this.indexPath);
    await fs.rm(this.journalPath, { force: true });
    await fs.rm(temp, { force: true });
  }
  private async recoverPdfRepairJournal(): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(
        await fs.readFile(this.pdfRepairJournalPath, 'utf8'),
      ) as unknown;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw new Error('PDF recovery information is unreadable.');
    }
    const parsed = pdfRepairJournalSchema.safeParse(raw);
    if (!parsed.success)
      throw new Error('PDF recovery information is invalid.');
    const journal = parsed.data;
    const record = (await this.readRecords()).find(
      (item) => item.id === journal.recordId,
    );
    if (!record || record.pdfPath !== journal.pdfPath)
      throw new Error(
        'PDF recovery does not match its archived invoice and was preserved.',
      );
    const temporaryPdf = path.join(
      path.dirname(journal.pdfPath),
      `.${journal.recordId}.restore.tmp`,
    );
    const tempExists = await pathExists(temporaryPdf);
    const finalExists = await pathExists(journal.pdfPath);
    if (journal.state === 'prepared') {
      if (finalExists)
        throw new Error(
          'PDF recovery found a conflicting file and preserved it.',
        );
      await fs.rm(temporaryPdf, { force: true });
      await fs.rm(this.pdfRepairJournalPath, { force: true });
      return;
    }
    if (!tempExists && !finalExists)
      throw new Error(
        'An incomplete PDF recovery is preserved and needs retry.',
      );
    if (tempExists) {
      const tempHash = createHash('sha256')
        .update(await fs.readFile(temporaryPdf))
        .digest('hex');
      if (tempHash !== journal.pdfSha256)
        throw new Error(
          'PDF recovery found invalid temporary bytes and preserved them.',
        );
    }
    if (finalExists) {
      const finalHash = createHash('sha256')
        .update(await fs.readFile(journal.pdfPath))
        .digest('hex');
      if (finalHash !== journal.pdfSha256)
        throw new Error(
          'PDF recovery found a conflicting file and preserved it.',
        );
    } else {
      await fs.copyFile(temporaryPdf, journal.pdfPath, 1);
    }
    await fs.rm(temporaryPdf, { force: true });
    await fs.rm(this.pdfRepairJournalPath, { force: true });
  }
  private async readRecords(): Promise<IssuedInvoice[]> {
    try {
      const parsed = persistedInvoiceArchiveSchema.parse(
        JSON.parse(await fs.readFile(this.indexPath, 'utf8')) as unknown,
      );
      return parsed.invoices;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new Error(
        'The issued invoice archive index is invalid and has been preserved.',
      );
    }
  }
}
async function pathExists(filePath: string): Promise<boolean> {
  return fs
    .access(filePath)
    .then(() => true)
    .catch(() => false);
}

function samePath(left: string, right: string): boolean {
  const resolvedLeft = path.resolve(left);
  const resolvedRight = path.resolve(right);
  return process.platform === 'win32'
    ? resolvedLeft.toLocaleLowerCase('en-US') ===
        resolvedRight.toLocaleLowerCase('en-US')
    : resolvedLeft === resolvedRight;
}

async function replaceFile(temporaryPath: string, destinationPath: string) {
  if (process.platform !== 'win32') {
    await fs.rename(temporaryPath, destinationPath);
    return;
  }
  const previousPath = `${destinationPath}.${randomUUID()}.previous`;
  try {
    await fs.rename(destinationPath, previousPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  try {
    await fs.rename(temporaryPath, destinationPath);
  } catch (error) {
    await fs.rename(previousPath, destinationPath).catch(() => undefined);
    throw error;
  }
  await fs.rm(previousPath, { force: true });
}
