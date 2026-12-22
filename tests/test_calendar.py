"""The calendar view's grid and filter logic, run through Node against calendar.js.

Skipped when Node is not installed. Only the pure helpers are exercised here,
because the view itself needs a browser.
"""

import unittest

import node_runner
from node_runner import NODE


def evaluate(expression):
    """Evaluate a JavaScript expression against calendar.js and return its JSON."""
    return node_runner.run(f"{node_runner.require('calendar.js')} return {expression};")


def card(event_id, day_iso, time="18:00", title="T"):
    return {"event_id": event_id, "day_iso": day_iso, "time": time, "title": title}


DATA = """{
  deck: [{event_id: 'd1', day_iso: '2026-05-04', time: '?', title: 'Deck'}],
  groups: {
    interested: [{event_id: 'i1', day_iso: '2026-05-04', time: '09:00', title: 'Int'},
                 {event_id: 'i2', day_iso: '', time: '10:00', title: 'No day'}],
    maybe: [{event_id: 'm1', day_iso: '2026-05-05', time: '12:00', title: 'May'},
            {event_id: 'm2', time: '12:00', title: 'Missing day'}],
    rejected: [{event_id: 'r1', day_iso: '2026-05-04', time: '08:00', title: 'Rej'}]
  }
}"""


@unittest.skipUnless(NODE, "Node is not installed")
class BuildMonthTests(unittest.TestCase):
    def test_monday_first_with_leading_and_trailing_days(self):
        # May 2026 starts on a Friday and ends on a Sunday.
        weeks = evaluate("Calendar.buildMonth(2026, 5)")
        self.assertEqual(weeks[0][0]["iso"], "2026-04-27")
        self.assertFalse(weeks[0][0]["inMonth"])
        self.assertEqual(weeks[0][4]["iso"], "2026-05-01")
        self.assertTrue(weeks[0][4]["inMonth"])
        self.assertEqual(weeks[-1][6]["iso"], "2026-05-31")
        self.assertTrue(all(len(week) == 7 for week in weeks))
        self.assertEqual(len(weeks), 5)

    def test_month_starting_on_sunday(self):
        # March 2026 starts on a Sunday, so six leading days and a sixth week.
        weeks = evaluate("Calendar.buildMonth(2026, 3)")
        self.assertEqual(weeks[0][6]["iso"], "2026-03-01")
        self.assertEqual(weeks[0][0]["iso"], "2026-02-23")
        self.assertEqual([cell["inMonth"] for cell in weeks[0]], [False] * 6 + [True])
        self.assertEqual(len(weeks), 6)
        self.assertEqual(weeks[-1][0]["iso"], "2026-03-30")
        self.assertEqual(weeks[-1][1]["iso"], "2026-03-31")
        self.assertFalse(weeks[-1][2]["inMonth"])

    def test_february_in_a_leap_year(self):
        weeks = evaluate("Calendar.buildMonth(2028, 2)")
        days = [cell for week in weeks for cell in week if cell["inMonth"]]
        self.assertEqual(len(days), 29)
        self.assertEqual(days[-1]["iso"], "2028-02-29")
        # Feb 1 2028 is a Tuesday.
        self.assertEqual(weeks[0][1]["iso"], "2028-02-01")

    def test_february_in_a_common_year_fits_four_weeks(self):
        weeks = evaluate("Calendar.buildMonth(2027, 2)")
        self.assertEqual(len(weeks), 4)
        self.assertEqual(weeks[0][0]["iso"], "2027-02-01")
        self.assertTrue(all(cell["inMonth"] for week in weeks for cell in week))

    def test_year_boundaries(self):
        weeks = evaluate("Calendar.buildMonth(2026, 12)")
        self.assertEqual(weeks[-1][-1]["iso"], "2027-01-03")
        self.assertEqual(evaluate("Calendar.shiftMonth('2026-12', 1)"), "2027-01")
        self.assertEqual(evaluate("Calendar.shiftMonth('2026-01', -1)"), "2025-12")


@unittest.skipUnless(NODE, "Node is not installed")
class FilterTests(unittest.TestCase):
    def test_cards_without_a_day_are_skipped(self):
        items = evaluate(f"Calendar.collect({DATA})")
        self.assertEqual(sorted(i["card"]["event_id"] for i in items), ["d1", "i1", "m1", "r1"])

    def test_deck_is_undecided(self):
        items = evaluate(f"Calendar.collect({DATA})")
        self.assertEqual({i["card"]["event_id"]: i["category"] for i in items},
                         {"d1": "undecided", "i1": "interested", "m1": "maybe", "r1": "rejected"})

    def test_default_filters_hide_rejected(self):
        by_day = evaluate(f"Calendar.visibleByDay({DATA}, Calendar.DEFAULT_FILTERS)")
        self.assertEqual(sorted(by_day), ["2026-05-04", "2026-05-05"])
        self.assertEqual([i["card"]["event_id"] for i in by_day["2026-05-04"]], ["i1", "d1"])

    def test_any_combination(self):
        only = evaluate(f"Calendar.visibleByDay({DATA}, "
                        "{undecided: false, interested: false, maybe: false, rejected: true})")
        self.assertEqual([i["card"]["event_id"] for i in only["2026-05-04"]], ["r1"])
        self.assertEqual(list(only), ["2026-05-04"])
        none = evaluate(f"Calendar.visibleByDay({DATA}, "
                        "{undecided: false, interested: false, maybe: false, rejected: false})")
        self.assertEqual(none, {})
        everything = evaluate(f"Calendar.visibleByDay({DATA}, "
                              "{undecided: true, interested: true, maybe: true, rejected: true})")
        self.assertEqual([i["card"]["event_id"] for i in everything["2026-05-04"]],
                         ["r1", "i1", "d1"])

    def test_empty_data_is_safe(self):
        self.assertEqual(evaluate("Calendar.collect({})"), [])
        self.assertEqual(evaluate("Calendar.collect(null)"), [])


@unittest.skipUnless(NODE, "Node is not installed")
class StateTests(unittest.TestCase):
    def test_defaults(self):
        state = evaluate("Calendar.loadState(null, '2026-05-04')")
        self.assertEqual(state["month"], "2026-05")
        self.assertEqual(state["day"], "")
        self.assertEqual(state["filters"], {"undecided": True, "interested": True,
                                            "maybe": True, "rejected": False})

    def test_saved_state_is_validated(self):
        state = evaluate("Calendar.loadState({month: '2026-13', day: '2026-02-30', "
                         "filters: {rejected: 'yes', maybe: false, other: true}}, '2026-05-04')")
        self.assertEqual(state["month"], "2026-05")
        self.assertEqual(state["day"], "")
        self.assertEqual(state["filters"]["rejected"], False)
        self.assertEqual(state["filters"]["maybe"], False)
        self.assertNotIn("other", state["filters"])

    def test_good_saved_state_is_kept(self):
        state = evaluate("Calendar.loadState({month: '2026-07', day: '2026-07-14', "
                         "filters: {rejected: true}}, '2026-05-04')")
        self.assertEqual((state["month"], state["day"]), ("2026-07", "2026-07-14"))
        self.assertTrue(state["filters"]["rejected"])


if __name__ == "__main__":
    unittest.main()
