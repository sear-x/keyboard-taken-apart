import { defineConfig, type Plugin } from 'vite';
import { SMALL_SCREEN } from './src/app/small-screen';

/**
 * Where the site is served from: the root locally (preview.bat and the owner's own server). The
 * GitHub Pages build sets SITE_BASE to the repository's folder, /keyboard-taken-apart/.
 */
const BASE = process.env.SITE_BASE ?? '/';

/**
 * Tells the browser about the 3D script in the page itself, so it starts downloading alongside
 * the small first script instead of after that script has run (M2 review, finding 13). Marked low
 * priority so it does not take the connection from what the first frame needs.
 */
function preloadBoardCode(): Plugin {
  return {
    name: 'preload-board-code',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const chunk = Object.values(context.bundle ?? {}).find(
          (item) => item.type === 'chunk' && item.isDynamicEntry && item.name === 'hero',
        );
        if (!chunk) return [];
        // Asked for by a line of script, not a plain tag, so that a phone (which only gets the
        // "open this on a computer" screen, src/app/small-screen.ts) never downloads it.
        const href = JSON.stringify(`${BASE}${chunk.fileName}`);
        return [
          {
            tag: 'script',
            children: `if(!matchMedia(${JSON.stringify(SMALL_SCREEN)}).matches){const l=document.createElement("link");l.rel="modulepreload";l.href=${href};l.setAttribute("fetchpriority","low");document.head.append(l)}`,
            injectTo: 'head',
          },
        ];
      },
    },
  };
}

/**
 * Puts the first script and the stylesheet into the page itself, so the first frame needs one
 * download, not three (owner's round after M4, item 14).
 *
 * The 3D script shares code with the first script and would normally import it from the first
 * script's file. With that file gone, the first script hands what it shares to the 3D script
 * through one object on the window instead. The build stops with an error if the output is not
 * in the shape this expects, so it cannot go wrong silently.
 */
function inlineFirstScript(): Plugin {
  const SHARED = '__kbShared';
  const fail = (what: string): never => {
    throw new Error(`inline-first-script: ${what}`);
  };
  return {
    name: 'inline-first-script',
    apply: 'build',
    // After everything else has finished with the files: Vite fills in parts of the scripts late.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html'] ?? fail('no page');
        if (page.type !== 'asset') return;
        const html = String(page.source);
        const items = Object.values(bundle);
        const entry = items.find((item) => item.type === 'chunk' && item.isEntry) ?? fail('no entry script');
        if (entry.type !== 'chunk') return;
        const sheet = items.find((item) => item.type === 'asset' && item.fileName.endsWith('.css')) ?? fail('no stylesheet');
        const folder = entry.fileName.slice(0, entry.fileName.lastIndexOf('/') + 1);
        const name = entry.fileName.slice(folder.length);

        // What the first script exports becomes one object on the window.
        let code = entry.code.trimEnd();
        if (code.includes('__VITE_PRELOAD__')) fail('the first script is not finished yet');
        const exported = /export\{([^}]*)\};?$/.exec(code);
        if (exported) {
          const pairs = exported[1].split(',').map((pair) => {
            const [local, as = local] = pair.trim().split(/\s+as\s+/);
            return `${as}:${local}`;
          });
          code = `${code.slice(0, exported.index)}globalThis.${SHARED}={${pairs.join(',')}};`;
        }
        if (/\bexport\b\s*[{*]/.test(code)) fail('an export statement is left in the first script');
        // Its own imports were relative to its file; from the page they are relative to the site.
        code = code.replace(/import\((["'`])\.\//g, `import($1${BASE}${folder}`);
        if (/from\s*["'`]\.\//.test(code)) fail('the first script imports another file');

        // Every other script takes the shared code from that object.
        for (const item of items) {
          if (item.type !== 'chunk' || item === entry || !item.imports.includes(entry.fileName)) continue;
          const pattern = new RegExp(`import\{([^}]*)\}from"\./${name.replace(/[.$]/g, '\$&')}";`);
          const found = pattern.exec(item.code) ?? fail(`${item.fileName} imports the first script in an unexpected form`);
          const names = found[1].split(',').map((pair) => pair.trim().replace(/\s+as\s+/, ':'));
          item.code = item.code.replace(pattern, `const{${names.join(',')}}=globalThis.${SHARED};`);
        }

        // A script that loads another later carries a list of files to fetch ahead of it. The two
        // files that now live in the page must come off that list, or the browser asks for files
        // that do not exist and the load fails. The list is addressed by position, so each gone
        // file is swapped for the script's own name (already loaded, so asking again costs nothing).
        const gone = [entry.fileName, sheet.fileName];
        for (const item of items) {
          if (item.type !== 'chunk' || item === entry) continue;
          item.code = item.code.replace(/m\.f=\[([^\]]*)\]/g, (list) =>
            gone.reduce((text, file) => text.split(`"${file}"`).join(`"${item.fileName}"`), list),
          );
          for (const file of gone) {
            if (item.code.includes(file.slice(folder.length))) fail(`${item.fileName} still refers to ${file}, which is now part of the page`);
          }
        }

        const scriptTag = new RegExp(`<script type="module"[^>]*src="${BASE}${entry.fileName.replace(/[.$]/g, '\$&')}"></script>`);
        const sheetTag = new RegExp(`<link rel="stylesheet"[^>]*href="${BASE}${sheet.fileName.replace(/[.$]/g, '\$&')}">`);
        if (!scriptTag.test(html) || !sheetTag.test(html)) fail('the page does not load the script and stylesheet as expected');
        const css = String(sheet.type === 'asset' ? sheet.source : '');
        delete bundle[entry.fileName];
        delete bundle[sheet.fileName];
        page.source = html
          .replace(sheetTag, () => `<style>${css.replace(/<\/style/gi, '<\/style')}</style>`)
          .replace(scriptTag, () => `<script type="module">${code.replace(/<\/script/gi, '<\/script')}</script>`);
      },
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  base: command === 'build' ? BASE : '/',
  plugins: [preloadBoardCode(), inlineFirstScript()],
  define: {
    // True in the dev server and in the review build (`--mode review`); false in the real site.
    // A build-time constant, so everything behind it is left out of the real build. See src/app/review.ts.
    __REVIEW__: JSON.stringify(command === 'serve' || mode === 'review'),
  },
  build: {
    target: 'es2022',
    // three.js is the bulk of the download; report it honestly instead of hiding the warning.
    chunkSizeWarningLimit: 700,
  },
}));
