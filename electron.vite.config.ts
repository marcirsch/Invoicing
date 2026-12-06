import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import packageJson from './package.json';

function getCommitHash(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  main: {},
  preload: {
    // Sandboxed Electron preload scripts run as CommonJS and cannot contain
    // top-level ESM imports. Bundle the bridge into one standalone CJS file.
    build: {
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: 'index.cjs',
        },
      },
    },
  },
  renderer: {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __APP_COMMIT__: JSON.stringify(getCommitHash()),
    },
    // Bind to IPv4 so development also works on systems where ::1 is unavailable.
    server: { host: '127.0.0.1' },
  },
});
