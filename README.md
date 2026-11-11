# tinyX
A tiny state manager for big applications

```
npm install tinyx
```

## Why tinyX?
* [Redux](https://redux.js.org/) inspired
* No boilerplate
* Zero dependencies, ~140 lines of code for the core, ~1.4 kB gzipped
* Expressive syntax for describing transactions, inspired by [Immer](https://immerjs.github.io/immer/), but using plain JS objects
* Automatic recording of individual patches, again inspired by Immer, and without any Proxy voodoo magic :)
* Middleware: logging, undo/redo, etc. out of the box
* *Extremely* simple and non-opinionated
* Directly usable in [Svelte](https://svelte.dev/) applications: follows Svelte's store contract
* Works with React's `useSyncExternalStore` as is, and comes with a plugin for [Vue](https://vuejs.org/)
* TypeScript types included, with type-checked key paths

## Design rationale
Redux's concept of a single immutable store is very solid, and allows lots of powerful paradigms to be implemented in a simple way thanks to referential equality. Unfortunately, it has traditionally been associated with lots of boilerplate and noise: actions, action creators, reducers, reducer combiners, you name it...

It does not have to be this way!

Redux tightly couples the concepts of actions and reducers (mutations): mutations may only happen as a result of actions. In the MobX / Vuex world this coupling is relaxed, and mutations only need to happen within actions in the so-called "strict mode". The focus is still on treating actions as the semantic units driving state changes, while the mutations happen under the hood, in a semi-magical, hard to trace reactive fashion.

tinyX attempts to get the best of both worlds without over-engineering things.

## Example
```js
import { tx } from 'tinyx';
import logger from 'tinyx/middleware/logger';

const store =
  logger(
    tx({ todos: [] })
  );

// Transaction
function ADD_TODO(task) {
  return ({ update }) => update('todos', todos => [...todos, { task }]);
}

store.commit(ADD_TODO, 'Start using tinyX');
// prints
// [ADD_TODO]: Start using tinyX [ { path: [ 'todos' ], oldValue: [], newValue: [ [Object] ] } ]
```

## Design concepts
tinyX builds upon the concept of a store as a simple contract:
> A store is simply an object with `get` and `subscribe` methods that allow interested parties to read the store value and be notified whenever it changes.

`subscribe(callback)` calls `callback` immediately with the current value, then again on every change, and returns a function that unsubscribes. Call that function only once.

Like in Redux, the store represents the root of your unique state tree. Again, like in Redux, the whole tree is immutably replaced on every change by a reducer.
tinyX simply provides an expressive and intuitive way to build reducers from elementary operations.

You can put anything into your store: functions, promises, whatever you please, it is *your* store! It is never *augmented* with proxies or tampered with in any way, with one exception: plain objects, arrays, Maps and Sets are deep-frozen, so that the state cannot be modified by accident. Any attempt to modify them in place throws a `TypeError` (Maps and Sets get their mutating methods replaced). Instances of any other class are left untouched.

## Terminology
* A *mutation* is a function applying elementary operations to a *temporary* sub-state, e.g.
```js
({ set, update }) => {
  set('important', true);
  update('text', value => value.toUpperCase());
  set('style', 'color', 'red');
}
```
A mutation can use 5 elementary operations, each following a `keyPath` from the root of the (sub-)state across plain objects, arrays and Maps:
- `get(...keyPath)`: returns the value at `keyPath`
- `set(...keyPath, value)`: sets the value at `keyPath`, creating intermediate objects if needed
- `update(...keyPath, updater)`: replaces the value at `keyPath` with `updater(value)`
- `remove(...keyPath)`: removes the value at `keyPath`. Note that removing an array element leaves a hole, just like `delete` does: use `update` with `filter` or `splice` to remove elements and shift the rest of the array.
- `apply(...keyPath, mutation)`: applies another mutation to the value at `keyPath`

An empty `keyPath` refers to the whole (sub-)state the mutation operates on, e.g. `set(value)` replaces it.

All operations except `get` return the new temporary state.

Sets are treated like Maps of element → boolean: `get('tags', 'x')` returns `true` if the Set contains `'x'`, `false` otherwise. `set('tags', 'x', true)` adds `'x'` to the Set, `set('tags', 'x', false)` (like `remove('tags', 'x')`) removes it, and `update('tags', 'x', has => !has)` toggles it. Always use booleans: any truthy value adds the element and any falsy one removes it, but e.g. `set('tags', 'x', 0)` on a missing element records a change even though nothing changed.

Every operation replaces the temporary state with a new one, sharing all the unchanged parts with the previous one (like [Immutable.js](https://immutable-js.com/) does, but with native objects, arrays and Maps).
`set` and `update` are no-ops when the new value is identical (`===`) to the old one.
tinyX automatically wraps every mutation in an Immer-like `produce` helper to make an atomic reducer:
```js
reducer = produce(mutation)
```
which is just a function `state => newState`.

* A *transaction* is a function `payload => mutation`, e.g.
```js
function ADD_TODO(task) {
  return ({ update }) => update('todos', todos => [...todos, { task }]);
}
```

Transactions may be *committed* to the tinyX store at an arbitrary location, always resulting in a synchronous atomic update of the whole tree:
```js
store.commit(ADD_TODO, 'Start using tinyX', ...keyPath);
```
`store.commit` returns an array of individual changes in the format `[{ path, oldValue, newValue }]` (`newValue` is absent for removed values). When a transaction leaves the state as it was (e.g. it sets values identical to the current ones, or removes keys that don't exist), the array is empty and the subscribers are not notified.

Note how the transactions are described in a concise semantic fashion with zero dependencies.

It is good practice to create logical modules containing nothing but transactions, and import them as needed.
This serves as a reference to everything that can happen to your application state, all in one place.
It is also good practice to declare transactions with the `function` keyword, so that middleware (e.g. a logger) can access the function name.

## Middleware
With tinyX there is no *middleware* in the classical sense: you don't need a special concept for it. The store is a simple contract with only three methods: `Tinyx = { subscribe, get, commit }`, so if you want your transactions to travel through extra layers of processing (e.g. logging), you simply implement a transformer, e.g. `logger: (store: Tinyx) => Tinyx`, and commit your transactions to the transformed store.
```js
import { tx } from 'tinyx';
import logger from 'tinyx/middleware/logger';

const store = logger(tx(initialState));
store.commit(ADD_TODO, task);   // will get logged to the console
```
The default export of `tinyx/middleware/logger` prints with `console.log`. Use the named export to print elsewhere: `import { logger } from 'tinyx/middleware/logger'; logger(myPrintFunction)(store)`.

You can `import applyMiddleware from 'tinyx/middleware'` for some syntactic sugar:
```js
const store = applyMiddleware(tx(initialState), [a, b, c]);
// same as a(b(c(tx(initialState)))): commits go through a, then b, then c
```
**Note:** check out the logger and the generic undo/redo middleware in the `middleware` folder for examples.

## Actions
Unlike Redux or Vuex, tinyX is totally non-opinionated about the way it treats actions (whether user-initiated actions or asynchronous events). They are just plain JavaScript functions, totally decoupled from any components. An action would usually take the store it operates on as its first argument, though it is not a strict requirement.

For instance, the `undo_redo` middleware exports two such generic actions, namely `undo` and `redo`, as well as a generic wrapper `undoable` which, applied to any action, makes it, well, undoable :)
Example:

```js
import { tx } from 'tinyx';
import applyMiddleware from 'tinyx/middleware';
import { undo, redo, undoable, enableUndoRedo } from 'tinyx/middleware/undo_redo';
import logger from 'tinyx/middleware/logger';

const store = applyMiddleware(tx({ todos: [] }), [enableUndoRedo, logger]);

// Export a new action
export const addTodo = undoable((store, task) => store.commit(ADD_TODO, task));

addTodo(store, 'Run 10 miles in the morning!');
undo(store);
redo(store);
```
All the changes committed while an undoable action runs become a single undo step (nested undoable actions are merged into the outermost one). The history is kept in the `history` and `future` keys of the state the action operates on.
`undoable` returns whatever the action returns. It only works with synchronous actions: changes committed after an `await` are not recorded. If the action throws, the changes it committed before throwing still make an undo step.

**Caveat:** undo and redo restore values, not insertion order. Undoing the removal of a Map entry, a Set element or an object key adds it back *at the end*, so iterating over that Map, Set or object afterwards may give a different order than before the removal.

## Sub-trees and derived stores
tinyX exports a couple of helpers, `select` and `derived`, sharing a similar signature `(store, selector) => subStore`.

For `select`, `selector = state => keyPath`, e.g.
```js
import { tx, select } from 'tinyx';

const store = tx({
  documents: new Map(),
  activeDocumentId: null
});

const activeDocument = select(store, ({ activeDocumentId }) => ['documents', activeDocumentId]);
```

`activeDocument` has the same API as the root store: you can commit transactions to it, and they will travel through all the middleware attached to the root store.

You can also wrap selected sub-stores in extra middleware, so that only the transactions committed directly to them go through the extra layer. This functional approach gives incredible flexibility to mix and match middleware and sub-trees. In a sense, `select` itself may be called a *middleware*: it is just a store transformer preserving the `Tinyx` contract.

For `derived`, `selector = state => derivedState`, e.g.
```js
import { tx, derived } from 'tinyx';

const store = tx({
  documents: new Map(),
  activeDocumentId: null
});

const activeDocument = derived(store, ({ documents, activeDocumentId }) => documents.get(activeDocumentId));
```

You cannot commit transactions to derived stores (they are read-only), but the `selector` does not have to point to a sub-tree: it can compute any derived state.
Subscribers of selected and derived stores are only notified when their value actually changes. `derived` takes an optional third argument, an `equals(a, b)` function, to customize what "changes" means.

## Using with frameworks

### Svelte
Out of the box, a tinyX store complies with Svelte's store contract, so you can reference any tinyX store (including selected and derived ones) as `$store` in Svelte components:
```svelte
<script>
  import { store, activeDocument } from './store.js';
</script>

<h1>{$activeDocument.title}</h1>
<p>{$store.documents.size} documents</p>
```
In Svelte 5 runes mode, you can also use `fromStore` from `svelte/store` to get a reactive `{ current }` object, which also works outside of components.

You can also add Svelte's `Writable` store traits `set` and `update` to a store with `tinyx/middleware/writable_traits`. They work by committing the predefined transactions `SET(value)` and `UPDATE(updater)` with the store's `commit`, so they go through all the middleware. This lets you assign to `$store` or bind to it:
```svelte
<script>
  import { select } from 'tinyx';
  import withWritableTraits from 'tinyx/middleware/writable_traits';
  import { store } from './store.js';

  const title = withWritableTraits(select(store, ({ activeDocumentId }) => ['documents', activeDocumentId, 'title']));
</script>

<input bind:value={$title} />
```
**Note:** bind to the whole value of a store (like `$title` above), never to a nested property (like `$store.title`): Svelte implements the latter by mutating the store value in place, which throws, since the state is frozen.

### React
React's `useSyncExternalStore` hook accepts tinyX stores as they are:
```js
import { useSyncExternalStore } from 'react';

function ActiveDocument() {
  const doc = useSyncExternalStore(activeDocument.subscribe, activeDocument.get);
  return <h1>{doc.title}</h1>;
}
```

### Vue
`tinyx/plugins/vue` (requires Vue 3, or Vue 2.7) exports a `useStore` composable returning a read-only ref holding the latest store value. It unsubscribes automatically when the component is unmounted:
```js
import { useStore } from 'tinyx/plugins/vue';

// in a component's setup()
const doc = useStore(activeDocument);   // doc.value.title
```
If you use the Options API, its default export is a plugin adding a method returning the store value to all components:
```js
import { createApp } from 'vue';
import TinyxPlugin from 'tinyx/plugins/vue';

createApp(App).use(TinyxPlugin, { store, name: 'tx' });
```
All components will then have a `tx()` method returning the latest state.

Since the state is frozen, Vue does not make it deeply reactive: components update whenever a new state is committed.

## TypeScript
tinyX comes with type definitions. Give your store a state type, and type your transactions with `Mutation<State>`. Key paths are checked against the state type, and the types of the values they point to are inferred:
```ts
import { tx } from 'tinyx';
import type { Mutation } from 'tinyx';

type State = {
  todos: { task: string; done?: boolean }[];
  documents: Map<string, { title: string }>;
};

const store = tx<State>({ todos: [], documents: new Map() });

function ADD_TODO(task: string): Mutation<State> {
  return ({ update }) => update('todos', todos => [...todos, { task }]);   // todos: { task: string; done?: boolean }[]
}

function TOGGLE_TODO(): Mutation<{ task: string; done?: boolean }> {
  return ({ update }) => update('done', done => !done);
}

store.commit(ADD_TODO, 'Start using tinyX');
store.commit(TOGGLE_TODO, null, 'todos', 0);   // the transaction must match the state at the key path
store.get('documents', 'id', 'title');          // string | undefined
store.get('documnets');                         // Error: not a valid key path
```
Recursive state types (e.g. trees) are only checked up to 8 levels deep. Values of type `any` or `unknown` accept any key path.

When using the undo/redo middleware, add `UndoRedoState` (from `tinyx/middleware/undo_redo`) to your state type.
