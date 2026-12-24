import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Schreibt den Service Worker mit der Liste aller gebauten Dateien. */
function offline(): Plugin {
  return {
    name: 'tunes-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const hash = createHash('sha256');
        const files = new Set<string>();
        for (const [name, item] of Object.entries(bundle)) {
          files.add(name === 'index.html' ? './' : `./${name}`);
          hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
        }
        for (const name of readdirSync('public')) {
          files.add(`./${name}`);
          hash.update(name).update(readFileSync(`public/${name}`));
        }
        files.add('./');
        const source = readFileSync('scripts/sw-template.js', 'utf8')
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify([...files].sort()));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}

// Relative Pfade: läuft unter https://<name>.github.io/TUNES/ und jeder anderen Adresse
export default defineConfig({ base: './', plugins: [offline()], build: { target: 'es2022' }, worker: { format: 'es' } });
