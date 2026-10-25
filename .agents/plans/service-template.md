# Feature: Service Template

Implementation plan for an optional service template configured in Settings and used when adding invoice service rows. Validate the existing implementation and repository guidance before coding.

## Feature Description

Add one editable service template to Settings. When enabled, every click on **Add service** creates a new invoice row with the template's description, hours, and rate, a fresh row ID, and the current local calendar date. The new row is an independent copy; later template edits do not change rows already in the draft. When disabled, retain the existing Add service behavior, which copies values from the previous row or starts blank if there is no previous row.

The Settings template card uses the invoice service-card field layout and styling. It has no drag, duplicate, or remove actions. Its service-date field is disabled and displays today's date; the date is generated when a service is added and is not a stored template value.

## User Story

As a user who invoices for repeatable services, I want to configure an optional default service so that adding a service starts with the description, hours, and rate I use most often.

## Problem Statement

The invoice editor currently seeds a new service from the last row. Users who regularly use the same service must repeatedly correct or re-enter those values, and there is no persistent preference for the new-row defaults.

## Solution Statement

Persist an opt-in service-template setting with the normal app settings. Render it as a Settings section using the existing invoice-card field layout. In the draft hook, use the template when enabled, otherwise preserve the current previous-row fallback. Always assign a fresh ID and, for template-created rows, today's local date-only value.

## Feature Metadata

**Feature Type**: Enhancement
**Estimated Complexity**: Medium
**Primary Systems Affected**: Shared settings model and validation, Settings UI, invoice draft row creation, renderer styles, unit and settings-store tests
**Dependencies**: No new external dependencies

## Context References

### Read before implementation

- `src/shared/domain/settings.ts:2-13` — `Settings` is the app-wide persisted settings contract.
- `src/shared/domain/settingsDefaults.ts:2-28` — canonical defaults for fresh installs and invalid settings files.
- `src/shared/validation/settingsValidation.ts:9-67` — Zod base schema is used to load/migrate settings; the stricter schema validates Settings saves and IPC input.
- `src/main/services/settingsStore.ts:15-33` — settings load uses `settingsBaseSchema`, and both settings save paths validate before writing.
- `src/main/ipc/settingsHandlers.ts:23-35` and `src/shared/ipc/contracts.ts:16-24` — existing typed Settings IPC boundary; adding to `Settings` flows through it without a new IPC operation.
- `src/renderer/components/SettingsForm.tsx:25-50, 105-120, 209-247, 294-296` — validation mapping, form state updates, Invoice Defaults section, and submit flow.
- `src/renderer/hooks/useInvoiceDraft.ts:155-164` — current `addLine` behavior to branch on template enablement while preserving the disabled fallback.
- `src/renderer/App.tsx:300-330` — current Settings and InvoiceWorkspace props wiring.
- `src/renderer/components/InvoiceWorkspace.tsx:587-600, 765-797` — Add service control and existing service-date editor.
- `src/renderer/styles/global.css:290-307, 392-452, 1160-1198` — service-card visual tokens, field layout, and responsive breakpoints.
- `src/shared/invoice/money.ts:16-38, 55-61` — shared line-amount calculation and CHF/EUR formatting for the template card's display-only amount.
- `src/shared/invoice/dates.ts:1-22` — canonical ISO date-only validation and calendar arithmetic; avoid UTC conversion for today's local date.
- `tests/unit/settingsValidation.test.ts:23-33, 117-129` — settings validation and legacy-field defaults test pattern.
- `tests/integration/settingsStore.test.ts:24-60` — settings persistence and reload test pattern.
- `src/renderer/invoice/serviceLineActions.ts:1-21` and `tests/unit/serviceLineActions.test.ts:1-60` — pure service-line helpers and unit test pattern; extend this module for deterministic Add service row construction if useful.
- `.agents/AGENTS.md` — process boundaries, domain rules, code style, and validation commands.
- `.agents/reference/components.md:5-12, 21-41` — renderer component and accessibility guidance.
- `.agents/reference/invoice-domain.md:5-20, 34-39` — structured line data, exact money handling, and date-only conventions.

### New files

No new production files are required. Add or extend unit coverage in the existing settings and service-line test files. This plan itself is `.agents/plans/service-template.md`.

### Relevant documentation

