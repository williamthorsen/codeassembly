/**
 * What the page last learned of a remembered conversion from its client: `running`, `ended` (its chart may still be
 * unwritten), or `unreadable` when the client could not report it. A conversion not yet checked has no status.
 *
 * @stage proposed
 * @experimental
 */
export type ConversionStatus = 'ended' | 'running' | 'unreadable';

/**
 * The running conversions that a page remembers, by the file name of the prompt that each converts, so that a reload
 * resumes following them. The ids persist in `localStorage`; the statuses and the starting, finishing, and watched
 * marks last as long as the page.
 *
 * @stage proposed
 * @experimental
 */
export interface ConversionMemory {
  /** Clears the mark that `markStarting` set, and notifies the subscribers. */
  clearStarting: (promptFileName: string) => void;
  /** Forgets the prompt's remembered conversion, as when its document is deleted. */
  forget: (promptFileName: string) => void;
  /**
   * Reports whether the prompt's conversion is active: starting, finishing, or remembered and running or not yet
   * checked. A remembered conversion that ended, or that the client cannot report, does not hold its document.
   */
  isActive: (promptFileName: string) => boolean;
  /** Reports whether a hook is finishing the prompt's conversion: writing its chart and recording its end. */
  isFinishing: (promptFileName: string) => boolean;
  /** Reports whether a prompt view watches the prompt's conversion, which then reports its status itself. */
  isWatched: (promptFileName: string) => boolean;
  /** Returns the remembered conversions. */
  list: () => RememberedConversion[];
  /** Marks whether a hook is finishing the prompt's conversion, and notifies the subscribers of a change. */
  markFinishing: (promptFileName: string, isFinishing: boolean) => void;
  /** Marks the prompt's conversion as starting, before its start request returns an id to remember. */
  markStarting: (promptFileName: string) => void;
  /** Marks whether a prompt view watches the prompt's conversion. */
  markWatched: (promptFileName: string, isWatched: boolean) => void;
  /**
   * Moves the prompt's remembered conversion and its status to another prompt's name, as when its document is renamed,
   * so that the renamed document's view resumes it and writes its chart under the new name.
   */
  move: (fromFileName: string, toFileName: string) => void;
  /** Returns the id of the prompt's remembered conversion, or `undefined` when none is remembered. */
  read: (promptFileName: string) => string | undefined;
  /**
   * Returns what the client last reported of the prompt's remembered conversion, or `undefined` before a report. A
   * conversion is `ended` only once a hook finished it and the store refused its chart.
   */
  readStatus: (promptFileName: string) => ConversionStatus | undefined;
  /** Returns a count that changes whenever the subscribers are notified, for `useSyncExternalStore`. */
  readVersion: () => number;
  /** Remembers the id of the prompt's running conversion; storage that refuses the write leaves nothing remembered. */
  remember: (promptFileName: string, id: string) => void;
  /** Records what the client reported of the prompt's remembered conversion, and notifies subscribers of a change. */
  reportStatus: (promptFileName: string, status: ConversionStatus) => void;
  /**
   * Calls the listener whenever the active conversions may have changed, in this page or, through the `storage` event,
   * in another tab; returns the function that unsubscribes it.
   */
  subscribe: (listener: () => void) => () => void;
}

/** What `createConversionMemory` stores its conversions under. */
export interface ConversionMemoryOptions {
  /**
   * The prefix of the `localStorage` key of each remembered conversion, such as `my-app:conversion:`. The keys of two
   * memories must not be prefixes of each other, or each would list the other's conversions.
   */
  storageKey: string;
}

/**
 * A conversion that the page remembers, by the prompt that it converts.
 *
 * @stage proposed
 * @experimental
 */
export interface RememberedConversion {
  promptFileName: string;
  id: string;
}

/**
 * Creates the memory of a page's running conversions on one client. An app with two clients, such as a simulated one,
 * creates a memory for each, under distinct keys.
 *
 * @stage proposed
 * @experimental
 */
