import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InvoiceArchiveEntry } from '../../shared/domain/issuedInvoice';
import {
  groupInvoiceArchiveEntries,
  isValidInvoiceArchiveDateRange,
} from './invoiceArchiveGrouping';
import type { InvoiceArchiveDateFilter } from './invoiceArchiveGrouping';
import {
  reconcileArchiveSelection,
  toggleArchiveSelection,
  toggleVisibleArchiveSelection,
} from './invoiceArchiveSelection';

function showArchiveActionsPopover(
  popover: HTMLElement,
  trigger: HTMLButtonElement,
  onDismiss: () => void,
): void {
  popover.style.left = '0px';
  popover.style.top = '0px';
  popover.showPopover();

  const positionPopover = () => {
    if (!popover.matches(':popover-open')) return;

    const triggerBounds = trigger.getBoundingClientRect();
    const popoverBounds = popover.getBoundingClientRect();
    const viewportPadding = 8;
    const gap = 4;
    const maxLeft = Math.max(
      viewportPadding,
      window.innerWidth - popoverBounds.width - viewportPadding,
    );
    let left = triggerBounds.right - popoverBounds.width;
    if (left < viewportPadding) left = triggerBounds.left;
    left = Math.min(Math.max(left, viewportPadding), maxLeft);

    const maxTop = Math.max(
      viewportPadding,
      window.innerHeight - popoverBounds.height - viewportPadding,
    );
    let top = triggerBounds.bottom + gap;
    if (top > maxTop) top = triggerBounds.top - popoverBounds.height - gap;
    top = Math.min(Math.max(top, viewportPadding), maxTop);

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  };

  const removePositionListeners = () => {
    window.removeEventListener('scroll', positionPopover, true);
    window.removeEventListener('resize', positionPopover);
    popover.removeEventListener('toggle', handleToggle);
  };
  const handleToggle = () => {
    if (!popover.matches(':popover-open')) {
      if (popover.contains(document.activeElement)) trigger.focus();
      removePositionListeners();
      onDismiss();
    }
  };

  positionPopover();
  window.addEventListener('scroll', positionPopover, true);
  window.addEventListener('resize', positionPopover);
  popover.addEventListener('toggle', handleToggle);
}

