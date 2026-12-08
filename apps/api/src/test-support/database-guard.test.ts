import { describe, it, expect } from 'vitest';
import { assertTestDatabaseUrl } from './database-guard';

describe('assertTestDatabaseUrl', () => {
  it('marketfood_test di localhost lolos', () => {
    expect(assertTestDatabaseUrl('postgresql://user:pw@localhost:5432/marketfood_test')).toBe('marketfood_test');
    expect(assertTestDatabaseUrl('postgresql://user:pw@127.0.0.1:5432/marketfood_test')).toBe('marketfood_test');
  });

  it('marketfood_dev ditolak', () => {
    expect(() => assertTestDatabaseUrl('postgresql://user:pw@localhost:5432/marketfood_dev')).toThrow(
      /marketfood_dev/,
    );
  });

  it('timesheet_test ditolak eksplisit', () => {
    expect(() => assertTestDatabaseUrl('postgresql://user:pw@localhost:5432/timesheet_test')).toThrow(
      /timesheet_test.*timesheet/,
    );
  });

  it('nama kosong atau URL kosong ditolak', () => {
    expect(() => assertTestDatabaseUrl('postgresql://user:pw@localhost:5432/')).toThrow(/kosong/);
    expect(() => assertTestDatabaseUrl('')).toThrow(/kosong/);
    expect(() => assertTestDatabaseUrl(undefined)).toThrow(/kosong/);
  });

  it('host non-lokal ditolak dan pesan tidak memuat password', () => {
    let message = '';
    try {
      assertTestDatabaseUrl('postgresql://user:rahasia123@db.example.com:5432/marketfood_test');
    } catch (err) {
      message = err instanceof Error ? err.message : '';
    }
    expect(message).toContain('marketfood_test');
    expect(message).not.toContain('rahasia123');
  });
});
