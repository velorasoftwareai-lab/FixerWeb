// Pilnuje standardu wyglądu (docs/STANDARD_WYGLADU.md).
//
// 1. font-size, border-radius i font-family w plikach CSS muszą używać
//    tokenów z src/design-system/tokens.css (wyjątek: podgląd wydruku dokumentów).
// 2. Liczba kolorów zapisanych na sztywno (#hex, rgb/rgba) w każdym pliku CSS
//    nie może rosnąć ponad stan zapisany w scripts/design-standard-baseline.json.
//    Po uporządkowaniu modułu uruchom `npm run verify:design -- --update`,
//    żeby obniżyć limit.
// 3. Zachowanie (pliki .jsx/.js): okna tylko przez wspólne komponenty
//    (ModalFrame, ResizableModalFrame, FloatingPanelWindow), pytania i komunikaty
//    przez askConfirm/showMessage/ConfirmDialog (nie alert/confirm przeglądarki),
//    kafelek klienta tylko przez ClientChoiceCard, wydruki tylko przez wspólny wzór dokumentów.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import postcss from 'postcss';

const root = process.cwd();
const srcDir = path.join(root, 'src');
const baselinePath = path.join(root, 'scripts', 'design-standard-baseline.json');
const update = process.argv.includes('--update');

const TOKEN_FILE = path.join('src', 'design-system', 'tokens.css');
const PRINT_FILES = /settings-documents\.css$|rental-document\.css$/;
const PRINT_SELECTOR = /preview|print|paper|page-sheet|document-render/;

const FONT_SIZE_OK = /^(var\(--fw-(text|font-size)-[a-z-]+(,[^)]*)?\)|inherit|0)(\s*!important)?$/;
const RADIUS_PART_OK = /^(var\(--fw-(round|radius)-[a-z-]+(,[^)]*)?\)|var\(--fixer-button-radius\)|0|50%|inherit)$/;
const FONT_FAMILY_OK = /^(var\(--fw-font-family\)|inherit)$|monospace\s*$/;
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/g;

async function listCss(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listCss(full));
    else if (entry.name.endsWith('.css')) files.push(full);
  }
  return files;
}

const errors = [];
const colorCounts = {};

for (const file of (await listCss(srcDir)).sort()) {
  const rel = path.relative(root, file);
  if (rel === TOKEN_FILE) continue;
  const css = await readFile(file, 'utf8');
  const ast = postcss.parse(css, { from: file });
  let colors = 0;
  ast.walkDecls((decl) => {
    const selector = decl.parent?.selector ?? '';
    const isPrint = PRINT_FILES.test(rel) && PRINT_SELECTOR.test(selector);
    const where = `${rel}:${decl.source?.start?.line ?? '?'}`;
    const value = decl.value.trim();
    if (!decl.prop.startsWith('--')) {
      colors += (value.match(COLOR_LITERAL) ?? []).length;
    }
    if (isPrint) return;
    if (decl.prop === 'font-size' && !FONT_SIZE_OK.test(value)) {
      errors.push(`${where}  font-size: ${value}  → użyj var(--fw-text-xs|sm|base|md|lg|xl|display)`);
    }
    if (decl.prop === 'border-radius') {
      const parts = value.replace(/\s*!important$/, '').split(/\s+(?![^(]*\))/);
      if (!parts.every((part) => RADIUS_PART_OK.test(part))) {
        errors.push(`${where}  border-radius: ${value}  → użyj var(--fw-round-xs|sm|md|lg|xl|pill)`);
      }
    }
    if (decl.prop === 'font-family' && !FONT_FAMILY_OK.test(value)) {
      errors.push(`${where}  font-family: ${value}  → użyj var(--fw-font-family)`);
    }
  });
  colorCounts[rel] = colors;
}

