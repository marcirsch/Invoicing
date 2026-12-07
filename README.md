# Local Invoicing App

Local Invoicing is a desktop invoicing application for small Swiss service businesses. It is built with Electron, React, and TypeScript for macOS and Windows.

Users can manage customers in a human-readable CSV file, prepare German-language invoices in CHF or EUR, preview multi-page A4 output, issue invoices, and archive PDFs with a Swiss QR-bill as the final page.

## Current status

Customer management, invoice drafting and preview, per-row service dates, invoice issuance, replacement invoices, and the archive UI are implemented. Release validation remains incomplete. The latest evidence recorded in [the release validation record](docs/release-validation.md) is from 2026-10-24: native macOS DMG/ZIP creation and packaged startup smoke passed, while Windows packaging has not been run. Workflow, corrected-PDF, QR-bill, and accessibility reviews are still incomplete in that record. These are dated results; check the record and refresh its evidence before making a release decision. Do not treat the app as release-ready.

## Features and local data

- Customer records live in a user-selected CSV file. The app preserves unknown columns and detects external file changes before writing.
- Company details, invoice preferences, and the active draft are stored in the app's local user-data directory. Issued-invoice metadata follows the selected archive folder with the generated PDFs.
- Invoice lines support service dates, reusable service templates, customer default rates, and exact decimal calculations. Each line is rounded half-up to cents before invoice totals are summed.
- The editor provides Classic and Simple invoice templates, a measured multi-page A4 preview, and adjustable preview scaling. Invoice paper styling stays independent of the app's System, Light, or Dark appearance.
- Issuing validates invoice and QR-bill data before consuming an invoice number. It saves an immutable invoice snapshot and writes the PDF to the selected archive folder, with the QR-bill as its last page. Existing PDFs are never replaced; corrections use a replacement invoice with a new number.
- Swiss QR-bill pages are generated with `swissqrbill` and PDFKit, then appended with `@cantoo/pdf-lib`. Validate output against the SIX guidance effective on the review date before release.

Invoice dates are stored as `YYYY-MM-DD`; automatic due dates use calendar-day arithmetic, and manual due-date overrides persist until reset. Issued snapshots and recovery journals are stored in the selected archive folder beside the PDFs. Existing app-data archives are migrated when an archive folder is selected, and archive metadata follows later folder changes. The transaction journal's PDF digest helps reject conflicting output. Malformed saved drafts are preserved and reported.

## Documentation

- [Repository guidance](.agents/AGENTS.md)
- [Release validation record](docs/release-validation.md)
- [Customer CSV guidance](.agents/reference/csv-data.md)
- [Electron guidance](.agents/reference/electron.md)
- [Invoice domain guidance](.agents/reference/invoice-domain.md)
- [Preview and PDF guidance](.agents/reference/pdf-preview.md)
- [Renderer and accessibility guidance](.agents/reference/components.md)

## Development

This section assumes you are starting with a fresh checkout and have not used Node.js or Electron before.

### 1. Install prerequisites

Install the current LTS version of [Node.js](https://nodejs.org/). The installer includes `npm`, the package manager used by this project.

After installation, open a new Terminal (macOS/Linux) or PowerShell (Windows) and confirm that both commands work:

```bash
node --version
npm --version
```

Any recent Node.js LTS release should work. If either command is not found, restart the terminal after installing Node.js.

### 2. Open the repository

Clone the repository, or open the directory you already downloaded:

```bash
cd /path/to/Invoicing
```

Replace `/path/to/Invoicing` with the actual location on your computer. You can check that you are in the right directory with:

```bash
ls
```

You should see `package.json` and the `src` directory.

### 3. Install project dependencies

Run this once after cloning the repository to install the versions recorded in `package-lock.json`:

```bash
npm ci
```

This installs Electron, React, TypeScript, and the other required packages into the local `node_modules` directory. That directory is generated locally and is not part of the source code. Use `npm install` when intentionally changing dependencies and updating the lockfile.

If dependencies are already installed, you can skip this step unless the dependency files changed or you need a clean install.

### 4. Start the app in development mode

```bash
npm run dev
```

This starts Electron Vite and opens the desktop application. Keep this terminal window open while using the app. When you edit a source file, the development process rebuilds the relevant part of the app.

Stop the development app with `Ctrl+C` in the terminal.

### 5. Run the checks

Run these commands from the repository directory after making changes:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run smoke
```

They check TypeScript types, report code-quality issues, and run the automated tests. A command that finishes successfully exits without an error status.

`npm run format:check` checks whether files follow the repository’s Prettier formatting rules. To format the source files automatically, run:

```bash
npm run format
```

Review the resulting changes before committing them.

### 6. Create and smoke-test a production build

```bash
npm run build
npm run smoke
```

`npm run build` compiles the main process, preload script, and renderer into the generated `out` directory. `npm run smoke` builds the app, launches that production output, and verifies the renderer and preload bridge initialize. It does not create an installer. A successful result ends with:

```text
Smoke test passed: Electron loaded the renderer and preload bridge.
```

If this command fails, copy the complete terminal output when reporting the problem. It identifies whether dependency installation, compilation, Electron startup, or preload initialization failed.

### 7. Build native review artifacts

Build on the target operating system. Forge makers require native macOS for DMG output and native Windows for the Windows installer; the commands use the host architecture.

```bash
npm run make:mac
npm run smoke:packaged
```

On Windows, run:

```powershell
npm run make:win
npm run smoke:packaged
```

Artifacts are written under `release/make/` so Forge output stays separate from Electron Vite's `out/` build directory. macOS produces a DMG and ZIP; Windows produces a Squirrel Setup executable, its package metadata, and a ZIP. The version/platform/architecture are in Forge's artifact names or output paths. `smoke:packaged` launches the packaged executable with a fresh temporary user-data directory, checks the renderer/preload handshake, then removes only that directory. These are review builds without trusted distribution signing or notarization, not public distribution packages. Record artifact names and SHA-256 values in the [release validation record](docs/release-validation.md).

Do not run platform packaging from a different operating system as a substitute for native installer verification.

### 8. Typical day-to-day workflow

After the initial setup, the usual workflow is:

```bash
cd /path/to/Invoicing
npm run dev
```

After editing code, stop the app and run the checks:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run smoke
```

### Troubleshooting

- **`node` or `npm` is not recognized:** install Node.js LTS and restart your terminal.
- **`npm ci` fails:** confirm your internet connection, then retry from the repository directory. `node_modules` can be regenerated by running `npm ci` again.
- **`Electron uninstall` or `Electron failed to install correctly`:** Electron’s desktop runtime was not downloaded. From the repository directory, run `node node_modules/electron/install.js`, then retry `npm run dev`.
- **The app does not open:** check the terminal output first. Stop the process with `Ctrl+C`, run `npm ci` again, and retry `npm run dev`. Use `npm run smoke` to check the production launch and preload bridge.
- **A port is already in use:** close another development process for this repository, then run `npm run dev` again.
- **TypeScript or lint errors appear after editing:** read the file and line number shown in the command output, fix the source, and rerun the command.

Filesystem and native dialogs stay in `src/main`; the renderer receives only narrow preload APIs. Customer CSV loading retains delimiter, line endings, BOM, headers, unknown columns, and text values, and refuses writes after an external content change.
