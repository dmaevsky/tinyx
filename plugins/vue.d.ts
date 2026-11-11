import type { ComputedRef, Plugin } from 'vue';
import type { Readable } from '../tx.js';

/**
 * Returns a read-only ref holding the latest value of `store`.
 * Unsubscribes from the store when the calling component (or effect scope) is disposed.
 */
export function useStore<T>(store: Readable<T>): ComputedRef<T>;

export interface TinyxPluginOptions {
  store: Readable<unknown>;
  /** Name of the method added to every component, returning the store value. */
  name: string;
}

/** Options API plugin: adds a `[name]()` method returning the store value to every component. */
declare const plugin: Plugin<[TinyxPluginOptions]>;
export default plugin;