async function listCode(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listCode(full));
    else if (/\.(jsx|js)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const BEHAVIOUR_RULES = [
  {
    pattern: /className=\{?["'`][^"'`]*\bmodal-(backdrop|card)\b/,
    allow: /^src\/(design-system\/|shared\/floatingModal\.jsx$)/,
    message: 'własne okno → użyj ModalFrame (małe pytania), ResizableModalFrame (kartoteki) albo FloatingPanelWindow'
  },
  {
    pattern: /(^|[^.\w])(window\.)?(alert|confirm)\(/,
    allow: /^src\/shared\/dialogs\.jsx$/,
    message: 'systemowe okno przeglądarki → użyj showMessage() / askConfirm() z src/shared/dialogs.jsx'
  },
  {
    pattern: />\s*Zmień\s*</,
    allow: /^src\/features\/rentals\/RentalPickers\.jsx$/,
    message: 'własny kafelek klienta → użyj ClientChoiceCard (klik = kartoteka, „Zmień” = wybór)'
  },
  {
    pattern: /className=\{?["'`][^"'`]*\brow-context-menu\b/,
    allow: /^src\/(shared\/ContextMenu\.jsx|features\/projects\/projectUi\.jsx)$/,
    message: 'własne menu kontekstowe → użyj ContextMenu (src/shared/ContextMenu.jsx)'
  },
  {
    pattern: /<!DOCTYPE html>/i,
    allow: /^src\/(documents\/printDocument\.js|shared\/exportTable\.js)$/,
    message: 'własny wydruk → dokumenty tylko przez buildPrintDocumentHtml (src/documents/printDocument.js), tabele przez exportTableToPdf'
  }
];

// Kolor akcentu wybiera użytkownik (Ustawienia › Motyw i kolory) — w CSS nie wolno
// wpisywać na sztywno odcieni granatowego; używaj rgb(var(--fw-accent-700-rgb)) itp.
const NAVY_LITERAL = /#(eef2ff|dbe4ff|bccbf5|93a9ea|6b86d9|4a67c7|2f4ea8|1e3a8a|172e6e)\b|rgba?\(\s*(107\s*,\s*134\s*,\s*217|30\s*,\s*58\s*,\s*138|74\s*,\s*103\s*,\s*199|47\s*,\s*78\s*,\s*168)\b/i;
for (const file of (await listCss(srcDir)).sort()) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  if (/print|rental-document|document-templates/.test(rel)) continue;
  (await readFile(file, 'utf8')).split('\n').forEach((line, index) => {
    if (line.includes('--notes-color-')) return;
    if (NAVY_LITERAL.test(line)) errors.push(`${rel}:${index + 1}  stały kolor granatowy → użyj rgb(var(--fw-accent-<50–800>-rgb)), akcent wybiera użytkownik`);
  });
}

for (const file of (await listCode(srcDir)).sort()) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  const lines = (await readFile(file, 'utf8')).split('\n');
  lines.forEach((line, index) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    for (const rule of BEHAVIOUR_RULES) {
      if (rule.pattern.test(line) && !rule.allow.test(rel)) errors.push(`${rel}:${index + 1}  ${rule.message}`);
    }
  });
}

let baseline = {};
try {
  baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
} catch {
  baseline = {};
}

if (update) {
  await writeFile(baselinePath, `${JSON.stringify(colorCounts, null, 2)}\n`);
  console.log(`Zapisano limity kolorów dla ${Object.keys(colorCounts).length} plików.`);
} else {
  for (const [rel, count] of Object.entries(colorCounts)) {
    const limit = baseline[rel] ?? 0;
    if (count > limit) {
      errors.push(`${rel}  ${count} kolorów zapisanych na sztywno (limit ${limit}) → użyj var(--fw-color-…) z tokens.css`);
    }
  }
}

if (errors.length) {
  console.error(`Standard wyglądu: ${errors.length} problem(ów). Zasady: docs/STANDARD_WYGLADU.md\n`);
  console.error(errors.join('\n'));
  process.exit(1);
}

const total = Object.values(colorCounts).reduce((sum, n) => sum + n, 0);
console.log(`Standard wyglądu OK (kolorów na sztywno do uporządkowania: ${total}).`);
