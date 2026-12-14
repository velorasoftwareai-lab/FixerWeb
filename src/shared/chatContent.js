// Treść wiadomości czatu: cytat (odpowiedź) i podlinkowane rekordy zapisane w zwykłym tekście wiadomości,
// więc nie trzeba zmieniać bazy. Starsze wiadomości (sam tekst albo „> Autor: …”) wyświetlają się tak samo.
//
// Format:
//   > Marcin: cytowany tekst          ← linie na początku zaczynające się od „> ” = cytat
//   Treść wiadomości
//   [[fixer:service:<id>|SRV/2026/041|Makita HR2470 · Jan Nowak]]   ← podlinkowany rekord (osobna linia)

export const CHAT_LINK_TYPES = {
  service: { label: 'Zlecenie serwisowe', module: 'service' },
  rentals: { label: 'Wypożyczenie', module: 'rentals' },
  clients: { label: 'Klient', module: 'clients' },
  // Zadanie (przypomnienie od asystenta). id: <zadanie> albo <projekt>~<zadanie projektu>.
  task: { label: 'Zadanie', module: 'projects' }
};

const LINK_PATTERN = /^\[\[fixer:(service|rentals|clients|task):([^|\]]+)\|([^|\]]*)\|([^\]]*)\]\]$/;
const QUOTE_PREFIX = '> ';
const QUOTE_MAX_LENGTH = 160;

function cleanPart(value, limit = 140) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '/')
    .replace(/\[|\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

export function buildChatLinkToken(link) {
  if (!link || !CHAT_LINK_TYPES[link.type] || !link.id) return '';
  return `[[fixer:${link.type}:${cleanPart(link.id, 80)}|${cleanPart(link.title, 80)}|${cleanPart(link.description)}]]`;
}

export function buildChatQuoteLine(authorName, text) {
  const quoted = parseChatMessageContent(text).text
    .split('\n')
    .slice(0, 3)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUOTE_MAX_LENGTH);
  return `${QUOTE_PREFIX}${cleanPart(authorName, 60)}: ${quoted}`;
}

/** Składa treść wiadomości do zapisu: cytat, tekst, linki. */
export function composeChatMessage({ text = '', quote = '', links = [] } = {}) {
  return [
    quote ? quote : '',
    String(text ?? '').trim(),
    ...links.map(buildChatLinkToken).filter(Boolean)
  ].filter(Boolean).join('\n');
}

/** Rozkłada zapisaną treść na cytat, tekst i linki. */
export function parseChatMessageContent(value) {
  const lines = String(value ?? '').split('\n');
  const quoteLines = [];
  let index = 0;
  while (index < lines.length && lines[index].startsWith(QUOTE_PREFIX)) {
    quoteLines.push(lines[index].slice(QUOTE_PREFIX.length));
    index += 1;
  }
  const links = [];
  const textLines = [];
  lines.slice(index).forEach((line) => {
    const match = line.trim().match(LINK_PATTERN);
    if (match) {
      links.push({ type: match[1], id: match[2], title: match[3], description: match[4] });
      return;
    }
    textLines.push(line);
  });
  return {
    quote: quoteLines.join('\n').trim(),
    text: textLines.join('\n').trim(),
    links
  };
}

/** Krótki tekst do podglądu (lista rozmów, dymek powiadomienia). */
export function chatMessagePreviewText(value) {
  const { text, links } = parseChatMessageContent(value);
  if (text) return text;
  if (links.length) return links.map((link) => `${CHAT_LINK_TYPES[link.type]?.label ?? 'Rekord'} ${link.title}`.trim()).join(', ');
  return '';
}

export function getChatLinkIntent(link) {
  if (!link?.id) return null;
  if (link.type === 'service') return { moduleId: 'service', intent: { type: 'service', serviceOrderId: link.id } };
  if (link.type === 'rentals') return { moduleId: 'rentals', intent: { type: 'rentals', filter: 'open', rentalId: link.id } };
  if (link.type === 'clients') return { moduleId: 'clients', intent: { type: 'clients', clientId: link.id } };
  if (link.type === 'task') {
    const [first, second] = String(link.id).split('~');
    return { moduleId: 'projects', intent: second ? { type: 'projects', projectId: first, taskId: second } : { type: 'projects', taskId: first } };
  }
  return null;
}
