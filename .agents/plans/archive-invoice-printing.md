# Feature: Print Selected Archived Invoices

Implementation plan for selecting and printing one or more archived invoices from the Archives tab. Read this plan with `.agents/AGENTS.md`, `.agents/reference/electron.md`, and `.agents/reference/pdf-preview.md` before implementation. The current working tree contains unrelated edits; preserve them.

## Feature Description

Add per-invoice selection and a bulk Print action to the issued-invoice archive. A single native device print dialog should receive all selected invoice pages in natural ascending invoice-number order. The user chooses the printer and print settings in that dialog. Each row's Actions menu also gets a Print invoice action that uses the same flow for that invoice alone.

The print output contains invoice pages only; it omits the Swiss QR-bill page. Printing uses the immutable invoice snapshot in the local archive, so it does not depend on the archived PDF being present.

## User Story

As a small-business owner, I want to select any number of archived invoices and print them together in invoice-number order, so I can send one ordered print job to the printer and choose its settings in the device's print dialog.

## Problem Statement

The Archives tab currently groups invoices by date and can open their PDFs, but it has no bulk selection, print action, or way to send a chosen invoice directly to the device print dialog.

## Solution Statement

Keep the existing date-grouped archive layout and add accessible row checkboxes, a filtered-results select-all control, selected count, and bulk Print action. The renderer sends selected archive IDs through a narrow preload API. The main process validates and resolves those IDs to archived snapshots, sorts the snapshots, and renders one sandboxed print document containing each invoice's existing print-only layout. Electron's native print dialog is opened once for the complete document. The Actions menu invokes that same print path with one ID.

## Feature Metadata

**Feature Type**: Enhancement  
**Estimated Complexity**: Medium  
**Primary Systems Affected**: Archive React view and styles; shared IPC contract and preload bridge; main-process invoice IPC/service; existing print-only renderer route and print CSS; unit and IPC integration tests  
**Dependencies**: Existing Electron 44, React, TypeScript, and Vitest dependencies; no new packages

---

## CONTEXT REFERENCES

### Relevant Codebase Files IMPORTANT: READ THESE BEFORE IMPLEMENTING

- `.agents/AGENTS.md:37-53, 66-92` — architecture, process boundaries, validation conventions, and project commands.
- `.agents/reference/electron.md:5-22, 24-38` — main/preload/renderer responsibilities, secure IPC, and cross-platform OS behavior.
- `.agents/reference/pdf-preview.md:3-24, 43-57` — existing invoice print layout rules, A4/page-break requirements, and rendering readiness.
- `src/renderer/components/InvoiceArchive.tsx:60-145, 148-219, 294-399` — archive state, search/group rendering, row actions, and popover behavior to extend.
- `src/renderer/components/invoiceArchiveGrouping.ts:8-48` — German locale numeric invoice comparison and existing descending display ordering; print ordering is ascending and spans all dates, so implement a separate comparator rather than changing archive display order.
- `src/renderer/styles/global.css:1330-1408, 1531-1809, 1811-1822` — print-only A4 rules, archive row grid, action controls, and responsive archive styles.
- `src/renderer/components/InvoiceWorkspace.tsx:443-456, 999-1032` — reusable `printOnly` invoice workspace and invoice paper/page rendering.
- `src/renderer/App.tsx:18-70` and `src/renderer/global.d.ts:7-10` — current single-invoice print route and typed renderer injection callback; extend this route for a batch while preserving issuance PDF rendering.
- `src/main/services/invoicePdfService.ts:4-46` — sandboxed BrowserWindow setup, route loading, serialized invoice injection, rendering readiness, and cleanup pattern to mirror. It uses `printToPDF` for issuance; the new user-facing service must call `webContents.print` instead.
- `src/main/ipc/invoiceHandlers.ts:8-47`, `src/shared/ipc/contracts.ts:21-49`, and `src/preload/api.ts:67-87` — invoice handler registration, public API contract, and narrow preload bridge.
- `src/main/ipc/registerHandlers.ts:71-127` and `src/main/security/validateIpcSender.ts:5-19` — common IPC sender validation, structured failures, and operation fallback messages.
- `src/main/index.ts:99-110` — construction and injection of archive/issuance services and the renderer URL.
- `tests/unit/invoiceArchiveGrouping.test.ts:52-130` — Vitest style for archive ordering, filtering, and immutable fixtures.
- `tests/integration/ipcValidation.test.ts:9-33` — handler registration with a captured `HandlerRegistrar`, invalid ID rejection, and service failure propagation.
- `package.json` — scripts: `typecheck`, `lint`, `format:check`, `test`, and `build`; Electron is `^44.9.3` and Vitest is `^4.1.11`.

