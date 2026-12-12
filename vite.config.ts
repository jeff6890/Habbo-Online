import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  plugins: [
    {
      name: 'copy-static-assets',
      closeBundle() {
        const srcAssets = resolve(process.cwd(), 'assets');
        const destAssets = resolve(process.cwd(), 'dist', 'assets');
        if (existsSync(srcAssets)) {
          cpSync(srcAssets, destAssets, { recursive: true });
        }
      },
    },
  ],
});
