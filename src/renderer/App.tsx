import { useEffect, useRef, useState } from 'react';
import type { Customer } from '../shared/domain/customer';
import { AppShell } from './components/AppShell';
import { CustomerForm } from './components/CustomerForm';
import { CustomerList } from './components/CustomerList';
import { ErrorMessage } from './components/ErrorMessage';
import { SettingsForm } from './components/SettingsForm';
import { useCustomers } from './hooks/useCustomers';
import { useSettings } from './hooks/useSettings';
import { useInvoiceDraft } from './hooks/useInvoiceDraft';
import { InvoiceWorkspace } from './components/InvoiceWorkspace';
import type { IssuedInvoice } from '../shared/domain/issuedInvoice';
import { issuedInvoiceSchema } from '../shared/validation/issuedInvoiceValidation';
import { InvoiceArchive } from './components/InvoiceArchive';
import type { IssueIssue } from '../shared/invoice/issueValidation';

type Page = 'customers' | 'settings' | 'invoice' | 'archive';
export default function App(): JSX.Element {
  const isPrintRoute =
    new URLSearchParams(window.location.search).get('printInvoice') === '1';
  const isBatchPrintRoute =
    new URLSearchParams(window.location.search).get('printInvoices') === '1';
  return isBatchPrintRoute ? (
    <InvoiceBatchPrint />
  ) : isPrintRoute ? (
    <InvoicePrint />
  ) : (
    <MainApp />
  );
}

function toPrintDraft(printInvoice: IssuedInvoice) {
  return {
    id: printInvoice.id,
    invoiceDate: printInvoice.invoiceDate,
    dueDate: printInvoice.dueDate,
    currency: printInvoice.currency,
    suggestedNumber: printInvoice.invoiceNumber,
    customerId: printInvoice.recipient.id,
    customer: printInvoice.recipient,
    sender: {
      ...printInvoice.sender,
      logoDataUrl: printInvoice.sender.logoDataUrl ?? null,
    },
    lines: printInvoice.lines,
    template: printInvoice.template,
    notes: printInvoice.notes,
    invoiceClosingLine: printInvoice.invoiceClosingLine,
    invoiceFooter: printInvoice.invoiceFooter,
    dueDateMode: 'manual' as const,
  };
}

function InvoicePrint(): JSX.Element {
  const [printInvoice, setPrintInvoice] = useState<IssuedInvoice | null>(null);
  useEffect(() => {
    window.__setPrintInvoice = (serialized) => {
      try {
        const parsed = issuedInvoiceSchema.safeParse(
          JSON.parse(serialized) as unknown,
        );
        if (parsed.success) setPrintInvoice(parsed.data);
      } catch {
        setPrintInvoice(null);
      }
    };
    return () => {
      delete window.__setPrintInvoice;
    };
  }, []);
  if (!printInvoice) return <p>Preparing invoice for print…</p>;
  return (
    <InvoiceWorkspace
      draft={toPrintDraft(printInvoice)}
      customers={[printInvoice.recipient]}
      onChange={() => undefined}
      onAddLine={() => undefined}
      error={null}
      printOnly
    />
  );
}

function InvoiceBatchPrint(): JSX.Element {
  const [printInvoices, setPrintInvoices] = useState<IssuedInvoice[]>([]);
  useEffect(() => {
    window.__setPrintInvoices = (serialized) => {
      try {
        const parsed = issuedInvoiceSchema
          .array()
          .safeParse(JSON.parse(serialized) as unknown);
        if (parsed.success) setPrintInvoices(parsed.data);
      } catch {
        setPrintInvoices([]);
      }
    };
    return () => {
      delete window.__setPrintInvoices;
    };
  }, []);
  if (printInvoices.length === 0) return <p>Preparing invoices for print…</p>;
  return (
    <div className="invoice-print-batch">
      {printInvoices.map((printInvoice) => (
        <div className="invoice-print-document" key={printInvoice.id}>
          <InvoiceWorkspace
            draft={toPrintDraft(printInvoice)}
            customers={[printInvoice.recipient]}
            onChange={() => undefined}
            onAddLine={() => undefined}
            error={null}
            printOnly
          />
        </div>
      ))}
    </div>
  );
}

