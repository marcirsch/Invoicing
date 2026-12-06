import type { InvoiceLineItem } from '../../shared/domain/invoice';
import type { ServiceTemplate } from '../../shared/domain/settings';

export type ServiceLineDropPosition = 'before' | 'after';
export interface ServiceLineRateSource {
  useCustomerDefaultRate: boolean;
  customerRate: string;
  templateRate: string;
}

export function refreshUntouchedRatesForCustomer(
  lines: InvoiceLineItem[],
  previousCustomerId: string | null,
  nextCustomerId: string | null,
  customerRate: string,
  useCustomerDefaultRate: boolean,
): InvoiceLineItem[] {
  if (!useCustomerDefaultRate || previousCustomerId === nextCustomerId)
    return lines;
  return lines.map((line) =>
    line.rateManuallyEdited === false ? { ...line, rate: customerRate } : line,
  );
}

export function reconcileCustomerChangeLines(
  currentLines: InvoiceLineItem[],
  suppliedLines: InvoiceLineItem[] | undefined,
  previousCustomerId: string | null,
  nextCustomerId: string | null,
  customerRate: string,
  useCustomerDefaultRate: boolean,
): InvoiceLineItem[] {
  return refreshUntouchedRatesForCustomer(
    suppliedLines ?? currentLines,
    previousCustomerId,
    nextCustomerId,
    customerRate,
    useCustomerDefaultRate,
  );
}

/** Creates a fresh invoice service from the enabled template or prior row. */
export function createServiceLine(
  id: string,
  template: ServiceTemplate | null,
  previous: InvoiceLineItem | undefined,
  invoiceDate: string,
  today: string,
  rateSource?: ServiceLineRateSource,
): InvoiceLineItem {
  const description = template?.description ?? previous?.description ?? '';
  const hours = template?.hours ?? previous?.hours ?? '';
  return {
    id,
    description,
    hours,
    rate: rateSource
      ? rateSource.useCustomerDefaultRate
        ? rateSource.customerRate
        : rateSource.templateRate
      : (template?.rate ?? previous?.rate ?? ''),
    serviceDate: template ? today : (previous?.serviceDate ?? invoiceDate),
    rateManuallyEdited: false,
  };
}

/** Returns a copied service immediately after its source, with a new ID. */
export function duplicateServiceLine(
  lines: InvoiceLineItem[],
  sourceId: string,
  duplicateId: string,
): InvoiceLineItem[] {
  const sourceIndex = lines.findIndex((line) => line.id === sourceId);
  if (sourceIndex < 0 || lines.some((line) => line.id === duplicateId))
    return lines;

  const duplicate = { ...lines[sourceIndex], id: duplicateId };
  return [
    ...lines.slice(0, sourceIndex + 1),
    duplicate,
    ...lines.slice(sourceIndex + 1),
  ];
}

/** Moves a service before or after another service without mutating the list. */
export function moveServiceLine(
  lines: InvoiceLineItem[],
  sourceId: string,
  targetId: string,
  position: ServiceLineDropPosition,
): InvoiceLineItem[] {
  const sourceIndex = lines.findIndex((line) => line.id === sourceId);
  const targetIndex = lines.findIndex((line) => line.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceId === targetId) return lines;

  const reordered = [...lines];
  const [source] = reordered.splice(sourceIndex, 1);
  const updatedTargetIndex = reordered.findIndex(
    (line) => line.id === targetId,
  );
  const insertionIndex = updatedTargetIndex + (position === 'after' ? 1 : 0);
  reordered.splice(insertionIndex, 0, source);

  return reordered.every((line, index) => line.id === lines[index]?.id)
    ? lines
    : reordered;
}
