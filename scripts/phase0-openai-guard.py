"""Authorize only the one reviewed Phase 0 OpenAI recovery dispatch."""

import json
import os
import re
import subprocess
import sys

OWNER = "vincentmango-wen"
REPO = f"{OWNER}/bassnote"
WORKFLOW = 457704771
WORKFLOW_PATH = ".github/workflows/phase-0-smoke.yml"
HISTORIC_SHA = "790e6cf653fa4ba13f5973c2aedd3922230212da"
APPROVED = {50238000317: 10, 50240132097: 11}
OPENAI = "Phase 0 openai"
MODES = {OPENAI, "Phase 0 audioclear", "Phase 0 dry-run"}
RUN_PREFIX = f"/repos/{REPO}/actions/runs"
HISTORY_ROUTE = f"/repos/{REPO}/actions/workflows/{WORKFLOW}/runs?per_page=100"
STEPS = (
    ("Set up job", "success"),
    ("Verify explicit confirmation and reject duplicate dispatches", "failure"),
    ("Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262", "skipped"),
    ("Run actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "skipped"),
    ("Submit the one approved AudioClear fixture", "skipped"),
    ("Run the bounded OpenAI text-edit examples", "skipped"),
    ("Publish a sanitized report in the run summary", "skipped"),
    ("Keep the review artifacts briefly in this private repository", "skipped"),
    ("Complete job", "success"),
)


class GuardError(Exception):
    """A closed gate; no provider step may run."""


def require(condition, reason):
    if not condition:
        raise GuardError(reason)


def positive(value):
    return type(value) is int and value > 0


def get(obj, *keys):
    for key in keys:
        if not isinstance(obj, dict):
            return None
        obj = obj.get(key)
    return obj


def collect(pages, key):
    require(isinstance(pages, list) and bool(pages), "GitHub history response missing or malformed.")
    count = get(pages[0], "total_count")
    require(type(count) is int and count >= 0, "GitHub result count missing or malformed.")
    rows = []
    for page in pages:
        items = get(page, key)
        require(type(get(page, "total_count")) is int and page["total_count"] == count
                and isinstance(items, list) and len(items) <= 100
                and all(isinstance(row, dict) for row in items),
                "GitHub pagination response missing or unstable.")
        rows.extend(items)
    require(len(rows) == count, "GitHub pagination incomplete.")
    return rows


def identity(record, run_id, number):
    require(type(get(record, "id")) is int and record["id"] == run_id
            and type(get(record, "run_number")) is int and record["run_number"] == number
            and type(get(record, "workflow_id")) is int and record["workflow_id"] == WORKFLOW
            and record.get("path") == WORKFLOW_PATH
            and get(record, "repository", "full_name") == REPO,
            "Workflow run identity could not be verified.")


def owner_openai(record, run_id, number, sha, status, conclusion):
    identity(record, run_id, number)
    require(record.get("event") == "workflow_dispatch" and record.get("head_branch") == "main"
            and record.get("head_sha") == sha and record.get("display_title") == OPENAI
            and get(record, "head_repository", "full_name") == REPO
            and get(record, "actor", "login") == OWNER
            and get(record, "triggering_actor", "login") == OWNER
            and type(record.get("run_attempt")) is int and record["run_attempt"] == 1
            and "previous_attempt_url" in record and record["previous_attempt_url"] is None
            and record.get("status") == status and "conclusion" in record
            and record["conclusion"] == conclusion,
            "Owner dispatch, first attempt, or run status could not be verified.")


def history(api, run_id, number, sha):
    records = collect(api(HISTORY_ROUTE), "workflow_runs")
    ids = set()
    numbers = set()
    previous = None
    matches = {}
    for row in records:
        id_, num = row.get("id"), row.get("run_number")
        require(positive(id_) and positive(num) and id_ not in ids and num not in numbers
                and (previous is None or previous > num),
                "GitHub run history has a duplicate, malformed value, or unexpected order.")
        identity(row, id_, num)
        ids.add(id_)
        numbers.add(num)
        previous = num
        event, title = row.get("event"), row.get("display_title")
        require((event == "pull_request" and title == "Phase 0 offline-ci")
                or (event == "workflow_dispatch" and isinstance(title, str) and title in MODES),
                "A workflow run could not be classified safely.")
        if event == "workflow_dispatch" and title == OPENAI:
            matches[id_] = row

    require(set(matches) == {*APPROVED, run_id}, "A different or missing OpenAI dispatch blocks this exception.")
    require(sum(min(APPROVED.values()) <= n <= number for n in numbers) == number - min(APPROVED.values()) + 1,
            "A missing workflow run number blocks this exception.")
    owner_openai(matches[run_id], run_id, number, sha, "in_progress", None)
    for prior_id, prior_number in APPROVED.items():
        owner_openai(matches[prior_id], prior_id, prior_number, HISTORIC_SHA, "completed", "failure")


def require_skipped_jobs(api, prior_id):
    jobs = collect(api(f"{RUN_PREFIX}/{prior_id}/attempts/1/jobs?per_page=100"), "jobs")
    require(len(jobs) == 2 and {job.get("name") for job in jobs} == {"live", "offline"}
            and all(positive(job.get("id")) for job in jobs)
            and jobs[0]["id"] != jobs[1]["id"],
            "The historical live and offline jobs were not uniquely verified.")
    for job in jobs:
        require(type(job.get("run_id")) is int and job["run_id"] == prior_id
                and type(job.get("run_attempt")) is int and job["run_attempt"] == 1
                and job.get("head_branch") == "main" and job.get("head_sha") == HISTORIC_SHA
                and job.get("status") == "completed",
                "Historical job identity or completion was not verified.")
        if job["name"] == "offline":
            require(job.get("conclusion") == "skipped" and job.get("steps") == [],
                    "Historical offline job was not verified as skipped.")
            continue
        steps = job.get("steps")
        require(job.get("conclusion") == "failure" and isinstance(steps, list) and len(steps) == len(STEPS),
                "Historical live failure or step list was not verified.")
        for index, (step, (name, conclusion)) in enumerate(zip(steps, STEPS), 1):
            require(type(get(step, "number")) is int and step["number"] == index
                    and step.get("name") == name and step.get("status") == "completed"
                    and step.get("conclusion") == conclusion,
                    "Historical preflight, checkout, or provider conclusion was not exact.")


def verify(env, api):
    expected = {
        "GITHUB_REPOSITORY": REPO, "GITHUB_REPOSITORY_OWNER": OWNER,
        "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/main",
        "GITHUB_ACTOR": OWNER, "GITHUB_TRIGGERING_ACTOR": OWNER,
        "GITHUB_RUN_ATTEMPT": "1", "MODE": "openai",
    }
    require(all(env.get(k) == v for k, v in expected.items()),
            "Only the owner's new first-attempt OpenAI dispatch from main is eligible.")
    require(env.get("CONFIRMATION") == "RUN_NIGHT_ROAD_01",
            "Confirmation must match the workflow instructions exactly, with no extra whitespace.")
    run_id, number = (env.get(f"GITHUB_RUN_{part}", "") for part in ("ID", "NUMBER"))
    sha = env.get("GITHUB_SHA", "")
    require(all(re.fullmatch(r"[1-9][0-9]{0,19}", v) for v in (run_id, number))
            and re.fullmatch(r"[a-f0-9]{40}", sha),
            "Current workflow execution context is malformed.")
    run_id, number = int(run_id), int(number)
    require(number > max(APPROVED.values()) and run_id not in APPROVED and sha != HISTORIC_SHA,
            "This is not a new post-review workflow execution.")

    history(api, run_id, number, sha)
    for prior_id, prior_number in APPROVED.items():
        owner_openai(api(f"{RUN_PREFIX}/{prior_id}"), prior_id, prior_number, HISTORIC_SHA, "completed", "failure")
        require_skipped_jobs(api, prior_id)
    history(api, run_id, number, sha)


def read_github(route):
    paginate = ("--paginate", "--slurp") if "?" in route else ()
    try:
        response = subprocess.run(
            ["gh", "api", "--method", "GET", "--header", "Accept: application/vnd.github+json",
             "--header", "X-GitHub-Api-Version: 2022-11-28", *paginate, route],
            capture_output=True, check=True, timeout=25,
        )
        return json.loads(response.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        raise GuardError("Read-only GitHub Actions evidence was unavailable.") from None


if __name__ == "__main__":
    try:
        verify(os.environ, read_github)
    except GuardError as error:
        print(f"OpenAI preflight blocked: {error}", file=sys.stderr)
        sys.exit(1)
    print("Verified skipped historical OpenAI attempts for the one-time recovery gate.")
