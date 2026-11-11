import { shallowRef, computed, getCurrentScope, onScopeDispose } from 'vue';

// Composition API (Vue 3, Vue 2.7): a read-only ref tracking the store value.
// Unsubscribes automatically when the calling component (or effect scope) is disposed.
export function useStore(store) {
  const state = shallowRef();
  const unsubscribe = store.subscribe(value => state.value = value);

  if (getCurrentScope()) onScopeDispose(unsubscribe);
  return computed(() => state.value);
}

// Options API: a global mixin adding a `[name]()` method returning the store value to every component.
export default {
  install(app, { store, name }) {
    const cleanupProp = name + 'Unsubscribe';
    const stateProp = name + 'State';

    function cleanup() {
      if (this[cleanupProp]) this[cleanupProp]();
    }

    app.mixin({
      data: function () { return {
        [stateProp]: null,
        [cleanupProp]: null
      }},

      methods: {
        [name]: function() {
          if (!this[cleanupProp]) {
            this[cleanupProp] = store.subscribe(s => this[stateProp] = s);
          }
          return this[stateProp];
        }
      },

      beforeUnmount: cleanup,   // Vue 3
      beforeDestroy: cleanup    // Vue 2
    });
  }
}
