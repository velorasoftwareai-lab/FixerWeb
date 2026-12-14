import { describe, expect, it } from 'vitest';
import { parseAssistantReport } from '../src/components/ChatModule.jsx';

describe('raport asystenta na czacie', () => {
  it('rozpoznaje nagłówek, sekcje i pozycje', () => {
    const report = parseAssistantReport('Fixer — 2026-12-14\n\nWypożyczenia po terminie (1)\n• WYP/014 — Kowalski, 3 dni\n\nZadania na dziś i zaległe (2)\n• Zadzwonić\n• Zamówić');
    expect(report.day).toBe('2026-12-14');
    expect(report.sections).toEqual([
      { title: 'Wypożyczenia po terminie', count: 1, items: ['WYP/014 — Kowalski, 3 dni'] },
      { title: 'Zadania na dziś i zaległe', count: 2, items: ['Zadzwonić', 'Zamówić'] }
    ]);
  });

  it('pokazuje „Nic pilnego” jako notatkę', () => {
    expect(parseAssistantReport('Fixer — 2026-12-14\n\nNic pilnego na dziś.').notes).toEqual(['Nic pilnego na dziś.']);
  });

  it('zwykła wiadomość nie jest raportem', () => {
    expect(parseAssistantReport('⏰ Przypomnienie\nOdbiór agregatu')).toBeNull();
  });
});
