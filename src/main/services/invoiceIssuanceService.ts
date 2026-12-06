import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { InvoiceDraft } from '../../shared/domain/invoice';
import type { IssuedInvoice } from '../../shared/domain/issuedInvoice';
import { calculateLineAmount } from '../../shared/invoice/money';
import { validateIssueDraft } from '../../shared/invoice/issueValidation';
import type { Settings } from '../../shared/domain/settings';
import type { SettingsStore } from './settingsStore';
import type { DraftStore } from './draftStore';
import { InvoiceArchiveStore } from './invoiceArchiveStore';
import { createQrBillPdf } from './qrBillService';
import { appendQrBillPage } from './pdfAssemblyService';

export type InvoicePdfRenderer = (
  invoice: IssuedInvoice,
) => Promise<Uint8Array>;
export class InvoiceIssueError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly issues?: import('../../shared/invoice/issueValidation').IssueIssue[],
  ) {
    super(message);
    this.name = 'InvoiceIssueError';
  }
}
export class InvoiceIssuanceService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly settings: SettingsStore,
    private readonly drafts: DraftStore,
    private readonly archive: InvoiceArchiveStore,
    private readonly renderInvoice: InvoicePdfRenderer,
  ) {}

  recreateArchivedPdf(id: string): Promise<'restored' | 'already_available'> {
    const operation = this.tail.then(async () => {
      await this.archive.recover();
      const entry = (await this.archive.list()).find((item) => item.id === id);
      if (!entry) throw new Error('Issued invoice was not found.');
      if (entry.pdfAvailable) return 'already_available';
      const record = await this.archive.read(id);
      const invoicePdf = await this.renderInvoice(record);
      const qrPdf = await createQrBillPdf(record);
      const assembled = await appendQrBillPage(invoicePdf, qrPdf);
      return this.archive.restorePdf(record.id, assembled.bytes);
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }

  issue(
    draft: InvoiceDraft,
    numberOverride?: string,
    replacesInvoiceId: string | null = null,
    transactionId: string = randomUUID(),
    confirmRevision = false,
  ): Promise<IssuedInvoice> {
    const operation = this.tail.then(async () => {
      await this.archive.recover();
      const previous = await this.archive.findTransaction(transactionId);
      if (previous) {
        const settings = await this.settings.load();
        await advanceSequence(settings, previous.invoiceNumber, this.settings);
        const currentDraft = await this.drafts.load();
        if (currentDraft?.id === previous.sourceDraftId)
          await this.drafts.clear();
        return previous;
      }
      const currentDraft = await this.drafts.load();
      if (!currentDraft || currentDraft.id !== draft.id)
        throw new InvoiceIssueError(
          'The invoice draft changed. Save it and try again.',
          'draft_changed',
        );
      const settings = await this.settings.load();
      const invoiceNumber = (
        numberOverride?.trim() || draft.suggestedNumber
      ).trim();
      const validation = validateIssueDraft(draft, invoiceNumber);
      if (!validation.valid || !validation.totalCents)
        throw new InvoiceIssueError(
          validation.issues.map((item) => item.message).join(' '),
          'validation',
          validation.issues,
        );
      if (replacesInvoiceId && !(await this.archive.read(replacesInvoiceId)))
        throw new InvoiceIssueError(
          'Replacement invoice target was not found.',
          'replacement_missing',
        );
      const editSource = draft.editingInvoiceId
        ? await this.archive.read(draft.editingInvoiceId).catch(() => null)
        : null;
      if (draft.editingInvoiceId && !editSource)
        throw new InvoiceIssueError(
          'The archived invoice selected for editing was not found.',
          'revision_source_missing',
        );
      if (editSource && editSource.invoiceNumber !== invoiceNumber)
        throw new InvoiceIssueError(
          'The invoice number is fixed while editing an archived version. Use the proposal to start a new invoice.',
          'revision_number_locked',
        );
      const priorNumber = await this.archive.findLatestRevision(invoiceNumber);
      if (!editSource && priorNumber && sameDraftSnapshot(priorNumber, draft)) {
        await advanceSequence(
          settings,
          priorNumber.invoiceNumber,
          this.settings,
        );
        const activeDraft = await this.drafts.load();
        if (activeDraft?.id === priorNumber.sourceDraftId)
          await this.drafts.clear();
        return priorNumber;
      }
      if (editSource && !priorNumber)
        throw new InvoiceIssueError(
          'The archived invoice revision is no longer available.',
          'revision_source_missing',
        );
      if (priorNumber && editSource && !confirmRevision)
        throw new InvoiceIssueError(
          `Invoice ${invoiceNumber} already exists. Confirm to create version ${priorNumber.revision + 1}.`,
          'revision_confirmation_required',
        );
      if (priorNumber && !editSource)
        throw new InvoiceIssueError(
          'That invoice number has already been issued. Choose another number.',
          'duplicate_number',
        );
      if (!settings.archivePath)
        throw new InvoiceIssueError(
          'Choose an archive folder in Settings before issuing.',
          'archive_folder_missing',
        );
      const lineTotals = draft.lines.map(
        (line) => calculateLineAmount(line.hours, line.rate).cents!,
      );
      const record: IssuedInvoice = {
        schemaVersion: 1,
        revision: priorNumber ? priorNumber.revision + 1 : 1,
        revisionOfInvoiceId: priorNumber?.id ?? null,
        id: randomUUID(),
        transactionId,
        sourceDraftId: draft.id,
        invoiceNumber,
        issuedAt: new Date().toISOString(),
        invoiceDate: draft.invoiceDate,
        dueDate: draft.dueDate,
        currency: draft.currency,
        sender: structuredClone(draft.sender),
        recipient: structuredClone(draft.customer!),
        lines: draft.lines.map(
          ({ rateManuallyEdited: _rateManuallyEdited, ...line }) => ({
            ...structuredClone(line),
            serviceDate: line.serviceDate ?? draft.invoiceDate,
          }),
        ),
        lineTotalsCents: lineTotals,
        totalCents: validation.totalCents,
        template: draft.template,
        notes: draft.notes,
        invoiceClosingLine: draft.invoiceClosingLine,
        invoiceFooter: draft.invoiceFooter,
        pdfPath: path.join(
          settings.archivePath,
          `${invoiceNumber.replace(/[^\p{L}\p{N}._-]+/gu, '_')}${priorNumber ? `-v${priorNumber.revision + 1}` : ''}.pdf`,
        ),
        replacesInvoiceId,
      };
      const invoicePdf = await this.renderInvoice(record);
      const qrPdf = await createQrBillPdf(record);
      const assembled = await appendQrBillPage(invoicePdf, qrPdf);
      await this.archive.commit(record, assembled.bytes);
      await advanceSequence(settings, invoiceNumber, this.settings);
      await this.drafts.clear();
      return record;
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
}
function sameDraftSnapshot(
  record: IssuedInvoice,
  draft: InvoiceDraft,
): boolean {
  return (
    record.sourceDraftId === draft.id &&
    draft.editingInvoiceId == null &&
    record.invoiceDate === draft.invoiceDate &&
    record.dueDate === draft.dueDate &&
    record.currency === draft.currency &&
    record.template === draft.template &&
    record.notes === draft.notes &&
    record.invoiceClosingLine === draft.invoiceClosingLine &&
    record.invoiceFooter === draft.invoiceFooter &&
    JSON.stringify(record.sender) === JSON.stringify(draft.sender) &&
    JSON.stringify(record.recipient) === JSON.stringify(draft.customer) &&
    JSON.stringify(record.lines) === JSON.stringify(draft.lines)
  );
}
async function advanceSequence(
  settings: Settings,
  invoiceNumber: string,
  store: SettingsStore,
): Promise<void> {
  const sequence = parseNumberSequence(invoiceNumber, settings);
  if (sequence !== null && sequence >= settings.nextSequence)
    await store.savePreferences({ ...settings, nextSequence: sequence + 1 });
}
function parseNumberSequence(
  number: string,
  settings: Settings,
): number | null {
  const match = new RegExp(
    `^${escapeRegExp(settings.invoicePrefix)}${escapeRegExp(settings.invoiceYear)}-(\\d+)$`,
  ).exec(number);
  return match ? Number(match[1]) : null;
}
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
