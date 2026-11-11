import type { AnyStore, Change } from '../../tx.js';

/** One undo step: the changes recorded during a single (outermost) undoable action. */
export type UndoStep = Change[];

/**
 * The keys `enableUndoRedo` adds to the state where an undoable action is committed
 * (the root of the store, unless the action receives a `select`-ed sub-store).
 * Include it in your state type, e.g. `tx<State & UndoRedoState>(...)`.
 */
export interface UndoRedoState {
  history?: UndoStep[];
  future?: UndoStep[];
}

/** Middleware recording the changes made by undoable actions. */
export function enableUndoRedo<Store extends AnyStore>(store: Store): Store;

/**
 * Makes a (synchronous) action undoable: all changes it commits become a single undo step.
 * Nested undoable actions are merged into the outermost one.
 */
export function undoable<Store extends AnyStore, Args extends unknown[], Result>(
  action: (store: Store, ...args: Args) => Result
): (store: Store, ...args: Args) => Result;

export function undo(store: AnyStore): Change[];
export function redo(store: AnyStore): Change[];
