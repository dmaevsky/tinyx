import type { AnyStore, Mutation, StateOf, Updater } from '../tx.js';

export function SET<T>(value: T): Mutation<T>;
export function UPDATE<T>(updater: Updater<T>): Mutation<T>;

export interface WritableTraits<S> {
  /** Commits `SET(value)`. Returns `false` if nothing changed. */
  set(value: S): boolean;
  /** Commits `UPDATE(updater)`. Returns `false` if nothing changed. */
  update(updater: Updater<S>): boolean;
}

/** Adds Svelte's `Writable` store traits `set` and `update` to a store. */
export default function withWritableTraits<Store extends AnyStore>(store: Store): Store & WritableTraits<StateOf<Store>>;
