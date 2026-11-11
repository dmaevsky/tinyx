const frozen = () => { throw new TypeError('Object is frozen'); }

export const deepFreeze = o => {
  if (typeof o !== 'object' || !o || Object.isFrozen(o)) return o;
  if (![Object, Array, Map, Set].some(C => C.prototype === Object.getPrototypeOf(o))) return o;

  if (o instanceof Map || o instanceof Set) {
    for (let method of ['add', 'set', 'clear', 'delete']) Object.defineProperty(o, method, { value: frozen });
    [...Object.freeze(o)].forEach(deepFreeze);
  }
  else Object.keys(Object.freeze(o)).forEach(key => deepFreeze(o[key]));
  return o;
}

export const getIn = (o, ...keyPath) => {
  if (!keyPath.length) return o;
  if (o === null || o === undefined) return undefined;
  let [key, ...path] = keyPath;
  // A Set is treated as a Map of key -> boolean
  if (o instanceof Set) return getIn(o.has(key), ...path);
  return getIn(o instanceof Map ? o.get(key) : o[key], ...path);
}

export const setIn = (o, ...keyPath) => {
  let value = keyPath.pop();
  if (!keyPath.length) return deepFreeze(value);
  let [key, ...path] = keyPath;

  // A Set is treated as a Map of key -> boolean: a truthy value adds the key, a falsy one deletes it
  if (o instanceof Set) return value ? (o.has(key) ? o : deepFreeze(new Set(o).add(key))) : deleteIn(o, key);
  if (o instanceof Map) return deepFreeze(new Map(o).set(key, setIn(o.get(key), ...path, value)));
  return deepFreeze(Object.assign(o instanceof Array ? [] : {}, o, { [key]: setIn(o && o[key], ...path, value) }));
}

export const updateIn = (o, ...keyPath) => {
  let updater = keyPath.pop();
  let oldValue = getIn(o, ...keyPath), newValue = updater(oldValue);
  return oldValue === newValue ? o : setIn(o, ...keyPath, newValue);
}

export const deleteIn = (o, key, ...path) => {
  if (!o || typeof o !== 'object') return o;
  if (path.length) return updateIn(o, key, child => deleteIn(child, ...path));

  if (o instanceof Map || o instanceof Set) {
    if (!o.has(key)) return o;
    (o = o instanceof Map ? new Map(o) : new Set(o)).delete(key);
  }
  else {
    if (!Object.hasOwn(o, key)) return o;
    delete (o = (o instanceof Array ? [...o] : {...o}))[key];
  }
  return deepFreeze(o);
}

const prepend = (push, prefixPath) => push && (({ path, ...rest }) => push({ path: [...prefixPath, ...path], ...rest }));

export const produce = (mutation, record) => state => {
  const ops = {
    get: (...path) => getIn(state, ...path),
    set: (...path) => {
      const newValue = path.pop();
      const oldValue = getIn(state, ...path);
      if (newValue === oldValue) return state;

      if (record) record({ path, oldValue, newValue });
      return state = setIn(state, ...path, newValue);
    },
    update: (...path) => {
      const updater = path.pop();
      const oldValue = getIn(state, ...path);
      const newValue = updater(oldValue);
      if (newValue === oldValue) return state;

      if (record) record({ path, oldValue, newValue });
      return state = setIn(state, ...path, newValue);
    },
    remove: (...path) => {
      const newState = deleteIn(state, ...path);
      if (newState === state) return state;

      if (record) record({ path, oldValue: getIn(state, ...path) });
      return state = newState;
    },
    apply: (...path) => {
      let innerMutation = path.pop();
      return state = updateIn(state, ...path, produce(innerMutation, prepend(record, path)));
    }
  };
  if (mutation) mutation(ops);
  return state;
}

export const writable = (value, equals = (a, b) => a === b) => {
  const subscribers = new Set();

  const subscribe = subscriber => {
    subscribers.add(subscriber);
    subscriber(value);
    return () => subscribers.delete(subscriber);
  };

  const set = newValue => {
    if (equals(newValue, value)) return false;
    value = newValue;
    for (let subscriber of subscribers) subscriber(value);
    return true;
  };

  return {
    subscribe,
    set,
    get: () => value,
    update: updater => set(updater(value))
  };
}

export const tx = initialState => {
  const { subscribe, get, update } = writable(deepFreeze(initialState));

  return {
    subscribe,
    get: (...keyPath) => getIn(get(), ...keyPath),
    commit: (transaction, payload, ...keyPath) => {
      let changes = [];
      update(state => updateIn(state, ...keyPath, produce(transaction(payload), prepend(r => changes.push(r), keyPath))));
      return changes;
    }
  };
}

export const derived = ({ subscribe, get }, selector, equals = (a, b) => a === b) => {
  // The value is undefined until first computed: never pass it to the custom equals
  const derivedStore = writable(undefined, (a, b) => b === undefined ? a === b : equals(a, b));
  const compute = state => derivedStore.set(selector(state));

  let subscriberCount = 0;
  let stop;

  return {
    subscribe: subscriber => {
      if (0 === subscriberCount++) {
        stop = subscribe(compute);
      }

      const unsubscribe = derivedStore.subscribe(subscriber);

      return () => {
        unsubscribe();
        if (--subscriberCount === 0) stop();
      }
    },
    get: (...keyPath) => {
      if (subscriberCount === 0) compute(get());
      return getIn(derivedStore.get(), ...keyPath);
    }
  };
}

export const select = ({ subscribe, get, commit }, selector) => {
  const derivedStore = derived({ subscribe, get }, state => get(...selector(state)));

  return {
    ...derivedStore,
    commit: (transaction, payload, ...keyPath) => {
      const root = selector(get());
      return commit(transaction, payload, ...root, ...keyPath)
        .map(({ path, ...rest }) => ({ path: path.slice(root.length), ...rest }));
    }
  };
}