export function InvoiceArchive({
  onEdit,
}: {
  onEdit(id: string): void;
}): JSX.Element {
  const [entries, setEntries] = useState<InvoiceArchiveEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<InvoiceArchiveDateFilter>({
    type: 'all',
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftEndDate, setDraftEndDate] = useState('');
  const [openActionsId, setOpenActionsId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceArchiveEntry | null>(
    null,
  );
  const [deletePdf, setDeletePdf] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [printing, setPrinting] = useState(false);
  const selectVisibleRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const closeOpenPopovers = () => {
      document
        .querySelectorAll<HTMLElement>('.archive-menu-content:popover-open')
        .forEach((popover) => popover.hidePopover());
    };

    closeOpenPopovers();
    return closeOpenPopovers;
  }, []);
  useLayoutEffect(() => {
    if (!filterOpen) return;
    const popover = document.getElementById('archive-date-filter-popover');
    const trigger = filterTriggerRef.current;
    if (!popover || !trigger) return;

    showArchiveActionsPopover(popover, trigger, () => {
      setFilterOpen(false);
      setCustomRangeOpen(false);
      setDraftStartDate('');
      setDraftEndDate('');
    });
    return () => {
      if (popover.matches(':popover-open')) popover.hidePopover();
    };
  }, [filterOpen]);
  async function refresh() {
    const result = await window.invoicing.listInvoices();
    if (result.ok) {
      setEntries(result.value);
      setSelectedIds((current) =>
        reconcileArchiveSelection(
          current,
          result.value.map((entry) => entry.id),
        ),
      );
      setError(null);
    } else setError(result.error.message);
  }
  async function restorePdf(entry: InvoiceArchiveEntry) {
    if (
      entry.pdfAvailable ||
      !window.confirm(
        `Recreate the missing PDF for invoice ${entry.invoiceNumber}?`,
      )
    )
      return;
    setRestoringId(entry.id);
    setError(null);
    setActionMessage(`Recreating PDF for ${entry.invoiceNumber}…`);
    let result: Awaited<ReturnType<typeof window.invoicing.recreateInvoicePdf>>;
    try {
      result = await window.invoicing.recreateInvoicePdf(entry.id);
    } finally {
      setRestoringId(null);
    }
    if (!result.ok) {
      setActionMessage(null);
      setError(result.error.message);
      return;
    }
    await refresh();
    setActionMessage(
      result.value === 'restored'
        ? `PDF for ${entry.invoiceNumber} is available.`
        : `PDF for ${entry.invoiceNumber} was already available.`,
    );
  }
  async function printInvoices(ids: string[]) {
    if (ids.length === 0 || printing) return;
    setPrinting(true);
    setError(null);
    setActionMessage(null);
    try {
      const result = await window.invoicing.printInvoices(ids);
      if (!result.ok) setError(result.error.message);
      else
        setActionMessage(
          result.value === 'cancelled'
            ? 'Printing canceled.'
            : `Sent ${ids.length} ${ids.length === 1 ? 'invoice' : 'invoices'} to the print dialog.`,
        );
    } catch {
      setError(
        'Could not print the selected invoices. Check the printer and try again.',
      );
    } finally {
      setPrinting(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (deleteTarget && dialog && !dialog.open) dialog.showModal();
  }, [deleteTarget]);

  async function deleteInvoice() {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    setError(null);
    setActionMessage(null);
    try {
      const result = await window.invoicing.deleteInvoice(target.id, deletePdf);
      if (!result.ok) {
        await refresh();
        setError(result.error.message);
        return;
      }
      deleteDialogRef.current?.close();
      await refresh();
      setActionMessage(
        `Invoice ${target.invoiceNumber} was deleted${deletePdf ? ' with its PDF' : ''}.`,
      );
    } catch {
      await refresh();
      setError(`Could not delete invoice ${target.invoiceNumber}.`);
    } finally {
      setDeleting(false);
    }
  }
  useLayoutEffect(() => {
    if (openActionsId === null) return;

    const encodedId = encodeURIComponent(openActionsId);
    const popover = document.getElementById(`archive-actions-${encodedId}`);
    const trigger = document.getElementById(
      `archive-actions-trigger-${encodedId}`,
    ) as HTMLButtonElement | null;
    if (!popover || !trigger) return;

    showArchiveActionsPopover(popover, trigger, () => {
      setOpenActionsId((currentId) =>
        currentId === openActionsId ? null : currentId,
      );
    });

    return () => {
      if (popover.matches(':popover-open')) popover.hidePopover();
    };
  }, [openActionsId]);

  const groups = groupInvoiceArchiveEntries(entries, searchQuery, dateFilter);
  const visibleEntries = groups.flatMap((group) => group.entries);
  const visibleIds = visibleEntries.map((entry) => entry.id);
  const selectedVisibleCount = visibleIds.filter((id) =>
    selectedIds.has(id),
  ).length;
  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;
  const missingPdfCount = visibleEntries.filter(
    (entry) => !entry.pdfAvailable,
  ).length;
  let sequence = 0;
  const customRangeValid = isValidInvoiceArchiveDateRange(
    draftStartDate,
    draftEndDate,
  );
  const dateFilterLabel = {
    all: 'All invoices',
    'current-month': 'Current month',
    'last-month': 'Last month',
    today: 'Created today',
    custom: 'Custom range',
  }[dateFilter.type];

  function openDateFilter() {
    if (dateFilter.type === 'custom') {
      setDraftStartDate(dateFilter.startDate);
      setDraftEndDate(dateFilter.endDate);
    } else {
      setDraftStartDate('');
      setDraftEndDate('');
    }
    setCustomRangeOpen(dateFilter.type === 'custom');
    setFilterOpen(true);
  }

  function closeDateFilter() {
    document.getElementById('archive-date-filter-popover')?.hidePopover();
    setFilterOpen(false);
    setCustomRangeOpen(false);
    setDraftStartDate('');
    setDraftEndDate('');
  }

  useEffect(() => {
    if (selectVisibleRef.current)
      selectVisibleRef.current.indeterminate = someVisibleSelected;
  }, [someVisibleSelected]);

  useEffect(() => {
    if (!selectionMode) return;
    document
      .querySelector<HTMLInputElement>('.invoice-archive .archive-row-checkbox')
      ?.focus();
  }, [selectionMode]);

  return (
    <section
      className={`panel invoice-archive${selectionMode ? ' is-selecting' : ''}`}
      aria-labelledby="archive-heading"
    >
      <header className="archive-heading">
        <div>
          <h2 id="archive-heading">Issued invoices</h2>
          <p>Grouped by invoice date, newest first.</p>
        </div>
        <div className="archive-heading-actions">
          {entries.length > 0 && (
            <p className="archive-count" aria-live="polite">
              {visibleEntries.length}{' '}
              {visibleEntries.length === 1 ? 'invoice' : 'invoices'} ·{' '}
              {missingPdfCount} {missingPdfCount === 1 ? 'PDF' : 'PDFs'} missing
            </p>
          )}
          {entries.length > 0 && !selectionMode && (
            <button
              type="button"
              className="secondary archive-select-button"
              onClick={() => setSelectionMode(true)}
            >
              Select
            </button>
          )}
        </div>
      </header>

      {selectionMode && (
        <div
          className="archive-selection-banner"
          role="group"
          aria-label="Select invoices to print"
        >
          <label className="archive-select-visible">
            <input
              ref={selectVisibleRef}
              type="checkbox"
              checked={allVisibleSelected}
              disabled={visibleIds.length === 0 || printing}
              aria-label="Select all invoices in current results"
              onChange={() =>
                setSelectedIds((current) =>
                  toggleVisibleArchiveSelection(current, visibleIds),
                )
              }
            />
            Select all
          </label>
          <p className="archive-selection-count" aria-live="polite">
            {selectedIds.size} selected
          </p>
          <div className="archive-selection-actions">
            <button
              type="button"
              className="primary"
              disabled={selectedIds.size === 0 || printing}
              onClick={() => void printInvoices([...selectedIds])}
            >
              {printing ? 'Printing…' : 'Print selected'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={printing}
              onClick={() => {
                setSelectedIds(new Set());
                setSelectionMode(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p role="alert">{error}</p>}
      {actionMessage && <p role="status">{actionMessage}</p>}
      <dialog
        ref={deleteDialogRef}
        className="archive-delete-dialog"
        aria-labelledby="archive-delete-title"
        aria-describedby="archive-delete-description"
        onClose={() => {
          setDeleteTarget(null);
          setDeletePdf(true);
          setDeleting(false);
        }}
      >
        <h3 id="archive-delete-title">Delete invoice?</h3>
        <p id="archive-delete-description">
          Delete invoice {deleteTarget?.invoiceNumber} from the archive?
        </p>
        <label className="archive-delete-file-option">
          <input
            type="checkbox"
            checked={deletePdf}
            disabled={deleting}
            onChange={(event) => setDeletePdf(event.currentTarget.checked)}
          />
          Also delete the invoice file
        </label>
        <div className="archive-delete-dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={deleting}
            onClick={() => deleteDialogRef.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="danger"
            disabled={deleting}
            onClick={() => void deleteInvoice()}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </dialog>
      {entries.length === 0 && !error && <p>No issued invoices yet.</p>}

      {entries.length > 0 && (
        <>
          <div className="archive-toolbar">
            <div className="archive-search">
              <label htmlFor="archive-search">Search invoices</label>
              <input
                id="archive-search"
                type="search"
                value={searchQuery}
                placeholder="Invoice number or customer"
                autoComplete="off"
                onChange={(event) => setSearchQuery(event.currentTarget.value)}
              />
            </div>
            <div className="archive-filter-control">
              <span className="archive-filter-label">Date filter</span>
              <button
                ref={filterTriggerRef}
                type="button"
                className="secondary archive-filter-trigger"
                aria-controls="archive-date-filter-popover"
                aria-expanded={filterOpen}
                onClick={() => {
                  if (filterOpen) closeDateFilter();
                  else openDateFilter();
                }}
              >
                Filter: {dateFilterLabel}
              </button>
              {filterOpen && (
                <div
                  id="archive-date-filter-popover"
                  className="archive-menu-content archive-date-filter-popover"
                  {...({ popover: 'auto' } as Record<string, string>)}
                  aria-label="Filter invoices by date"
                >
                  {(
                    [
                      ['all', 'All invoices'],
                      ['current-month', 'Current month'],
                      ['last-month', 'Last month'],
                      ['today', 'Created today'],
                    ] as const
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      className="secondary"
                      aria-pressed={dateFilter.type === type}
                      onClick={() => {
                        setDateFilter({ type });
                        closeDateFilter();
                      }}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={dateFilter.type === 'custom'}
                    onClick={() => {
                      setCustomRangeOpen(true);
                      if (dateFilter.type === 'custom') {
                        setDraftStartDate(dateFilter.startDate);
                        setDraftEndDate(dateFilter.endDate);
                      }
                    }}
                  >
                    Custom range
                  </button>
                  {customRangeOpen && (
                    <div className="archive-custom-date-range">
                      <label htmlFor="archive-date-start">Start date</label>
                      <input
                        id="archive-date-start"
                        type="date"
                        value={draftStartDate}
                        onChange={(event) =>
                          setDraftStartDate(event.currentTarget.value)
                        }
                      />
                      <label htmlFor="archive-date-end">End date</label>
                      <input
                        id="archive-date-end"
                        type="date"
                        value={draftEndDate}
                        onChange={(event) =>
                          setDraftEndDate(event.currentTarget.value)
                        }
                      />
                      <div className="archive-date-filter-actions">
                        <button
                          type="button"
                          className="primary"
                          disabled={!customRangeValid}
                          onClick={() => {
                            setDateFilter({
                              type: 'custom',
                              startDate: draftStartDate,
                              endDate: draftEndDate,
                            });
                            closeDateFilter();
                          }}
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={closeDateFilter}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div
            className="archive-date-groups"
            aria-label="Invoices grouped by invoice date, newest first"
          >
            {groups.map((group) => {
              const headingId = `archive-date-${group.issueDate}`;
              return (
                <section
                  className="archive-date-group"
                  key={group.issueDate}
                  aria-labelledby={headingId}
                >
                  <header className="archive-date-heading">
                    <span className="archive-date-marker" aria-hidden="true" />
                    <div className="archive-date-label">
                      <span className="archive-field-label">Invoice date</span>
                      <h3 id={headingId}>
                        <time dateTime={group.issueDate}>
                          {group.issueDate}
                        </time>
                      </h3>
                    </div>
                    <span className="archive-group-count">
                      {group.entries.length}{' '}
                      {group.entries.length === 1 ? 'invoice' : 'invoices'}
                    </span>
                  </header>

                  <ol
                    className="archive-rows"
                    tabIndex={0}
                    aria-label={`Invoices for invoice date ${group.issueDate}; scroll horizontally to view all fields`}
                  >
                    {group.entries.map((entry) => {
                      sequence += 1;
                      const invoiceHeadingId = `archive-invoice-${entry.id}`;
                      const actionsPopoverId = `archive-actions-${encodeURIComponent(entry.id)}`;
                      const isActionsOpen = openActionsId === entry.id;
                      return (
                        <li className="archive-row-item" key={entry.id}>
                          <article
                            className="archive-invoice-row"
                            aria-labelledby={invoiceHeadingId}
                          >
                            {selectionMode && (
                              <input
                                className="archive-row-checkbox"
                                type="checkbox"
                                checked={selectedIds.has(entry.id)}
                                disabled={printing}
                                aria-label={`Select invoice ${entry.invoiceNumber}, version ${entry.revision}`}
                                onChange={() =>
                                  setSelectedIds((current) =>
                                    toggleArchiveSelection(current, entry.id),
                                  )
                                }
                              />
                            )}
                            <span
                              className="archive-sequence"
                              aria-label={`Position ${sequence} of ${visibleEntries.length}`}
                            >
                              {String(sequence).padStart(2, '0')}
                            </span>

                            <div className="archive-row-identity">
                              <div className="archive-identity-field">
                                <span className="archive-field-label">
                                  INVOICE
                                </span>
                                <h4
                                  className="archive-invoice-number"
                                  id={invoiceHeadingId}
                                >
                                  {entry.invoiceNumber}
                                </h4>
                                <span className="archive-revision-label">
                                  Version {entry.revision}
                                </span>
                              </div>
                              <div className="archive-identity-field">
                                <span className="archive-field-label">
                                  CUSTOMER
                                </span>
                                <strong className="archive-customer-name">
                                  {entry.customerLabel}
                                </strong>
                              </div>
                            </div>

                            <div className="archive-row-field">
                              <span className="archive-field-label">
                                Due date
                              </span>
                              <time
                                className="archive-due-date"
                                dateTime={entry.dueDate}
                              >
                                {entry.dueDate}
                              </time>
                            </div>

                            <div className="archive-row-field">
                              <span className="archive-field-label">Total</span>
                              <strong className="archive-total">
                                {(
                                  Number(entry.totalCents) / 100
                                ).toLocaleString('de-CH', {
                                  style: 'currency',
                                  currency: entry.currency,
                                })}
                              </strong>
                            </div>

                            <div className="archive-row-field">
                              <span className="archive-field-label">PDF</span>
                              <span
                                className={`archive-pdf-status ${entry.pdfAvailable ? 'is-available' : 'is-missing'}`}
                              >
                                {entry.pdfAvailable ? 'Available' : 'Missing'}
                              </span>
                            </div>

                            <div className="archive-row-actions">
                              <button
                                type="button"
                                className="archive-open-pdf"
                                disabled={!entry.pdfAvailable}
                                onClick={() =>
                                  void window.invoicing.openInvoicePdf(entry.id)
                                }
                              >
                                Open PDF
                              </button>
                              <div className="archive-action-menu">
                                <button
                                  type="button"
                                  className="archive-actions-trigger"
                                  id={`archive-actions-trigger-${encodeURIComponent(entry.id)}`}
                                  aria-controls={
                                    isActionsOpen ? actionsPopoverId : undefined
                                  }
                                  aria-expanded={isActionsOpen}
                                  aria-label={`Actions for invoice ${entry.invoiceNumber}`}
                                  onClick={() =>
                                    setOpenActionsId((currentId) =>
                                      currentId === entry.id ? null : entry.id,
                                    )
                                  }
                                >
                                  <span>Actions</span>
                                  <svg
                                    className="archive-actions-chevron"
                                    aria-hidden="true"
                                    viewBox="0 0 12 12"
                                  >
                                    <path d="m2.5 4.5 3.5 3 3.5-3" />
                                  </svg>
                                </button>
                                {isActionsOpen && (
                                  <div
                                    className="archive-menu-content"
                                    id={actionsPopoverId}
                                    {...({ popover: 'auto' } as Record<
                                      string,
                                      string
                                    >)}
                                  >
                                    <button
                                      type="button"
                                      className="secondary"
                                      disabled={printing}
                                      onClick={() => {
                                        setOpenActionsId(null);
                                        void printInvoices([entry.id]);
                                      }}
                                    >
                                      Print invoice
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary"
                                      onClick={() => {
                                        setOpenActionsId(null);
                                        onEdit(entry.id);
                                      }}
                                    >
                                      Edit this invoice
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary"
                                      disabled={!entry.pdfAvailable}
                                      onClick={() => {
                                        setOpenActionsId(null);
                                        void window.invoicing.revealInvoicePdf(
                                          entry.id,
                                        );
                                      }}
                                    >
                                      Show in folder
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary"
                                      disabled={
                                        entry.pdfAvailable ||
                                        restoringId === entry.id
                                      }
                                      onClick={() => {
                                        setOpenActionsId(null);
                                        void restorePdf(entry);
                                      }}
                                    >
                                      {restoringId === entry.id
                                        ? 'Creating replacement…'
                                        : 'Create replacement'}
                                    </button>
                                    <button
                                      type="button"
                                      className="secondary archive-delete-action"
                                      onClick={() => {
                                        setOpenActionsId(null);
                                        setDeletePdf(true);
                                        setDeleteTarget(entry);
                                      }}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
            {groups.length === 0 && (
              <p className="archive-no-results" role="status">
                No matching invoices.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
