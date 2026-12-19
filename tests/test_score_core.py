import json
import unittest
from dataclasses import replace
from fractions import Fraction
from pathlib import Path
from xml.dom import minidom
from xml.etree import ElementTree as ET

from bassnote.score_core import NoteEdit, ScoreError, ScoreProject

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "night-road-01"
XML = (FIXTURE / "answer.musicxml").read_bytes()
REFERENCE = json.loads((FIXTURE / "answer.events.json").read_text(encoding="utf-8"))
POSITION = NoteEdit("m01-n02", 31, 4, 3, "Keep the original string")
ADJUSTMENT = NoteEdit("m01-n01", 40, 3, 7, "Move up an octave for the practice exercise")


def rewrite(mutator):
    root = ET.fromstring(XML)
    mutator(root)
    return ET.tostring(root, encoding="utf-8")


def notation_signature(data):
    """Use a different XML implementation; compare actual emitted musical markup."""
    root = minidom.parseString(data)
    tags = ("slide", "glissando", "mute", "notehead", "unpitched", "tie", "tied")
    return {
        tag: tuple(node.toxml() for node in root.getElementsByTagName(tag))
        for tag in tags
    }


class ScoreCoreTests(unittest.TestCase):
    def setUp(self):
        self.score = ScoreProject(XML, "Original Night Road Study 01")

    def test_reference_pitch_rhythm_and_fingering_including_unpitched(self):
        initial = self.score.current("original")
        notes = [note for note in initial.notes if note.kind != "rest"]
        self.assertEqual(len(notes), 69)
        for note, expected in zip(notes, REFERENCE["notes"], strict=True):
            self.assertEqual((note.key, note.measure), (expected["id"], expected["bar"]))
            self.assertEqual(note.offset, Fraction(expected["step"], 4))
            self.assertEqual(note.duration, Fraction(expected["duration_steps"], 4))
            self.assertEqual((note.midi, note.string, note.fret),
                             (expected["midi"], expected["string"], expected["fret"]))
        self.assertEqual(self.score.source_bytes, XML)
        self.assertEqual(self.score.provenance, "Original Night Road Study 01")

    def test_preview_cancel_confirm_and_independent_original(self):
        first = self.score.preview("four-string", 0, (ADJUSTMENT,))
        self.assertEqual((first.changes[0].before.midi, first.changes[0].after.midi), (28, 40))
        self.assertEqual(self.score.current("four-string").revision, 0)
        self.score.cancel(first)
        with self.assertRaises(ScoreError):
            self.score.confirm(first)
        self.assertEqual(self.score.export("four-string"), XML)
        new = self.score.confirm(self.score.preview("four-string", 0, (ADJUSTMENT,)))
        self.assertEqual(new.revision, 1)
        self.assertEqual(new.notes[0].midi, 40)
        self.assertEqual(self.score.current("original").revision, 0)
        self.assertEqual(self.score.export("original"), XML)
        self.assertEqual(self.score.source_bytes, XML)

    def test_restore_exact_bytes_and_reject_stale_proposals_after_restore(self):
        pending = self.score.preview("four-string", 0, (ADJUSTMENT,))
        self.score.confirm(self.score.preview("four-string", 0, (ADJUSTMENT,)))
        revised = self.score.restore("four-string", 1)
        self.assertEqual(revised.revision, 2)
        self.assertEqual(self.score.export("four-string"), XML)
        with self.assertRaises(ScoreError):
            self.score.confirm(pending)
        self.assertEqual(self.score.current("four-string").revision, 2)
        with self.assertRaises(ScoreError):
            self.score.restore("four-string", 2)

    def test_multiple_restore_steps_and_original_branch_is_independent(self):
        self.score.confirm(self.score.preview("four-string", 0, (ADJUSTMENT,)))
        first = self.score.export("four-string")
        second = NoteEdit("m01-n03", 35, 4, 7, "Alternate position for practice")
        self.score.confirm(self.score.preview("four-string", 1, (second,)))
        original_change = NoteEdit("m01-n01", 29, 4, 1, "Explicit pitch correction")
        self.score.confirm(self.score.preview("original", 0, (original_change,)))
        original_after = self.score.export("original")
        self.assertNotEqual(original_after, XML)
        self.assertEqual(self.score.restore("four-string", 2).musicxml, first)
        self.assertEqual(self.score.restore("four-string", 3).musicxml, XML)
        self.assertEqual(self.score.export("original"), original_after)
        self.assertEqual(self.score.source_bytes, XML)

    def test_foreign_fabricated_or_no_op_proposal_does_not_mutate(self):
        preview = self.score.preview("four-string", 0, (ADJUSTMENT,))
        with self.assertRaises(ScoreError):
            ScoreProject(XML, "Separate project").confirm(preview)
        with self.assertRaises(ScoreError):
            self.score.confirm(replace(preview, branch="original"))
        with self.assertRaises(ScoreError):
            self.score.preview("four-string", 0, (POSITION,))
        self.assertEqual(self.score.export("original"), XML)
        self.assertEqual(self.score.export("four-string"), XML)

    def test_round_trip_both_exports_and_two_independent_xml_readers(self):
        self.score.confirm(self.score.preview("four-string", 0, (ADJUSTMENT,)))
        expected_marks = notation_signature(XML)
        self.assertEqual(len(expected_marks["slide"]), 4)
        self.assertEqual(len(expected_marks["unpitched"]), 3)
        self.assertEqual(sum(m == "<mute>palm</mute>" for m in expected_marks["mute"]), 4)
        for branch in ("original", "four-string"):
            exported = self.score.export(branch)
            reread = ScoreProject(exported, "Offline export readback")
            self.assertEqual(reread.current("original").notes, self.score.current(branch).notes)
            self.assertEqual(notation_signature(exported), expected_marks)
        original = self.score.current("original").notes
        four = self.score.current("four-string").notes
        self.assertEqual(original[1:], four[1:])
        self.assertEqual((original[0].offset, original[0].duration), (four[0].offset, four[0].duration))
        self.assertEqual((four[0].midi, four[0].string, four[0].fret), (40, 3, 7))

    def test_low_pitch_requires_explicit_playable_octave_adjustment(self):
        def low(root):
            note = root.find(".//note")
            note.remove(note.find("notations"))
            pitch = note.find("pitch")
            pitch.find("step").text = "D"
            alter = ET.Element("alter")
            alter.text = "1"
            pitch.insert(1, alter)
        score = ScoreProject(rewrite(low), "Synthetic low note")
        self.assertEqual(score.current("original").notes[0].midi, 27)
        with self.assertRaises(ScoreError):
            score.export("four-string")
        with self.assertRaises(ScoreError):
            score.preview("four-string", 0, (NoteEdit("m01-n01", 27, 4, 0, "Unplayable"),))
        preview = score.preview("four-string", 0, (NoteEdit("m01-n01", 39, 3, 6, "Below E1"),))
        score.confirm(preview)
        self.assertEqual(ScoreProject(score.export("four-string"), "Reread").current("original").notes[0].midi, 39)
        self.assertEqual(score.current("original").notes[0].midi, 27)

    def test_rejects_ambiguous_inputs_and_protects_connected_notes(self):
        for change in (
            lambda x: ET.SubElement(x, "part", id="P2"),
            lambda x: ET.SubElement(x.find(".//measure"), "backup"),
            lambda x: ET.SubElement(x.find(".//note"), "chord"),
            lambda x: x.find(".//staff-tuning/tuning-step").__setattr__("text", "D"),
            lambda x: ET.SubElement(x.find(".//measure"), "note", id="m01-n01"),
        ):
            with self.subTest(change=change), self.assertRaises(ScoreError):
                ScoreProject(rewrite(change), "Unsupported fixture")
        with self.assertRaises(ScoreError):
            ScoreProject(b"<!DOCTYPE score-partwise>\n" + XML.split(b"\n", 1)[1], "DTD fixture")
        root = ET.fromstring(XML)
        for note in root.findall(".//note"):
            if any(note.find(path) is not None for path in ("notations/slide", "tie", "unpitched")):
                with self.subTest(note=note.get("id")), self.assertRaises(ScoreError):
                    self.score.preview("original", 0, (NoteEdit(note.get("id"), 40, 3, 7, "Unsafe edit"),))
        self.assertEqual(self.score.export("original"), XML)

    def test_conflicting_edits_and_non_octave_change_are_rejected(self):
        for edits in (
            (ADJUSTMENT, ADJUSTMENT),
            (NoteEdit("m01-n01", 29, 4, 1, "Not an octave"),),
            (NoteEdit("unknown", 40, 3, 7, "No target"),),
            (NoteEdit("m01-n01", 40, 3, 7, " "),),
        ):
            with self.subTest(edits=edits), self.assertRaises(ScoreError):
                self.score.preview("four-string", 0, edits)
        self.assertEqual(self.score.current("four-string").revision, 0)

    def test_duplicated_pitch_or_duration_fields_are_not_silently_accepted(self):
        for tag, parent, text in (("step", ".//note/pitch", "G"),
                                  ("duration", ".//note", "3"),
                                  ("divisions", ".//attributes", "8")):
            def ambiguous(root):
                ET.SubElement(root.find(parent), tag).text = text
            with self.subTest(tag=tag), self.assertRaises(ScoreError):
                ScoreProject(rewrite(ambiguous), "Ambiguous score")
