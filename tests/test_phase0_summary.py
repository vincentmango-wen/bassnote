"""The job summary may only emit numeric metrics with fixed labels."""
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location("phase0_summary", Path(__file__).resolve().parents[1] / "scripts/phase0-summary.py")
SUMMARY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SUMMARY)


class Phase0SummaryTests(unittest.TestCase):
    def test_audioclear_never_copies_provider_text_or_ids(self):
        result = SUMMARY.render("audioclear", {
            "status": "measured", "actual_cost_usd": 0.032, "job_id": "DO_NOT_EMIT",
            "observed_markers": {"slide_start": "DO_NOT_EMIT", "palm": 2},
            "median_abs_onset_error_ms": None,
        })
        self.assertIn("| Billed cost (USD) | 0.032 |", result)
        self.assertIn("| Palm-mute marks | 2 |", result)
        self.assertIn("| Slide starts | Not measured |", result)
        self.assertNotIn("DO_NOT_EMIT", result)

    def test_openai_only_aggregates_and_does_not_use_raw_results(self):
        result = SUMMARY.render("openai", {
            "mode": "live", "passed": 5, "calls": 5,
            "usage": {"inputTokens": 1420, "outputTokens": True}, "results": [{"case": "DO_NOT_EMIT"}],
        })
        self.assertIn("| Cases passed | 5 |", result)
        self.assertIn("| Input tokens | 1420 |", result)
        self.assertIn("| Output tokens | Not measured |", result)
        self.assertNotIn("DO_NOT_EMIT", result)

    def test_stopped_offline_or_absent_has_no_measurement(self):
        for report in (None, {"status": "stopped", "reason": "DO_NOT_EMIT"}, {"mode": "dry-run", "calls": 0}):
            result = SUMMARY.render("openai", report)
            self.assertIn("No completed measurement", result)
            self.assertNotIn("DO_NOT_EMIT", result)
