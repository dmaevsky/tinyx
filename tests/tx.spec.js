import test from 'node:test';
import assert from 'node:assert/strict';

import { getIn, setIn, produce, tx, select, derived, writable } from '../tx.js';
import { enableUndoRedo, undoable, undo, redo } from '../middleware/undo_redo/index.js';

test('getIn', () => {
  assert.equal(getIn({ a: 5 }, 'a'), 5);
  assert.equal(getIn('', 'length'), 0);
  assert.equal(getIn(null, 'foo'), undefined);
  assert.equal(getIn(undefined, 'foo'), undefined);
  assert.equal(getIn({a: 5}, 'a', 'b'), undefined);
});

test('produce', () => {
  let state = {}
  // state is not modified by a no-op mutation
  assert.equal(produce(() => undefined)(state), state);

  state = produce(({ set }) => {
    set('foo1', 'bar', 42);
    set('foo2', 'bar', 84);
  })(state);

  assert.deepEqual(state, { foo1: { bar: 42 }, foo2: { bar: 84 } });

  const complexMutation = ({ apply }) =>
    apply('foo1', ({ get, set, update }) => {
      set('barCopy', get('bar'));
      update('bar', value => 2 * value);
    });

  state = produce(complexMutation)(state);
  assert.deepEqual(state, { foo1: { barCopy: 42, bar: 84 }, foo2: { bar: 84 } });

  state = {
    todos: [
      { what: 'Do something awesome', urgent: true },
      { what: 'Chill' }
    ]
  }

  // Transaction with a payload
  const highlightUrgent = color => ({ update }) => update('todos',
    todos => todos.map(produce(({ get, set }) => get('urgent') && set('style', 'color', color))));

  state = produce(highlightUrgent('red'))(state);
  assert.deepEqual(state, {
    todos: [
      { what: 'Do something awesome', urgent: true, style: { color: 'red' } },
      { what: 'Chill' }
    ]
  });

});

test('tx store ops', () => {
  const store = tx(new Map());
  let test;
  const unsubscribe = store.subscribe(m => test = m.get('test'));

  assert.equal(test, undefined);

  // Transactions
  function SET_FOO(value) { return ({ set }) => set('test', 'foo', value) }
  function DOUBLE_FOO() { return ({ update }) => update('test', 'foo', value => value * 2) }
  function CLEAR() { return ({ remove }) => remove('test') }

  store.commit(SET_FOO, 42);
  assert.deepEqual(test, {foo: 42});
  assert.equal(store.get('test'), test);

  store.commit(DOUBLE_FOO);
  assert.deepEqual(test, {foo: 84});

  store.commit(CLEAR);
  assert.equal(test, undefined);

  unsubscribe();
});

test('a store with Sets and Maps', () => {
  const store = tx({
    a_map: new Map(),
    a_set: new Set()
  });

  // Transactions
  function TEST_SET(value) { return ({ set, update }) => set('a_map', 'key' + value, value) && update('a_set', s => new Set(s).add(value)) }
  function TEST_DELETE(value) { return ({ remove }) => remove('a_map', 'key' + value) && remove('a_set', value) }

  store.commit(TEST_SET, 1);
  store.commit(TEST_SET, 2);

  assert.deepEqual([...store.get('a_map')], [['key1', 1], ['key2', 2]]);
  assert.deepEqual([...store.get('a_set')], [1, 2]);

  store.commit(TEST_DELETE, 1);

  assert.deepEqual([...store.get('a_map')], [['key2', 2]]);
  assert.deepEqual([...store.get('a_set')], [2]);
});

test('multiple subscribers', () => {
  const store = tx(new Map());
  let test1, test2;

  const subscriptions = [
    store.subscribe(m => test1 = m.get('test')),
    store.subscribe(m => test2 = m.get('test'))
  ]

  assert.equal(test1, undefined);
  assert.equal(test2, undefined);

  // Transactions
  function SET_FOO(value) { return ({ set }) => set('test', 'foo', value) }

  store.commit(SET_FOO, 42);
  assert.deepEqual(test1, {foo: 42});
  assert.equal(test1, test2);

  for (let cleanup of subscriptions) cleanup();
})

