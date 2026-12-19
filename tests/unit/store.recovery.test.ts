import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/appStore';
import { STORAGE_KEY, loadData } from '@/data/storage';

describe('corrupt local data recovery', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ initialized: false, loadIssue: null });
  });

  it('keeps raw corrupt data, blocks destructive writes, and resets only after confirmation action', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    useAppStore.getState().init();
    let s = useAppStore.getState();
    expect(s.loadIssue).toEqual({ raw: '{broken', error: expect.any(String) });
    expect(s.saveState).toBe('error');
    expect(s.games).toHaveLength(0);
    expect(s.platforms).toHaveLength(0);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken');

    s = useAppStore.getState();
    expect(s.resetCorrupt()).toBe(true);
    s = useAppStore.getState();
    expect(s.loadIssue).toBeNull();
    expect(s.games.map((g) => g.name)).toEqual(['终末地']);
    expect(s.platforms).toHaveLength(3);
    expect(s.items).toHaveLength(20);
    const loaded = loadData();
    expect(loaded.kind).toBe('ok');
  });

  it('does not clear loadIssue when reset cannot be saved', () => {
    localStorage.setItem(STORAGE_KEY, 'not-json');
    useAppStore.getState().init();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(useAppStore.getState().resetCorrupt()).toBe(false);
    expect(useAppStore.getState().loadIssue).not.toBeNull();
    spy.mockRestore();
  });
});
