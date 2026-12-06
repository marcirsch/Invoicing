import { useEffect, useRef, useState } from 'react';
import type { Customer } from '../../shared/domain/customer';
import type { InvoiceDraft } from '../../shared/domain/invoice';
import type { Settings } from '../../shared/domain/settings';
import { addCalendarDays, localDateToIso } from '../../shared/invoice/dates';
import { isIsoDate } from '../../shared/invoice/dates';
import { createInvoiceNumberProposal } from '../../shared/invoice/numbering';
import {
  createServiceLine,
  reconcileCustomerChangeLines,
} from '../invoice/serviceLineActions';

function createDraft(settings: Settings, customers: Customer[]): InvoiceDraft {
  const date = localDateToIso();
  const customer = customers[0] ?? null;
  return {
    id: crypto.randomUUID(),
    invoiceDate: date,
    dueDate: addCalendarDays(
      date,
      validPaymentTerm(settings.paymentTermDays)
        ? settings.paymentTermDays
        : 30,
    ),
    currency: settings.currency,
    suggestedNumber: createInvoiceNumberProposal(settings),
    customerId: customer?.id ?? null,
    customer,
    sender: settings.company,
    lines: [],
    template: 'classic',
    notes: '',
    invoiceClosingLine: settings.invoiceClosingLine,
    invoiceFooter: settings.invoiceFooter,
    dueDateMode: 'automatic',
    editingInvoiceId: null,
  };
}
function validPaymentTerm(days: number): boolean {
  return Number.isInteger(days) && days >= 0 && days <= 3650;
}
export function useInvoiceDraft(
  settings: Settings,
  customers: Customer[],
  ready: boolean,
) {
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const previousProposal = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void window.invoicing.loadDraft().then((result) => {
      if (!active) return;
      if (result.ok) setDraft(result.value ?? createDraft(settings, customers));
      else setError(result.error.message);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [ready]);
  const proposal = createInvoiceNumberProposal(settings);
  useEffect(() => {
    if (!ready || loading || error || !draft) return;
    const shouldReconcile =
      previousProposal.current === null ||
      previousProposal.current !== proposal;
    previousProposal.current = proposal;
    if (
      !shouldReconcile ||
      draft.editingInvoiceId ||
      draft.suggestedNumber === proposal
    )
      return;
    setDraft((current) =>
      current && current.suggestedNumber !== proposal
        ? { ...current, suggestedNumber: proposal }
        : current,
    );
  }, [ready, loading, error, draft, proposal]);
  useEffect(() => {
    if (!draft || loading || error) return;
    const timeout = window.setTimeout(() => {
      void window.invoicing.saveDraft(draft).then((result) => {
        if (!result.ok) setError(result.error.message);
      });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [draft, loading, error]);
  function update(change: Partial<InvoiceDraft>) {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, ...change };
      if (change.customerId !== undefined) {
        const customer = change.customer ?? null;
        next.lines = reconcileCustomerChangeLines(
          current.lines,
          change.lines,
          current.customerId,
          change.customerId,
          customer?.defaultRate ?? '',
          settings.useCustomerDefaultRate,
        );
      }
      if (
        change.invoiceDate !== undefined &&
        change.invoiceDate !== current.invoiceDate &&
        current.dueDateMode === 'automatic' &&
        isIsoDate(change.invoiceDate) &&
        validPaymentTerm(settings.paymentTermDays)
      )
        next.dueDate = addCalendarDays(
          change.invoiceDate,
          settings.paymentTermDays,
        );
      if (change.dueDate !== undefined && change.dueDate !== current.dueDate)
        next.dueDateMode = 'manual';
      return next;
    });
  }
  function applyDefaultDueDate() {
    if (
      !draft ||
      !isIsoDate(draft.invoiceDate) ||
      !validPaymentTerm(settings.paymentTermDays)
    )
      return;
    setDraft({
      ...draft,
      dueDate: addCalendarDays(draft.invoiceDate, settings.paymentTermDays),
      dueDateMode: 'automatic',
    });
  }
  useEffect(() => {
    if (!draft || draft.editingInvoiceId) return;
    if (
      JSON.stringify(draft.sender) === JSON.stringify(settings.company) &&
      draft.invoiceClosingLine === settings.invoiceClosingLine &&
      draft.invoiceFooter === settings.invoiceFooter
    )
      return;
    setDraft((current) =>
      current
        ? {
            ...current,
            sender: settings.company,
            invoiceClosingLine: settings.invoiceClosingLine,
            invoiceFooter: settings.invoiceFooter,
          }
        : current,
    );
  }, [
    draft,
    settings.company,
    settings.invoiceClosingLine,
    settings.invoiceFooter,
  ]);
  useEffect(() => {
    if (
      !draft ||
      draft.dueDateMode !== 'automatic' ||
      !isIsoDate(draft.invoiceDate) ||
      !validPaymentTerm(settings.paymentTermDays)
    )
      return;
    const dueDate = addCalendarDays(
      draft.invoiceDate,
      settings.paymentTermDays,
    );
    if (draft.dueDate !== dueDate)
      setDraft((current) => (current ? { ...current, dueDate } : current));
  }, [
    draft?.invoiceDate,
    draft?.dueDateMode,
    draft?.editingInvoiceId,
    draft?.dueDate,
    settings.paymentTermDays,
  ]);
  function addLine() {
    const previous = draft?.lines.at(-1);
    const line = createServiceLine(
      crypto.randomUUID(),
      settings.serviceTemplate.enabled ? settings.serviceTemplate : null,
      previous,
      draft?.invoiceDate ?? '',
      localDateToIso(),
      {
        useCustomerDefaultRate: settings.useCustomerDefaultRate,
        customerRate: draft?.customer?.defaultRate ?? '',
        templateRate: settings.serviceTemplate.rate,
      },
    );
    update({ lines: [...(draft?.lines ?? []), line] });
  }
  function rotateDraft(nextSettings = settings) {
    setDraft(createDraft(nextSettings, customers));
  }
  return {
    draft,
    update,
    addLine,
    applyDefaultDueDate,
    loading,
    error,
    setError,
    rotateDraft,
  };
}
