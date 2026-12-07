import { shell } from 'electron';
import type { HandlerRegistrar } from './registerHandlers';

const repositoryUrl = 'https://github.com/marcirsch/Invoicing';

export function registerAppHandlers(
  register: HandlerRegistrar,
  openExternal: (url: string) => Promise<void> = (url) =>
    shell.openExternal(url),
): void {
  register('app:open-repository', async () => {
    await openExternal(repositoryUrl);
    return true;
  });
}
