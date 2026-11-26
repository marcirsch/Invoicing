# Feature: UI alignment, save feedback, and invoice preview zoom

This plan covers four UI refinements requested with screenshots: align the service template rate field and helper in Settings, give Save settings clear completion feedback, improve the Customers page heading/actions layout, and add invoice preview zoom and fit-to-page controls. Do not implement until the user approves this plan.

## Feature Description

Improve the visual alignment and interaction feedback of Settings and Customers, and give users control over invoice preview scale. Preserve existing settings persistence, customer CSV behavior, invoice page measurement, print rendering, and keyboard accessibility.

## User Story

As a small-business owner preparing invoices, I want the settings and customer controls to line up clearly, confirmation when settings save, and controls to zoom or fit the invoice preview, so that I can work confidently and inspect the page at a useful size.

## Problem Statement

- In Settings, the disabled customer-rate input shows a helper line that makes the rate column taller than neighboring fields. The current four-column grid aligns the bottom edge of the fields, so the extra line causes the rate input to sit higher than the service date, hours, and amount fields (screenshot 1).
- Save settings reports progress only while the request is pending. A successful save gives no visible confirmation; failures already appear through the existing error message.
- On Customers, the action buttons wrap inside a flex row. At the screenshot's width, “Add customer” wraps onto a new line at the left of the action group, while the CSV path wraps at an awkward point beneath the title (screenshot 2).
- The invoice preview automatically scales down to fit its width, capped at 100%, but has no user-operated zoom or fit-page control.

## Solution Statement

1. Restructure the service-template field area so all controls align consistently when the rate helper appears, including at narrow widths. Keep the helper associated with its input and retain the current customer-rate behavior.
2. Add a visible, accessible saved confirmation after a successful save. Clear it as soon as a setting changes or another save begins; continue showing existing saving and error states.
3. Give the Customers heading, CSV path, and actions a stable responsive layout. Keep the path readable and make wrapped actions align intentionally instead of leaving the primary action stranded at the start of a second row.
4. Add accessible zoom out/in controls and a Fit page action to the invoice preview. Preserve the existing automatic fit-to-width as the initial mode, bound manual zoom to a useful range, and keep print-only rendering at scale 1. Fit page should fit one A4 page within the preview viewport's available width and height where the viewport has a bounded height; in naturally scrolling narrow layouts, it should fit width.

## Feature Metadata

**Feature Type**: UI enhancement and usability fixes  
**Estimated Complexity**: Medium  
**Primary Systems Affected**: SettingsForm, useSettings/App save flow, CustomerList, InvoiceWorkspace, global styles  
**Dependencies**: None

## CONTEXT REFERENCES

### Relevant Codebase Files — read before implementation

- `src/renderer/components/SettingsForm.tsx:15-80, 125-180, 250-410, 445-460` — field and submit patterns, service-template layout, helper line, and transient save button label.
- `src/renderer/hooks/useSettings.ts:5-43` — save lifecycle, saving/error state, and settings update.
- `src/renderer/App.tsx:175-185, 310-335` — settings save callback and SettingsForm props.
- `src/renderer/components/CustomerList.tsx:35-75` — heading, CSV path, and action structure.
- `src/renderer/styles/global.css:80-110, 250-290, 380-550, 1210-1310` — button rows, section heading, service template grid, and responsive breakpoints.
- `src/renderer/components/InvoiceWorkspace.tsx:115-130, 225-250, 930-990` — preview refs, current scale calculation, viewport and A4 page staging.
- `src/renderer/styles/global.css:748-790, 1270-1335` — preview viewport sizing and desktop/mobile scroll behavior.
- `.agents/reference/components.md` — accessible renderer form and control conventions.
- `.agents/reference/pdf-preview.md` — preview/PDF separation and visual review guidance.
- `.agents/AGENTS.md` — renderer, theme, and invoice-preview product rules.

### New Files to Create

- No application source files are expected. Add tests to existing relevant test suites only if the implementation introduces testable extracted behavior.

### Relevant Documentation

