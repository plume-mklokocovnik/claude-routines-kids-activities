/* What the app remembers about how it was left, so a reload reopens the same
   screen. Everything lives under one key in this browser's local storage, so it
   is scoped to the app and never leaves the device. It holds view choices only,
   never event data or decisions.

   UiState.get(name, fallback) and UiState.set(name, value) read and write one
   named entry. Both are safe when storage is blocked: get returns the fallback
   and set does nothing. */
(function (root) {
  'use strict';

  const KEY = 'kids-ui-state';

  function storage() {
    try { return root.localStorage; } catch (error) { return null; }
  }

  function read() {
    const store = storage();
    if (!store) return {};
    try {
      const value = JSON.parse(store.getItem(KEY) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (error) {
      return {};
    }
  }

  function get(name, fallback) {
    const all = read();
    return Object.prototype.hasOwnProperty.call(all, name) ? all[name] : fallback;
  }

  function set(name, value) {
    const store = storage();
    if (!store) return;
    const all = read();
    all[name] = value;
    try { store.setItem(KEY, JSON.stringify(all)); } catch (error) { /* storage full or blocked */ }
  }

  root.UiState = { get, set };
})(typeof window !== 'undefined' ? window : globalThis);