- [Zod documentation](https://zod.dev/) — use the installed Zod schema patterns; no dependency upgrade is part of this feature.
- Repository references above are the source of truth for settings migration, form conventions, date-only values, and service-card presentation.

### Patterns and constraints

- Keep template `hours` and `rate` as strings, matching `InvoiceLineItem` and preserving partial user input. Reuse `calculateLineAmount` and `formatCurrency` for the display-only amount; never calculate with JavaScript floating-point arithmetic.
- Add a `serviceTemplate` settings object with `enabled`, `description`, `hours`, and `rate`. Do not persist `serviceDate`: it is always assigned when a new row is created.
- Default `enabled` to `false` and other template values to empty strings. This preserves existing behavior for fresh installs and gives existing settings files a safe opt-in migration.
- Give the nested template object and its fields Zod defaults in `settingsBaseSchema`, so older `settings.json` files load with the new defaults. Use the same string length limits as invoice line validation (`description`: 4000; `hours` and `rate`: 24). Do not require numeric completeness while editing; issuance already validates actual invoice rows.
- With the template enabled, it takes precedence over all previous-row values. With it disabled, preserve today's exact fallback: copy the last row's description, hours, rate, and optional service date, or use blanks and the draft invoice date when there is no prior row.
- For enabled-template rows, create a fresh UUID and set `serviceDate` to today's **local** `YYYY-MM-DD` calendar date. Use local date components (as `createDraft` currently does) rather than `toISOString().slice(0, 10)`, which may shift the displayed day across time zones.
- Keep the invoice row's service-date input editable. The disabled date requirement applies to the Settings template card; the invoice row date remains an independently editable value.
- Leave the Settings template inputs editable while the enable switch is off, so users can configure the template before turning it on. The switch controls whether Add service uses it.
- Visually reuse the existing service-card field classes/layout and theme tokens. Show a static “Service Template” heading, the description/date/hours/rate/amount fields, and no drag handle or row actions.

## Implementation Plan

### Phase 1: Model and persistence compatibility

1. Extend `Settings` with the optional-service-template structure, and add disabled/empty defaults.
2. Extend `settingsBaseSchema` with the matching nested schema and defaults. Keep limits consistent with `invoiceDraftSchema`. `settingsSchema` and IPC validation already build on this base schema.
3. Add tests proving defaults, valid and invalid template values, and legacy settings migration.

### Phase 2: Settings UI

1. Add the “Service Template” fieldset after Invoice Defaults, with an enable switch and editable service fields.
2. Render the template amount from hours/rate and the currently configured default currency using the existing money helpers.
3. Show a disabled date input with the current local date. Do not include a date in persisted template settings.
4. Reuse responsive service-card layout and existing theme-aware control styles. Keep drag, duplicate, and remove actions out of this card.

### Phase 3: Add service integration

1. Change the draft hook's `addLine` path to use template values when enabled, with a new UUID and a fresh local current date.
2. Preserve the existing previous-row copy behavior exactly when disabled.
3. Ensure each added line is an independent value copy; later Settings edits must not mutate existing draft rows.
4. Add deterministic unit tests for template enabled/disabled behavior, new IDs, date assignment, row independence, and empty-first-row fallback.

### Phase 4: Validation

1. Run typecheck, lint, formatting check, and the full Vitest suite.
2. Manually verify Settings save/reload, enabled and disabled behavior, current date display, amount refresh, and invoice row editing.

## Step-by-Step Tasks

### Task 1 — UPDATE settings model and schema

- **IMPLEMENT**: Add `serviceTemplate: { enabled: boolean; description: string; hours: string; rate: string }` to `Settings`; add a disabled default with empty strings. Add Zod defaults to the nested shape in `settingsBaseSchema` and matching field limits from `invoiceDraftSchema`.
- **PATTERN**: Mirror defaults for `invoiceFooter` and company preferences in `src/shared/validation/settingsValidation.ts:21-34` and `src/shared/domain/settingsDefaults.ts:21-28`.
- **GOTCHA**: `SettingsStore.load()` parses existing files through `settingsBaseSchema`; missing new keys must be defaulted there. Keep template strings as strings and do not validate partially typed values as numbers.
- **VALIDATE**: `npx vitest run tests/unit/settingsValidation.test.ts tests/integration/settingsStore.test.ts`

### Task 2 — ADD settings schema and migration tests

- **IMPLEMENT**: Assert default disabled/empty values; accept legal service text and decimal input strings; reject non-string fields and strings beyond existing invoice-line limits; assert legacy settings without `serviceTemplate` parse to the new defaults; assert a non-default template survives SettingsStore save/reload.
- **PATTERN**: Extend the legacy defaults case in `tests/unit/settingsValidation.test.ts:117-129` and round-trip persistence case in `tests/integration/settingsStore.test.ts:29-52`.
- **GOTCHA**: Preserve all existing legacy settings values during parsing; test only the new missing keys default, not whole-object fallback.
- **VALIDATE**: `npx vitest run tests/unit/settingsValidation.test.ts tests/integration/settingsStore.test.ts`

### Task 3 — UPDATE Settings template UI and styling

- **IMPLEMENT**: Add the “Service Template” section to `SettingsForm`. Bind enable, description, hours, and rate directly through immutable `onChange` updates to `settings.serviceTemplate`. Use a disabled date input showing today's local ISO date and shared calculation/formatting for Amount. Use the service-card field grid and theme tokens; render no row action controls.
- **PATTERN**: Mirror the Invoice Defaults fieldset in `src/renderer/components/SettingsForm.tsx:209-247` and card-field styling in `src/renderer/styles/global.css:392-452`.
- **GOTCHA**: The date is display-only and must not enter the persisted settings object. Inputs remain editable when the template is disabled; the toggle only affects Add service behavior. Keep the standard Settings Save button as the persistence action.
- **VALIDATE**: `npm run typecheck` and `npm run format:check`

### Task 4 — UPDATE new invoice service creation

- **IMPLEMENT**: When `settings.serviceTemplate.enabled`, create a new `InvoiceLineItem` from template description/hours/rate, assign a new UUID, and assign today's local date. Otherwise preserve the current prior-row/blank fallback exactly. Prefer a pure helper alongside existing service-line actions so the behavior can be unit-tested with supplied ID and date.
- **PATTERN**: Update `src/renderer/hooks/useInvoiceDraft.ts:155-164`; use existing UUID and local date construction from `createDraft` in `src/renderer/hooks/useInvoiceDraft.ts:9-24`; keep the existing immutable append through `update`.
- **GOTCHA**: New template values must be copied only at click time. Never reuse an existing service ID, template object reference, or a stale date stored in Settings. Do not change the invoice editor's ability to edit service dates.
- **VALIDATE**: `npx vitest run tests/unit/serviceLineActions.test.ts`

### Task 5 — ADD service creation tests

- **IMPLEMENT**: Cover enabled template overriding a populated previous row, new unique ID, today's supplied local date, copied string values, template edits not affecting prior rows, and disabled behavior for both existing-row and first-row cases.
- **PATTERN**: Follow the deterministic pure-function assertions in `tests/unit/serviceLineActions.test.ts:31-59`.
- **GOTCHA**: Avoid relying on the host timezone or wall clock in unit tests; inject a known local ISO date into the pure row builder. Include a date-boundary test for the local-date helper if one is extracted.
- **VALIDATE**: `npx vitest run tests/unit/serviceLineActions.test.ts`

### Task 6 — VERIFY feature and regressions

- **IMPLEMENT**: Run all project checks and manually verify the Settings and Invoice flows at desktop and narrow window widths in light and dark appearance.
- **PATTERN**: Commands in `.agents/AGENTS.md` and `package.json`.
- **GOTCHA**: `npm run format:check` includes the new plan only if repository Prettier handles Markdown; format the plan if needed, without modifying generated files.
- **VALIDATE**: `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`

## Testing Strategy

### Unit tests

- Settings base and full schemas: enabled flag, bounded string fields, valid defaults, and missing-template legacy migration.
- Pure service-line creation: enabled template overrides previous row; each row gets an independent copy, a fresh ID, and the supplied current date; disabled mode preserves previous-row values and date; no previous row falls back to empty values and the draft date.
- Amount display should use the existing money helper; no new money arithmetic is introduced.

### Integration tests

- Save and reload a configured template through `SettingsStore`.
- Load an existing settings file without template keys and assert existing settings survive while the template initializes disabled and empty.
- Existing settings IPC validation is schema-driven; run `tests/integration/ipcValidation.test.ts` to ensure the expanded Settings shape remains accepted and invalid values remain rejected.

### Manual scenarios

- Edit template while disabled, save, relaunch, and confirm values persist while Add service follows previous-row behavior.
- Enable template and add a service with an existing row present; confirm template values replace previous-row values and the date is today's local date.
- Add a second service, change the Settings template, and confirm both existing rows remain unchanged.
- Confirm invoice row fields remain editable, template date is disabled, amount updates for CHF and EUR, no drag/copy/remove controls appear on the Settings card, and responsive layout does not overflow.

## Validation Commands

- `npx vitest run tests/unit/settingsValidation.test.ts tests/integration/settingsStore.test.ts tests/integration/ipcValidation.test.ts tests/unit/serviceLineActions.test.ts`
- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm test`
- `npm run build`

## Acceptance Criteria

- [ ] Settings presents an optional Service Template card matching the invoice service fields and styling, without row actions.
- [ ] Template fields and enabled state persist through the existing Settings save/load path.
- [ ] Legacy settings files load with the template disabled and empty without losing other values.
- [ ] Enabled Add service rows copy template description, hours, and rate, get a fresh ID, and use today's local date.
- [ ] Disabled Add service behavior remains unchanged, including copying the prior row when present.
- [ ] Service date is disabled and current-date-only on the Settings template; invoice row dates remain editable.
- [ ] Shared decimal-safe amount formatting is used, and all validation commands pass.

## Completion Checklist

- [ ] Tasks completed in dependency order.
- [ ] Focused tests and full validation commands pass.
- [ ] Manual Settings and invoice scenarios pass in light/dark appearance and narrow layout.
- [ ] No IPC expansion beyond the existing typed Settings payload is needed.

## Notes

- No external research or new dependencies are required. The implementation is local to existing Settings, invoice draft, and renderer patterns.
- **One-pass confidence: 9/10.** The storage and UI integration points are explicit. The remaining practical risk is ensuring the Settings card shares the invoice card's visual rhythm without unintentionally reusing its invoice-only action behavior.
