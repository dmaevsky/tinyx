// Type-level tests: run with `npm run test:types`.
// Every line marked with @ts-expect-error must fail to compile, every other line must compile.

import { tx, select, derived, writable, produce, getIn, setIn, updateIn, deleteIn, deepFreeze } from 'tinyx';
import type { Change, Mutation, MutationOps, Tinyx, Transaction } from 'tinyx';
import applyMiddleware from 'tinyx/middleware';
import logger, { logger as createLogger } from 'tinyx/middleware/logger';
import withWritableTraits, { SET, UPDATE } from 'tinyx/middleware/writable_traits';
import { enableUndoRedo, undoable, undo, redo } from 'tinyx/middleware/undo_redo';
import type { UndoRedoState } from 'tinyx/middleware/undo_redo';

declare function expectType<T>(value: T): void;

type Todo = { task: string; done?: boolean };
type Doc = { title: string; body: string };
type State = {
  todos: Todo[];
  documents: Map<string, Doc>;
  activeDocumentId: string | null;
  tags: Set<string>;
  counter: number;
};

const store = tx<State>({
  todos: [],
  documents: new Map(),
  activeDocumentId: null,
  tags: new Set(),
  counter: 0
});

// ---- get with key paths ----
expectType<State>(store.get());
expectType<Todo[]>(store.get('todos'));
expectType<string>(store.get('todos', 0, 'task'));
expectType<boolean | undefined>(store.get('todos', 0, 'done'));
expectType<Doc | undefined>(store.get('documents', 'id'));
expectType<string | undefined>(store.get('documents', 'id', 'title'));
expectType<boolean>(store.get('tags', 'a'));
// @ts-expect-error unknown key
store.get('todoz');
// @ts-expect-error wrong key type for an array
store.get('todos', 'first');
// @ts-expect-error wrong key type for a Map
store.get('documents', 42);
// @ts-expect-error result type is string | undefined
expectType<string>(store.get('documents', 'id', 'title'));

// ---- transactions ----
function ADD_TODO(task: string): Mutation<State> {
  return ({ update }) => update('todos', todos => [...todos, { task }]);
}
function TOGGLE(index: number): Mutation<State> {
  return ({ update }) => update('todos', index, 'done', done => !done);
}
function RESET(): Mutation<State> {
  return ({ set }) => set('counter', 0);
}
function RENAME(title: string): Mutation<Doc | undefined> {
  return ({ set }) => set('title', title);
}
function SET_VALUE<T>(value: T): Mutation<T> {
  return ({ set }) => set(value);
}
function TO_UPPERCASE(): Mutation<string> {
  return ({ update }) => update(value => value.toUpperCase());
}

expectType<Change[]>(store.commit(ADD_TODO, 'Start using tinyX'));
store.commit(TOGGLE, 0);
store.commit(RESET);
store.commit(RENAME, 'New title', 'documents', 'doc1');
store.commit(SET_VALUE<string | null>, 'abc', 'activeDocumentId');
// @ts-expect-error mutations are invariant: a Mutation<string> may not be applied to a `string | null` state
store.commit(SET_VALUE, 'abc', 'activeDocumentId');
store.commit(SET_VALUE, 5, 'counter');
store.commit(TO_UPPERCASE, null, 'todos', 0, 'task');

// @ts-expect-error missing payload
store.commit(ADD_TODO);
// @ts-expect-error wrong payload type
store.commit(ADD_TODO, 42);
// @ts-expect-error transaction state type does not match the state at the key path
store.commit(TO_UPPERCASE, null, 'counter');
// @ts-expect-error value type does not match the state at the key path
store.commit(SET_VALUE, 'five', 'counter');

// ---- mutation ops ----
const complexMutation: Mutation<State> = ({ get, set, update, remove, apply }) => {
  set('counter', get('todos').length);
  set('todos', 0, { task: 'first' });
  update('counter', n => n + 1);
  remove('documents', 'doc1');
  remove('todos', 0);
  remove('tags', 'a');
  set('tags', 'a', true);
  // @ts-expect-error Set elements are strings
  set('tags', 1, true);
  set('tags', 'a', false);
  update('tags', 'a', has => !has);
  // @ts-expect-error the value for a Set element is a boolean
  set('tags', 'a', 'a');
  // @ts-expect-error the value for a Set element is a boolean
  set('tags', 'a', undefined);
  apply('todos', 0, ({ set }) => set('done', true));
  // @ts-expect-error wrong value type
  set('counter', 'one');
  // @ts-expect-error wrong key
  set('countr', 1);
  // @ts-expect-error updater returns the wrong type
  update('counter', n => String(n));
  // @ts-expect-error cannot remove the whole state
  remove();
  // @ts-expect-error inner mutation sees the sub-state
  apply('todos', 0, ({ set }) => set('title', 'x'));
};
const transaction: Transaction<State, string> = ADD_TODO;
expectType<State>(produce(complexMutation)(store.get()));
expectType<State>(produce(transaction('task'), change => change.path)(store.get()));

