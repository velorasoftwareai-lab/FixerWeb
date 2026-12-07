import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { TEST_DATA_VERSION, isTestDatabase, parseBackupText } from '../src/services/backupService.js';

function checksum(value) {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function testDataFile() {
  const backup = {
    app: 'FIXER WEB',
    version: TEST_DATA_VERSION,
    created_at: '2026-12-07T18:30:00.000Z',
    tables: { clients: [{ id: '7e570001-0000-4000-8000-000000000001', name: 'Klient (TEST)' }] },
    settings: { 'fixer-company-profile': '{}', 'fixer-document-settings': '{}', 'fixer-rental-numbering': '{}', 'fixer-config-dictionaries': '{}', 'fixer-status-colors': '{}' },
    meta: { type: 'test-data' }
  };
  backup.checksum = checksum(backup);
  return JSON.stringify(backup);
}

describe('plik z danymi testowymi', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('rozpoznaje bazę testową po adresie', () => {
    expect(isTestDatabase('https://zttyfqajwonicdoouwvo.supabase.co')).toBe(true);
    expect(isTestDatabase('https://nbyfmisgegyrabltmrme.supabase.co')).toBe(false);
    expect(isTestDatabase('')).toBe(false);
  });

  it('przyjmuje plik w wersji testowej', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://zttyfqajwonicdoouwvo.supabase.co');
    const text = process.env.FIXER_TEST_DATA_FILE ? fs.readFileSync(process.env.FIXER_TEST_DATA_FILE, 'utf8') : testDataFile();
    expect(parseBackupText(text).version).toBe(TEST_DATA_VERSION);
  });

  it('odrzuca plik w prawdziwym programie', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://nbyfmisgegyrabltmrme.supabase.co');
    expect(() => parseBackupText(testDataFile())).toThrow(/tylko w wersji testowej/);
  });
});
