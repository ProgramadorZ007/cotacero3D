import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ENGINE_DIR = __dirname_of(import.meta.url);

function __dirname_of(url: string): string {
  const path = decodeURIComponent(new URL(url).pathname);
  // En Windows pathname empieza con "/C:/..."
  const normalized = /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path;
  return normalized.slice(0, normalized.lastIndexOf('/'));
}

function listSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSources(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

/** Quita comentarios para no marcar menciones en documentación. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const FORBIDDEN_MODULES = [
  'react',
  'react-dom',
  'maplibre-gl',
  'axios',
  'node-fetch',
  'undici',
  'node:http',
  'node:https',
  'node:net',
  'node:fs',
  'http',
  'https',
  'fs',
];

const FORBIDDEN_CALLS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: 'Math.random', pattern: /\bMath\.random\b/ },
  { name: 'Date.now', pattern: /\bDate\.now\b/ },
  { name: 'new Date', pattern: /\bnew\s+Date\b/ },
  { name: 'fetch', pattern: /(^|[^.\w$])fetch\s*\(/ },
  { name: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
  { name: 'document/window', pattern: /(^|[^.\w$])(document|window)\./ },
];

function importedModules(src: string): string[] {
  const mods: string[] = [];
  const re = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of src.matchAll(re)) mods.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return mods;
}

describe('pureza de src/engine', () => {
  const files = listSources(ENGINE_DIR);

  it('escanea al menos un archivo fuente', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('no importa DOM, React, MapLibre ni módulos de red', () => {
    const violations: string[] = [];
    for (const file of files) {
      const src = stripComments(readFileSync(file, 'utf8'));
      for (const mod of importedModules(src)) {
        const root = mod.startsWith('node:') ? mod : mod.split('/')[0];
        if (FORBIDDEN_MODULES.includes(mod) || FORBIDDEN_MODULES.includes(root)) {
          violations.push(`${file}: import "${mod}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('no usa Math.random, Date.now, new Date ni fetch', () => {
    const violations: string[] = [];
    for (const file of files) {
      const src = stripComments(readFileSync(file, 'utf8'));
      for (const { name, pattern } of FORBIDDEN_CALLS) {
        if (pattern.test(src)) violations.push(`${file}: ${name}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