test('selected stores', () => {
  const store = tx({ foo: 'fooVal', bar: 'barVal' });
  const active = select(store, store => [store.active]);

  let $store, $active;
  const subscriptions = [
    store.subscribe(s => $store = s),
    active.subscribe(s => $active = s)
  ];

  assert.equal($active, undefined);

  // Transactions
  function SET_ACTIVE(which) { return ({ set }) => set('active', which) }
  function TO_UPPERCASE() { return ({ update }) => update(value => value.toUpperCase()) }

  store.commit(SET_ACTIVE, 'foo');
  assert.equal($active, 'fooVal');

  store.commit(SET_ACTIVE, 'bar');
  assert.equal($active, 'barVal');

  active.commit(TO_UPPERCASE);
  assert.equal($active, 'BARVAL');
  assert.deepEqual($store, {active: 'bar', foo: 'fooVal', bar: 'BARVAL'});

  store.commit(TO_UPPERCASE, null, 'foo');
  assert.deepEqual($store, {active: 'bar', foo: 'FOOVAL', bar: 'BARVAL'});

  for (let cleanup of subscriptions) cleanup();
});

test('enforced immutability of the state', () => {
  const store = tx({ foo: new Map([['a', 1]]) });
  const foo = select(store, () => ['foo']);

  assert(foo.get() instanceof Map);

  assert.throws(() => foo.get().set('a', 2), new TypeError('Object is frozen'));
});

test('objects which are not Object, Map, or Set are not frozen', () => {
  class C {
    set(value) { this.value = value;  return this; }
  };
  const store = tx({ foo: new C() });
  const foo = select(store, () => ['foo']);

  function MUTATE_C() {
    return ({ update }) => update(c => c.set(42));
  }

  foo.commit(MUTATE_C);
  assert.equal(store.get('foo', 'value'), 42);
});

test('derived', () => {
  const store = tx({ activeIdx: 1, docs: ['foo', 'bar', 'baz'] });
  const active = derived(store, ({ activeIdx, docs }) => docs[activeIdx], (a, b) => a && b && a.toUpperCase() === b.toUpperCase());

  function SET_VALUE(value) {
    return ({ set }) => set(value);
  }

  const updates = [];
  assert.equal(active.get(), 'bar');

  active.subscribe(value => updates.push(value));

  assert.equal(active.get(), 'bar');

  store.commit(SET_VALUE, 'BAR', 'docs', 1);

  // Even if the actual value has changed, the derived store is case-insensitive
  assert.equal(active.get(), 'bar');

  store.commit(SET_VALUE, 2, 'activeIdx');
  assert.equal(active.get(), 'baz');

  assert.deepEqual(updates, ['bar', 'baz']);
});

test('writable.set returns false if nothing changed', () => {
  const w = writable(1);
  assert(!w.set(1));
  assert(w.set(2));
  assert(!w.update(s => s));
  assert(w.update(s => s + 1));
});

test('set and update produce no change if values remain the same', () => {
  const store = tx({ a: 5, b: 6 });

  function SET_AND_UPDATE({ a, update_b }) {
    return ({ set, update }) => {
      set('a', a);
      update('b', update_b);
    }
  }

  assert.equal(store.commit(SET_AND_UPDATE, { a: 5, update_b: b => b }).length, 0);
  assert.equal(store.commit(SET_AND_UPDATE, { a: 6, update_b: b => b }).length, 1);
  assert.equal(store.commit(SET_AND_UPDATE, { a: 6, update_b: b => b + 1 }).length, 1);
  assert.equal(store.commit(SET_AND_UPDATE, { a: 7, update_b: b => b + 1 }).length, 2);
});

test('removing missing keys changes nothing', () => {
  const store = tx({ obj: { a: 1 }, list: [1, 2], map: new Map([['k', 1]]), set: new Set([1]) });
  const state = store.get();

  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);

  function REMOVE(keyPath) { return ({ remove }) => remove(...keyPath) }

  for (const keyPath of [
    ['missing'],
    ['obj', 'b'],
    ['obj', 'toString'],
    ['list', 5],
    ['map', 'missing'],
    ['set', 2],
    ['missing', 'deeper', 'path'],
    ['obj', 'a', 'not an object'],
  ]) {
    assert.deepEqual(store.commit(REMOVE, keyPath), [], keyPath.join('.'));
  }

  assert.equal(store.get(), state);
  assert.equal(notifications, 1);   // just the initial call on subscribe

  // Existing keys are still removed
  assert.deepEqual(store.commit(REMOVE, ['obj', 'a']), [{ path: ['obj', 'a'], oldValue: 1 }]);
  assert.deepEqual(store.commit(REMOVE, ['map', 'k']), [{ path: ['map', 'k'], oldValue: 1 }]);
  assert.deepEqual(store.commit(REMOVE, ['set', 1]), [{ path: ['set', 1], oldValue: true }]);
  assert.equal(store.get('set').size, 0);
  assert.equal(notifications, 4);

  unsubscribe();
});

