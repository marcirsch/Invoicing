# Feature: Customer Default Rates

Implementation plan for optional per-customer hourly default rates, configurable rate sourcing, and customer-change updates to untouched invoice rows. Validate the current implementation and repository guidance before coding.

## Feature Description

Allow each customer to store an optional hourly `defaultRate` in the customer CSV. Settings lets the user choose whether new invoice rows take their rate from the selected customer or from the existing Service Template rate input. In customer-rate mode, changing the invoice customer updates rows whose rate the user has not manually edited. A customer with no default rate supplies an empty rate.

Older customer CSVs remain readable and are not rewritten silently. If `defaultRate` is absent, load customers with empty rates and require explicit migration before any CSV mutation. Migration appends the column after first creating a fresh backup of the exact current CSV.

## User Story

As a small-business owner, I want a default hourly rate per customer and new or untouched invoice rows to use the selected customer's rate, so I do not need to re-enter or synchronize customer-specific prices manually.

## Problem Statement

The app has one shared Service Template rate. It cannot represent customers with different hourly prices, and changing the invoice customer does not adjust rows already added.

## Solution Statement

Extend the customer contract and CSV mapping with optional text rate data, add an explicit customer-CSV migration flow, and add a Settings rate-source switch. Keep the existing Service Template switch controlling description and hours. Persist per-row rate-edit state in drafts so customer changes can refresh untouched rows without overwriting manual edits. Use the agreed Settings copy: switch label “Use customer rate”, switch description “Automatically fill in rate for the selected customer”, and customer-mode helper “Rate is automatically filled in for the selected customer.”

## Feature Metadata

**Feature Type**: Enhancement  
**Estimated Complexity**: High  
**Primary Systems Affected**: Customer model/validation/form, customer CSV service and IPC, Settings model/form, invoice draft and line editing, CSV and draft tests  
**Dependencies**: No new external dependencies

---

## CONTEXT REFERENCES

### Relevant Codebase Files IMPORTANT: READ THESE BEFORE IMPLEMENTING

- `.agents/AGENTS.md:7-11, 37-53, 66-92` — architecture, process boundaries, money rules, and validation commands. It references `plans/invoice-editor-ux-prd.md`, which is absent from the current tracked file list; do not treat it as available guidance.
- `.agents/reference/csv-data.md:7-29, 36-38` — CSV preservation, explicit migration, safe replacement, fingerprint checks, and test matrix.
- `src/shared/domain/customer.ts:1-8` — canonical Customer type.
- `src/shared/validation/customerValidation.ts:1-16` — customer form and IPC schema.
- `src/main/services/customerCsvService.ts:13-30, 36-103, 105-173, 175-250, 259-330` — header list, CSV mapping, new-file creation, customer writes, backups, and safe replacement.
- `src/main/ipc/customerHandlers.ts:10-63`, `src/shared/ipc/contracts.ts:17-39`, `src/preload/api.ts`, `src/preload/index.ts` — typed IPC and preload bridge for customer load/save and migration.
- `src/renderer/components/CustomerForm.tsx:11-23, 39-90, 93-145` — customer defaults, field/error pattern, and submit validation.
- `src/renderer/components/CustomerList.tsx:3-28, 41-78`, `src/renderer/hooks/useCustomers.ts:1-79` — list state and migration-required status/action.
- `src/renderer/components/SettingsForm.tsx:257-360` — current Service Template switches and rate input.
- `src/renderer/hooks/useInvoiceDraft.ts:70-115, 135-170`, `src/renderer/components/InvoiceWorkspace.tsx:430-455, 590-625, 795-865` — draft updates, selected-customer changes, row addition, and manual rate editing.
- `src/renderer/invoice/serviceLineActions.ts:1-31`, `tests/unit/serviceLineActions.test.ts:32-87` — pure line construction and deterministic tests.
- `src/shared/domain/invoice.ts:1-34`, `src/shared/validation/invoiceValidation.ts:34-64`, `src/main/services/draftStore.ts:12-63` — draft types, schema, and persisted draft compatibility.
- `src/shared/invoice/money.ts:13-38`, `src/shared/invoice/issueValidation.ts:160-195` — decimal syntax/limits and blank/invalid-rate issue behavior.
- `src/shared/domain/issuedInvoice.ts:9-30`, `src/shared/validation/issuedInvoiceValidation.ts`, `src/main/services/invoiceIssuanceService.ts:105-120` — issued snapshots; omit draft-only edit metadata.
- `tests/integration/customerCsvService.test.ts:8-87, 88-165` — CSV preservation, creation, backup, external-edit, and failed-replacement patterns.
- `tests/integration/draftStore.test.ts:12-52`, `tests/unit/customerValidation.test.ts`, `tests/unit/settingsValidation.test.ts` — draft round-trip, customer validation, and settings migration tests.

