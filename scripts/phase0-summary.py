"""Render a GitHub job summary without copying response text or arbitrary fields."""
import json
import math
import sys
from pathlib import Path

FIELDS = {
    "audioclear": {
        "Audio length (seconds)": ("provider_duration_s",),
        "Elapsed (seconds)": ("elapsed_s",),
        "Billed cost (USD)": ("actual_cost_usd",),
        "Expected pitched attacks": ("expected_pitched_attacks",),
        "Observed pitched attacks": ("observed_pitched_attacks",),
        "Matched pitched attacks": ("matched_pitched_attacks",),
        "Missing pitched attacks": ("missing_pitched_attacks",),
        "Extra pitched attacks": ("extra_pitched_attacks",),
        "Diagnostic matching window (ms)": ("matching_window_ms",),
        "Median onset error (ms)": ("median_abs_onset_error_ms",),
        "Maximum onset error (ms)": ("max_abs_onset_error_ms",),
        "Acceptance matching window (ms)": ("strict_matching_window_ms",),
        "Matched pitched attacks at acceptance window": ("strict_matched_pitched_attacks",),
        "Pitched-onset recall at acceptance window (%)": ("strict_pitched_onset_recall_percent",),
        "Slide starts": ("observed_markers", "slide_start"),
        "Palm-mute marks": ("observed_markers", "palm"),
        "Unpitched x marks": ("observed_markers", "unpitched_x"),
    },
    "openai": {
        "Requests": ("calls",),
        "Cases passed": ("passed",),
        "Input tokens": ("usage", "inputTokens"),
        "Output tokens": ("usage", "outputTokens"),
        "Estimated cost (USD)": ("estimatedUsd",),
    },
}


def render(mode, report):
    lines = [f"## BassNote Phase 0: {mode}", ""]
    measured = (
        isinstance(report, dict)
        and (report.get("status") == "measured" if mode == "audioclear" else report.get("mode") == "live")
    )
    if not measured:
        return "\n".join(lines + ["No completed measurement. Check the run status before any further action.", ""])
    lines += ["| Metric | Value |", "| --- | ---: |"]
    for label, path in FIELDS[mode].items():
        value = report
        for key in path:
            value = value.get(key) if isinstance(value, dict) else None
        # Never interpolate an arbitrary provider string, IDs, or nested object.
        numeric = type(value) is int and 0 <= value < 10**12 or (
            type(value) is float and math.isfinite(value) and 0 <= value < 10**12
        )
        lines.append(f"| {label} | {value if numeric else 'Not measured'} |")
    if mode == "audioclear":
        lines += ["", "Technique counts are score markers, not detection accuracy. The 80 ms recall is not measured without an explicit score tempo. Manual repair effort is not measured."]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    mode, filename = sys.argv[1:]
    if mode not in FIELDS:
        sys.exit("Invalid report mode")
    try:
        with Path(filename).open("rb") as stream:
            raw = stream.read(16385)
        data = json.loads(raw) if len(raw) <= 16384 else None
    except (OSError, UnicodeError, ValueError):
        data = None
    print(render(mode, data), end="")
