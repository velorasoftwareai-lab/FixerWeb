import { describe, expect, it } from 'vitest';
import { buildChatQuoteLine, chatMessagePreviewText, composeChatMessage, parseChatMessageContent } from '../src/shared/chatContent.js';

describe('chatContent', () => {
  it('składa i rozkłada cytat, tekst i link', () => {
    const quote = buildChatQuoteLine('Marcin', 'Młot gotowy.\n[[fixer:service:s1|SRV/1|Jan]]');
    const message = composeChatMessage({ text: 'OK', quote, links: [{ type: 'service', id: 's2', title: 'SRV|2', description: 'Jan [Nowak]' }] });
    expect(parseChatMessageContent(message)).toEqual({
      quote: 'Marcin: Młot gotowy.',
      text: 'OK',
      links: [{ type: 'service', id: 's2', title: 'SRV/2', description: 'Jan Nowak' }]
    });
  });

  it('stare wiadomości bez zmian', () => {
    expect(parseChatMessageContent('Zwykły tekst\ndruga linia')).toEqual({ quote: '', text: 'Zwykły tekst\ndruga linia', links: [] });
  });

  it('podgląd bez znaczników', () => {
    expect(chatMessagePreviewText('[[fixer:rentals:r1|WYP/5|Kowalski]]')).toBe('Wypożyczenie WYP/5');
    expect(chatMessagePreviewText('> A: b\nTreść')).toBe('Treść');
  });
});

describe('link zadania (przypomnienie asystenta)', () => {
  it('rozpoznaje zadanie i zadanie w projekcie', async () => {
    const { parseChatMessageContent, getChatLinkIntent } = await import('../src/shared/chatContent.js');
    const simple = parseChatMessageContent('⏰ Przypomnienie\n[[fixer:task:t1|Odebrać paczkę|Termin: 2026-12-15]]');
    expect(simple.text).toBe('⏰ Przypomnienie');
    expect(getChatLinkIntent(simple.links[0])).toEqual({ moduleId: 'projects', intent: { type: 'projects', taskId: 't1' } });
    const inProject = parseChatMessageContent('[[fixer:task:p1~t2|Zadanie|]]');
    expect(getChatLinkIntent(inProject.links[0])).toEqual({ moduleId: 'projects', intent: { type: 'projects', projectId: 'p1', taskId: 't2' } });
  });
});