### New Files to Create

- No new source or test files are required; extend existing modules and test suites.

### Relevant Documentation

- `.agents/reference/csv-data.md` — required for migration and backup behavior.
- `.agents/reference/components.md` — labels, accessible validation, and focus guidance.
- No external docs or dependencies are needed; use installed Zod, CSV, and decimal patterns.

### Patterns to Follow

- **Types and validation:** Use `lowerCamelCase`, typed interfaces, immutable state, and Zod at CSV-save and IPC boundaries.
- **Money:** Keep `defaultRate` as decimal text. Accept blank or the existing non-negative invoice-rate syntax/limits (24 characters, at most 1,000,000); do not coerce to floating point. Interpret in the selected invoice currency. No FX or customer currency is added.
- **CSV:** Append `defaultRate`; preserve header spelling/order, observed dialect, BOM, line endings, final newline, unknown columns, and unrelated values. Use a fresh collision-safe sibling backup for migration; existing `.phase1-backup` may be stale.
- **Rate edit state:** Persist a draft-only per-line manual-rate-edited boolean. New lines start unedited; manual rate input changes mark edited; automatic updates do not. Missing marker in legacy v1 drafts defaults to protected/edited. Strip the marker from issued snapshots.
- **Settings behavior:** Add `useCustomerDefaultRate`, default false for old settings. Off uses `serviceTemplate.rate` for every added row, even if the existing template switch is off. That existing switch continues to control description and hours.
- **Customer switch:** In customer mode, a changed `customerId` updates every unedited row to the new customer's `defaultRate`, including clearing it if blank. Do nothing when ID did not change or custom mode is active.
- **Migration:** Load a legacy file with blank rates and a `requiresDefaultRateMigration` status. Customers page offers an explicit “Add defaultRate column” action and blocks CSV mutations until success. Recheck fingerprint/identity, back up exact bytes first, append one blank cell per row, and use safe replacement. Failure leaves source unchanged.

---

## IMPLEMENTATION PLAN

### Phase 1: Customer model and CSV migration

Extend customer type/schema, CSV mappings and new-file headers. Return migration-required status for old files and implement a main-process migration operation that creates a fresh backup before adding the column.

### Phase 2: Settings and UI

Add the backward-compatible rate-source setting, optional customer form field, Settings switch, and Customers migration notice/action. Keep the existing template switch for description/hours and disable the template rate input when customer mode is selected.

### Phase 3: Draft and invoice behavior

Add persisted manual-rate edit metadata with legacy protection. Choose the rate source independently of template description/hours. Refresh only unedited line rates after a real customer change in customer-rate mode; remove internal metadata from issued snapshots.

### Phase 4: Verification

Extend focused tests, run project checks, and manually exercise migration and the Settings/customer/invoice flows with disposable data.

---

## STEP-BY-STEP TASKS

### Task 1 — UPDATE customer model and validation

- **IMPLEMENT**: Add `defaultRate: string` to `Customer`, use `''` for new/legacy customers, and validate blank or non-negative decimal text using invoice rate limits. Keep it a string.
- **PATTERN**: `src/shared/domain/customer.ts:1-8`; `src/shared/validation/customerValidation.ts:9-16`.
- **GOTCHA**: Empty is valid; malformed, negative, overlong, or over-limit values cannot be saved through the form/IPC.
- **VALIDATE**: `npx vitest run tests/unit/customerValidation.test.ts`

### Task 2 — UPDATE CSV load, creation, and migration service

- **IMPLEMENT**: Append `defaultRate` to canonical fields and generated headers; map missing values to blank. Let old files load with a migration-required status. Add an explicit service operation to append the header and blank cells to existing rows.
- **PATTERN**: `src/main/services/customerCsvService.ts:44-103, 175-205, 207-330`.
- **GOTCHA**: Create a unique backup of current bytes (not the possibly stale `.phase1-backup`) before migration; abort on backup failure. Recheck fingerprint/identity before replace. Preserve dialect/unknown columns and original content on error. A pre-existing column named `defaultRate` becomes active data; surface invalid values without coercion.
- **VALIDATE**: `npx vitest run tests/integration/customerCsvService.test.ts`

### Task 3 — UPDATE customer IPC and migration UI

