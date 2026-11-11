// ---------------------------------------------------------------------------
// Key paths
//
// A key path is a list of keys leading from a value down into its nested
// plain objects, arrays and Maps, e.g. ['todos', 0, 'task'].
// The helpers below let TypeScript check key paths against the state type and
// compute the type of the value a key path points to.
// ---------------------------------------------------------------------------

/** `true` if T is `any` or `unknown`: such values can be indexed by anything. */
type IsLoose<T> = unknown extends T ? true : false;

/** The keys that can be used to step one level down into T. */
export type KeyOf<T> =
  IsLoose<T> extends true ? unknown :
  T extends null | undefined ? never :
  T extends ReadonlyMap<infer K, unknown> ? K :
  T extends ReadonlySet<infer K> ? K :
  T extends readonly unknown[] ? number :
  T extends object ? keyof T :
  never;

/** The type of the value found one level down from T at key K. */
export type ChildOf<T, K> =
  IsLoose<T> extends true ? T :
  T extends null | undefined ? undefined :
  T extends ReadonlyMap<unknown, infer V> ? V | undefined :
  T extends ReadonlySet<unknown> ? boolean :
  T extends readonly unknown[] ? (K extends keyof T ? T[K] : T[number]) :
  K extends keyof T ? T[K] :
  undefined;

/** The type of the value found in T at the end of the key path P. */
export type ValueAt<T, P extends readonly unknown[]> =
  number extends P['length'] ? (IsLoose<T> extends true ? T : unknown) :
  P extends readonly [infer K, ...infer Rest] ? ValueAt<ChildOf<T, K>, Rest> :
  T;

/** Recursive types (trees, linked lists) are only checked this many levels deep. */
type MaxDepth = 8;

/** All valid key paths into T, including the empty path. */
export type KeyPath<T, Depth extends unknown[] = []> =
  IsLoose<T> extends true ? unknown[] :
  Depth['length'] extends MaxDepth ? unknown[] :
  [] | (KeyOf<T> extends infer K
    ? K extends unknown ? [K, ...KeyPath<ChildOf<T, K>, [...Depth, unknown]>] : never
    : never);

/** All valid key paths into T, except the empty one. */
export type NonEmptyKeyPath<T> = Exclude<KeyPath<T>, []>;

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------

export type Subscriber<T> = (value: T) => void;
export type Unsubscriber = () => void;
export type Updater<T> = (value: T) => T;
export type EqualsPredicate<T> = (a: T, b: T) => boolean;

/** The basic store contract (compatible with Svelte's `Readable`). */
export interface Readable<T> {
  /** Calls `subscriber` immediately with the current value, and then on every change. */
  subscribe(subscriber: Subscriber<T>): Unsubscriber;
  get(): T;
}

/** A readable store whose `get` also accepts a key path. */
export interface DeepReadable<T> extends Readable<T> {
  get<const P extends KeyPath<T>>(...keyPath: P): ValueAt<T, P>;
  // Keep this overload last: TypeScript infers T from the last one.
  get(): T;
}

/** A simple writable store (compatible with Svelte's `Writable`). */
export interface Writable<T> extends Readable<T> {
  /** Returns `false` if the new value is equal to the current one, so nothing changed. */
  set(value: T): boolean;
  /** Returns `false` if the updated value is equal to the current one, so nothing changed. */
  update(updater: Updater<T>): boolean;
}

// ---------------------------------------------------------------------------
// Mutations and transactions
// ---------------------------------------------------------------------------

/** One elementary change, as recorded by `commit` and `produce`. */
export interface Change {
  /** Key path of the changed value, relative to the store `commit` was called on. */
  path: unknown[];
  oldValue?: unknown;
  /** Absent when the value was removed. */
  newValue?: unknown;
}

export type Recorder = (change: Change) => void;

/**
 * The elementary operations available to a mutation.
 * Every operation returns the new (temporary) state the mutation operates on.
 */
export interface MutationOps<S> {
  get<const P extends KeyPath<S>>(...keyPath: P): ValueAt<S, P>;
  get(): S;

