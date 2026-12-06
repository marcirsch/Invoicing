import { describe, expect, it, vi } from 'vitest';
import { registerInvoiceHandlers } from '../../src/main/ipc/invoiceHandlers';
import type { HandlerRegistrar } from '../../src/main/ipc/registerHandlers';
import { isTrustedSenderUrl } from '../../src/main/security/trustedSender';
import { customerSchema } from '../../src/shared/validation/customerValidation';
import { settingsSchema } from '../../src/shared/validation/settingsValidation';
import { defaultSettings } from '../../src/shared/domain/settingsDefaults';

describe('IPC boundary validation', () => {
  it('validates archived PDF repair IDs and propagates service errors', async () => {
    const handlers = new Map<string, Parameters<HandlerRegistrar>[1]>();
    const register: HandlerRegistrar = (channel, operation) => {
      handlers.set(channel, operation);
    };
    const issuance = {
      recreateArchivedPdf: vi.fn(async () => 'restored' as const),
    };
    registerInvoiceHandlers(register, {} as never, issuance as never);
    const handler = handlers.get('archive:recreate-pdf')!;

    await expect(handler({} as never, 'not-a-uuid')).rejects.toThrow();
    expect(issuance.recreateArchivedPdf).not.toHaveBeenCalled();
    await expect(
      handler({} as never, 'a0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc'),
    ).resolves.toBe('restored');

    issuance.recreateArchivedPdf.mockRejectedValueOnce(
      new Error('Renderer failed'),
    );
    await expect(
      handler({} as never, 'a0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc'),
    ).rejects.toThrow('Renderer failed');
  });
  it('accepts only the exact packaged renderer document', () => {
    const expected = 'file:///application/out/renderer/index.html';
    expect(isTrustedSenderUrl(expected, undefined, expected)).toBe(true);
    expect(
      isTrustedSenderUrl(
        'file:///elsewhere/renderer/index.html',
        undefined,
        expected,
      ),
    ).toBe(false);
    expect(
      isTrustedSenderUrl('https://example.test/', undefined, expected),
    ).toBe(false);
  });
  it('limits development IPC to the configured renderer origin', () => {
    expect(
      isTrustedSenderUrl(
        'http://127.0.0.1:5173/',
        'http://127.0.0.1:5173/',
        '',
      ),
    ).toBe(true);
    expect(
      isTrustedSenderUrl(
        'http://localhost:5173/',
        'http://127.0.0.1:5173/',
        '',
      ),
    ).toBe(false);
    expect(
      isTrustedSenderUrl('https://example.test/', 'http://127.0.0.1:5173/', ''),
    ).toBe(false);
  });
  it('rejects invalid settings and customer payloads', () => {
    expect(
      customerSchema.safeParse({
        id: '1',
        name: '',
        email: 'bad',
        phone: '',
        address: {},
      }).success,
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...defaultSettings, currency: 'USD' }).success,
    ).toBe(false);
  });
});