- **IMPLEMENT**: Return customers plus `requiresDefaultRateMigration` from load/list/reload. Add a validated `customers:migrate-default-rate` operation through handler, IPC contract, and preload. Show a migration notice/action and disable Add/Edit/Delete until migration succeeds; refresh state after completion.
- **PATTERN**: `src/main/ipc/customerHandlers.ts:18-63`; `src/shared/ipc/contracts.ts:25-34`; `src/renderer/components/CustomerList.tsx:41-78`; `src/renderer/hooks/useCustomers.ts:1-79`.
- **GOTCHA**: Legacy customers remain usable for invoice selection while CSV writes are blocked. Use current safe error handling and do not expose filesystem paths or stack traces.
- **VALIDATE**: `npm run typecheck && npx vitest run tests/integration/ipcValidation.test.ts tests/integration/customerCsvService.test.ts`

### Task 4 — UPDATE Settings rate-source control

- **IMPLEMENT**: Add `useCustomerDefaultRate`, default false for fresh and legacy settings. Add an accessible switch in the Service Template section with label “Use customer rate” and description “Automatically fill in rate for the selected customer”. When enabled, disable the custom rate input and show the helper text “Rate is automatically filled in for the selected customer.” Explain that the existing template switch controls description/hours.
- **PATTERN**: `src/shared/domain/settingsDefaults.ts:1-35`; `src/shared/validation/settingsValidation.ts:1-67`; `src/renderer/components/SettingsForm.tsx:257-360`.
- **GOTCHA**: The selected rate source applies even when Service Template is disabled. Custom mode always uses the existing template rate input. Keep the agreed customer-rate copy exact in the switch label, description, and helper text.
- **VALIDATE**: `npm run typecheck && npx vitest run tests/unit/settingsValidation.test.ts tests/integration/settingsStore.test.ts`

### Task 5 — UPDATE draft metadata and line construction

- **IMPLEMENT**: Add per-row manual rate edit metadata to the draft line schema; default missing legacy values to protected/edited and initialize new lines as unedited. Update pure line construction to use selected customer default or template rate independently of template description/hour enablement.
- **PATTERN**: `src/shared/validation/invoiceValidation.ts:34-64`; `src/main/services/draftStore.ts:12-63`; `src/renderer/invoice/serviceLineActions.ts:1-31`.
- **GOTCHA**: Keep persisted draft v1 readable. Explicitly omit edit metadata when building issued lines in `src/main/services/invoiceIssuanceService.ts:105-120`.
- **VALIDATE**: `npx vitest run tests/unit/serviceLineActions.test.ts tests/integration/draftStore.test.ts tests/integration/invoiceIssuanceService.test.ts`

### Task 6 — UPDATE manual-edit and customer-change behavior

- **IMPLEMENT**: Mark a row edited when its rate input changes. In draft updates, detect a changed customer ID; in customer mode copy the new customer's rate to every unedited row, clearing when empty. Preserve edited rows. In custom mode, customer changes leave all rates unchanged.
- **PATTERN**: `src/renderer/hooks/useInvoiceDraft.ts:70-115, 135-170`; `src/renderer/components/InvoiceWorkspace.tsx:430-455, 795-865`.
- **GOTCHA**: A row remains protected even if a user-entered value equals the old customer default. Do not react to same-ID customer updates.
- **VALIDATE**: `npx vitest run tests/unit/serviceLineActions.test.ts tests/integration/draftStore.test.ts tests/unit/issueValidation.test.ts`

### Task 7 — ADD regression coverage

- **IMPLEMENT**: Cover settings/customer schema defaults, CSV migration and backup failures, legacy file loading, all line-source combinations, customer changes, manual edit persistence, protected legacy rows, and issued snapshot metadata exclusion.
- **PATTERN**: `tests/integration/customerCsvService.test.ts:8-87`; `tests/unit/serviceLineActions.test.ts:32-87`; `tests/integration/draftStore.test.ts:12-52`.
- **GOTCHA**: Use temporary files and deterministic IDs/rates; never use the live CSV or archive.
- **VALIDATE**: `npm test`

### Task 8 — VERIFY complete implementation

- **IMPLEMENT**: Run all automated checks and manually verify migration, Settings mode, customer form, adding rows, customer switching, draft reload, and issue validation with disposable data.
- **PATTERN**: `package.json` scripts; `.agents/AGENTS.md:31-35, 90-92`.
- **GOTCHA**: Missing rates intentionally make an invoice row incomplete. Verify CHF/EUR applies the selected invoice currency to the same numeric rate without conversion.
- **VALIDATE**: `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build && npm run smoke`

---

## TESTING STRATEGY

