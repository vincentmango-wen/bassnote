"""Offline tests: fabricated GitHub REST pages only; no subprocess or provider calls."""

import copy
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location("guard", Path(__file__).parents[1] / "scripts/phase0-openai-guard.py")
guard = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(guard)

OWNER = "vincentmango-wen"
REPO = f"{OWNER}/bassnote"
HISTORIC_SHA = "790e6cf653fa4ba13f5973c2aedd3922230212da"
CURRENT_SHA = "a" * 40
PAIRS = {50238000317: 10, 50240132097: 11}
ENV = {
    "GITHUB_REPOSITORY": REPO, "GITHUB_REPOSITORY_OWNER": OWNER,
    "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/main",
    "GITHUB_ACTOR": OWNER, "GITHUB_TRIGGERING_ACTOR": OWNER,
    "GITHUB_RUN_ATTEMPT": "1", "GITHUB_RUN_ID": "123", "GITHUB_RUN_NUMBER": "13",
    "GITHUB_SHA": CURRENT_SHA, "MODE": "openai", "CONFIRMATION": "RUN_NIGHT_ROAD_01",
}
CHECKOUT = "Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262"
OPENAI = "Run the bounded OpenAI text-edit examples"
PREFLIGHT = "Verify explicit confirmation and reject duplicate dispatches"


def run_record(run_id, number, event="workflow_dispatch", title="Phase 0 openai", current=False):
    return {
        "id": run_id, "run_number": number, "run_attempt": 1, "workflow_id": 457704771,
        "event": event, "display_title": title, "name": title,
        "path": ".github/workflows/phase-0-smoke.yml",
        "head_branch": "main", "head_sha": CURRENT_SHA if current else HISTORIC_SHA,
        "status": "in_progress" if current else "completed",
        "conclusion": None if current else "failure",
        "repository": {"full_name": REPO}, "head_repository": {"full_name": REPO},
        "actor": {"login": OWNER}, "triggering_actor": {"login": OWNER},
        "previous_attempt_url": None,
    }


