import type { AnyStore } from '../tx.js';

/**
 * Wraps `store` in the given middleware.
 * The *last* middleware wraps the store first, so commits go through the middleware in the order they are listed:
 * `applyMiddleware(store, [a, b, c])` is the same as `a(b(c(store)))`.
 */
export default function applyMiddleware<S0 extends AnyStore>(store: S0, middleware?: []): S0;
export default function applyMiddleware<S0 extends AnyStore, S1 extends AnyStore>(
  store: S0,
  middleware: [(store: S0) => S1]
): S1;
export default function applyMiddleware<S0 extends AnyStore, S1 extends AnyStore, S2 extends AnyStore>(
  store: S0,
  middleware: [(store: S1) => S2, (store: S0) => S1]
): S2;
export default function applyMiddleware<S0 extends AnyStore, S1 extends AnyStore, S2 extends AnyStore, S3 extends AnyStore>(
  store: S0,
  middleware: [(store: S2) => S3, (store: S1) => S2, (store: S0) => S1]
): S3;
export default function applyMiddleware<S0 extends AnyStore, S1 extends AnyStore, S2 extends AnyStore, S3 extends AnyStore, S4 extends AnyStore>(
  store: S0,
  middleware: [(store: S3) => S4, (store: S2) => S3, (store: S1) => S2, (store: S0) => S1]
): S4;
export default function applyMiddleware(store: AnyStore, middleware: ((store: any) => AnyStore)[]): AnyStore;