### Unit Tests

- Customer validation accepts blank/valid decimal values and rejects invalid, negative, too-long, or over-limit values.
- Settings default and legacy migration produce custom-rate mode; both modes round-trip.
- Pure row builder honors selected rate source and independent template description/hour behavior.
- Manual edit metadata is marked only by user rate edits and survives immutable changes.

### Integration Tests

- CSV load/create/save maps rates, preserves unknown columns/dialect, and reports migration status for old headers.
- Migration appends blank cells, creates fresh backup, preserves source on backup/replace failure, and rejects external changes.
- DraftStore protects version-1 lines without edit metadata and round-trips new metadata.
- Customer switches update/clear only unedited rows in customer mode; edits/legacy lines remain unchanged; custom mode is unaffected.
- Issued snapshots omit edit metadata; blank rates continue through existing issue validation as incomplete.

### Manual Scenarios

- Add/edit customers with blank and decimal rates; verify CSV persistence.
- Select an old CSV, load it read-only, explicitly migrate, and inspect backup and appended header.
- Test customer/custom rate modes with Service Template enabled and disabled.
- Add rows for customers with/without rates; edit one row rate, switch customer, and verify only untouched rates update or clear.
- Save/reload and repeat; verify legacy rows remain protected and custom mode is unaffected by customer switches.
- Confirm blank/invalid rates are flagged before issue and CHF/EUR follows invoice currency.

---

## VALIDATION COMMANDS

From the repository root after implementation:

1. `npm run typecheck`
2. `npm run lint`
3. `npm run format:check`
4. `npx vitest run tests/unit/customerValidation.test.ts tests/unit/settingsValidation.test.ts tests/unit/serviceLineActions.test.ts`
5. `npx vitest run tests/integration/customerCsvService.test.ts tests/integration/draftStore.test.ts tests/integration/settingsStore.test.ts tests/integration/ipcValidation.test.ts tests/integration/invoiceIssuanceService.test.ts`
6. `npm test`
7. `npm run build`
8. `npm run smoke`
9. Manually exercise scenarios above with disposable data; never use the live customer CSV or archive.

---

## ACCEPTANCE CRITERIA

- [ ] Add/Edit Customer accepts an optional hourly `defaultRate`; blank values persist as empty.
- [ ] New CSVs include `defaultRate`; legacy CSVs load with blank rates and are read-only until explicit migration.
- [ ] Migration makes a fresh backup, appends the column without data/dialect loss, and leaves source unchanged on failure.
- [ ] Settings offers customer-rate and custom-rate modes; custom mode reuses the Service Template rate input.
- [ ] Rate source is independent of the existing template description/hour switch.
- [ ] Customer mode uses the selected customer's rate for new rows, leaving rate blank when absent.
- [ ] Customer changes update all unedited rows in customer mode, clear them for customers without a rate, and preserve edited rates.
- [ ] Custom mode leaves existing row rates unchanged when invoice customer changes.
- [ ] Rate edit state survives draft save/reload; legacy draft rows are protected.
- [ ] Issued invoice snapshots exclude draft-only edit metadata.
- [ ] Typecheck, lint, formatting, tests, build, smoke, and manual scenarios pass.

---

## COMPLETION CHECKLIST

- [ ] Model, schemas, and legacy defaults implemented.
- [ ] CSV migration, fresh backup, external-edit guard, IPC, and UI flow implemented.
- [ ] Settings/customer UI and validation implemented accessibly.
- [ ] Line source, manual edit tracking, customer-change refresh, and snapshot stripping implemented.
- [ ] Focused tests and full validation pass.
- [ ] Manual scenarios pass with disposable data.

---

## NOTES

- Rate rules reuse current non-negative decimal text, 24-character and 1,000,000 bounds, and decimal-safe calculation. No new arithmetic or dependency is needed.
- The same numeric default is interpreted in the invoice's CHF/EUR currency; there is no customer currency field or FX conversion.
- If an existing unknown column is already named `defaultRate`, it becomes active data. Surface invalid values with an actionable correction path rather than silently altering them.
- Default custom mode means the template rate supplies each new row even when the description/hour template is disabled. This changes the old previous-row rate fallback in that state; keep the exact switch label “Use customer rate”, description “Automatically fill in rate for the selected customer”, and helper “Rate is automatically filled in for the selected customer.” Verify the copy and behavior during manual review.
- **One-pass confidence: 8/10.** Main risks are safe migration across user CSV dialects and integrating migration status into existing customer IPC flows; explicit consent, fresh backups, read-only gating, and regression tests mitigate them.
