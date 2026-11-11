import test from 'node:test';
import assert from 'node:assert/strict';

import { tx } from '../tx.js';
import { enableUndoRedo, undoable, undo, redo } from '../middleware/undo_redo/index.js';

test('undo/redo', () => {
  const store =
    enableUndoRedo(
      tx({ todos: [] })
    );

  // Transaction
  function ADD_TODO(task) {
    return ({ update }) => update('todos', todos => [...todos, { task }])
  }

  // Action
  const addTodo = undoable((store, todo) => store.commit(ADD_TODO, todo));

  addTodo(store, 'Start using tinyX');

  assert.deepEqual(store.get(), {
    todos: [{ task: 'Start using tinyX' }],
    history: [[{ path: ['todos'], newValue: [{ task: 'Start using tinyX' }], oldValue: [] }]],
    future: [],
  });

  undo(store);

  assert.deepEqual(store.get(), {
    todos: [],
    history: [],
    future: [[{ path: ['todos'], newValue: [{ task: 'Start using tinyX' }], oldValue: [] }]],
  });

  redo(store);

  assert.deepEqual(store.get(), {
    todos: [{ task: 'Start using tinyX' }],
    history: [[{ path: ['todos'], newValue: [{ task: 'Start using tinyX' }], oldValue: [] }]],
    future: [],
  });

});

test('undoable returns the action result and closes the undo step if the action throws', () => {
  const store = enableUndoRedo(tx({ count: 0 }));

  function INC() {
    return ({ update }) => update('count', c => c + 1);
  }

  const incAndFail = undoable(store => {
    store.commit(INC);
    throw new Error('boom');
  });
  const inc = undoable(store => (store.commit(INC), 'done'));

  assert.throws(() => incAndFail(store), /boom/);
  assert.equal(store.get('count'), 1);
  assert.equal(store.get('history').length, 1);

  // Recording has stopped: the next action is a separate undo step
  assert.equal(inc(store), 'done');
  assert.equal(store.get('count'), 2);
  assert.equal(store.get('history').length, 2);

  undo(store);
  assert.equal(store.get('count'), 1);
  undo(store);
  assert.equal(store.get('count'), 0);
});