- No external library documentation is needed. This work uses React, CSS, and existing DOM ResizeObserver behavior already used by the preview.

### Patterns to Follow

- Keep local UI state in the existing component/hook that owns the operation; use `role="status"` or a polite live region for non-error confirmation.
- Keep failure feedback in the existing error path and retain disabled/pending behavior while saving.
- Use CSS grid/flex responsive rules already present in `global.css`; do not add inline style rules except for the existing dynamic preview scale and page dimensions.
- Keep invoice content at its canonical 210 × 297 mm size. Scale the preview stage and paper together, and do not apply preview zoom to PDF/print output.
- Keep scale recalculation responsive to viewport resizes. Avoid changing pagination's content measurement based on visual zoom.
- Preserve visible focus styling and accessible names for icon-only or compact zoom controls.

## IMPLEMENTATION PLAN

### Phase 1: Fix Settings field alignment

- Adjust `.service-card-fields` and the Settings-only service-template field markup/styles so the date, hours, rate, and amount controls align even when `service-template-rate-help` is present.
- Prefer a dedicated helper row or a consistent reserved helper area over vertically centering the whole rate field differently. Ensure the amount separator remains visually coherent.
- Check the default and customer-rate modes at desktop and narrow viewport widths.

### Phase 2: Add save confirmation

- Add a success state to the Settings save flow (or SettingsForm if scoped there) and expose it with a polite live status such as “Settings saved.”
- Keep “Saving…” during the pending request and existing error text on failure.
- Clear success feedback when the user edits settings and when a new save starts. Avoid a stale success state if a later save fails.

### Phase 3: Rework Customers header layout

- Adjust the `section-heading` layout and, if useful, split the action controls into semantic groups without changing their callbacks.
- Keep the page title and CSV path visually grouped; present a long path without breaking the final extension into a single-character line.
- Make action wrapping consistent at the screenshot width and at tablet/mobile widths. Preserve migration and loading disabled states.

### Phase 4: Add preview zoom controls

- Add a compact preview toolbar with accessible Zoom out, zoom percentage or range control, Zoom in, and Fit page actions.
- Retain automatic fit-to-width as the initial scale. Use a bounded manual zoom range (proposed 50%–150%, 10% increments); Fit page should compute a scale from available viewport dimensions and update on resize. In layouts without a bounded preview height, fit width.
- Keep all invoice pages and the QR-bill page at the selected scale; preserve proportional gaps and avoid clipping/overlap in stage dimensions.
- Keep print-only output at 100% and omit interactive controls in print-only mode.
- Ensure the zoom change does not affect `offsetHeight`-based invoice page assignment or change the PDF layout.

### Phase 5: Validate behavior and visuals

- Add or update component/unit coverage for save status transitions and any extracted scale calculation logic where practical.
- Run the repository's typecheck, lint, format check, and relevant tests, then manually inspect Settings, Customers, and one- and multi-page invoice previews at desktop and narrow widths.
- Confirm keyboard operation, focus visibility, accessible names/status announcements, and print/PDF output remaining unchanged.

## STEP-BY-STEP TASKS

### UPDATE `src/renderer/components/SettingsForm.tsx` and `src/renderer/styles/global.css`

- **IMPLEMENT**: Align service-template fields in both customer-rate modes; place helper copy without shifting only the rate input vertically; make the row responsive.
- **PATTERN**: Existing `.service-card-fields` grid and breakpoint rules in `global.css`; associated labels and help copy in SettingsForm.
- **GOTCHA**: This card is also used in the invoice editor. Scope Settings-only layout changes where needed so invoice service cards do not regress.
- **VALIDATE**: `npm run typecheck` and manual visual inspection in both rate modes.

### UPDATE `src/renderer/hooks/useSettings.ts`, `src/renderer/App.tsx`, and `src/renderer/components/SettingsForm.tsx`

- **IMPLEMENT**: Surface explicit success feedback after `saveSettings` resolves successfully; clear it on edits and the next save; preserve current pending and error behavior.
- **PATTERN**: Existing boolean result from `useSettings.save`, `saving`, and error props.
- **GOTCHA**: Settings may be changed from other UI actions; ensure the success state clears for edits made through SettingsForm and is not shown for failed saves.
- **VALIDATE**: Existing settings tests plus manual success/failure/edit-after-save flow.

