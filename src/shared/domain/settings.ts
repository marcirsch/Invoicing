import type { CompanySettings } from './companySettings';
export interface ServiceTemplate {
  enabled: boolean;
  description: string;
  hours: string;
  rate: string;
}

export interface Settings {
  company: CompanySettings;
  csvPath: string | null;
  archivePath: string | null;
  currency: 'CHF' | 'EUR';
  paymentTermDays: number;
  invoicePrefix: string;
  invoiceYear: string;
  nextSequence: number;
  appearance: 'system' | 'light' | 'dark';
  invoiceClosingLine: string;
  invoiceFooter: string;
  useCustomerDefaultRate: boolean;
  serviceTemplate: ServiceTemplate;
}
