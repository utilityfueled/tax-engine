/** A minimal in-memory IndexedDB for the browser document cache (apps/web/src/lib/workspace-document-file-cache.ts):
 * one database, one key-path store, put/add/get/delete, key-range cursors and transaction completion. It is durable for
 * the life of the test file, which is what encrypted recovery requires of the browser. Not a general IndexedDB. */
type Row = { key: string } & Record<string, unknown>;
type Request = { result: unknown; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

export function memoryIndexedDb() {
  const rows = new Map<string, Row>();
  let created = false;

  class Transaction {
    oncomplete: (() => void) | null = null;
    onabort: (() => void) | null = null;
    onerror: (() => void) | null = null;
    error: unknown = null;
    private pending = 0;
    private finished = false;
    constructor() { queueMicrotask(() => this.settle()); }
    private run(step: () => void) {
      this.pending += 1;
      queueMicrotask(() => {
        if (this.finished) return;
        step();
        this.pending -= 1;
        this.settle();
      });
    }
    private settle() {
      if (this.pending > 0 || this.finished) return;
      this.finished = true;
      queueMicrotask(() => this.oncomplete?.());
    }
    private request(result: () => unknown): Request {
      const request: Request = { result: undefined, error: null, onsuccess: null, onerror: null };
      this.run(() => { request.result = result(); request.onsuccess?.(); });
      return request;
    }
    abort() {
      if (this.finished) return;
      this.finished = true;
      queueMicrotask(() => this.onabort?.());
    }
    objectStore() {
      return {
        put: (row: Row) => { rows.set(row.key, row); return this.request(() => row.key); },
        add: (row: Row) => {
          if (rows.has(row.key)) { this.error = new Error('ConstraintError'); this.abort(); return this.request(() => undefined); }
          rows.set(row.key, row);
          return this.request(() => row.key);
        },
        get: (key: string) => this.request(() => rows.get(key)),
        delete: (key: string) => { rows.delete(key); return this.request(() => undefined); },
        openCursor: (range?: { lower: string; upper: string }) => {
          const keys = [...rows.keys()].sort().filter(key => !range || (key >= range.lower && key <= range.upper));
          const cursor: Request = { result: null, error: null, onsuccess: null, onerror: null };
          const step = () => {
            const key = keys.shift();
            const value = key === undefined ? undefined : rows.get(key);
            cursor.result = key === undefined || !value ? null : { value, primaryKey: key, continue: () => this.run(step) };
            cursor.onsuccess?.();
          };
          this.run(step);
          return cursor;
        },
      };
    }
  }

  const database = {
    objectStoreNames: { contains: () => created },
    createObjectStore: () => { created = true; },
    transaction: () => new Transaction(),
    close: () => {},
  };
  const indexedDB = {
    open() {
      const request = { result: database, error: null, onsuccess: null as (() => void) | null, onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null, onupgradeneeded: null as (() => void) | null };
      queueMicrotask(() => { if (!created) request.onupgradeneeded?.(); request.onsuccess?.(); });
      return request;
    },
  };
  const IDBKeyRange = { bound: (lower: string, upper: string) => ({ lower, upper }) };
  return { indexedDB, IDBKeyRange, rows };
}