// ---- immutable helpers ----
const state = store.get();
expectType<State>(deepFreeze(state));
expectType<string>(getIn(state, 'todos', 1, 'task'));
expectType<State>(setIn(state, 'todos', 1, 'task', 'x'));
expectType<State>(updateIn(state, 'counter', n => n * 2));
expectType<State>(deleteIn(state, 'documents', 'id'));
// @ts-expect-error wrong value type
setIn(state, 'todos', 1, 'task', 1);

// ---- untyped state ----
const loose = tx<any>({});
loose.get('anything', 0, 'goes');
loose.commit(SET_VALUE, 1, 'a', 'b');
const looseOps = {} as MutationOps<unknown>;
looseOps.set('a', 'b', 42);

// ---- recursive state ----
type Tree = { name: string; children: Tree[] };
const tree = tx<Tree>({ name: 'root', children: [] });
expectType<string>(tree.get('children', 0, 'children', 1, 'name'));
// beyond the max checked depth anything goes
tree.get('children', 0, 'children', 0, 'children', 0, 'children', 0, 'children', 0);

// ---- select ----
const activeDocument = select(store, ({ activeDocumentId }) => ['documents', activeDocumentId ?? '']);
expectType<Tinyx<Doc | undefined>>(activeDocument);
expectType<string | undefined>(activeDocument.get('title'));
activeDocument.commit(RENAME, 'x');
const firstTodo = select(store, () => ['todos', 0]);
expectType<Todo>(firstTodo.get());
// @ts-expect-error invalid key path
select(store, () => ['nope']);

// ---- derived ----
const activeDoc = derived(store, ({ documents, activeDocumentId }) => documents.get(activeDocumentId ?? ''));
expectType<Doc | undefined>(activeDoc.get());
expectType<string | undefined>(activeDoc.get('title'));
const count = derived(store, s => s.todos.length, (a, b) => a === b);
expectType<number>(count.get());
const unsubscribe: () => void = count.subscribe(n => expectType<number>(n));
// @ts-expect-error derived stores are read-only
count.commit;

// ---- writable ----
const w = writable(1);
expectType<boolean>(w.set(2));
expectType<boolean>(w.update(n => n + 1));
// @ts-expect-error wrong type
w.set('2');

// ---- middleware ----
const logged = logger(store);
expectType<Tinyx<State>>(logged);
const customLogged = createLogger(() => {})(store);
expectType<Tinyx<State>>(customLogged);

const writableStore = withWritableTraits(store);
expectType<boolean>(writableStore.set(store.get()));
writableStore.update(s => ({ ...s, counter: s.counter + 1 }));
writableStore.commit(ADD_TODO, 'still a tinyX store');
// @ts-expect-error wrong type
writableStore.set(42);
expectType<Mutation<number>>(SET(5));
expectType<Mutation<number>>(UPDATE((n: number) => n + 1));

const composed = applyMiddleware(store, [withWritableTraits, enableUndoRedo, logger]);
expectType<boolean>(composed.set(store.get()));
composed.commit(ADD_TODO, 'composed');
const noMiddleware = applyMiddleware(store);
expectType<Tinyx<State>>(noMiddleware);

// ---- undo / redo ----
const undoStore = applyMiddleware(tx<State & UndoRedoState>({ ...store.get() }), [enableUndoRedo, logger]);
const addTodo = undoable((store: Tinyx<State>, task: string) => store.commit(ADD_TODO, task));
expectType<Change[]>(addTodo(undoStore, 'Run 10 miles in the morning!'));
// @ts-expect-error wrong argument type
addTodo(undoStore, 10);
expectType<Change[]>(undo(undoStore));
expectType<Change[]>(redo(undoStore));
expectType<Change[][] | undefined>(undoStore.get('history'));

unsubscribe();