test('derived: custom equals is never called with the initial undefined value', () => {
  const store = tx({ doc: { id: 1, title: 'foo' } });
  const byId = (a, b) => a.id === b.id;

  assert.deepEqual(derived(store, s => s.doc, byId).get(), { id: 1, title: 'foo' });

  const doc = derived(store, s => s.doc, byId);
  const updates = [];
  doc.subscribe(value => updates.push(value.title));

  function SET_DOC(value) { return ({ set }) => set('doc', value) }
  store.commit(SET_DOC, { id: 1, title: 'bar' });   // same id: no update
  store.commit(SET_DOC, { id: 2, title: 'baz' });

  assert.deepEqual(updates, ['foo', 'baz']);
});

test('Sets are treated as Maps of key -> boolean', () => {
  const tags = new Set(['a']);

  assert.equal(getIn(tags, 'a'), true);
  assert.equal(getIn(tags, 'b'), false);
  assert.equal(getIn({ tags }, 'tags', 'a'), true);

  assert.deepEqual([...setIn(tags, 'b', true)], ['a', 'b']);
  assert.deepEqual([...setIn(tags, 'a', false)], []);
  assert.equal(setIn(tags, 'a', true), tags);
  assert.equal(setIn(tags, 'b', false), tags);
  assert(Object.isFrozen(setIn(tags, 'b', true)));
  assert(Object.isFrozen(setIn(tags, 'a', false)));

  const store = tx({ tags });
  function SET(tag, value) { return ({ set }) => set('tags', tag, value) }
  function TOGGLE(tag) { return ({ update }) => update('tags', tag, has => !has) }
  const commit = (transaction, ...args) => store.commit(() => transaction(...args));

  assert.deepEqual(commit(SET, 'a', true), []);
  assert.deepEqual(commit(SET, 'b', false), []);
  assert.deepEqual(commit(SET, 'b', true), [{ path: ['tags', 'b'], oldValue: false, newValue: true }]);
  assert.deepEqual([...store.get('tags')], ['a', 'b']);

  assert.deepEqual(commit(TOGGLE, 'a'), [{ path: ['tags', 'a'], oldValue: true, newValue: false }]);
  assert.deepEqual([...store.get('tags')], ['b']);
  commit(TOGGLE, 'a');
  assert.deepEqual([...store.get('tags')], ['b', 'a']);
});

test('undo/redo with Sets', () => {
  const store = enableUndoRedo(tx({ tags: new Set(['a', 'b']) }));

  function ADD(tag) { return ({ set }) => set('tags', tag, true) }
  function REMOVE(tag) { return ({ remove }) => remove('tags', tag) }

  const add = undoable((store, tag) => store.commit(ADD, tag));
  const removeTag = undoable((store, tag) => store.commit(REMOVE, tag));

  add(store, 'c');
  removeTag(store, 'a');
  assert.deepEqual([...store.get('tags')], ['b', 'c']);

  undo(store);
  assert.deepEqual([...store.get('tags')], ['b', 'c', 'a']);   // order is not restored
  undo(store);
  assert.deepEqual([...store.get('tags')], ['b', 'a']);
  redo(store);
  redo(store);
  assert.deepEqual([...store.get('tags')], ['b', 'c']);
});

test('undo/redo of Set toggles', () => {
  const store = enableUndoRedo(tx({ tags: new Set(['a']) }));

  function TOGGLE(tag) { return ({ update }) => update('tags', tag, has => !has) }
  const toggle = undoable((store, tag) => store.commit(TOGGLE, tag));

  toggle(store, 'a');
  toggle(store, 'b');
  assert.deepEqual([...store.get('tags')], ['b']);

  undo(store);
  assert.deepEqual([...store.get('tags')], []);
  undo(store);
  assert.deepEqual([...store.get('tags')], ['a']);
  redo(store);
  assert.deepEqual([...store.get('tags')], []);
  redo(store);
  assert.deepEqual([...store.get('tags')], ['b']);
});