  /** `set(...keyPath, value)` */
  set<const P extends KeyPath<S>>(...keyPathAndValue: [...P, ValueAt<S, P>]): S;

  /** `update(...keyPath, updater)` */
  update<const P extends KeyPath<S>>(...keyPathAndUpdater: [...P, Updater<ValueAt<S, P>>]): S;

  /** `remove(...keyPath)` */
  remove<const P extends NonEmptyKeyPath<S>>(...keyPath: P): S;

  /** `apply(...keyPath, mutation)` */
  apply<const P extends KeyPath<S>>(...keyPathAndMutation: [...P, Mutation<ValueAt<S, P>>]): S;
}

/**
 * A function applying elementary operations to a state of type S.
 * Mutations are invariant: e.g. a `Mutation<string>` cannot be applied to a `string | null` state.
 * For generic transactions, pass the type explicitly: `store.commit(SET_VALUE<string | null>, 'abc', 'key')`.
 */
export type Mutation<S> = (ops: MutationOps<S>) => void;

/** A function `payload => mutation`. */
export type Transaction<S, Payload = any> = (payload: Payload) => Mutation<S>;

/** A function `state => newState`. */
export type Reducer<S> = (state: S) => S;

/** The tinyX store contract: a readable store you can commit transactions to. */
export interface Tinyx<S> extends DeepReadable<S> {
  /** Commits a transaction that takes no payload to the root of the store. */
  commit(transaction: () => Mutation<S>): Change[];

  /** Commits a transaction with a payload, optionally at a key path inside the store. */
  commit<Payload, const P extends KeyPath<S> = []>(
    transaction: (payload: Payload) => Mutation<ValueAt<S, P>>,
    payload: Payload,
    ...keyPath: P
  ): Change[];
}

/** The type of the state held by a store. */
export type StateOf<Store> = Store extends { subscribe(subscriber: (value: infer S) => void): unknown } ? S : never;

/** The minimal shape every middleware can rely on. */
export interface AnyStore {
  subscribe(subscriber: (value: any) => void): Unsubscriber;
  get(...keyPath: any[]): any;
  commit(transaction: any, payload?: any, ...keyPath: any[]): Change[];
}

/** A middleware is any function transforming a store into another store. */
export type Middleware<In extends AnyStore = AnyStore, Out extends AnyStore = In> = (store: In) => Out;

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

/**
 * Recursively freezes plain objects, arrays, Maps and Sets (Maps and Sets get
 * their mutating methods replaced by ones throwing a `TypeError`).
 * Objects of any other class are left untouched.
 */
export function deepFreeze<T>(value: T): T;

export function getIn<T, const P extends KeyPath<T>>(value: T, ...keyPath: P): ValueAt<T, P>;

export function setIn<T, const P extends KeyPath<T>>(value: T, ...keyPathAndValue: [...P, ValueAt<T, P>]): T;

export function updateIn<T, const P extends KeyPath<T>>(value: T, ...keyPathAndUpdater: [...P, Updater<ValueAt<T, P>>]): T;

export function deleteIn<T, const P extends NonEmptyKeyPath<T>>(value: T, ...keyPath: P): T;

/** Turns a mutation into a reducer, optionally recording every elementary change. */
export function produce<S>(mutation: Mutation<S> | undefined, record?: Recorder): Reducer<S>;

export function writable<T>(value: T, equals?: EqualsPredicate<T>): Writable<T>;

/** Creates a store. The state is deep-frozen. */
export function tx<S>(initialState: S): Tinyx<S>;

/** Creates a store pointing to a sub-tree of `store`, located by the key path returned by `selector`. */
export function select<S, const P extends KeyPath<S>>(store: Tinyx<S>, selector: (state: S) => P): Tinyx<ValueAt<S, P>>;

/** Creates a read-only store whose value is computed from `store`'s value by `selector`. */
export function derived<T, U>(store: Readable<T>, selector: (state: T) => U, equals?: EqualsPredicate<U>): DeepReadable<U>;
