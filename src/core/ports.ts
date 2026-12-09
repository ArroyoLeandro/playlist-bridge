/** Minimal synchronous key-value storage (localStorage, sessionStorage or an in-memory fake). */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}