def jobs_record(run_id):
    steps = [
        (1, "Set up job", "success"), (2, PREFLIGHT, "failure"),
        (3, CHECKOUT, "skipped"),
        (4, "Run actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "skipped"),
        (5, "Submit the one approved AudioClear fixture", "skipped"),
        (6, OPENAI, "skipped"), (7, "Publish a sanitized report in the run summary", "skipped"),
        (8, "Keep the review artifacts briefly in this private repository", "skipped"),
        (9, "Complete job", "success"),
    ]
    live = {
        "id": 1, "name": "live", "status": "completed", "conclusion": "failure",
        "run_id": run_id, "run_attempt": 1, "head_branch": "main", "head_sha": HISTORIC_SHA,
        "steps": [{"number": n, "name": s, "status": "completed", "conclusion": c} for n, s, c in steps],
    }
    skipped = dict(live, id=2, name="offline", conclusion="skipped", steps=[])
    return [{"total_count": 2, "jobs": [live, skipped]}]


class GuardTests(unittest.TestCase):
    def setUp(self):
        self.env = dict(ENV)
        self.history = [
            run_record(123, 13, current=True),
            run_record(456, 12, "pull_request", "Phase 0 offline-ci"),
            run_record(50240132097, 11),
            run_record(50238000317, 10),
        ]
        self.runs = {id_: run_record(id_, num) for id_, num in PAIRS.items()}
        self.jobs = {id_: jobs_record(id_) for id_ in PAIRS}
        self.calls = []

    def api(self, route):
        self.calls.append(route)
        if "/workflows/457704771/runs?" in route:
            return [{"total_count": len(self.history), "workflow_runs": self.history}]
        for run_id in PAIRS:
            if f"/runs/{run_id}/attempts/1/jobs?" in route:
                return self.jobs[run_id]
            if route.endswith(f"/runs/{run_id}"):
                return self.runs[run_id]
        self.fail("Unexpected GitHub route")

    def approve(self):
        guard.verify(self.env, self.api)

    def deny(self):
        with self.assertRaises(guard.GuardError):
            self.approve()

    def test_exact_two_skipped_prior_runs_allow_first_new_owner_dispatch(self):
        self.approve()
        self.assertEqual(len(self.calls), 6)  # Recheck the complete history after the receipts.

    def test_confirmation_mode_identity_branch_and_first_attempt_exact(self):
        for key, value in {
            "CONFIRMATION": "RUN_NIGHT_ROAD_01 ", "MODE": "audioclear",
            "GITHUB_ACTOR": "other", "GITHUB_TRIGGERING_ACTOR": "other",
            "GITHUB_REF": "refs/heads/pull", "GITHUB_RUN_ATTEMPT": "2",
            "GITHUB_EVENT_NAME": "pull_request", "GITHUB_REPOSITORY": "other/bassnote",
        }.items():
            with self.subTest(key=key):
                self.env = dict(ENV, **{key: value})
                self.deny()
        self.assertEqual(self.calls, [])

    def test_consumed_attempt_blocks_even_if_canceled_or_queued(self):
        for state, conclusion in [("completed", "cancelled"), ("queued", None)]:
            with self.subTest(state=state):
                self.history[1] = dict(run_record(456, 12), status=state, conclusion=conclusion)
                self.deny()

    def test_queued_higher_number_openai_dispatch_blocks_despite_execution_order(self):
        self.history.insert(0, dict(run_record(999, 14), status="queued", conclusion=None))
        self.deny()

    def test_valid_complete_multiple_pages_allow_the_gate(self):
        def api(route):
            if "/workflows/457704771/runs?" in route:
                return [{"total_count": 4, "workflow_runs": self.history[:2]},
                        {"total_count": 4, "workflow_runs": self.history[2:]}]
            return self.api(route)
        guard.verify(self.env, api)

    def test_history_gaps_reordering_duplicates_unknown_titles_and_missing_records_block(self):
        original = copy.deepcopy(self.history)
        for history in [original[:1] + original[2:], original[1:], original[:-1],
                        list(reversed(original)), original[:2] + original[1:],
                        [original[0], dict(original[1], event="workflow_dispatch", display_title=None)] + original[2:]]:
            with self.subTest(history=history):
                self.history = copy.deepcopy(history)
                self.deny()

    def test_explicit_paginated_history_requires_stable_totals(self):
        def api(route):
            if "/workflows/457704771/runs?" in route:
                return [{"total_count": 5, "workflow_runs": self.history[:2]},
                        {"total_count": 4, "workflow_runs": self.history[2:]}]
            return self.api(route)
        with self.assertRaises(guard.GuardError):
            guard.verify(self.env, api)

    def test_uncertain_history_or_missing_fields_fail_before_provider(self):
        for key, value in [("workflow_id", 99), ("run_number", 9), ("run_attempt", 2),
                           ("head_sha", CURRENT_SHA), ("status", "queued"), ("conclusion", None),
                           ("actor", None), ("triggering_actor", {"login": "other"}),
                           ("head_repository", None), ("previous_attempt_url", "retry")]:
            with self.subTest(key=key):
                self.runs[50238000317] = dict(run_record(50238000317, 10), **{key: value})
                self.deny()

    def test_live_job_must_be_unique_and_required_steps_completed_with_exact_conclusions(self):
        for change in [
            lambda page: page["jobs"].pop(0),
            lambda page: page["jobs"].append(copy.deepcopy(page["jobs"][0])),
            lambda page: page["jobs"][0].update(name="renamed"),
            lambda page: page["jobs"][0]["steps"].pop(5),
            lambda page: page["jobs"][0]["steps"][5].update(conclusion="failure"),
            lambda page: page["jobs"][0]["steps"][5].update(status="queued"),
            lambda page: page["jobs"][0]["steps"][2].update(conclusion=None),
            lambda page: page["jobs"][0]["steps"][2].update(name="different checkout"),
            lambda page: page["jobs"][0]["steps"][1].update(conclusion="success"),
        ]:
            self.jobs[50240132097] = jobs_record(50240132097)
            change(self.jobs[50240132097][0])
            self.deny()

    def test_new_attempt_between_first_and_final_history_checks_closes_gate(self):
        def api(route):
            result = self.api(route)
            if self.calls.count(route) == 2 and "/workflows/457704771/runs?" in route:
                result = copy.deepcopy(result)
                result[0]["workflow_runs"][2]["run_attempt"] = 2
            return result
        with self.assertRaises(guard.GuardError):
            guard.verify(self.env, api)


if __name__ == "__main__":
    unittest.main()
