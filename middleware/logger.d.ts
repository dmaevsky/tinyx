import type { AnyStore } from '../tx.js';

/**
 * Creates a logger middleware, printing every committed transaction's name, payload
 * and the resulting changes with `print` (`console.log` by default).
 */
export function logger(print?: (...args: any[]) => void): <Store extends AnyStore>(store: Store) => Store;

/** Logger middleware printing to `console.log` */
declare const consoleLogger: <Store extends AnyStore>(store: Store) => Store;
export default consoleLogger;
