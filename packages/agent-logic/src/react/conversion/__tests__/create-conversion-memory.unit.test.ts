// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createConversionMemory } from '../create-conversion-memory.ts';

const STORAGE_KEY = 'test-app:conversion:';

describe(createConversionMemory, () => {
  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.localStorage.clear();
  });

  describe('the remembered ids', () => {
    it('reads back the id remembered for the prompt, keyed by its file name', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });

      memory.remember('review.md', 'conversion-1');

      expect(memory.read('review.md')).toBe('conversion-1');
      expect(globalThis.localStorage.getItem(`${STORAGE_KEY}review.md`)).toBe('conversion-1');
    });

    it('keeps each prompt apart', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });

      memory.remember('review.md', 'conversion-1');

      expect(memory.read('notes.md')).toBeUndefined();
    });

    it('reads nothing once forgotten, as after a delete', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      memory.remember('review.md', 'conversion-1');

      memory.forget('review.md');

      expect(memory.read('review.md')).toBeUndefined();
      expect(memory.isActive('review.md')).toBe(false);
    });

    it('keeps the conversions of two memories apart', () => {
      const live = createConversionMemory({ storageKey: STORAGE_KEY });
      const simulated = createConversionMemory({ storageKey: 'test-app:simulated-conversion:' });
      live.remember('review.md', 'live-1');
      simulated.remember('notes.md', 'simulated-1');
      simulated.markStarting('review.md');

      live.forget('review.md');

      expect(live.list()).toStrictEqual([]);
      expect(simulated.list()).toStrictEqual([{ promptFileName: 'notes.md', id: 'simulated-1' }]);
      expect(live.isActive('review.md')).toBe(false);
    });

    it('reads an empty id as nothing', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      globalThis.localStorage.setItem(`${STORAGE_KEY}review.md`, '');

      expect(memory.read('review.md')).toBeUndefined();
    });

    it('reads storage that throws as nothing, and ignores a write or a removal that throws', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      const fail = (): never => {
        throw new Error('Storage is disabled.');
      };
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(fail);

      expect(() => memory.remember('review.md', 'conversion-1')).not.toThrow();
      expect(() => memory.forget('review.md')).not.toThrow();
      expect(memory.read('review.md')).toBeUndefined();
    });
  });

  describe('the active conversions', () => {
    it('reads a conversion as active from its start until it is forgotten', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });

      memory.markStarting('review.md');
      expect(memory.isActive('review.md')).toBe(true);

      memory.remember('review.md', 'conversion-1');
      memory.clearStarting('review.md');
      expect(memory.isActive('review.md')).toBe(true);

      memory.forget('review.md');
      expect(memory.isActive('review.md')).toBe(false);
    });

    it('reads a remembered conversion as active while it runs or is unchecked, and inactive once it ended or is unreadable', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });

      memory.remember('review.md', 'conversion-1');
      expect(memory.isActive('review.md')).toBe(true);

      memory.reportStatus('review.md', 'running');
      expect(memory.isActive('review.md')).toBe(true);

      memory.reportStatus('review.md', 'ended');
      expect(memory.isActive('review.md')).toBe(false);

      memory.reportStatus('review.md', 'unreadable');
      expect(memory.isActive('review.md')).toBe(false);

      memory.forget('review.md');
      memory.remember('review.md', 'conversion-2');
      expect(memory.isActive('review.md')).toBe(true);
    });

    it("moves a prompt's remembered conversion to another name with its status, as after a rename", () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      memory.remember('review.md', 'conversion-1');
      memory.reportStatus('review.md', 'running');
      memory.remember('notes.md', 'conversion-2');
      memory.reportStatus('notes.md', 'ended');

      memory.move('review.md', 'audit.md');
      memory.move('notes.md', 'ledger.md');

      expect(memory.read('review.md')).toBeUndefined();
      expect(memory.read('audit.md')).toBe('conversion-1');
      expect(memory.isActive('audit.md')).toBe(true);
      expect(memory.isActive('ledger.md')).toBe(false);
    });

    it('reads a conversion as active and finishing while a hook finishes it, and notifies each change of the mark', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      memory.remember('review.md', 'conversion-1');
      memory.reportStatus('review.md', 'ended');
      const listener = vi.fn();
      memory.subscribe(listener);

      memory.markFinishing('review.md', true);
      memory.markFinishing('review.md', true);
      expect(memory.isFinishing('review.md')).toBe(true);
      expect(memory.isActive('review.md')).toBe(true);

      memory.markFinishing('review.md', false);
      expect(memory.isFinishing('review.md')).toBe(false);
      expect(memory.isActive('review.md')).toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
    });

    it('reads back the last status reported for a remembered conversion, and none once forgotten', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      memory.remember('review.md', 'conversion-1');
      expect(memory.readStatus('review.md')).toBeUndefined();

      memory.reportStatus('review.md', 'ended');
      expect(memory.readStatus('review.md')).toBe('ended');

      memory.forget('review.md');
      expect(memory.readStatus('review.md')).toBeUndefined();
    });

    it('notifies a subscriber of each change until it unsubscribes', () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      const listener = vi.fn();
      const unsubscribe = memory.subscribe(listener);

      memory.markStarting('review.md');
      memory.remember('review.md', 'conversion-1');
      memory.clearStarting('review.md');
      memory.forget('review.md');
      unsubscribe();
      memory.remember('review.md', 'conversion-2');

      expect(listener).toHaveBeenCalledTimes(4);
    });

    it("notifies a subscriber of another tab's change to a remembered conversion, and of no other key", () => {
      const memory = createConversionMemory({ storageKey: STORAGE_KEY });
      const listener = vi.fn();
      const unsubscribe = memory.subscribe(listener);

      globalThis.dispatchEvent(new StorageEvent('storage', { key: `${STORAGE_KEY}review.md` }));
      globalThis.dispatchEvent(new StorageEvent('storage', { key: 'test-app:sidebar-open' }));
      unsubscribe();

      expect(listener).toHaveBeenCalledTimes(1);
    });
  });
});
