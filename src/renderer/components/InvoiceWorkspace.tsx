import type { InvoiceDraft } from '../../shared/domain/invoice';
import type { Customer } from '../../shared/domain/customer';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { assignMeasuredPages } from '../invoice/assignMeasuredPages';
import { resolvePageLines } from '../invoice/resolvePageLines';
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  clampManualPreviewScale,
  fitPreviewPage,
  fitPreviewWidth,
  MANUAL_PREVIEW_SCALE_STEP,
  MAX_MANUAL_PREVIEW_SCALE,
  MIN_MANUAL_PREVIEW_SCALE,
} from '../invoice/previewScale';
import { QrBillPreview } from './QrBillPreview';
import {
  calculateLineAmount,
  calculateInvoiceTotal,
  formatCurrency,
} from '../../shared/invoice/money';
import { formatInvoicePhone } from '../../shared/invoice/formatPhone';
import { formatInvoiceIban } from '../../shared/invoice/formatIban';
import {
  duplicateServiceLine,
  moveServiceLine,
  type ServiceLineDropPosition,
} from '../invoice/serviceLineActions';
import {
  validateIssueDraft,
  type IssueIssue,
} from '../../shared/invoice/issueValidation';
import { createInvoiceNumberProposal } from '../../shared/invoice/numbering';
import type { Settings } from '../../shared/domain/settings';

function ServiceCardIcon({
  name,
}: {
  name: 'duplicate' | 'trash' | 'grip';
}): JSX.Element {
  const common = {
    'aria-hidden': true as const,
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 2,
    viewBox: '0 0 24 24',
    focusable: false,
  };

  if (name === 'duplicate')
    return (
      <svg {...common}>
        <rect x="8" y="8" width="13" height="13" rx="2" />
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
      </svg>
    );
  if (name === 'trash')
    return (
      <svg {...common}>
        <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 5v5m4-5v5" />
      </svg>
    );
  return (
    <svg {...common}>
      <path
        d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"
        strokeWidth="3"
      />
    </svg>
  );
}

interface InvoiceWorkspaceProps {
  draft: InvoiceDraft | null;
  customers: Customer[];
  onChange(draft: Partial<InvoiceDraft>): void;
  onAddLine(): void;
  onApplyDefaultDueDate?(): void;
  settings?: Pick<Settings, 'invoicePrefix' | 'invoiceYear' | 'nextSequence'>;
  error: string | null;
  printOnly?: boolean;
  onIssue?: () => void;
  recentlyIssuedInvoiceId?: string | null;
  onOpenIssuedInvoice?: () => void;
  issuing?: boolean;
  issueMessage?: string | null;
  issueIssues?: IssueIssue[];
  onOpenSettings?: () => void;
}

export function InvoiceWorkspace(props: InvoiceWorkspaceProps): JSX.Element {
  if (!props.draft)
    return (
      <section className="panel">
        <h2>Invoice draft</h2>
        <p>{props.error ?? 'Loading draft…'}</p>
      </section>
    );
  return <InvoiceWorkspaceContent {...props} draft={props.draft} />;
}