function MainApp(): JSX.Element {
  const [page, setPage] = useState<Page>('customers');
  const [editing, setEditing] = useState<Customer | null | undefined>(
    undefined,
  );
  const settings = useSettings();
  const customerState = useCustomers();
  const invoice = useInvoiceDraft(
    settings.settings,
    customerState.customers,
    !settings.loading && !customerState.loading,
  );
  const [issuing, setIssuing] = useState(false);
  const [issueMessage, setIssueMessage] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<IssueIssue[]>([]);
  const [recentlyIssuedInvoiceId, setRecentlyIssuedInvoiceId] = useState<
    string | null
  >(null);
  const transactionId = useRef<string | null>(null);
  const openInvoiceTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (openInvoiceTimer.current !== null)
        window.clearTimeout(openInvoiceTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (settings.loading) return;
    if (settings.settings.appearance === 'system')
      delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = settings.settings.appearance;
  }, [settings.loading, settings.settings.appearance]);

  async function chooseCsv() {
    customerState.setError(null);
    const result = await window.invoicing.selectCsv();
    if (!result.ok) {
      customerState.setError(result.error.message);
      customerState.setErrorCode(result.error.code);
      customerState.setDialectAmbiguous(
        result.error.code === 'dialect_ambiguous',
      );
    } else if (result.value) {
      settings.setSettings({ ...settings.settings, csvPath: result.value });
      await customerState.refresh();
    }
  }
  async function chooseArchive() {
    const result = await window.invoicing.selectArchiveFolder();
    if (!result.ok) settings.setError(result.error.message);
    else if (result.value)
      settings.setSettings({ ...settings.settings, archivePath: result.value });
  }
  async function openRepository() {
    const result = await window.invoicing.openRepository();
    if (!result.ok) settings.setError(result.error.message);
    else settings.setError(null);
  }
  async function chooseLogo() {
    const result = await window.invoicing.selectInvoiceLogo();
    if (!result.ok) settings.setError(result.error.message);
    else if (result.value)
      settings.setSettings({
        ...settings.settings,
        company: { ...settings.settings.company, logoDataUrl: result.value },
      });
  }
  async function clearInvoiceArchive(): Promise<boolean> {
    const confirmed = window.confirm(
      'Delete the issued invoice list? This permanently deletes invoice records and details from the app. Archived PDF files will remain in the archive folder. Clearing the list may allow old invoice numbers to be reused. This cannot be undone.',
    );
    if (!confirmed) return false;
    try {
      const result = await window.invoicing.clearInvoiceArchive();
      if (!result.ok) {
        settings.setError(result.error.message);
        return false;
      }
      settings.setError(null);
      return true;
    } catch {
      settings.setError(
        'Could not delete the issued invoice list. Check app data access and try again.',
      );
      return false;
    }
  }
  async function chooseDelimiter(delimiter: ',' | ';' | '\t') {
    await customerState.refresh(delimiter);
  }
  async function createCustomerCsv() {
    const result = await window.invoicing.createCustomerCsv();
    if (!result.ok) {
      customerState.setError(result.error.message);
      customerState.setErrorCode(result.error.code);
      return;
    }
    if (!result.value) return;
    customerState.setError(null);
    customerState.setErrorCode(null);
    settings.setSettings((current) => ({
      ...current,
      csvPath: result.value,
    }));
    await customerState.refresh();
  }
  async function initializeEmptyCustomerCsv() {
    const result = await window.invoicing.initializeEmptyCustomerCsv();
    if (!result.ok) {
      customerState.setError(result.error.message);
      customerState.setErrorCode(result.error.code);
      return;
    }
    if (!result.value) return;
    customerState.setError(null);
    customerState.setErrorCode(null);
    settings.setSettings((current) => ({
      ...current,
      csvPath: result.value,
    }));
    await customerState.refresh();
  }
  async function changeAppearance(appearance: 'system' | 'light' | 'dark') {
    const persisted = settings.settings.appearance;
    settings.setSettings({ ...settings.settings, appearance });
    const result = await window.invoicing.setAppearance(appearance);
    if (result.ok)
      settings.setSettings((current) => ({
        ...current,
        appearance: result.value,
      }));
    else {
      settings.setSettings((current) => ({
        ...current,
        appearance: persisted,
      }));
      settings.setError(result.error.message);
    }
  }
  async function saveSettings(): Promise<boolean> {
    const saved = await settings.save(settings.settings);
    if (saved && settings.settings.csvPath) await customerState.refresh();
    return saved;
  }
  async function saveCustomer(customer: Customer) {
    return customerState.save(customer);
  }
  async function deleteCustomer(customer: Customer) {
    if (
      window.confirm(
        `Delete ${customer.name} from the selected CSV? This cannot be undone from the app.`,
      )
    )
      await customerState.remove(customer.id);
  }
  async function issueInvoice() {
    if (!invoice.draft || issuing) return;
    setIssuing(true);
    setServerIssues([]);
    setIssueMessage('Validating and creating the invoice…');
    transactionId.current ??= crypto.randomUUID();
    let result = await window.invoicing.issueInvoice({
      draft: invoice.draft,
      transactionId: transactionId.current,
      confirmRevision: Boolean(invoice.draft.editingInvoiceId),
    });
    setIssuing(false);
    if (!result.ok) {
      setIssueMessage(result.error.message);
      setServerIssues(result.error.issues ?? []);
      return;
    }
    const updatedSettings = await window.invoicing.getSettings();
    if (updatedSettings.ok) {
      settings.setSettings(updatedSettings.value);
      invoice.rotateDraft(updatedSettings.value);
    } else {
      await settings.refresh();
      invoice.rotateDraft();
    }
    transactionId.current = null;
    setIssueMessage(`Invoice ${result.value.invoiceNumber} was issued.`);
    setRecentlyIssuedInvoiceId(result.value.id);
    if (openInvoiceTimer.current !== null)
      window.clearTimeout(openInvoiceTimer.current);
    openInvoiceTimer.current = window.setTimeout(() => {
      setRecentlyIssuedInvoiceId(null);
      openInvoiceTimer.current = null;
    }, 10_000);
  }
  async function openRecentlyIssuedInvoice() {
    if (!recentlyIssuedInvoiceId) return;
    const result = await window.invoicing.openInvoicePdf(
      recentlyIssuedInvoiceId,
    );
    if (!result.ok) setIssueMessage(result.error.message);
  }
  async function loadArchivedInvoice(id: string) {
    if (
      invoice.draft &&
      !window.confirm(
        'Load this archived invoice for editing? The current invoice draft will be discarded.',
      )
    )
      return;
    const result = await window.invoicing.readInvoice(id);
    if (!result.ok) {
      setIssueMessage(result.error.message);
      return;
    }
    const record = result.value;
    invoice.update({
      id: crypto.randomUUID(),
      editingInvoiceId: record.id,
      customer: record.recipient,
      customerId: record.recipient.id,
      sender: record.sender,
      lines: record.lines.map((line) => ({
        ...structuredClone(line),
        serviceDate: line.serviceDate ?? record.invoiceDate,
      })),
      currency: record.currency,
      invoiceDate: record.invoiceDate,
      dueDate: record.dueDate,
      suggestedNumber: record.invoiceNumber,
      template: record.template,
      notes: record.notes,
      invoiceClosingLine: record.invoiceClosingLine,
      invoiceFooter: record.invoiceFooter,
      dueDateMode: 'manual',
    });
    setPage('invoice');
    setIssueMessage(`Editing archived invoice ${record.invoiceNumber}.`);
  }

  return (
    <AppShell
      active={page}
      onNavigate={setPage}
      appearance={settings.settings.appearance}
      onAppearanceChange={changeAppearance}
    >
      {customerState.error && customerState.errorCode !== 'csv_empty' && (
        <ErrorMessage
          message={customerState.error}
          onReload={
            customerState.conflict
              ? () => void customerState.reload()
              : undefined
          }
        />
      )}
      {customerState.dialectAmbiguous && (
        <section className="dialect-choice" aria-labelledby="dialect-heading">
          <h2 id="dialect-heading">Choose the CSV delimiter</h2>
          <p>
            Choose the character that separates columns in your customer file.
          </p>
          <div className="button-row">
            {(
              [
                ['Comma', ','],
                ['Semicolon', ';'],
                ['Tab', '\t'],
              ] as const
            ).map(([label, delimiter]) => (
              <button
                key={label}
                type="button"
                className="secondary"
                onClick={() => void chooseDelimiter(delimiter)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}
      {page === 'invoice' ? (
        <InvoiceWorkspace
          draft={invoice.draft}
          customers={customerState.customers}
          settings={settings.settings}
          onChange={invoice.update}
          onAddLine={invoice.addLine}
          onApplyDefaultDueDate={invoice.applyDefaultDueDate}
          error={invoice.error}
          onIssue={() => void issueInvoice()}
          recentlyIssuedInvoiceId={recentlyIssuedInvoiceId}
          onOpenIssuedInvoice={() => void openRecentlyIssuedInvoice()}
          issuing={issuing}
          issueMessage={issueMessage}
          issueIssues={serverIssues}
          onOpenSettings={() => setPage('settings')}
        />
      ) : page === 'archive' ? (
        <InvoiceArchive onEdit={(id) => void loadArchivedInvoice(id)} />
      ) : page === 'settings' ? (
        <SettingsForm
          settings={settings.settings}
          loading={settings.loading}
          saving={settings.saving}
          error={settings.error}
          saved={settings.saved}
          onChange={settings.setSettings}
          onSave={saveSettings}
          onClearArchive={clearInvoiceArchive}
          onSelectArchive={() => void chooseArchive()}
          onSelectLogo={() => void chooseLogo()}
          onOpenRepository={() => void openRepository()}
        />
      ) : editing !== undefined &&
        !customerState.requiresDefaultRateMigration ? (
        <CustomerForm
          initial={editing ?? undefined}
          saving={customerState.saving}
          onCancel={() => setEditing(undefined)}
          onSave={saveCustomer}
        />
      ) : (
        <CustomerList
          customers={customerState.customers}
          csvPath={settings.settings.csvPath}
          loading={customerState.loading}
          onAdd={() => setEditing(null)}
          onEdit={setEditing}
          onDelete={(customer) => void deleteCustomer(customer)}
          onSelectCsv={() => void chooseCsv()}
          onCreateCsv={() => void createCustomerCsv()}
          canInitializeEmptyCsv={customerState.errorCode === 'csv_empty'}
          onInitializeEmptyCsv={() => void initializeEmptyCustomerCsv()}
          onReload={() => void customerState.reload()}
          requiresDefaultRateMigration={
            customerState.requiresDefaultRateMigration
          }
          onMigrateDefaultRate={() => void customerState.migrateDefaultRate()}
          saving={customerState.saving}
        />
      )}
    </AppShell>
  );
}
