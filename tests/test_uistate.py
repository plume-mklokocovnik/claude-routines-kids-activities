"""The remembered view state, run through Node against the real uistate.js.

Skipped when Node is not installed.
"""

import unittest

import node_runner
from node_runner import NODE

FAKE = """
function makeStorage(initial) {
  const data = Object.assign({}, initial || {});
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}
function load(window) {
  delete require.cache[require.resolve(%s)];
  globalThis.window = window;
  return require(%s);
}
"""


def evaluate(body):
    import json
    path = json.dumps(str(node_runner.STATIC / "uistate.js"))
    return node_runner.run((FAKE % (path, path)) + body)


@unittest.skipUnless(NODE, "node is not installed")
class UiStateTests(unittest.TestCase):
    def test_set_then_get_round_trips_under_one_key(self):
        result = evaluate("""
          const storage = makeStorage();
          load({ localStorage: storage });
          window.UiState.set('view', 'review');
          window.UiState.set('seg', 'maybe');
          return [window.UiState.get('view'), window.UiState.get('seg'), Object.keys(storage.data)];
        """)
        self.assertEqual(result, ["review", "maybe", ["kids-ui-state"]])

    def test_missing_name_returns_the_fallback(self):
        result = evaluate("""
          load({ localStorage: makeStorage() });
          return [window.UiState.get('view', 'swipe'), window.UiState.get('x')];
        """)
        self.assertEqual(result, ["swipe", None])

    def test_corrupted_json_returns_the_fallback_and_recovers(self):
        result = evaluate("""
          const storage = makeStorage({ 'kids-ui-state': '{not json' });
          load({ localStorage: storage });
          const before = window.UiState.get('view', 'swipe');
          window.UiState.set('view', 'info');
          return [before, window.UiState.get('view', 'swipe')];
        """)
        self.assertEqual(result, ["swipe", "info"])

    def test_non_object_json_is_ignored(self):
        result = evaluate("""
          load({ localStorage: makeStorage({ 'kids-ui-state': '[1,2]' }) });
          return window.UiState.get('view', 'swipe');
        """)
        self.assertEqual(result, "swipe")

    def test_blocked_storage_is_safe(self):
        result = evaluate("""
          const blocked = {};
          Object.defineProperty(blocked, 'localStorage', { get() { throw new Error('denied'); } });
          load(blocked);
          window.UiState.set('view', 'info');
          return window.UiState.get('view', 'swipe');
        """)
        self.assertEqual(result, "swipe")

    def test_failing_write_does_not_throw(self):
        result = evaluate("""
          const storage = makeStorage();
          storage.setItem = () => { throw new Error('quota'); };
          load({ localStorage: storage });
          window.UiState.set('view', 'info');
          return window.UiState.get('view', 'swipe');
        """)
        self.assertEqual(result, "swipe")


if __name__ == "__main__":
    unittest.main()