export function createConversionMemory({ storageKey }: ConversionMemoryOptions): ConversionMemory {
  const changes = { count: 0 };
  const finishingFiles = new Set<string>();
  const listeners = new Set<() => void>();
  const startingFiles = new Set<string>();
  const statuses = new Map<string, ConversionStatus>();
  const watchedFiles = new Set<string>();

  function notify(): void {
    changes.count += 1;
    for (const listener of listeners) listener();
  }

  function forget(promptFileName: string): void {
    try {
      globalThis.localStorage.removeItem(`${storageKey}${promptFileName}`);
    } catch {
      // Leave an id that cannot be removed; the server reports it as not found once it drops the conversion.
    }
    statuses.delete(promptFileName);
    notify();
  }

  function read(promptFileName: string): string | undefined {
    try {
      const id = globalThis.localStorage.getItem(`${storageKey}${promptFileName}`);
      return id === null || id === '' ? undefined : id;
    } catch {
      return undefined;
    }
  }

  function remember(promptFileName: string, id: string): void {
    try {
      globalThis.localStorage.setItem(`${storageKey}${promptFileName}`, id);
    } catch {
      // Keep the conversion running; only a reload loses it.
    }
    notify();
  }

  function reportStatus(promptFileName: string, status: ConversionStatus): void {
    if (statuses.get(promptFileName) === status) return;
    statuses.set(promptFileName, status);
    notify();
  }

  return {
    clearStarting(promptFileName) {
      if (startingFiles.delete(promptFileName)) notify();
    },
    forget,
    isActive(promptFileName) {
      if (startingFiles.has(promptFileName) || finishingFiles.has(promptFileName)) return true;
      if (read(promptFileName) === undefined) return false;
      const status = statuses.get(promptFileName);
      return status === undefined || status === 'running';
    },
    isFinishing(promptFileName) {
      return finishingFiles.has(promptFileName);
    },
    isWatched(promptFileName) {
      return watchedFiles.has(promptFileName);
    },
    list() {
      const conversions: RememberedConversion[] = [];
      try {
        const storage = globalThis.localStorage;
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key === null || !key.startsWith(storageKey)) continue;
          const id = storage.getItem(key);
          if (id !== null && id !== '') conversions.push({ promptFileName: key.slice(storageKey.length), id });
        }
      } catch {
        return [];
      }
      return conversions;
    },
    markFinishing(promptFileName, isFinishing) {
      const isChanged = isFinishing ? !finishingFiles.has(promptFileName) : finishingFiles.has(promptFileName);
      if (!isChanged) return;
      if (isFinishing) finishingFiles.add(promptFileName);
      else finishingFiles.delete(promptFileName);
      notify();
    },
    markStarting(promptFileName) {
      startingFiles.add(promptFileName);
      notify();
    },
    markWatched(promptFileName, isWatched) {
      if (isWatched) watchedFiles.add(promptFileName);
      else watchedFiles.delete(promptFileName);
    },
    move(fromFileName, toFileName) {
      const id = read(fromFileName);
      if (id === undefined) return;
      const status = statuses.get(fromFileName);
      forget(fromFileName);
      remember(toFileName, id);
      if (status !== undefined) reportStatus(toFileName, status);
    },
    read,
    readStatus(promptFileName) {
      return statuses.get(promptFileName);
    },
    readVersion() {
      return changes.count;
    },
    remember,
    reportStatus,
    subscribe(listener) {
      listeners.add(listener);
      function handleStorage(event: StorageEvent): void {
        if (event.key !== null && !event.key.startsWith(storageKey)) return;
        changes.count += 1;
        listener();
      }
      globalThis.addEventListener('storage', handleStorage);
      return () => {
        listeners.delete(listener);
        globalThis.removeEventListener('storage', handleStorage);
      };
    },
  };
}
