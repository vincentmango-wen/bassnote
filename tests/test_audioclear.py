import importlib.util
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "audioclear_smoke", Path(__file__).resolve().parents[1] / "scripts/audioclear-smoke.py"
)
audio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audio)

XML = b"""<score-partwise><part-list><score-part id="P1"><part-name>Electric Bass</part-name>
</score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>4</divisions></attributes>
<direction><sound tempo="80"/></direction>
<note><pitch><step>E</step><octave>1</octave></pitch><duration>2</duration><tie type="start"/></note>
<note><pitch><step>E</step><octave>1</octave></pitch><duration>2</duration><tie type="stop"/></note>
<note><rest/><duration>2</duration></note>
<note><pitch><step>G</step><octave>1</octave></pitch><duration>2</duration><notations><slide type="start"/></notations></note>
<note><unpitched/><duration>1</duration><notehead>x</notehead></note>
</measure></part></score-partwise>"""
REF = [
    {"midi": 28, "start_s": 0.0, "technique": "tie-start"},
    {"midi": 28, "start_s": 0.375, "technique": "tie-stop"},
    {"midi": 31, "start_s": 1.125, "technique": "slide-start"},
    {"midi": None, "start_s": 1.5, "technique": "dead"},
]
JOB = "job_0123456789"
UPLOAD = "upl_0123456789"
STORAGE = "https://test-bucket.s3.us-east-1.amazonaws.com/signed?token=fake"
RESULT = "https://api.audioclear.app/v1/api-files/fake-signed-token"


def dual_notation_xml(tab_first=False):
    root = ET.fromstring(XML)
    definitions = root.find("part-list")
    standard = root.find("part")
    standard.find("measure/attributes").append(ET.fromstring("<clef><sign>F</sign></clef>"))
    tab = ET.fromstring(ET.tostring(standard))
    tab.set("id", "P2")
    tab.find("measure/attributes/clef/sign").text = "TAB"
    tab.find("measure").remove(tab.find("measure/direction"))
    # The TAB coordinate is engraving metadata, not an additional attack.
    tab.find("measure/note").append(ET.fromstring(
        "<notations><technical><string>4</string><fret>0</fret></technical></notations>"
    ))
    definitions.append(ET.fromstring('<score-part id="P2"><part-name>Electric Bass</part-name></score-part>'))
    root.insert(1 if tab_first else 2, tab)
    return root


