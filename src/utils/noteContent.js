const HTML_CONTENT_PATTERN = /<\/?[a-z][\s\S]*>/i;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isNoteHtmlContent(content) {
  return HTML_CONTENT_PATTERN.test(String(content ?? ''));
}

export function noteContentToEditorHtml(content) {
  const raw = String(content ?? '');
  if (!raw.trim()) return '';
  if (isNoteHtmlContent(raw)) return raw;
  return escapeHtml(raw)
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function normalizeNoteEditorHtml(html) {
  const value = String(html ?? '').trim();
  if (!value || value === '<p></p>' || value === '<p><br></p>' || value === '<p><br class="ProseMirror-trailingBreak"></p>') {
    return '';
  }
  return value;
}

const NOTE_BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'TR']);

// Tekst notatki z zachowaniem podziału na linie (akapity, punkty listy, <br>), bez sklejania słów.
function noteHtmlToLines(html) {
  const host = document.createElement('div');
  host.innerHTML = html;
  let text = '';
  const walk = (node) => {
    if (node.nodeType === 3) { text += node.nodeValue; return; }
    if (node.nodeType !== 1) return;
    if (node.tagName === 'BR') { text += '\n'; return; }
    const isBlock = NOTE_BLOCK_TAGS.has(node.tagName);
    if (isBlock) text += '\n';
    node.childNodes.forEach(walk);
    if (isBlock) text += '\n';
  };
  host.childNodes.forEach(walk);
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function noteContentPreviewText(content, { keepLines = false } = {}) {
  const raw = String(content ?? '').trim();
  if (!raw) return '';
  let lines;
  if (typeof document !== 'undefined') {
    lines = noteHtmlToLines(isNoteHtmlContent(raw) ? raw : noteContentToEditorHtml(raw));
  } else {
    lines = raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote|pre|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }
  return lines.join(keepLines ? '\n' : ' ');
}

export function noteMatchesSearch(note, query) {
  const q = String(query ?? '').toLowerCase().trim();
  if (!q) return true;
  const haystack = `${note?.title ?? ''} ${noteContentPreviewText(note?.content)} ${note?.status ?? ''}`.toLowerCase();
  return haystack.includes(q);
}