function InvoiceWorkspaceContent({
  draft,
  customers,
  onChange,
  onAddLine,
  onApplyDefaultDueDate,
  settings,
  error,
  printOnly = false,
  onIssue,
  recentlyIssuedInvoiceId,
  onOpenIssuedInvoice,
  issuing = false,
  issueMessage,
  issueIssues = [],
  onOpenSettings,
}: Omit<InvoiceWorkspaceProps, 'draft'> & {
  draft: InvoiceDraft;
}): JSX.Element {
  const total = calculateInvoiceTotal(draft.lines);
  const serviceListRef = useRef<HTMLDivElement>(null);
  const draggedServiceId = useRef<string | null>(null);
  const previousServicePositions = useRef<Map<string, number> | null>(null);
  const shouldAnimateServiceReorder = useRef(false);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(null);
  const [serviceDropTarget, setServiceDropTarget] = useState<{
    id: string;
    position: ServiceLineDropPosition;
  } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const previewToolbarRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewScaleMode, setPreviewScaleMode] = useState<
    'width' | 'page' | 'manual'
  >('width');
  const rowHeights = useRef(new Map<string, number>());
  const [pageLineIds, setPageLineIds] = useState([
    draft.lines.map((line) => line.id),
  ]);
  const pageLines = resolvePageLines(pageLineIds, draft.lines);
  const [oversizedLineIds, setOversizedLineIds] = useState<string[]>([]);
  const [footerTooTall, setFooterTooTall] = useState(false);
  const [attemptedDraftId, setAttemptedDraftId] = useState<string | null>(null);
  const [focusAttempt, setFocusAttempt] = useState(0);
  const focusedAttempt = useRef(0);
  const focusInsertedRow = useRef(false);
  const issueAttempted = attemptedDraftId === draft.id;
  const proposal = settings
    ? createInvoiceNumberProposal(settings)
    : draft.suggestedNumber;
  const invoiceCustomers = [
    ...(draft.customer &&
    !customers.some((customer) => customer.id === draft.customerId)
      ? [...customers, draft.customer]
      : customers),
  ].sort((left, right) =>
    left.name.localeCompare(right.name, 'de-CH', { sensitivity: 'base' }),
  );
  const currentIssues =
    printOnly || !issueAttempted ? [] : validateIssueDraft(draft).issues;
  const liveIssues = [
    ...currentIssues,
    ...issueIssues.filter(
      (serverIssue) =>
        currentIssues.some(
          (currentIssue) => currentIssue.field === serverIssue.field,
        ) &&
        !currentIssues.some(
          (currentIssue) =>
            currentIssue.field === serverIssue.field &&
            currentIssue.message === serverIssue.message,
        ),
    ),
  ];
  const summaryIssues = liveIssues.filter(
    (item) => !item.field.startsWith('lines.') && item.field !== 'lines',
  );
  const issueFor = (field: string) =>
    liveIssues.find((item) => item.field === field)?.message;
  const lineIssue = (lineId: string, field: string) => {
    const index = draft.lines.findIndex((line) => line.id === lineId);
    return (
      issueFor(`lines.${index}.${field}`) ??
      (field === 'hours' || field === 'rate'
        ? issueFor(`lines.${index}`)
        : undefined)
    );
  };
  const lineAmountIssue = (lineId: string) => {
    const index = draft.lines.findIndex((line) => line.id === lineId);
    return issueFor(`lines.${index}`);
  };

  function commitServiceReorder(
    targetId: string,
    position: ServiceLineDropPosition,
  ) {
    const sourceId = draggedServiceId.current;
    if (!sourceId) return;

    const reordered = moveServiceLine(
      draft.lines,
      sourceId,
      targetId,
      position,
    );
    if (reordered === draft.lines) return;

    const positions = new Map<string, number>();
    serviceListRef.current
      ?.querySelectorAll<HTMLElement>('[data-service-line-id]')
      .forEach((card) => {
        const id = card.dataset.serviceLineId;
        if (id) positions.set(id, card.getBoundingClientRect().top);
      });
    previousServicePositions.current = positions;
    shouldAnimateServiceReorder.current = true;
    onChange({ lines: reordered });
  }

  useLayoutEffect(() => {
    if (!shouldAnimateServiceReorder.current) return;

    const previousPositions = previousServicePositions.current;
    const cards = Array.from(
      serviceListRef.current?.querySelectorAll<HTMLElement>(
        '[data-service-line-id]',
      ) ?? [],
    );
    const movedCards: HTMLElement[] = [];
    cards.forEach((card) => {
      const id = card.dataset.serviceLineId;
      const previousTop = id ? previousPositions?.get(id) : undefined;
      if (previousTop === undefined) return;
      const offset = previousTop - card.getBoundingClientRect().top;
      if (!offset) return;
      card.style.transition = 'none';
      card.style.transform = `translateY(${offset}px)`;
      movedCards.push(card);
    });

    shouldAnimateServiceReorder.current = false;
    previousServicePositions.current = null;
    const animationFrame = window.requestAnimationFrame(() => {
      movedCards.forEach((card) => {
        card.style.transition = '';
        card.style.transform = '';
      });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [draft.lines]);
  useLayoutEffect(() => {
    if (printOnly) return;
    const viewport = previewViewportRef.current;
    if (!viewport) return;
    const updateScale = () => {
      // CSS defines 1in as 96px; convert the A4 width to CSS pixels.
      const styles = window.getComputedStyle(viewport);
      const horizontalPadding =
        Number.parseFloat(styles.paddingLeft) +
        Number.parseFloat(styles.paddingRight);
      const availableWidth = viewport.clientWidth - horizontalPadding;
      let nextScale = fitPreviewWidth(availableWidth);
      if (previewScaleMode === 'page') {
        const maxHeight = Number.parseFloat(styles.maxHeight);
        const boundedHeight =
          styles.height !== 'auto' ||
          (styles.maxHeight !== 'none' && Number.isFinite(maxHeight));
        if (boundedHeight) {
          const verticalPadding =
            Number.parseFloat(styles.paddingTop) +
            Number.parseFloat(styles.paddingBottom);
          const toolbar = previewToolbarRef.current;
          const toolbarStyles = toolbar
            ? window.getComputedStyle(toolbar)
            : null;
          const toolbarSpace = toolbar
            ? toolbar.offsetHeight +
              (toolbarStyles
                ? Number.parseFloat(toolbarStyles.marginBottom)
                : 0)
            : 0;
          nextScale = fitPreviewPage(
            availableWidth,
            viewport.clientHeight - verticalPadding - toolbarSpace - 16,
          );
        }
      }
      setPreviewScale((current) =>
        Math.abs(current - nextScale) < 0.001 ? current : nextScale,
      );
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [previewScaleMode, printOnly]);
  useLayoutEffect(() => {
    if (
      !issueAttempted ||
      focusAttempt === 0 ||
      focusedAttempt.current === focusAttempt
    )
      return;
    if (focusInsertedRow.current) {
      if (draft.lines.length === 0) return;
      focusedAttempt.current = focusAttempt;
      focusInsertedRow.current = false;
      const insertedLine = draft.lines.at(-1);
      if (insertedLine)
        document.getElementById(`line-${insertedLine.id}-description`)?.focus();
      return;
    }
    focusedAttempt.current = focusAttempt;
    const first = currentIssues.find(
      (item) =>
        item.field === 'customer' ||
        item.field.startsWith('customer.') ||
        item.field === 'invoiceDate' ||
        item.field === 'dueDate' ||
        item.field === 'invoiceNumber' ||
        item.field.startsWith('lines.'),
    )?.field;
    const lineMatch = first?.match(
      /^lines\.(\d+)(?:\.(description|hours|rate|serviceDate))?$/,
    );
    const field =
      lineMatch?.[2] === 'serviceDate'
        ? 'service-date'
        : (lineMatch?.[2] ?? 'hours');
    const id = lineMatch
      ? `line-${draft.lines[Number(lineMatch[1])]?.id ?? ''}-${field}`
      : first === 'customer' || first?.startsWith('customer.')
        ? 'invoice-customer'
        : first === 'invoiceDate'
          ? 'invoice-date'
          : first === 'dueDate'
            ? 'due-date'
            : first === 'invoiceNumber'
              ? 'invoice-number'
              : null;
    if (id) document.getElementById(id)?.focus();
  }, [currentIssues, draft.lines, focusAttempt, issueAttempted]);
  const contentKey = useMemo(
    () =>
      JSON.stringify([
        draft.lines,
        draft.sender,
        draft.customer,
        draft.notes,
        draft.invoiceClosingLine,
        draft.invoiceFooter,
        draft.template,
      ]),
    [draft],
  );
  useLayoutEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    const measure = () => {
      const paper = root.querySelector<HTMLElement>('.invoice-page');
      if (!paper) return;
      const paperHeight = paper.offsetHeight;
      const firstPage = root.querySelector<HTMLElement>('.invoice-page');
      if (!firstPage) return;
      const innerHeight = paperHeight * (1 - 0.072 * 2);
      const regionHeight = (selector: string, page: HTMLElement | null) =>
        page
          ? Array.from(page.querySelectorAll<HTMLElement>(selector)).reduce(
              (sum, item) => sum + item.offsetHeight,
              0,
            )
          : 0;
      const firstFixed = regionHeight(
        '.invoice-fixed:not(.preview-total):not(.invoice-notes)',
        firstPage,
      );
      const tableHeadingHeight =
        firstPage.querySelector('thead')?.offsetHeight ?? 0;
      const closingPage =
        Array.from(root.querySelectorAll<HTMLElement>('.invoice-page')).at(
          -1,
        ) ?? null;
      const closingHeight = regionHeight(
        '.preview-total, .invoice-notes',
        closingPage,
      );
      const footerHeight = regionHeight('.invoice-footer', firstPage);
      const footerRegion = innerHeight * 0.22;
      setFooterTooTall(footerHeight > footerRegion);
      const commonReserved = tableHeadingHeight + footerHeight;
      const capacities = {
        first: innerHeight - firstFixed - commonReserved,
        firstFinal: innerHeight - firstFixed - commonReserved - closingHeight,
        continuation: innerHeight - commonReserved,
        final: innerHeight - commonReserved - closingHeight,
      };
      const assignment = assignMeasuredPages(
        draft.lines.map((line) => ({
          ...line,
          height: rowHeights.current.get(line.id) ?? 32,
        })),
        capacities,
      );
      setOversizedLineIds(assignment.oversizedItemIds);
      const pages = assignment.pages.map((rows) =>
        rows.map(({ height: _height, ...line }) => line),
      );
      setPageLineIds((current) =>
        JSON.stringify(current) ===
        JSON.stringify(pages.map((rows) => rows.map((row) => row.id)))
          ? current
          : pages.map((rows) => rows.map((row) => row.id)),
      );
    };
    root
      .querySelectorAll<HTMLElement>('[data-line-id]')
      .forEach((row) =>
        rowHeights.current.set(row.dataset.lineId!, row.offsetHeight),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    document.fonts?.ready.then(measure);
    root.querySelectorAll('img').forEach((image) => {
      if (!image.complete)
        image.addEventListener('load', measure, { once: true });
    });
    return () => observer.disconnect();
  }, [contentKey, draft.lines]);
  return (
    <section
      className={
        printOnly ? 'invoice-workspace print-only' : 'invoice-workspace'
      }
    >
      {error && (
        <div className="error-banner" role="alert">
          <p>{error}</p>
        </div>
      )}
      <section className="panel invoice-editor">
        <h2>Invoice draft</h2>
        {issueMessage && <p role="status">{issueMessage}</p>}
        {summaryIssues.length > 0 && (
          <div className="issue-summary" role="alert">
            <strong>
              {summaryIssues.length} issue
              {summaryIssues.length === 1 ? '' : 's'} need attention before
              issuing.
            </strong>
            <ul>
              {summaryIssues.map((item, index) => (
                <li key={`${item.field}-${item.message}-${index}`}>
                  {item.field.startsWith('lines.') || item.field === 'lines'
                    ? `Services: ${item.message}`
                    : item.field === 'total'
                      ? `Invoice total (check service hours and rates): ${item.message}`
                      : `${item.field.startsWith('sender.') ? 'Company details' : item.field === 'customer' || item.field.startsWith('customer.') ? 'Customer' : item.field === 'invoiceDate' ? 'Invoice date' : item.field === 'dueDate' ? 'Due date' : item.field === 'invoiceNumber' ? 'Invoice number' : item.field}: ${item.message}`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {liveIssues.some((item) => item.field.startsWith('sender.')) && (
          <p className="field-error">
            Company details need attention.{' '}
            <button
              type="button"
              className="text-button"
              onClick={onOpenSettings}
            >
              Open Settings
            </button>
          </p>
        )}
        <div className="form-grid">
          <label className="field">
            Customer
            <select
              id="invoice-customer"
              aria-invalid={Boolean(issueFor('customer'))}
              aria-describedby={
                issueFor('customer') ? 'invoice-customer-error' : undefined
              }
              value={draft.customerId ?? ''}
              aria-label="Invoice customer"
              onChange={(event) => {
                const customer =
                  customers.find((item) => item.id === event.target.value) ??
                  null;
                onChange({ customerId: customer?.id ?? null, customer });
              }}
            >
              <option value="">Choose a customer</option>
              {invoiceCustomers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {issueFor('customer') && (
              <span id="invoice-customer-error" className="field-error">
                {issueFor('customer')}
              </span>
            )}
          </label>
          <div className="field">
            <label htmlFor="invoice-number">Invoice number</label>
            <input
              id="invoice-number"
              value={draft.suggestedNumber}
              aria-invalid={Boolean(issueFor('invoiceNumber'))}
              aria-describedby={
                issueFor('invoiceNumber') ? 'invoice-number-error' : undefined
              }
              maxLength={80}
              disabled={Boolean(draft.editingInvoiceId)}
              onChange={(event) =>
                onChange({ suggestedNumber: event.target.value })
              }
            />
            {issueFor('invoiceNumber') && (
              <span id="invoice-number-error" className="field-error">
                {issueFor('invoiceNumber')}
              </span>
            )}
            <div className="invoice-number-proposal">
              <span>
                Proposal: <strong>{proposal}</strong>
              </span>
              <button
                type="button"
                className="proposal-action"
                disabled={
                  !draft.editingInvoiceId && draft.suggestedNumber === proposal
                }
                onClick={() =>
                  onChange({
                    suggestedNumber: proposal,
                    editingInvoiceId: null,
                  })
                }
              >
                Use proposal
              </button>
            </div>
          </div>
          <label className="field">
            Invoice date
            <input
              id="invoice-date"
              aria-invalid={Boolean(issueFor('invoiceDate'))}
              aria-describedby={
                issueFor('invoiceDate') ? 'invoice-date-error' : undefined
              }
              type="date"
              value={draft.invoiceDate}
              onChange={(event) =>
                onChange({ invoiceDate: event.target.value })
              }
            />
            {issueFor('invoiceDate') && (
              <span id="invoice-date-error" className="field-error">
                {issueFor('invoiceDate')}
              </span>
            )}
          </label>
          <div className="field">
            <div className="field-label-row">
              <label htmlFor="due-date">Due date</label>
              {!printOnly && draft.dueDateMode === 'manual' && (
                <button
                  type="button"
                  className="text-button apply-default-action"
                  onClick={onApplyDefaultDueDate}
                >
                  Apply default
                </button>
              )}
            </div>
            <input
              id="due-date"
              aria-invalid={Boolean(issueFor('dueDate'))}
              aria-describedby={
                issueFor('dueDate') ? 'due-date-error' : undefined
              }
              type="date"
              value={draft.dueDate}
              onChange={(event) => onChange({ dueDate: event.target.value })}
            />
            {issueFor('dueDate') && (
              <span id="due-date-error" className="field-error">
                {issueFor('dueDate')}
              </span>
            )}
          </div>
        </div>
        <section
          className="invoice-services"
          aria-labelledby="invoice-services-title"
        >
          <hr className="invoice-services-divider" />
          <div className="invoice-services-heading">
            <div>
              <h3 id="invoice-services-title">Services</h3>
              <p className="invoice-services-summary">
                {draft.lines.length}{' '}
                {draft.lines.length === 1 ? 'line' : 'lines'} ·{' '}
                {total.valid
                  ? `${formatCurrency(total.amount, draft.currency)} total`
                  : `Total unavailable · ${draft.currency}`}
              </p>
            </div>
            <div className="service-add-row">
              <button
                type="button"
                className="secondary service-add-button"
                onClick={onAddLine}
              >
                <span className="service-add-plus" aria-hidden="true">
                  +
                </span>
                Add service
              </button>
            </div>
          </div>
          <div className="service-card-list" ref={serviceListRef}>
            {draft.lines.map((line, index) => {
              const amount = calculateLineAmount(line.hours, line.rate);
              const descriptionError = lineIssue(line.id, 'description');
              const serviceDateError = lineIssue(line.id, 'serviceDate');
              const amountError = lineAmountIssue(line.id);
              const hoursFieldError = issueFor(`lines.${index}.hours`);
              const rateFieldError = issueFor(`lines.${index}.rate`);
              const hoursError = hoursFieldError ?? amountError;
              const rateError = rateFieldError ?? amountError;
              const rowErrorId = `line-${line.id}-amount-error`;
              const dropPosition =
                serviceDropTarget?.id === line.id
                  ? serviceDropTarget.position
                  : null;

              function dropPositionAt(
                clientY: number,
                card: HTMLElement,
              ): ServiceLineDropPosition {
                const rect = card.getBoundingClientRect();
                return clientY >= rect.top + rect.height / 2
                  ? 'after'
                  : 'before';
              }

              return (
                <div
                  className={[
                    'service-card',
                    activeServiceId === line.id ? 'is-dragging' : '',
                    dropPosition === 'before' ? 'drop-before' : '',
                    dropPosition === 'after' ? 'drop-after' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-service-line-id={line.id}
                  key={line.id}
                  role="group"
                  aria-labelledby={`service-line-${line.id}-title`}
                  onDragOver={(event) => {
                    const sourceId = draggedServiceId.current;
                    if (!sourceId || sourceId === line.id) return;

                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    const position = dropPositionAt(
                      event.clientY,
                      event.currentTarget,
                    );
                    setServiceDropTarget((current) =>
                      current?.id === line.id && current.position === position
                        ? current
                        : { id: line.id, position },
                    );
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (draggedServiceId.current)
                      commitServiceReorder(
                        line.id,
                        dropPositionAt(event.clientY, event.currentTarget),
                      );
                    setServiceDropTarget(null);
                  }}
                >
                  <div className="service-card-header">
                    <div className="service-card-leading">
                      <button
                        type="button"
                        className="service-card-drag-handle"
                        aria-label={`Drag to reorder service ${index + 1}`}
                        draggable
                        onDragStart={(event) => {
                          draggedServiceId.current = line.id;
                          setActiveServiceId(line.id);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', line.id);
                          const card =
                            event.currentTarget.closest('.service-card');
                          if (card)
                            event.dataTransfer.setDragImage(card, 28, 18);
                        }}
                        onDragEnd={() => {
                          draggedServiceId.current = null;
                          setActiveServiceId(null);
                          setServiceDropTarget(null);
                        }}
                      >
                        <ServiceCardIcon name="grip" />
                      </button>
                      <span
                        className="service-card-title"
                        id={`service-line-${line.id}-title`}
                      >
                        Service {String(index + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="service-card-actions">
                      <button
                        type="button"
                        className="secondary service-card-action service-duplicate-button"
                        aria-label={`Duplicate service ${index + 1}`}
                        onClick={() => {
                          const duplicated = duplicateServiceLine(
                            draft.lines,
                            line.id,
                            crypto.randomUUID(),
                          );
                          if (duplicated !== draft.lines)
                            onChange({ lines: duplicated });
                        }}
                      >
                        <ServiceCardIcon name="duplicate" />
                      </button>
                      <button
                        type="button"
                        className="danger service-card-action service-remove-button"
                        aria-label={`Remove service ${index + 1}`}
                        onClick={() =>
                          onChange({
                            lines: draft.lines.filter(
                              (item) => item.id !== line.id,
                            ),
                          })
                        }
                      >
                        <ServiceCardIcon name="trash" />
                      </button>
                    </div>
                  </div>
                  <div className="service-card-field service-description-field">
                    <label htmlFor={`line-${line.id}-description`}>
                      Description
                    </label>
                    <textarea
                      id={`line-${line.id}-description`}
                      className="service-description-input"
                      rows={2}
                      aria-invalid={Boolean(descriptionError)}
                      aria-describedby={
                        descriptionError
                          ? `line-${line.id}-description-error`
                          : undefined
                      }
                      value={line.description}
                      onChange={(event) =>
                        onChange({
                          lines: draft.lines.map((item) =>
                            item.id === line.id
                              ? { ...item, description: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                    {descriptionError && (
                      <span
                        id={`line-${line.id}-description-error`}
                        className="field-error"
                      >
                        {descriptionError}
                      </span>
                    )}
                  </div>
                  <div className="service-card-fields">
                    <div className="service-card-field">
                      <label htmlFor={`line-${line.id}-service-date`}>
                        Service date
                      </label>
                      <input
                        id={`line-${line.id}-service-date`}
                        type="date"
                        value={line.serviceDate ?? draft.invoiceDate}
                        aria-invalid={Boolean(serviceDateError)}
                        aria-describedby={
                          serviceDateError
                            ? `line-${line.id}-service-date-error`
                            : undefined
                        }
                        onChange={(event) =>
                          onChange({
                            lines: draft.lines.map((item) =>
                              item.id === line.id
                                ? { ...item, serviceDate: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                      {serviceDateError && (
                        <span
                          id={`line-${line.id}-service-date-error`}
                          className="field-error"
                        >
                          {serviceDateError}
                        </span>
                      )}
                    </div>
                    <div className="service-card-field">
                      <label htmlFor={`line-${line.id}-hours`}>Hours</label>
                      <input
                        id={`line-${line.id}-hours`}
                        aria-invalid={Boolean(hoursError)}
                        aria-describedby={
                          hoursFieldError
                            ? `line-${line.id}-hours-error`
                            : amountError
                              ? rowErrorId
                              : undefined
                        }
                        inputMode="decimal"
                        value={line.hours}
                        onChange={(event) =>
                          onChange({
                            lines: draft.lines.map((item) =>
                              item.id === line.id
                                ? { ...item, hours: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                      {hoursFieldError && (
                        <span
                          id={`line-${line.id}-hours-error`}
                          className="field-error"
                        >
                          {hoursFieldError}
                        </span>
                      )}
                    </div>
                    <div className="service-card-field">
                      <label htmlFor={`line-${line.id}-rate`}>
                        Rate ({draft.currency}/hour)
                      </label>
                      <input
                        id={`line-${line.id}-rate`}
                        aria-invalid={Boolean(rateError)}
                        aria-describedby={
                          rateFieldError
                            ? `line-${line.id}-rate-error`
                            : amountError
                              ? rowErrorId
                              : undefined
                        }
                        inputMode="decimal"
                        value={line.rate}
                        onChange={(event) =>
                          onChange({
                            lines: draft.lines.map((item) =>
                              item.id === line.id
                                ? {
                                    ...item,
                                    rate: event.target.value,
                                    rateManuallyEdited: true,
                                  }
                                : item,
                            ),
                          })
                        }
                      />
                      {rateFieldError && (
                        <span
                          id={`line-${line.id}-rate-error`}
                          className="field-error"
                        >
                          {rateFieldError}
                        </span>
                      )}
                    </div>
                    <div className="service-card-amount">
                      <span>Amount</span>
                      <output
                        aria-label={`Amount for service ${index + 1}`}
                        htmlFor={`line-${line.id}-hours line-${line.id}-rate`}
                      >
                        {amount.valid
                          ? formatCurrency(amount.amount, draft.currency)
                          : '—'}
                      </output>
                    </div>
                    {amountError && (
                      <p id={rowErrorId} className="service-card-row-error">
                        {amountError}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section
          className="invoice-additional-notes"
          aria-labelledby="invoice-additional-notes-title"
        >
          <hr className="invoice-services-divider" />
          <div className="invoice-services-heading">
            <h3 id="invoice-additional-notes-title">Additional notes</h3>
          </div>
          <textarea
            aria-labelledby="invoice-additional-notes-title"
            value={draft.notes}
            onChange={(event) => onChange({ notes: event.target.value })}
          />
        </section>
        {onIssue && (
          <div className="issue-action-bar">
            <div className="issue-action-context" aria-live="polite">
              <strong>Invoice {draft.suggestedNumber}</strong>
              <span>
                {total.valid
                  ? formatCurrency(total.amount, draft.currency)
                  : `Total unavailable · ${draft.currency}`}
              </span>
            </div>
            {recentlyIssuedInvoiceId && onOpenIssuedInvoice && (
              <button
                type="button"
                className="secondary"
                onClick={onOpenIssuedInvoice}
              >
                Open Invoice
              </button>
            )}
            <button
              type="button"
              disabled={issuing}
              onClick={() => {
                if (
                  window.confirm(
                    draft.editingInvoiceId
                      ? 'Create the next version of this archived invoice? The earlier archived invoice and PDF will remain unchanged.'
                      : 'Issue this invoice now? The issued PDF and snapshot are permanent.',
                  )
                ) {
                  setAttemptedDraftId(draft.id);
                  setFocusAttempt((attempt) => attempt + 1);
                  if (draft.lines.length === 0) {
                    focusInsertedRow.current = true;
                    onAddLine();
                    return;
                  }
                  if (validateIssueDraft(draft).valid) onIssue();
                }
              }}
            >
              {issuing ? 'Issuing…' : 'Issue invoice'}
            </button>
          </div>
        )}
      </section>
      <div className="invoice-preview-shell">
        <div
          className="invoice-preview-viewport"
          ref={previewViewportRef}
          style={
            { '--preview-scale': printOnly ? 1 : previewScale } as CSSProperties
          }
        >
          <div
            className="invoice-pages"
            aria-label="Invoice preview"
            ref={previewRef}
            style={{ gap: `${16 * (printOnly ? 1 : previewScale)}px` }}
          >
            {(footerTooTall || oversizedLineIds.length > 0) && (
              <div className="invoice-layout-warning" role="alert">
                {footerTooTall && (
                  <p>
                    The invoice footer is too tall to fit in the page footer
                    area.
                  </p>
                )}
                {oversizedLineIds.length > 0 && (
                  <p>
                    One or more service rows are taller than the available page
                    area and may not fit without splitting.
                  </p>
                )}
              </div>
            )}
            {pageLines.map((lines, pageIndex) => (
              <div
                className="invoice-page-stage"
                key={`stage-${pageIndex}`}
                style={{
                  width: `${printOnly ? A4_WIDTH_PX : A4_WIDTH_PX * previewScale}px`,
                  height: `${printOnly ? A4_HEIGHT_PX : A4_HEIGHT_PX * previewScale}px`,
                }}
              >
                <section
                  className={`invoice-paper invoice-page ${draft.template}`}
                  aria-label={`Invoice preview page ${pageIndex + 1}`}
                >
                  {pageIndex === 0 && (
                    <header className="invoice-fixed">
                      <div>
                        {pageIndex === 0 && (
                          <div className="invoice-logo-space">
                            {settingsLogo(draft.sender.logoDataUrl) && (
                              <img
                                className="invoice-logo"
                                src={settingsLogo(draft.sender.logoDataUrl)!}
                                alt="Company logo"
                              />
                            )}
                          </div>
                        )}
                        <strong className="invoice-sender-name">
                          {draft.sender.name || 'Your company'}
                        </strong>
                        <p className="invoice-sender-details">
                          {draft.sender.address.street}{' '}
                          {draft.sender.address.buildingNumber}
                          <br />
                          {draft.sender.address.postalCode}{' '}
                          {draft.sender.address.city}
                          {draft.sender.phone && (
                            <>
                              <br />
                              {formatInvoicePhone(draft.sender.phone)}
                            </>
                          )}
                          {draft.sender.email && (
                            <>
                              <br />
                              {draft.sender.email}
                            </>
                          )}
                          {draft.sender.website && (
                            <>
                              <br />
                              <a href={websiteHref(draft.sender.website)}>
                                {draft.sender.website}
                              </a>
                            </>
                          )}
                          {draft.sender.iban && (
                            <>
                              <br />
                              <b>
                                IBAN: {formatInvoiceIban(draft.sender.iban)}
                              </b>
                            </>
                          )}
                          {draft.sender.bankName && (
                            <>
                              <br />
                              <b>Bank: {draft.sender.bankName}</b>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="invoice-recipient-block">
                        <div className="preview-customer">
                          <PreviewTarget
                            fieldId="invoice-customer"
                            label="Select invoice customer"
                            printOnly={printOnly}
                          >
                            <strong className="invoice-customer-name">
                              {draft.customer?.name ?? 'Customer'}
                            </strong>
                          </PreviewTarget>
                          <p>
                            {draft.customer?.address.street}{' '}
                            {draft.customer?.address.buildingNumber}
                            <br />
                            {draft.customer?.address.postalCode}{' '}
                            {draft.customer?.address.city}
                            {draft.customer?.email && (
                              <>
                                <br />
                                {draft.customer.email}
                              </>
                            )}
                            {draft.customer?.phone && (
                              <>
                                <br />
                                {formatInvoicePhone(draft.customer.phone)}
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                    </header>
                  )}
                  {pageIndex === 0 && (
                    <section className="invoice-fixed invoice-heading-block">
                      <h2>RECHNUNG</h2>
                      <div className="invoice-meta-grid">
                        <strong>Rechnungsdatum</strong>
                        <PreviewTarget
                          fieldId="invoice-date"
                          label="Invoice date"
                          printOnly={printOnly}
                        >
                          <strong>
                            {formatInvoiceDate(draft.invoiceDate)}
                          </strong>
                        </PreviewTarget>
                        <strong>Zahlbar bis</strong>
                        <PreviewTarget
                          fieldId="due-date"
                          label="Due date"
                          printOnly={printOnly}
                        >
                          <strong>{formatInvoiceDate(draft.dueDate)}</strong>
                        </PreviewTarget>
                        <strong>Rechnungsnummer</strong>
                        <PreviewTarget
                          fieldId="invoice-number"
                          label="Invoice number"
                          printOnly={printOnly}
                        >
                          <strong>{draft.suggestedNumber}</strong>
                        </PreviewTarget>
                      </div>
                    </section>
                  )}
                  <table>
                    <thead>
                      <tr>
                        <th>POS.</th>
                        <th>BESCHREIBUNG</th>
                        <th>DATUM</th>
                        <th>STUNDEN</th>
                        <th>{draft.currency}/STD</th>
                        <th>PREIS IN {draft.currency}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => {
                        const value = calculateLineAmount(
                          line.hours,
                          line.rate,
                        );
                        return (
                          <tr
                            key={line.id}
                            data-line-id={line.id}
                            ref={(node) => {
                              if (node)
                                rowHeights.current.set(
                                  line.id,
                                  node.offsetHeight,
                                );
                            }}
                          >
                            <td className="invoice-position-cell">
                              {draft.lines.findIndex(
                                (item) => item.id === line.id,
                              ) + 1}
                              .
                            </td>
                            <td>
                              <PreviewTarget
                                fieldId={`line-${line.id}-description`}
                                label={`Edit description for service ${draft.lines.findIndex((item) => item.id === line.id) + 1}`}
                                printOnly={printOnly}
                              >
                                {line.description || 'Service'}
                              </PreviewTarget>
                            </td>
                            <td>
                              <PreviewTarget
                                fieldId={`line-${line.id}-service-date`}
                                label={`Edit service date for service ${draft.lines.findIndex((item) => item.id === line.id) + 1}`}
                                printOnly={printOnly}
                              >
                                {formatInvoiceDate(
                                  line.serviceDate ?? draft.invoiceDate,
                                )}
                              </PreviewTarget>
                            </td>
                            <td className="invoice-number-cell">
                              <PreviewTarget
                                fieldId={`line-${line.id}-hours`}
                                label={`Edit hours for service ${draft.lines.findIndex((item) => item.id === line.id) + 1}`}
                                printOnly={printOnly}
                              >
                                {line.hours}
                              </PreviewTarget>
                            </td>
                            <td className="invoice-number-cell">
                              <PreviewTarget
                                fieldId={`line-${line.id}-rate`}
                                label={`Edit rate for service ${draft.lines.findIndex((item) => item.id === line.id) + 1}`}
                                printOnly={printOnly}
                              >
                                {line.rate} {draft.currency}
                              </PreviewTarget>
                            </td>
                            <td className="invoice-number-cell">
                              {value.valid
                                ? `${formatInvoiceAmount(value.amount?.toNumber() ?? 0)} ${draft.currency}`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {pageIndex === pageLines.length - 1 && (
                    <>
                      <div className="preview-total invoice-fixed">
                        <strong>Gesamt total</strong>
                        <strong>
                          {total.valid
                            ? `${formatInvoiceAmount(total.amount?.toNumber() ?? 0)} ${draft.currency}`
                            : '—'}
                        </strong>
                      </div>
                      {draft.notes && (
                        <p className="invoice-fixed invoice-notes">
                          {draft.notes}
                        </p>
                      )}
                    </>
                  )}
                  {(draft.invoiceClosingLine || draft.invoiceFooter) && (
                    <footer className="invoice-footer">
                      {draft.invoiceClosingLine && (
                        <div className="invoice-closing-line">
                          {draft.invoiceClosingLine}
                        </div>
                      )}
                      {draft.invoiceFooter && (
                        <div className="invoice-footer-text">
                          {draft.invoiceFooter}
                        </div>
                      )}
                    </footer>
                  )}
                </section>
              </div>
            ))}
            {!printOnly && (
              <div
                className="invoice-page-stage qr-bill-stage"
                style={{
                  width: `${A4_WIDTH_PX * previewScale}px`,
                  height: `${105 * (96 / 25.4) * previewScale}px`,
                }}
              >
                <QrBillPreview
                  draft={draft}
                  invoiceNumber={draft.suggestedNumber}
                />
              </div>
            )}
          </div>
        </div>
        {!printOnly && (
          <div
            className="preview-toolbar"
            ref={previewToolbarRef}
            role="group"
            aria-label="Invoice preview zoom controls"
          >
            <button
              type="button"
              className="secondary"
              aria-label="Zoom out"
              disabled={previewScale <= MIN_MANUAL_PREVIEW_SCALE}
              onClick={() => {
                setPreviewScaleMode('manual');
                setPreviewScale((scale) =>
                  clampManualPreviewScale(
                    Math.round((scale - MANUAL_PREVIEW_SCALE_STEP) * 10) / 10,
                  ),
                );
              }}
            >
              −
            </button>
            <output aria-label="Invoice preview zoom level" aria-live="polite">
              {Math.round(previewScale * 100)}%
            </output>
            <button
              type="button"
              className="secondary"
              aria-label="Zoom in"
              disabled={previewScale >= MAX_MANUAL_PREVIEW_SCALE}
              onClick={() => {
                setPreviewScaleMode('manual');
                setPreviewScale((scale) =>
                  clampManualPreviewScale(
                    Math.round((scale + MANUAL_PREVIEW_SCALE_STEP) * 10) / 10,
                  ),
                );
              }}
            >
              +
            </button>
            <button
              type="button"
              className="secondary preview-fit-page"
              aria-pressed={previewScaleMode === 'page'}
              onClick={() => setPreviewScaleMode('page')}
            >
              Fit page
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function settingsLogo(dataUrl: string | null | undefined): string | null {
  return dataUrl ?? null;
}

function websiteHref(value: string): string {
  const website = value.trim();
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}

function PreviewTarget({
  fieldId,
  label,
  children,
  printOnly = false,
}: {
  fieldId: string;
  label: string;
  children: import('react').ReactNode;
  printOnly?: boolean;
}): JSX.Element {
  if (printOnly) return <>{children}</>;
  return (
    <button
      type="button"
      className="preview-target"
      aria-label={label}
      onClick={() => {
        const field = document.getElementById(fieldId);
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        field?.focus();
      }}
    >
      {children}
    </button>
  );
}

function formatInvoiceDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function formatInvoiceAmount(value: number): string {
  return new Intl.NumberFormat('de-CH', { maximumFractionDigits: 2 }).format(
    value,
  );
}