class ScoreTest(unittest.TestCase):
    def test_pitch_timing_and_technique_are_separate(self):
        metrics = audio.compare(XML, REF)
        self.assertEqual(metrics["matched_pitched_attacks"], 2)
        self.assertEqual(metrics["missing_pitched_attacks"], 0)
        self.assertEqual(metrics["median_abs_onset_error_ms"], 0)
        self.assertEqual(metrics["observed_markers"]["slide_start"], 1)
        self.assertEqual(metrics["observed_markers"]["unpitched_x"], 1)

    def test_namespace_and_musicxml_external_dtd_are_safe(self):
        xml = b'<!DOCTYPE score-partwise SYSTEM "http://example.invalid/musicxml.dtd">' + XML.replace(
            b"<score-partwise>", b'<score-partwise xmlns="urn:musicxml">'
        )
        self.assertEqual(audio.compare(xml, REF)["matched_pitched_attacks"], 2)
        with self.assertRaisesRegex(audio.Stop, "unsafe_xml"):
            audio.compare(b'<!DOCTYPE x [<!ENTITY z "abc">]><x>&z;</x>', REF)

    def test_no_tempo_is_not_measured_sync(self):
        metrics = audio.compare(XML.replace(b'<sound tempo="80"/>', b""), REF)
        self.assertIsNone(metrics["median_abs_onset_error_ms"])
        self.assertEqual(metrics["timing_basis"], "no_explicit_tempo_reference_80bpm_assumption")
        self.assertIsNone(metrics["strict_matched_pitched_attacks"])
        self.assertIsNone(metrics["strict_pitched_onset_recall_percent"])

    def test_strict_80ms_does_not_count_a_100ms_miss(self):
        reference = [dict(n) for n in REF]
        reference[2]["start_s"] += 0.1
        metrics = audio.compare(XML, reference)
        self.assertEqual(metrics["matched_pitched_attacks"], 2)
        self.assertEqual(metrics["strict_matching_window_ms"], 80)
        self.assertEqual(metrics["strict_matched_pitched_attacks"], 1)
        self.assertEqual(metrics["strict_pitched_onset_recall_percent"], 50)

    def test_equivalent_tab_and_standard_notation_are_scored_once_in_either_order(self):
        baseline = audio.compare(XML, REF)
        for order in (False, True):
            with self.subTest(tab_first=order):
                xml = ET.tostring(dual_notation_xml(tab_first=order))
                self.assertEqual(audio.compare(xml, REF, single_bass_output=True), baseline)

    def test_duplicate_notation_requires_provider_confirmed_single_bass(self):
        with self.assertRaisesRegex(audio.Stop, "bass_part_not_unique"):
            audio.compare(ET.tostring(dual_notation_xml()), REF)

    def test_unproven_duplicate_notation_still_fails_closed(self):
        cases = (
            ("P2", "measure/note/pitch/step", "F"),
            ("P2", "measure/note/duration", "1"),
            ("P2", "measure/attributes/clef/sign", "F"),
            ("P1", "measure/direction/sound", None),
            ("P2", "measure/note/voice", "2"),
        )
        for part_id, path, value in cases:
            with self.subTest(path=path):
                root = dual_notation_xml()
                part = root.find(f"part[@id='{part_id}']")
                if value is None:
                    part.find("measure/direction").remove(part.find(path))
                else:
                    child = part.find(path)
                    if child is None:
                        child = ET.SubElement(part.find("measure/note"), "voice")
                    child.text = value
                with self.assertRaisesRegex(audio.Stop, "bass_part_not_unique"):
                    audio.compare(ET.tostring(root), REF, single_bass_output=True)

    def test_independent_tab_tempo_is_not_silently_ignored(self):
        root = dual_notation_xml()
        root.find("part[@id='P2']/measure").insert(1, ET.fromstring('<direction><sound tempo="90"/></direction>'))
        with self.assertRaisesRegex(audio.Stop, "bass_part_not_unique"):
            audio.compare(ET.tostring(root), REF, single_bass_output=True)

    def test_tab_only_technique_is_not_silently_discarded(self):
        root = dual_notation_xml()
        tab_note = root.find("part[@id='P2']/measure/note")
        ET.SubElement(tab_note.find("notations"), "slide", {"type": "start"})
        with self.assertRaisesRegex(audio.Stop, "bass_part_not_unique"):
            audio.compare(ET.tostring(root), REF, single_bass_output=True)

    def test_third_part_is_never_ignored(self):
        root = dual_notation_xml()
        p3 = ET.fromstring(ET.tostring(root.find("part[@id='P1']")))
        p3.set("id", "P3")
        root.append(p3)
        root.find("part-list").append(ET.fromstring('<score-part id="P3"><part-name>Piano</part-name></score-part>'))
        with self.assertRaisesRegex(audio.Stop, "bass_part_not_unique"):
            audio.compare(ET.tostring(root), REF, single_bass_output=True)

    def test_invalid_or_mismatched_fixture_is_never_uploaded(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / "not-approved.wav"
            p.write_bytes(b"x" * 100)
            with self.assertRaisesRegex(audio.Stop, "wav_sha256_mismatch"):
                audio.load_wav(p)


class ProviderTest(unittest.TestCase):
    def test_one_submit_private_binary_and_result_without_auth(self):
        calls = []
        def request(method, url, **kwargs):
            calls.append((method, url, kwargs))
            if url.endswith("/v1/jobs?limit=1&endpoint=audio-to-sheet-music"):
                return {"data": []}
            if url.endswith("/v1/uploads"):
                return {"upload_id": UPLOAD, "upload_url": STORAGE}
            if url == STORAGE:
                return b""
            if url.endswith("/v1/audio-to-sheet-music"):
                return {"id": JOB, "endpoint": audio.ENDPOINT, "status": "queued",
                        "billing": {"currency": "USD", "reserved_usd": .032}}
            if url.endswith(f"/v1/jobs/{JOB}"):
                return {"id": JOB, "endpoint": audio.ENDPOINT, "status": "completed",
                        "billing": {"currency": "USD", "cost_usd": .032, "settled": True,
                                    "actual_duration_sec": 48, "billed_duration_sec": 48},
                        "output": {"instruments": ["electric_bass"], "musicxml": RESULT}}
            if url == RESULT:
                return XML
            self.fail("Unexpected request")
        with patch.object(audio, "request", side_effect=request), patch.object(audio.time, "sleep"):
            res = audio.live(b"original-fake-wav", REF, "mock-key", None)
        self.assertEqual(res["actual_cost_usd"], .032)
        posts = [c for c in calls if c[0] == "POST" and c[1].endswith(audio.ENDPOINT)]
        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0][2]["idempotency"], audio.IDEMPOTENCY)
        self.assertEqual(posts[0][2]["payload"]["instruments"], ["electric_bass"])
        self.assertFalse(posts[0][2]["payload"]["instrument_previews"])
        self.assertTrue(all("key" not in c[2] for c in calls if c[1] in (STORAGE, RESULT)))

    def test_any_prior_matching_endpoint_job_blocks_submission(self):
        with patch.object(audio, "request", return_value={"data": [{"id": JOB}]}) as req:
            with self.assertRaisesRegex(audio.Stop, "existing_jobs_review_console"):
                audio.live(b"", REF, "mock-key", None)
        self.assertEqual(req.call_count, 1)

    def test_resume_uses_get_only_and_failure_no_retry(self):
        with patch.object(audio, "request", return_value={"id": JOB, "endpoint": audio.ENDPOINT,
                          "status": "failed", "billing": {"currency": "USD", "cost_usd": 0, "settled": True}}) as req:
            with self.assertRaisesRegex(audio.Stop, "provider_job_failed"):
                audio.live(b"", REF, "mock-key", JOB)
        self.assertEqual(req.call_count, 1)
        self.assertEqual(req.call_args.args[0], "GET")

    def test_unknown_submission_does_not_retry(self):
        with patch.object(audio, "request", side_effect=[{"data": []},
            {"upload_id": UPLOAD, "upload_url": STORAGE}, b"", audio.Stop("http_502")]) as req:
            with self.assertRaisesRegex(audio.Stop, "submission_unconfirmed_review_console"):
                audio.live(b"", REF, "mock-key", None)
        self.assertEqual(req.call_count, 4)

    def test_only_expected_origins_no_credentials(self):
        for bad in ["http://api.audioclear.app/v1/api-files/x",
                    "https://api.audioclear.app.attacker.invalid/v1/api-files/x",
                    "https://anything@api.audioclear.app/v1/api-files/x",
                    "https://127.0.0.1/x"]:
            with self.assertRaises(audio.Stop):
                audio.validate_url(bad, "download")
        with self.assertRaises(audio.Stop):
            audio.request("GET", STORAGE, key="mock-key", route="upload")

    def test_over_budget_report_stops_before_downloading(self):
        j = {"id": JOB, "endpoint": audio.ENDPOINT, "status": "completed",
             "billing": {"currency": "USD", "cost_usd": .041, "settled": True, "actual_duration_sec": 48, "billed_duration_sec": 48}}
        with patch.object(audio, "request", return_value=j) as req:
            with self.assertRaisesRegex(audio.Stop, "provider_billing_outside_guard"):
                audio.live(b"", REF, "mock-key", JOB)
        self.assertEqual(req.call_count, 1)