### UPDATE `src/renderer/components/CustomerList.tsx` and `src/renderer/styles/global.css`

- **IMPLEMENT**: Give heading/path/actions a consistent responsive arrangement and stable button wrapping.
- **PATTERN**: `.section-heading`, `.button-row`, mobile breakpoints, existing `aria`/disabled state on actions.
- **GOTCHA**: CSV paths can be long and contain spaces; do not hide the path or make it overflow the panel. Preserve all existing action handlers and migration notice.
- **VALIDATE**: `npm run typecheck` and manual inspection at the screenshot's wide layout and at narrow widths.

### UPDATE `src/renderer/components/InvoiceWorkspace.tsx` and `src/renderer/styles/global.css`

- **IMPLEMENT**: Add keyboard-accessible zoom controls, bounded manual zoom, and Fit page calculation; resize page stages and spacing using the resulting scale.
- **PATTERN**: Existing `previewScale`, `ResizeObserver`, CSS custom property `--preview-scale`, `invoice-page-stage`, and A4 CSS-pixel conversion.
- **GOTCHA**: Preserve initial fit-to-width behavior, print-only 100% scale, QR-bill scaling, pagination measurements, and narrow layouts with natural page scrolling.
- **VALIDATE**: `npm run typecheck`, relevant layout tests, and manual preview inspection with one and multiple pages.

## TESTING STRATEGY

### Unit/Component Tests

- Cover any extracted pure scale helper for fit-width/fit-page calculations, clamping, and small viewport dimensions.
- If the repository's current component test setup supports it, verify save success appears after a successful result, clears on edit/new save, and is absent on failure.
- Preserve existing invoice page layout tests; no expected pagination behavior should change.

### Manual Scenarios

- Settings: customer-rate off/on; helper visible/hidden; desktop and narrow widths; save succeeds, fails, then succeeds after an edit.
- Customers: long CSV path, all actions visible, action wrap at intermediate widths, no migration/loading state regressions.
- Invoice: initial fit-to-width, zoom minimum/maximum and increments, fit page after viewport resize, multiple invoice pages plus QR-bill, small/narrow layout, keyboard-only controls, print/PDF scale unchanged.

## VALIDATION COMMANDS

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm test`
- `npm run build`
- Manual UI checks listed above. Do not substitute screenshot/source inspection for rendered layout checks.

## ACCEPTANCE CRITERIA

- [ ] Settings service-template controls align consistently with the customer-rate helper both visible and hidden, across desktop and narrow widths.
- [ ] Save shows pending feedback, a clear success confirmation, and existing error feedback; stale success is cleared on edit or another save.
- [ ] Customers title, path, and actions have clear hierarchy; button wrapping remains intentional at the provided screenshot width and smaller widths; long paths remain usable.
- [ ] Invoice preview has accessible zoom in/out and Fit page controls, with a visible scale indication or equivalent understandable feedback.
- [ ] Zoom is bounded and all invoice/QR pages scale together; Fit page recalculates when the viewport changes.
- [ ] Initial preview behavior remains fit-to-width; print/PDF rendering remains at 100% and pagination behavior is unchanged.
- [ ] Typecheck, lint, formatting, tests, and build pass; manual visual and keyboard checks pass.

## NOTES

- The screenshots are visual evidence of the four issues only; they do not supply additional implementation instructions.
- The repository already has extensive staged and unstaged work, including the in-progress customer default-rate feature. Review and preserve that work carefully before implementation; do not reset, discard, or overwrite it.
- Proposed zoom bounds and increments (50%–150%, 10% steps) are a practical default for the implementation. They can be adjusted during implementation if the current viewport constraints call for it.

**Confidence score**: 8/10. The affected components and existing scale mechanism are identified. The main design choice to validate in implementation is the exact Customers header grouping and the fit-page behavior when the preview has no bounded height.
