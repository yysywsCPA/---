import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, clearStoredData, estimateBytes, loadData, saveData } from '@/data/storage';
import { buildSeed } from '@/data/seed';

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('returns empty when no data exists', () => {
    expect(loadData()).toEqual({ kind: 'empty' });
  });

  it('saves and loads seed data', () => {
    const data = buildSeed();
    const res = saveData(data);
    expect(res.ok).toBe(true);
    expect(res.savedAt).toBeTruthy();
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data).toEqual(data);
    expect(estimateBytes(data)).toBeGreaterThan(100);
  });

  it('reports quota failure without throwing', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const e = new Error('quota');
      e.name = 'QuotaExceededError';
      throw e;
    });
    const res = saveData(buildSeed());
    expect(res.ok).toBe(false);
    expect(res.error).toContain('存储空间已满');
    spy.mockRestore();
  });

  it('does not overwrite corrupt raw data on load', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const loaded = loadData();
    expect(loaded.kind).toBe('corrupt');
    if (loaded.kind === 'corrupt') expect(loaded.raw).toBe('{broken');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken');
  });

  it('treats integrity failures as corrupt', () => {
    const data = buildSeed();
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    data.games = [];
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, savedAt: new Date().toISOString(), data }));
    const loaded = loadData();
    expect(loaded.kind).toBe('corrupt');
    expect(raw).toEqual({});
  });

  it('clearStoredData removes the key', () => {
    saveData(buildSeed());
    clearStoredData();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('counts UTF-8 bytes and serializes the envelope once with identical content', () => {
    const data = buildSeed();
    data.games[0] = { ...data.games[0], note: '中文备注🙂emoji' };
    const dataJson = JSON.stringify(data);
    expect(estimateBytes(data)).toBe(new TextEncoder().encode(dataJson).length);

    const res = saveData(data, '2026-12-19T10:00:00.000Z');
    expect(res.ok).toBe(true);
    expect(res.sizeBytes).toBe(estimateBytes(data));
    const raw = localStorage.getItem(STORAGE_KEY)!;
    expect(raw).toBe(`{"schemaVersion":1,"savedAt":"2026-12-19T10:00:00.000Z","data":${dataJson}}`);
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
    if (loaded.kind === 'ok') expect(loaded.data.games[0].note).toBe('中文备注🙂emoji');
  });
});
