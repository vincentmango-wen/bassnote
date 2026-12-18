#!/usr/bin/env python3
"""One fixed AudioClear experiment. Default mode is offline and secret-free."""
import argparse
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from fractions import Fraction
import hashlib
import io
import json
import os
from pathlib import Path
import re
import statistics
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import wave
import xml.etree.ElementTree as ET

ORIGIN = "https://api.audioclear.app"
ENDPOINT = "audio-to-sheet-music"
IDEMPOTENCY = "bassnote:phase0:night-road-01:approved-mix:v1"
WAV_SHA256 = "4c96c84c15da1648a512c6a0b77c004f949a8c8051e31d2a6bc61c9dd88da641"
REFERENCE_SHA256 = "5a6b50d16af82658cebe469b2a8624e5e3fa883169b40e2fc2df24aa35d1291e"
WAV_BYTES = 4233644
DURATION = 48
BUDGET = Decimal("0.04")
ESTIMATE = Decimal("0.032")
MAX_XML = 2_000_000
MAX_RESPONSE = 128_000
ONSET_WINDOW = 0.150


class Stop(Exception):
    """Only program-defined, redacted codes are allowed in CLI output."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def validated_https(url):
    if not isinstance(url, str) or len(url) > 8192 or any(c.isspace() or ord(c) < 32 for c in url):
        raise Stop("unexpected_url")
    try:
        p = urlsplit(url)
        if (
            p.scheme != "https" or p.port not in (None, 443)
            or not p.hostname or p.username is not None or p.password is not None or p.fragment
            or "\\" in url
        ):
            raise Stop("unexpected_url")
    except ValueError:
        raise Stop("unexpected_url") from None
    return p


def validate_url(url, route):
    p = validated_https(url)
    host = p.hostname
    # Signed object-storage transfers never receive the vendor API key.
    storage = bool(re.fullmatch(
        r"(?:[a-z0-9.-]+\.)?(?:s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com|r2\.cloudflarestorage\.com)", host
    ))
    vendor = host == "api.audioclear.app"
    if route == "api" and vendor:
        return
    if route == "upload" and (storage or (vendor and p.path.startswith("/v1/"))):
        return
    if route == "download" and (storage or (vendor and p.path.startswith("/v1/api-files/"))):
        return
    raise Stop("unexpected_host_or_path")


def request(method, url, *, key=None, payload=None, binary=None, route="api", idempotency=None):
    headers = {"Accept": "application/json" if route == "api" else "*/*"}
    if key is not None:
        if route != "api":
            raise Stop("secret_cannot_follow_transfer")
        headers["Authorization"] = "Bearer " + key
    if payload is not None:
        binary = json.dumps(payload, separators=(",", ":")).encode()
        headers.update({"Content-Type": "application/json"})
    if route == "upload":
        headers.update({"Content-Type": "audio/wav", "Content-Length": str(len(binary))})
    if idempotency is not None:
        headers["Idempotency-Key"] = idempotency
    limit = MAX_XML if route == "download" else MAX_RESPONSE
    opener = build_opener(NoRedirect())
    for hop in range(2):
        validate_url(url, route)
        try:
            with opener.open(Request(url, method=method, data=binary, headers=headers), timeout=12) as resp:
                if not 200 <= resp.status < 300:
                    raise Stop("unexpected_http_status")
                data = resp.read(limit + 1)
            if len(data) > limit:
                raise Stop("response_too_large")
            if route != "api":
                return data
            obj = json.loads(data)
            if not isinstance(obj, dict):
                raise Stop("invalid_provider_json")
            return obj
        except HTTPError as exc:
            code = exc.code
            location = exc.headers.get("Location")
            exc.close()
            # Only an unauthenticated GET can follow one validated redirect.
            if route == "download" and method == "GET" and hop == 0 and code in (301, 302, 303, 307, 308) and location:
                url = urljoin(url, location)
                continue
            raise Stop(f"http_{code}") from None
        except (URLError, OSError, ValueError):
            raise Stop("transfer_or_decode_failed") from None
    raise Stop("too_many_redirects")


def load_wav(path):
    with path.open("rb") as f:
        data = f.read(WAV_BYTES + 1)
    if len(data) != WAV_BYTES or hashlib.sha256(data).hexdigest() != WAV_SHA256:
        raise Stop("wav_sha256_mismatch")
    with wave.open(io.BytesIO(data), "rb") as src:
        if (src.getnchannels(), src.getsampwidth(), src.getframerate(), src.getnframes(), src.getcomptype()) != (
            1, 2, 44100, DURATION * 44100, "NONE"
        ):
            raise Stop("wav_format_mismatch")
    return data


def load_reference(path):
    with path.open("rb") as f:
        raw = f.read(32001)
    if len(raw) > 32000 or hashlib.sha256(raw).hexdigest() != REFERENCE_SHA256:
        raise Stop("reference_sha256_mismatch")
    doc = json.loads(raw)
    if not isinstance(doc, dict) or doc.get("seconds") != DURATION or doc.get("bpm") != 80:
        raise Stop("invalid_reference")
    notes = doc.get("notes")
    if not isinstance(notes, list) or len(notes) != 69:
        raise Stop("invalid_reference")
    for x in notes:
        if (
            not isinstance(x, dict) or not isinstance(x.get("technique"), str)
            or type(x.get("start_s")) not in (int, float) or not 0 <= x["start_s"] < DURATION
            or (x.get("midi") is not None and (type(x["midi"]) is not int or not 0 <= x["midi"] < 128))
        ):
            raise Stop("invalid_reference")
    return notes


def parse_xml(xml):
    # Decode first to prevent UTF-16/NUL encoding from hiding declarations.
    if len(xml) > MAX_XML or b"\0" in xml:
        raise Stop("unsafe_xml")
    xml = xml.decode("utf-8-sig")
    # Strip a single external MusicXML DOCTYPE (never fetch it); reject internal subsets/entities.
    xml = re.sub(r'<!DOCTYPE\s+score-partwise\s+(?:PUBLIC\s+["\'][^"\'<>\[\]]*["\']\s+)?(?:SYSTEM\s+)?["\'][^"\'<>\[\]]*["\']\s*>',
                 "", xml, count=1, flags=re.I)
    if re.search(r"<!\s*(DOCTYPE|ENTITY)", xml, re.I):
        raise Stop("unsafe_xml")
    node = ET.fromstring(xml)
    elements = list(node.iter())
    if len(elements) > 20_000:
        raise Stop("unsafe_xml")
    for el in elements:
        el.tag = el.tag.rsplit("}", 1)[-1]
    if node.tag != "score-partwise":
        raise Stop("unsupported_musicxml")
    return node



def notation_events(part):
    """Project a narrow MusicXML subset onto the data shared by a bass staff and its TAB."""
    def pattern(node):
        ignored = {
            "attributes": {"clef", "staff-details"},
            "note": {"stem"},
            "technical": {"string", "fret"},
        }.get(node.tag, ())
        children = tuple(pattern(x) for x in node if x.tag not in ignored)
        children = tuple(x for x in children if x is not None)
        if node.tag in ("notations", "technical") and not children and not (node.text or "").strip():
            return None
        return node.tag, tuple(sorted(node.attrib.items())), (node.text or "").strip(), children

    measures = part.findall("measure")
    supported = {"attributes", "note", "backup", "forward", "direction", "harmony"}
    if not measures or any(child.tag not in supported for measure in measures for child in measure):
        return None
    return tuple(
        (tuple(sorted(measure.attrib.items())),
         tuple(pattern(child) for child in measure if child.tag not in ("direction", "harmony")))
        for measure in measures
    )


def equivalent_standard_part(parts):
    """Fail closed unless the two tracks are one confirmed, explicitly timed performance."""
    if len(parts) != 2 or len({p.get("id") for p in parts if p.get("id")}) != 2:
        return None
    by_clef = {}
    for part in parts:
        signs = {x.text for x in part.findall("measure/attributes/clef/sign")}
        if signs not in ({"F"}, {"TAB"}) or any(x.text != "1" for x in part.findall("measure/attributes/staves")):
            return None
        by_clef[next(iter(signs))] = part
    if by_clef.keys() != {"F", "TAB"}:
        return None
    standard, tab = by_clef["F"], by_clef["TAB"]
    if (tab.find("measure/direction") is not None or tab.find(".//sound") is not None
            or not any(n.find("pitch") is not None and n.find("notations/technical/string") is not None
                       and n.find("notations/technical/fret") is not None for n in tab.findall("measure/note"))):
        return None
    standard_events = notation_events(standard)
    if standard_events is None or standard_events != notation_events(tab):
        return None
    _, _, basis = score_part_events(standard)
    return standard if basis == "explicit_score_tempo" else None

def bass_part(node, single_bass_output):
    part_ids = []
    for score_part in node.findall("part-list/score-part"):
        names = " ".join(
            [score_part.findtext("part-name", ""), *[
                el.text or "" for el in score_part.findall("score-instrument/instrument-name")
            ]]
        ).lower()
        midi_programs = {el.text for el in score_part.findall("midi-instrument/midi-program")}
        if re.search(r"\b(?:electric bass|bass guitar|fingered bass|bass)\b", names) and not re.search(
            r"\b(?:bass drum|bassoon|bass clarinet|double bass|synth bass)\b", names
        ) or midi_programs.intersection(str(n) for n in range(33, 41)):
            part_ids.append(score_part.get("id"))
    parts = node.findall("part")
    candidates = [part for part in parts if part.get("id") in part_ids]
    if not candidates and single_bass_output and len(parts) == 1:
        return parts[0]
    if single_bass_output and len(parts) == len(candidates) == 2:
        standard = equivalent_standard_part(candidates)
        if standard is not None:
            return standard
    if len(candidates) != 1:
        raise Stop("bass_part_not_unique")
    return candidates[0]


def score_events(node, single_bass_output):
    return score_part_events(bass_part(node, single_bass_output))


def score_part_events(part):
    cursor = measure_end = Fraction(0)
    prior_onset = None
    div = 1
    chromatic = octave_shift = 0
    tempos = {}
    notes = []
    markers = dict(slide_start=0, slide_stop=0, glissando_start=0, palm=0, unpitched_x=0, x_notehead=0, ghost_like=0)
    chroma = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    for measure in part.findall("measure"):
        cursor = measure_end
        measure_start = cursor
        prior_onset = None
        for el in measure:
            if el.tag == "attributes":
                div = int(el.findtext("divisions", str(div)))
                tr = el.find("transpose")
                if tr is not None:
                    chromatic = int(tr.findtext("chromatic", "0"))
                    octave_shift = int(tr.findtext("octave-change", "0"))
                if not 1 <= div <= 16384 or abs(chromatic) > 24 or abs(octave_shift) > 4:
                    raise Stop("unsupported_musicxml_timing")
            elif el.tag in ("backup", "forward"):
                length = Fraction(int(el.findtext("duration", "0")), div)
                cursor += length if el.tag == "forward" else -length
                if cursor < measure_start:
                    raise Stop("unsupported_musicxml_timing")
                measure_end = max(measure_end, cursor)
            elif el.tag == "direction":
                offset = Fraction(int(el.findtext("offset", "0")), div)
                sound = el.find("sound")
                tempo = sound.get("tempo") if sound is not None else None
                metro = el.find("direction-type/metronome")
                if tempo is None and metro is not None and metro.findtext("beat-unit") == "quarter" and metro.find("beat-unit-dot") is None:
                    tempo = metro.findtext("per-minute")
                if tempo is not None:
                    value = float(tempo)
                    if not 20 <= value <= 400 or cursor + offset < 0:
                        raise Stop("unsupported_musicxml_timing")
                    tempos[cursor + offset] = value
            elif el.tag == "note" and el.find("grace") is None:
                length = Fraction(int(el.findtext("duration", "0")), div)
                chord = el.find("chord") is not None
                onset = prior_onset if chord else cursor
                if onset is None or length <= 0 or onset > 1024:
                    raise Stop("unsupported_musicxml_timing")
                prior_onset = onset
                if not chord:
                    cursor += length
                measure_end = max(measure_end, cursor, onset + length)
                tech = el.findall("./notations/slide")
                markers["slide_start"] += sum(t.get("type") == "start" for t in tech)
                markers["slide_stop"] += sum(t.get("type") == "stop" for t in tech)
                markers["glissando_start"] += sum(t.get("type") == "start" for t in el.findall("./notations/glissando"))
                markers["palm"] += int(el.findtext("play/mute") == "palm" or el.find(".//palm-mute") is not None)
                shape = el.find("notehead")
                if shape is not None:
                    markers["x_notehead"] += int(shape.text == "x")
                    markers["unpitched_x"] += int(shape.text == "x" and el.find("unpitched") is not None)
                    markers["ghost_like"] += int(shape.get("parentheses") == "yes")
                pitch = el.find("pitch")
                if pitch is not None and not any(t.get("type") == "stop" for t in el.findall("tie") + el.findall("notations/tied")):
                    midi = (int(pitch.findtext("octave")) + 1 + octave_shift) * 12 + chroma[
                        pitch.findtext("step")
                    ] + int(pitch.findtext("alter", "0")) + chromatic
                    if not 0 <= midi < 128:
                        raise Stop("unsupported_musicxml_pitch")
                    notes.append((midi, onset))
    if not notes or len(notes) > 1000:
        raise Stop("no_supported_pitched_bass_notes")
    ticks = sorted(tempos.items())

    def seconds(beat):
        previous, bpm, total = Fraction(0), 80, 0.0
        for position, new_bpm in ticks:
            if position > beat:
                break
            total += float(position - previous) * 60 / bpm
            previous, bpm = position, new_bpm
        return total + float(beat - previous) * 60 / bpm

    basis = ("explicit_score_tempo" if 0 in tempos else "partial_score_tempo_reference_80bpm_before_first_change"
             if tempos else "no_explicit_tempo_reference_80bpm_assumption")
    return [(pitch, seconds(onset)) for pitch, onset in notes], markers, basis


def compare(xml, reference, single_bass_output=False):
    seen, markers, basis = score_events(parse_xml(xml), single_bass_output)
    wanted = [(n["midi"], n["start_s"]) for n in reference if n["midi"] is not None and n["technique"] != "tie-stop"]
    expected_by_pitch, observed_by_pitch = defaultdict(list), defaultdict(list)
    for pitch, onset in wanted:
        expected_by_pitch[pitch].append(onset)
    for pitch, onset in seen:
        observed_by_pitch[pitch].append(onset)
    def match(window):
        errors = []
        for pitch, onsets in expected_by_pitch.items():
            xs = sorted(onsets)
            ys = sorted(observed_by_pitch[pitch])
            i = j = 0
            while i < len(xs) and j < len(ys):
                delta = ys[j] - xs[i]
                if delta < -window:
                    j += 1
                elif delta > window:
                    i += 1
                else:
                    errors.append(abs(delta) * 1000)
                    i += 1
                    j += 1
        return errors

    errors = match(ONSET_WINDOW)
    strict = match(0.08) if basis == "explicit_score_tempo" else None
    return {
        "strict_matching_window_ms": 80,
        "strict_matched_pitched_attacks": len(strict) if strict is not None else None,
        "strict_pitched_onset_recall_percent": round(len(strict) * 100 / len(wanted), 2) if strict is not None and wanted else None,
        "expected_pitched_attacks": len(wanted), "observed_pitched_attacks": len(seen),
        "matched_pitched_attacks": len(errors), "missing_pitched_attacks": len(wanted) - len(errors),
        "extra_pitched_attacks": len(seen) - len(errors),
        "matching_window_ms": 150, "timing_basis": basis,
        "median_abs_onset_error_ms": round(statistics.median(errors), 2) if errors and basis == "explicit_score_tempo" else None,
        "max_abs_onset_error_ms": round(max(errors), 2) if errors and basis == "explicit_score_tempo" else None,
        "observed_markers": markers, "techniques": "manual_review_not_inferred",
        "manual_repair_minutes": None,
    }


def job_id(value, prefix):
    if not isinstance(value, str) or not re.fullmatch(prefix + r"_[A-Za-z0-9-]{3,120}", value):
        raise Stop("invalid_job_or_upload_id")
    return value


def fixed_number(value):
    try:
        number = Decimal(str(value))
        if not number.is_finite() or number < 0:
            raise Stop("provider_billing_outside_guard")
        return number
    except (InvalidOperation, ValueError):
        raise Stop("provider_billing_outside_guard") from None


def poll_and_measure(job, ref, key, start, output_path):
    jid = job_id(job.get("id"), "job")
    for poll in range(25):
        if job.get("id") != jid or job.get("endpoint") != ENDPOINT:
            raise Stop("wrong_job")
        status = job.get("status")
        bill = job.get("billing")
        if not isinstance(bill, dict) or bill.get("currency") != "USD":
            raise Stop("provider_billing_outside_guard")
        if status == "failed":
            raise Stop("provider_job_failed")
        if status == "completed":
            cost = fixed_number(bill.get("cost_usd"))
            if (
                bill.get("settled") is not True or cost > BUDGET
                or fixed_number(bill.get("actual_duration_sec")) != DURATION
                or fixed_number(bill.get("billed_duration_sec")) > DURATION
            ):
                raise Stop("provider_billing_outside_guard")
            out = job.get("output")
            if not isinstance(out, dict) or out.get("instruments") != ["electric_bass"] or out.get("expired") is True:
                raise Stop("unexpected_or_expired_score")
            xml = request("GET", out.get("musicxml"), route="download")
            metrics = compare(xml, ref, single_bass_output=True)
            if output_path is not None:
                # Save score XML only (no response headers, keys, or signed result URLs).
                # Refuse to overwrite previously reviewed output.
                clean = parse_xml(xml)
                with output_path.open("xb") as f:
                    f.write(ET.tostring(clean, encoding="utf-8", xml_declaration=True))
            return {"status": "measured", "actual_cost_usd": float(cost),
                    "provider_duration_s": DURATION, "elapsed_s": round(time.monotonic() - start, 2), **metrics}
        if status not in ("queued", "processing"):
            raise Stop("unexpected_job_state")
        if bill.get("reserved_usd") is not None and fixed_number(bill["reserved_usd"]) > BUDGET:
            raise Stop("provider_billing_outside_guard")
        if poll == 24 or time.monotonic() - start >= 125:
            break
        time.sleep(5)
        job = request("GET", f"{ORIGIN}/v1/jobs/{jid}", key=key)
    raise Stop("poll_deadline_review_console_no_resubmit")


def live(wav, reference, key, resume_job, output_path=None):
    start = time.monotonic()
    if resume_job is not None:
        jid = job_id(resume_job, "job")
        job = request("GET", f"{ORIGIN}/v1/jobs/{jid}", key=key)
    else:
        # Account list shape and endpoint filter are specified in the vendor OpenAPI.
        # Never guess whether a prior request succeeded or retry a timed-out POST.
        prior = request("GET", f"{ORIGIN}/v1/jobs?limit=1&endpoint={ENDPOINT}", key=key)
        if prior.get("data") != []:
            raise Stop("existing_jobs_review_console_no_resubmit")
        upload = request("POST", f"{ORIGIN}/v1/uploads", key=key, payload={
            "filename": "bassnote-night-road-01.mix.wav", "size_bytes": len(wav), "content_type": "audio/wav",
        })
        uid = job_id(upload.get("upload_id"), "upl")
        request("PUT", upload.get("upload_url"), route="upload", binary=wav)
        try:
            job = request("POST", f"{ORIGIN}/v1/{ENDPOINT}", key=key, idempotency=IDEMPOTENCY, payload={
                "upload_id": uid, "start_time": 0, "end_time": DURATION,
                "instruments": ["electric_bass"], "instrument_previews": False,
            })
            job_id(job.get("id"), "job")
        except Stop:
            raise Stop("submission_unconfirmed_review_console_no_resubmit") from None
    return poll_and_measure(job, reference, key, start, output_path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--confirm", choices=["RUN_NIGHT_ROAD_01"])
    parser.add_argument("--resume-job", help="GET only; use only an owner-confirmed job for this fixture.")
    parser.add_argument("--output", type=Path, help="Optional output path for the validated MusicXML (new file only).")
    args = parser.parse_args()
    try:
        if args.live != bool(args.confirm) or (args.resume_job is not None and not args.live):
            raise Stop("live_requires_explicit_confirmation")
        if args.output is not None and (not args.live or args.output.exists() or not args.output.parent.is_dir()):
            raise Stop("invalid_output_path")
        wav = load_wav(args.wav)
        ref = load_reference(args.reference)
        if args.live:
            key = os.getenv("AUDIOCLEAR_API_KEY", "")
            if not key or not re.fullmatch(r"ac_live_[A-Za-z0-9_-]+", key):
                raise Stop("restricted_api_key_required")
            result = live(wav, ref, key, args.resume_job, args.output)
        else:
            result = {"status": "offline", "external_requests": 0, "wav_seconds": DURATION,
                      "reference_events": len(ref), "live_cost_estimate_usd": float(ESTIMATE),
                      "live_budget_usd": float(BUDGET)}
        print(json.dumps(result, allow_nan=False, sort_keys=True))
        return 0
    except Stop as exc:
        print(json.dumps({"status": "stopped", "reason": str(exc)}))
    except (KeyError, OSError, TypeError, ValueError, OverflowError, ET.ParseError, wave.Error):
        print(json.dumps({"status": "stopped", "reason": "invalid_fixture_io_or_provider_score"}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
