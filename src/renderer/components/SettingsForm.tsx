import { useMemo, useState } from 'react';
import type { Settings } from '../../shared/domain/settings';
import { createInvoiceNumberProposal } from '../../shared/invoice/numbering';
import { settingsSchema } from '../../shared/validation/settingsValidation';
import {
  calculateLineAmount,
  formatCurrency,
} from '../../shared/invoice/money';
import { localDateToIso } from '../../shared/invoice/dates';

interface Props {
  settings: Settings;
  loading: boolean;
  saving: boolean;
  error: string | null;
  saved: boolean;
  onChange(settings: Settings): void;
  onSave(): Promise<boolean>;
  onClearArchive(): Promise<boolean>;
  onSelectArchive(): void;
  onSelectLogo(): void;
  onOpenRepository(): void;
}
export function SettingsForm({
  settings,
  loading,
  saving,
  error,
  saved,
  onChange,
  onSave,
  onClearArchive,
  onSelectArchive,
  onSelectLogo,
  onOpenRepository,
}: Props): JSX.Element {
  const [archiveCleared, setArchiveCleared] = useState(false);
  const [clearingArchive, setClearingArchive] = useState(false);
  const errors = useMemo(() => {
    const result: Record<string, string> = {};
    const ids: Record<string, string> = {
      'company.name': 'company-name',
      'company.address.street': 'company-street',
      'company.address.postalCode': 'company-postal',
      'company.address.city': 'company-city',
      'company.address.country': 'company-country',
      'company.address.buildingNumber': 'company-building',
      'company.email': 'company-email',
      paymentTermDays: 'payment-days',
      invoicePrefix: 'invoice-prefix',
      invoiceYear: 'invoice-year',
      nextSequence: 'invoice-sequence',
    };
    const parsed = settingsSchema.safeParse(settings);
    if (!parsed.success)
      for (const issue of parsed.error.issues) {
        const id = ids[issue.path.join('.')];
        if (id && !result[id]) result[id] = issue.message;
      }
    if (!settings.company.iban.trim())
      result['company-iban'] = 'IBAN is required to issue a QR-bill.';
    return result;
  }, [settings]);
  const field = (
    label: string,
    id: string,
    value: string | number,
    change: (value: string) => void,
    type = 'text',
  ) => (
    <label className="field" htmlFor={id}>
      {label}
      {[
        'company-name',
        'company-street',
        'company-postal',
        'company-city',
        'company-country',
        'company-iban',
      ].includes(id)
        ? ' *'
        : ''}
      <input
        id={id}
        type={type}
        {...(id === 'payment-days' ? { min: 0, max: 3650, step: 1 } : {})}
        value={value}
        aria-invalid={Boolean(errors[id])}
        aria-describedby={errors[id] ? `${id}-error` : undefined}
        onChange={(event) => change(event.target.value)}
      />
      {errors[id] && (
        <span className="field-error" id={`${id}-error`}>
          {errors[id]}
        </span>
      )}
    </label>
  );
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const firstError = Object.keys(errors).find((id) => id !== 'company-iban');
    if (firstError) {
      document.getElementById(firstError)?.focus();
      return;
    }
    await onSave();
  }
  const company = (key: keyof Settings['company'], value: string) =>
    onChange({ ...settings, company: { ...settings.company, [key]: value } });
  const address = (key: keyof Settings['company']['address'], value: string) =>
    onChange({
      ...settings,
      company: {
        ...settings.company,
        address: { ...settings.company.address, [key]: value },
      },
    });
  const templateAmount = calculateLineAmount(
    settings.serviceTemplate.hours,
    settings.serviceTemplate.rate,
  );
  return (
    <form
      className="panel"
      aria-busy={loading}
      onSubmit={(event) => void submit(event)}
    >
      <h2>Company and invoice settings</h2>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <fieldset disabled={loading || saving}>
        <legend>Company details</legend>
        <div className="form-grid">
          {field(
            'Company name',
            'company-name',
            settings.company.name,
            (value) => company('name', value),
          )}
          {field(
            'Street',
            'company-street',
            settings.company.address.street,
            (value) => address('street', value),
          )}
          {field(
            'Building number',
            'company-building',
            settings.company.address.buildingNumber,
            (value) => address('buildingNumber', value),
          )}
          {field(
            'Postal code',
            'company-postal',
            settings.company.address.postalCode,
            (value) => address('postalCode', value),
          )}
          {field(
            'City',
            'company-city',
            settings.company.address.city,
            (value) => address('city', value),
          )}
          {field(
            'Country',
            'company-country',
            settings.company.address.country,
            (value) => address('country', value),
          )}
          {field(
            'Phone',
            'company-phone',
            settings.company.phone,
            (value) => company('phone', value),
            'tel',
          )}
          {field(
            'Email',
            'company-email',
            settings.company.email,
            (value) => company('email', value),
            'email',
          )}
          {field(
            'Website',
            'company-website',
            settings.company.website,
            (value) => company('website', value),
            'url',
          )}
          {field('IBAN', 'company-iban', settings.company.iban, (value) =>
            company('iban', value),
          )}
          {field(
            'Bank name',
            'company-bank-name',
            settings.company.bankName,
            (value) => company('bankName', value),
          )}
          <div className="field company-logo-setting">
            Company logo
            <div className="path-setting">
              {settings.company.logoDataUrl ? (
                <img
                  className="settings-logo"
                  src={settings.company.logoDataUrl}
                  alt="Selected company logo"
                />
              ) : (
                <span>No logo selected</span>
              )}
              <button
                type="button"
                className="secondary"
                onClick={onSelectLogo}
              >
                Choose logo…
              </button>
            </div>
          </div>
        </div>
      </fieldset>
      <fieldset disabled={loading || saving}>
        <legend>Invoice Defaults</legend>
        <div className="form-grid">
          <label className="field" htmlFor="currency">
            Default currency
            <select
              id="currency"
              value={settings.currency}
              onChange={(event) =>
                onChange({
                  ...settings,
                  currency: event.target.value as Settings['currency'],
                })
              }
            >
              <option value="CHF">CHF</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          {field(
            'Payment term (days)',
            'payment-days',
            settings.paymentTermDays,
            (value) =>
              onChange({ ...settings, paymentTermDays: Number(value) }),
            'number',
          )}
          <label
            className="field settings-closing-line"
            htmlFor="invoice-closing-line"
          >
            Additional invoice footer line
            <textarea
              id="invoice-closing-line"
              maxLength={500}
              rows={2}
              placeholder="Optional message to appear on your invoice"
              value={settings.invoiceClosingLine}
              onChange={(event) =>
                onChange({
                  ...settings,
                  invoiceClosingLine: event.target.value,
                })
              }
            />
          </label>
          <label className="field settings-footer" htmlFor="invoice-footer">
            Invoice footer text
            <textarea
              id="invoice-footer"
              value={settings.invoiceFooter}
              onChange={(event) =>
                onChange({ ...settings, invoiceFooter: event.target.value })
              }
            />
          </label>
        </div>
      </fieldset>
      <fieldset
        className="settings-service-template"
        disabled={loading || saving}
      >
        <legend className="visually-hidden">Service Template</legend>
        <div className="service-card service-template-card">
          <div className="service-card-header">
            <span className="service-card-title">Service Template</span>
          </div>
          <div className="service-template-switches">
            <label
              className="service-template-toggle"
              htmlFor="service-template-enabled"
            >
              <input
                id="service-template-enabled"
                type="checkbox"
                role="switch"
                checked={settings.serviceTemplate.enabled}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    serviceTemplate: {
                      ...settings.serviceTemplate,
                      enabled: event.target.checked,
                    },
                  })
                }
              />
              <span className="service-template-toggle-copy">
                <span className="service-template-toggle-label">
                  Use this template when adding a service
                </span>
                <span className="service-template-toggle-help">
                  Use the saved description and hours for new services.
                </span>
              </span>
            </label>
            <label
              className="service-template-toggle"
              htmlFor="use-customer-rate"
            >
              <input
                id="use-customer-rate"
                type="checkbox"
                role="switch"
                checked={settings.useCustomerDefaultRate}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    useCustomerDefaultRate: event.target.checked,
                  })
                }
              />
              <span className="service-template-toggle-copy">
                <span className="service-template-toggle-label">
                  Use customer rate
                </span>
                <span className="service-template-toggle-help">
                  Automatically fill in rate for the selected customer
                </span>
              </span>
            </label>
          </div>
          <div className="service-card-field service-description-field">
            <label htmlFor="service-template-description">Description</label>
            <textarea
              id="service-template-description"
              className="service-description-input"
              rows={2}
              maxLength={4000}
              value={settings.serviceTemplate.description}
              onChange={(event) =>
                onChange({
                  ...settings,
                  serviceTemplate: {
                    ...settings.serviceTemplate,
                    description: event.target.value,
                  },
                })
              }
            />
          </div>
          <div className="service-card-fields">
            <div className="service-card-field">
              <label htmlFor="service-template-date">Service date</label>
              <input
                id="service-template-date"
                type="date"
                value={localDateToIso()}
                disabled
                readOnly
              />
            </div>
            <div className="service-card-field">
              <label htmlFor="service-template-hours">Hours</label>
              <input
                id="service-template-hours"
                inputMode="decimal"
                maxLength={24}
                value={settings.serviceTemplate.hours}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    serviceTemplate: {
                      ...settings.serviceTemplate,
                      hours: event.target.value,
                    },
                  })
                }
              />
            </div>
            <div className="service-card-field">
              <label htmlFor="service-template-rate">
                Rate ({settings.currency}/hour)
              </label>
              <input
                id="service-template-rate"
                inputMode="decimal"
                maxLength={24}
                disabled={settings.useCustomerDefaultRate}
                aria-describedby={
                  settings.useCustomerDefaultRate
                    ? 'service-template-rate-help'
                    : undefined
                }
                value={settings.serviceTemplate.rate}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    serviceTemplate: {
                      ...settings.serviceTemplate,
                      rate: event.target.value,
                    },
                  })
                }
              />
              {settings.useCustomerDefaultRate && (
                <span className="service-template-rate-help">
                  <span className="visually-hidden">Rate help: </span>
                  <span id="service-template-rate-help">
                    Rate is automatically filled in for the selected customer.
                  </span>
                </span>
              )}
            </div>
            <div className="service-card-amount">
              <span>Amount</span>
              <output aria-label="Service template amount">
                {templateAmount.valid
                  ? formatCurrency(templateAmount.amount, settings.currency)
                  : '—'}
              </output>
            </div>
          </div>
        </div>
      </fieldset>
      <fieldset disabled={loading || saving}>
        <legend>Invoice number</legend>
        <div className="invoice-number-grid">
          {field(
            'Invoice number prefix',
            'invoice-prefix',
            settings.invoicePrefix,
            (value) => onChange({ ...settings, invoicePrefix: value }),
          )}
          {field(
            'Invoice number year',
            'invoice-year',
            settings.invoiceYear,
            (value) => onChange({ ...settings, invoiceYear: value }),
          )}
          {field(
            'Next Invoice number',
            'invoice-sequence',
            settings.nextSequence,
            (value) => onChange({ ...settings, nextSequence: Number(value) }),
            'number',
          )}
          <div className="invoice-number-preview-field">
            <span>Current invoice number preview</span>
            <output
              className="invoice-number-preview"
              aria-label="Current invoice number preview"
              aria-live="polite"
            >
              {createInvoiceNumberProposal(settings)}
            </output>
          </div>
        </div>
      </fieldset>
      <fieldset disabled={loading || saving}>
        <legend>Local data folders</legend>
        <div className="path-setting">
          <span>Customer CSV: {settings.csvPath ?? 'Not selected'}</span>
        </div>
        <div className="path-setting">
          <span>Archive folder: {settings.archivePath ?? 'Not selected'}</span>
          <button type="button" className="secondary" onClick={onSelectArchive}>
            Choose folder…
          </button>
        </div>
        <div className="path-setting">
          <span>Remove the issued invoice list from this app.</span>
          <button
            type="button"
            className="secondary danger"
            disabled={clearingArchive}
            onClick={() => {
              setArchiveCleared(false);
              setClearingArchive(true);
              void (async () => {
                try {
                  if (await onClearArchive()) setArchiveCleared(true);
                } finally {
                  setClearingArchive(false);
                }
              })();
            }}
          >
            {clearingArchive ? 'Deleting…' : 'Delete invoice list…'}
          </button>
        </div>
        {archiveCleared && (
          <p role="status" className="settings-saved-message">
            Invoice list deleted. Archived PDFs remain in the archive folder.
          </p>
        )}
      </fieldset>
      <button type="submit" disabled={loading || saving}>
        <span aria-live="polite">
          {saved ? '✓ Saved' : saving ? 'Saving…' : 'Save settings'}
        </span>
      </button>
      <footer className="settings-about">
        <p className="settings-about-signature">
          Created with love ❤️ by Marci
        </p>
        <p className="settings-about-version">
          v{__APP_VERSION__} <span aria-hidden="true">·</span> commit{' '}
          <code>{__APP_COMMIT__}</code>
        </p>
        <a
          className="settings-about-repository"
          href="https://github.com/marcirsch/Invoicing"
          onClick={(event) => {
            event.preventDefault();
            onOpenRepository();
          }}
        >
          Local Invoicing on GitHub ↗
        </a>
      </footer>
    </form>
  );
}
