import { describe, expect, it } from 'vitest';
import { mergeNotificationStates, pruneDeletedNotifications } from '../src/app/notifications.js';

describe('stan powiadomień (przeczytane / wyczyszczone)', () => {
  it('wyczyszczone na jednym urządzeniu są wyczyszczone wszędzie', () => {
    const phone = { read: { a: '2026-12-15T10:00:00Z' }, deleted: { b: '2026-12-15T10:00:00Z' } };
    const account = { read: { b: '2026-12-14T10:00:00Z', c: '2026-12-14T10:00:00Z' }, deleted: { d: '2026-12-14T10:00:00Z' } };
    const merged = mergeNotificationStates(phone, account);
    expect(Object.keys(merged.deleted).sort()).toEqual(['b', 'd']);
    expect(Object.keys(merged.read).sort()).toEqual(['a', 'c']);
  });

  it('brak stanu na koncie nie kasuje stanu z urządzenia', () => {
    const merged = mergeNotificationStates({ read: {}, deleted: { x: '2026-12-15T10:00:00Z' } }, null);
    expect(merged.deleted).toEqual({ x: '2026-12-15T10:00:00Z' });
  });

  it('zapomina tylko bardzo stare powiadomienia, których program już nie pokazuje', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');
    const deleted = {
      old: '2026-08-01T10:00:00Z',
      oldButShown: '2026-08-01T10:00:00Z',
      'assigned:organizer:1:u': '2026-08-01T10:00:00Z',
      recent: '2026-12-01T10:00:00Z'
    };
    const result = pruneDeletedNotifications(deleted, new Set(['oldButShown']), now);
    expect(Object.keys(result).sort()).toEqual(['assigned:organizer:1:u', 'oldButShown', 'recent']);
  });
});
