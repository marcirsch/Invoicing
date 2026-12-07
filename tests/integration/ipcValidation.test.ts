import { describe, expect, it, vi } from 'vitest';
import { registerInvoiceHandlers } from '../../src/main/ipc/invoiceHandlers';
import { registerAppHandlers } from '../../src/main/ipc/appHandlers';
import type { HandlerRegistrar } from '../../src/main/ipc/registerHandlers';
import { isTrustedSenderUrl } from '../../src/main/security/trustedSender';
import { customerSchema } from '../../src/shared/validation/customerValidation';
import { settingsSchema } from '../../src/shared/validation/settingsValidation';
import { defaultSettings } from '../../src/shared/domain/settingsDefaults';

describe('IPC boundary validation', () => {
  it('opens only the fixed repository URL through the external-link handler', async () => {
    const handlers = new Map<string, Parameters<HandlerRegistrar>[1]>();
    const register: HandlerRegistrar = (channel, operation) => {
      handlers.set(channel, operation);
    };
    const openExternal = vi.fn(async () => undefined);
    registerAppHandlers(register, openExternal);

    await expect(
      handlers.get('app:open-repository')!({} as never),
    ).resolves.toBe(true);
    expect(openExternal).toHaveBeenCalledWith(
      'https://github.com/marcirsch/Invoicing',
    );
    openExternal.mockRejectedValueOnce(new Error('open failed'));
    await expect(
      handlers.get('app:open-repository')!({} as never),
    ).rejects.toThrow('open failed');
  });

  it('validates invoice print IDs, resolves snapshots, and handles cancellation', async () => {
    const handlers = new Map<string, Parameters<HandlerRegistrar>[1]>();
    const register: HandlerRegistrar = (channel, operation) => {
      handlers.set(channel, operation);
    };
    const ids = [
      'a0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
      'b0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc',
    ];
    const snapshots = ids.map((id, index) => ({
      id,
      invoiceNumber: `RE-${index + 1}`,
      revision: 1,
    }));
    const archive = {
      read: vi.fn(async (id: string) => snapshots[ids.indexOf(id)]!),
    };
    const printService = {
      printInvoices: vi.fn(async () => 'cancelled' as const),
    };
    registerInvoiceHandlers(
      register,
      archive as never,
      {} as never,
      printService as never,
    );
    const handler = handlers.get('archive:print')!;

    await expect(handler({} as never, [])).rejects.toThrow();
    await expect(handler({} as never, ['not-a-uuid'])).rejects.toThrow();
    await expect(handler({} as never, [ids[0], ids[0]])).rejects.toThrow(
      'unique',
    );
    expect(printService.printInvoices).not.toHaveBeenCalled();

    await expect(handler({} as never, ids)).resolves.toBe('cancelled');
    expect(archive.read).toHaveBeenCalledTimes(2);
    expect(printService.printInvoices).toHaveBeenCalledWith(snapshots);
  });

  it('aborts missing archive records and propagates print failures', async () => {
    const handlers = new Map<string, Parameters<HandlerRegistrar>[1]>();
    const register: HandlerRegistrar = (channel, operation) => {
      handlers.set(channel, operation);
    };
    const id = 'a0b9d3e1-69db-4e48-8d0b-9fb7ad1d7abc';
    const archive = {
      read: vi.fn(async () => {
        throw new Error('missing');
      }),
    };
    const printService = {
      printInvoices: vi.fn(async () => 'printed' as const),
    };
    registerInvoiceHandlers(
      register,
      archive as never,
      {} as never,
      printService as never,
    );
    const handler = handlers.get('archive:print')!;
    await expect(handler({} as never, [id])).rejects.toThrow('missing');
    expect(printService.printInvoices).not.toHaveBeenCalled();

    archive.read.mockImplementationOnce(
      async () =>
        ({
          id,
          invoiceNumber: 'RE-1',
          revision: 1,
        }) as never,
    );
    printService.printInvoices.mockRejectedValueOnce(
      new Error('printer failed'),
    );
    await expect(handler({} as never, [id])).rejects.toThrow('printer failed');
  });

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