### New Files to Create

- `src/shared/invoice/invoicePrintOrder.ts` — pure natural ascending sort helper for invoice number and revision order.
- `src/renderer/components/invoiceArchiveSelection.ts` — pure helpers to toggle one row, select/deselect visible rows, and derive checked/indeterminate state while retaining hidden selections.
- `src/main/services/invoicePrintService.ts` — sandboxed print document orchestration and native print-dialog invocation.
- `tests/unit/invoicePrintOrder.test.ts` — comparator tests.
- `tests/unit/invoiceArchiveSelection.test.ts` — selection behavior tests.

### Relevant Documentation YOU SHOULD READ BEFORE IMPLEMENTING

- [Electron `webContents.print` API](https://www.electronjs.org/docs/latest/api/web-contents#contentsprintoptions-callback) — use `silent: false` (the default), omit `deviceName`, pass one complete batch, and inspect callback success/failure. Treat `Print job canceled` as normal cancellation. Do not use `printToPDF` or silently choose a printer for this feature.
- `.agents/reference/electron.md` — retain sandboxing, context isolation, disabled Node integration, sender validation, and safe IPC payload handling.
- `.agents/reference/pdf-preview.md` — preserve A4 invoice page dimensions and explicit page breaks; wait for fonts and local images before printing.

### Patterns to Follow

**Naming and types:** Use lower camel case for functions and values, explicit exported interfaces where useful, type-only imports, and shared framework-neutral helpers under `src/shared`.

**Archive ordering:** `invoiceArchiveGrouping.ts` uses `new Intl.Collator('de-CH', { numeric: true, sensitivity: 'base' })`. Reuse those locale and options for ascending print order, then tie-break equal numbers with `right.revision - left.revision` so the latest archived revision prints first. Do not mutate caller arrays.

**IPC:** Keep renderer authority narrow. Expose `printInvoices(ids: string[])` in `IpcApi`; preload invokes only the fixed `archive:print` channel. Validate a non-empty, duplicate-free array of UUIDs in the main handler. Resolve records from `InvoiceArchiveStore`; never accept invoice contents or file paths from the renderer. Existing `registerHandlers` already calls `validateIpcSender` before every registered operation.

**Print route:** Mirror the restricted BrowserWindow settings and same-origin navigation guard in `invoicePdfService.ts`. Keep issuance's `renderInvoicePdf` behavior intact. The batch route validates serialized snapshots using `issuedInvoiceSchema`, renders each with the existing `InvoiceWorkspace` in `printOnly` mode, waits for all `.invoice-paper` pages, `document.fonts.ready`, and image decoding, then calls `webContents.print` once.

**Selection:** Store selected archive IDs in a `Set<string>`. Selecting all applies to current filtered results. Changing the query does not discard selected IDs; selecting all when some visible rows are selected adds the remaining visible rows, and selecting all again when all visible rows are checked removes only the visible IDs. Reconcile IDs against a successful refreshed archive list. Keep the bulk button disabled when no rows are selected and while printing.

**Print pagination:** Each invoice uses its existing invoice-only print layout; add a wrapper/page-break rule between separate invoice documents so the next invoice starts on a new page, even when the preceding invoice has multiple pages. Existing `.qr-bill-preview { display: none; }` remains in force. Do not append or recreate QR-bill PDFs.

**Errors and cancellation:** Return a structured IPC result through the existing `Result<T>` pattern. Native-dialog cancellation is a normal outcome and must not be surfaced as an error. Report rendering, missing-record, or printer failures using an actionable, user-safe message. Release the print window in `finally` after dialog completion or failure.

---

## IMPLEMENTATION PLAN

### Phase 1: Deterministic ordering and selection behavior

Add pure shared helpers for natural ascending invoice order and archive selection operations. Test these without Electron or React DOM dependencies.

### Phase 2: Print service and IPC contract

Expose a narrow `printInvoices(ids)` operation. Validate IDs in the main process, read archived snapshots, sort them, and pass them to the native print service. Extend registration and main-process construction without weakening the existing sender validation.

### Phase 3: Batch print renderer and Archives UI

Extend the print route to render a list of archived snapshots using existing print-only workspaces. Add page breaks between invoices. Add row checkboxes, filtered select-all, a selected count and bulk action, plus an Actions-menu Print invoice item. Surface errors and cancellation appropriately.

### Phase 4: Automated and manual verification

Cover sort/selection/IPC behavior with unit and integration tests, run all repository validation commands, and manually verify native dialogs and printed page order on supported desktop platforms.

---

## STEP-BY-STEP TASKS

### Task 1 — CREATE print ordering and archive selection helpers

- **IMPLEMENT**: Add a pure generic invoice print-order helper that copies and sorts by German-locale natural invoice number ascending, with latest revision first for equal numbers. Add selection helpers for toggling one ID and selecting/deselecting the current visible ID set without dropping hidden selections.
- **PATTERN**: `src/renderer/components/invoiceArchiveGrouping.ts:8-11, 41-47` for collation; `tests/unit/invoiceArchiveGrouping.test.ts:52-78` for sort assertions and non-mutation.
- **GOTCHA**: Archive screen ordering remains grouped by date and descending within groups. Print sorting is global across groups. Duplicate IDs must not produce duplicate print copies.
- **VALIDATE**: `npx vitest run tests/unit/invoicePrintOrder.test.ts tests/unit/invoiceArchiveSelection.test.ts`

### Task 2 — UPDATE the shared IPC contract, preload bridge, and invoice handler

- **IMPLEMENT**: Add `printInvoices(ids: string[]): Promise<Result<'printed' | 'cancelled'>>` to `IpcApi` and expose it through the fixed `archive:print` preload channel. Register the handler alongside existing archive actions; validate a non-empty unique UUID list, load every selected snapshot from `InvoiceArchiveStore`, then call the injected print service. Reject the whole request if any requested ID is invalid or missing. Add a specific safe fallback message for `archive:print` in the common handler wrapper.
- **PATTERN**: `src/shared/ipc/contracts.ts:40-49`, `src/preload/api.ts:71-87`, `src/main/ipc/invoiceHandlers.ts:23-47`, `src/main/ipc/registerHandlers.ts:85-99`, and `tests/integration/ipcValidation.test.ts:9-33`.
- **IMPORTS**: Use `z` from `zod`, `InvoiceArchiveStore`, and a type-only `InvoicePrintService` import; do not expose Electron types to `src/shared`.
- **GOTCHA**: Update all call sites and handler-registration test fixtures when adding the injected print service. Validation remains in the main process even though the UI only creates unique IDs. Empty input is invalid; the UI prevents submitting it.
- **VALIDATE**: `npx vitest run tests/integration/ipcValidation.test.ts` and `npm run typecheck`

### Task 3 — CREATE the sandboxed native invoice print service and batch print route

- **IMPLEMENT**: Add a main-process service that sorts the archived snapshots, creates a restricted BrowserWindow, loads a `printInvoices=1` route, injects serialized records, waits until all invoice pages/fonts/images render, then calls `webContents.print` once with `silent: false` and `printBackground: true`. Do not set `deviceName`; let the OS dialog control printer and settings. Resolve `printed` on success and `cancelled` for the Electron cancellation reason; throw other failures. Destroy the window in `finally`.
- **IMPLEMENT**: Extend `App.tsx` and its window callback type to validate and render multiple `IssuedInvoice` records. Reuse the same invoice-to-`InvoiceWorkspace` mapping used for issuance PDF rendering; leave the existing `printInvoice=1` route unchanged. Apply a page break before each invoice after the first; retain invoice-only output and the existing QR-bill suppression.
- **PATTERN**: `src/main/services/invoicePdfService.ts:9-46`, `src/renderer/App.tsx:18-70`, `src/renderer/global.d.ts:7-10`, `src/renderer/components/InvoiceWorkspace.tsx:443-456, 999-1032`, and `src/renderer/styles/global.css:1330-1408`.
- **GOTCHA**: Native dialog behavior and focus can differ by macOS/Windows. Confirm a hidden restricted print window still opens the OS dialog on both; adjust ownership/visibility only if manual verification shows the dialog is hidden or unusable. Preserve the existing issuance PDF path and its `printToPDF` settings. Validate callback reason strings against Electron 44 and handle rendering timeouts without leaking a BrowserWindow.
- **VALIDATE**: `npm run typecheck` and `npm run build`

### Task 4 — WIRE the print service into application startup and IPC registration

- **IMPLEMENT**: Construct the print service with the same local `rendererUrl` in `src/main/index.ts` and inject it when `registerHandlers` registers invoice handlers. Keep it separate from `InvoiceIssuanceService`, which continues to create archived PDFs.
- **PATTERN**: `src/main/index.ts:99-110` and `src/main/ipc/registerHandlers.ts:71-127`.
- **GOTCHA**: Preserve the current service construction order and use only the trusted local renderer URL already selected for dev or packaged builds.
- **VALIDATE**: `npm run typecheck` and `npm run build`

### Task 5 — UPDATE the Archives UI and styles

- **IMPLEMENT**: Add a checkbox for each archive row, with an accessible invoice-number label. Add a select-all checkbox scoped to the current filtered entries and expose its checked/indeterminate state. Keep selections across search changes, reconcile them after successful refresh, and show the total selection count even when some selected rows are filtered out. Add `Print (N)` in the Archives heading, disabled for zero selections or while pending. Add `Print invoice` to each Actions menu; close the popover before calling the same print API with only that row's ID. Announce actionable failures and treat cancellation normally.
- **IMPLEMENT**: Adjust the row grid and responsive CSS for the added checkbox; preserve existing horizontal row scrolling, focus indicators, popover positioning, and the current PDF status/actions.
- **PATTERN**: `src/renderer/components/InvoiceArchive.tsx:65-70, 141-160, 213-228, 294-379`; `.archive-invoice-row` and `.archive-row-actions` in `src/renderer/styles/global.css:1640-1658, 1734-1804`.
- **GOTCHA**: Bulk select applies to current search results; individual selected rows hidden by search remain selected. Clicking the row Actions print command prints that row alone, regardless of the current multi-selection. PDF-missing status does not disable Print because printing uses the archived snapshot. Preserve keyboard focus and announce selection/print status with semantic labels/live regions.
- **VALIDATE**: `npx vitest run tests/unit/invoiceArchiveSelection.test.ts` and `npm run typecheck`

### Task 6 — VERIFY the complete feature

- **IMPLEMENT**: Add/update integration assertions for invalid/empty/duplicate IDs, missing records, service invocation, normal cancellation, and propagated print failures. Run the project checks and manually exercise the UI and device dialog.
- **PATTERN**: `tests/integration/ipcValidation.test.ts:9-33`; scripts in `package.json`.
- **GOTCHA**: Automated tests cannot validate the native device dialog; perform manual verification on macOS and Windows. Confirm one dialog per batch and invoice-number order across different date groups.
- **VALIDATE**: `npx vitest run tests/integration/ipcValidation.test.ts tests/unit/invoicePrintOrder.test.ts tests/unit/invoiceArchiveSelection.test.ts tests/unit/invoiceArchiveGrouping.test.ts`; then `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build`.

---

## TESTING STRATEGY

### Unit Tests

- Invoice order: `RE-2` precedes `RE-10`; order is global and ascending across dates; locale/case-equivalent numbers compare consistently; same invoice number prints the highest revision first; input arrays are unchanged.
- Selection: toggling an ID is reversible; select-all adds all currently visible IDs; deselect-all removes only visible IDs; hidden selected IDs persist; empty visible IDs do not erase selection; refreshing against archive IDs prunes deleted records.

### Integration Tests

- Capture the `archive:print` handler using the existing `HandlerRegistrar` test pattern. Reject empty, malformed, and duplicate IDs before invoking the print service.
- Verify all records are resolved before printing, a missing ID aborts the whole batch, print receives sorted archived snapshots, and service failures propagate into the common structured failure handling.
- Verify Electron callback success and cancellation map to `printed` and `cancelled`; unexpected callback failures return the safe `archive:print` message.

### Edge Cases

- One invoice through bulk Print; one invoice through Actions; many invoices spanning date groups; natural ordering with numeric substrings; multiple revisions sharing an invoice number.
- Search changes while selected entries are hidden; select-all with no matches; partial and full visible selection; removed archive IDs after refresh.
- Missing archived PDF; long/multi-page invoice; missing or large logo; print dialog cancellation; invalid/missing printer; print window loading/render timeout.
- QR-bill preview must remain absent from print output; every next invoice begins on a fresh page; issuance PDF output remains unchanged.

---

## VALIDATION COMMANDS

### Level 1: Syntax, Types, and Style

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`

### Level 2: Focused Unit Tests

- `npx vitest run tests/unit/invoicePrintOrder.test.ts tests/unit/invoiceArchiveSelection.test.ts tests/unit/invoiceArchiveGrouping.test.ts`

### Level 3: IPC and Full Test Suite

- `npx vitest run tests/integration/ipcValidation.test.ts`
- `npm test`

### Level 4: Build

- `npm run build`

### Level 5: Manual Validation

- Select one invoice and several invoices from different date groups. Confirm count, selected state, deselection, filtered select-all, and preserved hidden selections.
- Click bulk Print and confirm exactly one native system dialog opens. Inspect the preview/order and change printer, copies, color, paper size, and duplex settings before printing. Confirm invoice pages print in natural ascending order, without QR-bill pages, and each invoice starts on a new page.
- Cancel the dialog and confirm Archives remains usable without an error. Exercise a printer failure and confirm a user-safe message.
- Use Actions → Print invoice while multiple different invoices are selected; confirm only the row invoice is sent to the same dialog.
- Print a missing-PDF archive record and a multi-page invoice. Confirm the existing issuance PDF still includes its QR-bill page and is unaffected.
- Verify native-dialog behavior on macOS and Windows because the app supports both platforms.

---

## ACCEPTANCE CRITERIA

- [ ] Any non-empty set of archived invoice rows can be selected; each revision is a separate selectable row.
- [ ] Select-all targets current search results; hidden individual selections persist across search changes; successful archive refresh removes IDs no longer present.
- [ ] Bulk Print is disabled when no invoices are selected or a print request is already pending and shows the selected count.
- [ ] One native OS print dialog opens for a batch, with no printer hard-coded; user can choose the device and its settings.
- [ ] The complete batch is sorted globally by natural ascending invoice number; latest revision is first for equal numbers.
- [ ] Each invoice is rendered with the existing `InvoiceWorkspace` print-only layout; invoices are separated by page breaks; QR-bill pages are omitted.
- [ ] Actions → Print invoice prints only that row using the same native-dialog path.
- [ ] Missing PDF files do not prevent printing from archived snapshots; missing records, invalid payloads, and printer failures produce safe errors; cancellation is not treated as an error.
- [ ] Main-process BrowserWindow remains sandboxed, context-isolated, Node-disabled, navigation-restricted, and reliably destroyed after printing.
- [ ] Existing invoice issuance/PDF behavior remains unchanged; automated checks and cross-platform manual dialog checks pass.

---

## COMPLETION CHECKLIST

- [ ] All tasks completed in order and each focused validation passes.
- [ ] Typecheck, lint, format check, full tests, and build pass.
- [ ] macOS and Windows native dialog/manual scenarios pass.
- [ ] Batch ordering, page breaks, missing-PDF printing, and unchanged issuance PDFs are confirmed.
- [ ] Current unrelated working-tree edits remain untouched.

## NOTES

- The Archives display stays grouped by issue date/newest first. Only the print job uses invoice-number ascending order.
- Revisions sharing the same invoice number print newest revision first, matching existing archive revision ordering.
- The public print result is `Result<'printed' | 'cancelled'>`; it reports job submission/dialog cancellation, not physical printer completion.
- **Confidence score**: 8/10. The archive, print-only renderer, IPC boundary, and ordering conventions are already present. The main implementation risk is cross-platform native dialog behavior from a hidden print BrowserWindow and ensuring CSS page breaks work across multiple nested invoice workspaces.
