"""Bounded, offline MusicXML editing for BassNote's single-bass practice profile."""

from dataclasses import dataclass, field
from fractions import Fraction
import re
from typing import Literal
from xml.etree import ElementTree as ET

Branch = Literal["original", "four-string"]
Kind = Literal["pitched", "unpitched", "rest"]
OPEN_STRINGS = {1: 43, 2: 38, 3: 33, 4: 28}
PITCH_CLASS = dict(zip("CDEFGAB", (0, 2, 4, 5, 7, 9, 11), strict=True))
PITCH_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
MAX_BYTES = 2_000_000
CONNECTED_MARKS = {"tie", "tied", "slide", "glissando", "hammer-on", "pull-off", "bend", "harmonic", "let-ring"}
UNSUPPORTED_NOTE_TAGS = {"chord", "grace", "cue"}


class ScoreError(ValueError):
    """The score or edit is outside the supported offline profile."""


@dataclass(frozen=True)
class Note:
    key: str
    measure: int
    offset: Fraction
    duration: Fraction
    kind: Kind
    midi: int | None
    string: int | None
    fret: int | None
    markings: tuple[str, ...]


@dataclass(frozen=True)
class NoteEdit:
    key: str
    midi: int
    string: int
    fret: int
    reason: str


@dataclass(frozen=True)
class NoteChange:
    before: Note
    after: Note
    reason: str


@dataclass(frozen=True, eq=False)
class Preview:
    branch: Branch
    base_revision: int
    changes: tuple[NoteChange, ...]


@dataclass(frozen=True)
class Revision:
    revision: int
    musicxml: bytes = field(repr=False)
    notes: tuple[Note, ...] = field(repr=False)
    changes: tuple[NoteChange, ...] = field(default=(), repr=False)
    _undo_target: int | None = field(default=None, repr=False)


@dataclass
class _ParsedScore:
    root: ET.Element
    notes: tuple[Note, ...]
    nodes: dict[str, ET.Element]


def _number(text: str | None, label: str, low: int, high: int) -> int:
    if text is None or re.fullmatch(r"[+-]?[0-9]{1,9}", text.strip()) is None:
        raise ScoreError(f"Missing or invalid {label}")
    value = int(text)
    if not low <= value <= high:
        raise ScoreError(f"{label} outside supported range")
    return value


def _text(node: ET.Element, tag: str, default: str | None = None) -> str | None:
    fields = node.findall(tag)
    if len(fields) > 1 or (fields and len(fields[0])):
        raise ScoreError(f"Ambiguous MusicXML field: {tag}")
    return fields[0].text if fields else default


def _pitch(node: ET.Element, prefix: str = "") -> int:
    step = _text(node, f"{prefix}step")
    if step not in PITCH_CLASS:
        raise ScoreError("Unsupported pitch step")
    octave = _number(_text(node, f"{prefix}octave"), "octave", 0, 9)
    alter = _number(_text(node, f"{prefix}alter", "0"), "alter", -2, 2)
    midi = 12 * (octave + 1) + PITCH_CLASS[step] + alter
    if not 0 <= midi <= 127:
        raise ScoreError("Pitch outside MIDI range")
    return midi


def _xml_node(node: ET.Element) -> str:
    saved_tail = node.tail
    try:
        node.tail = None
        return ET.tostring(node, encoding="unicode")
    finally:
        node.tail = saved_tail


def _parse(data: bytes) -> _ParsedScore:
    if not isinstance(data, bytes) or not 0 < len(data) <= MAX_BYTES:
        raise ScoreError("Expected bounded, uncompressed MusicXML bytes")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ScoreError("MusicXML must be UTF-8") from error
    if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.IGNORECASE):
        raise ScoreError("DTD and entity declarations are not supported")
    if any(m.lower().replace("-", "") != "utf8" for m in
           re.findall(r'^\s*<\?xml[^>]*\bencoding\s*=\s*["\']([^"\']+)', text, re.I)):
        raise ScoreError("XML encoding declaration disagrees with UTF-8")
    try:
        parser = ET.XMLParser(target=ET.TreeBuilder(insert_comments=True, insert_pis=True))
        root = ET.fromstring(text, parser=parser)
    except ET.ParseError as error:
        raise ScoreError("Malformed MusicXML") from error
    parts = root.findall("part")
    declarations = root.findall("part-list/score-part")
    if (root.tag != "score-partwise" or len(parts) != 1 or len(declarations) != 1
            or not parts[0].get("id") or parts[0].get("id") != declarations[0].get("id")):
        raise ScoreError("Expected one matching score-partwise bass part")
    measures = parts[0].findall("measure")
    if not measures:
        raise ScoreError("Missing measures")
    notes: list[Note] = []
    nodes: dict[str, ET.Element] = {}
    divisions = 0
    has_tuning = False
    voice: str | None = None
    for ordinal, measure in enumerate(measures, 1):
        number = _number(measure.get("number"), "measure number", 1, 999999)
        if number != ordinal or any(child.tag in ("backup", "forward") for child in measure):
            raise ScoreError("Expected sequential monophonic measures")
        offset = Fraction(0)
        note_count = 0
        for child in measure:
            if child.tag == "attributes":
                if child.find("transpose") is not None or _text(child, "staves", "1") != "1":
                    raise ScoreError("Transposition and multiple staves are not supported")
                if child.find("divisions") is not None:
                    divisions = _number(_text(child, "divisions"), "divisions", 1, 16384)
                for details in child.findall("staff-details"):
                    if _text(details, "staff-lines", "4") != "4" or details.find("capo") is not None:
                        raise ScoreError("Expected four strings without capo")
                    tunings = details.findall("staff-tuning")
                    if tunings:
                        if len(tunings) != 4:
                            raise ScoreError("Tuning must specify four strings")
                        # Staff lines are counted bottom-to-top; TAB string 1 is highest.
                        tuning = {5 - _number(item.get("line"), "tuning line", 1, 4): _pitch(item, "tuning-")
                                  for item in tunings}
                        if tuning != OPEN_STRINGS:
                            raise ScoreError("Only fixed E–A–D–G tuning is supported")
                        has_tuning = True
                continue
            if child.tag != "note":
                continue
            note_count += 1
            if not divisions or not has_tuning:
                raise ScoreError("Divisions and explicit TAB tuning must precede notes")
            if any(node.tag in UNSUPPORTED_NOTE_TAGS for node in child) or _text(child, "staff", "1") != "1":
                raise ScoreError("Chord, grace, cue or multi-staff notes are not supported")
            current_voice = _text(child, "voice", "1")
            if not current_voice or (voice is not None and voice != current_voice):
                raise ScoreError("Multiple voices are not supported")
            voice = current_voice
            duration = Fraction(_number(_text(child, "duration"), "duration", 1, 1_000_000), divisions)
            key = child.get("id", f"@{number}:{note_count}")
            if not key or (child.get("id") is not None and key.startswith("@")) or key in nodes:
                raise ScoreError("Duplicate or ambiguous note identifier")
            kinds = [(kind, item) for tag, kind in (("rest", "rest"), ("pitch", "pitched"), ("unpitched", "unpitched"))
                     for item in child.findall(tag)]
            if len(kinds) != 1:
                raise ScoreError("Expected one pitched, unpitched, or rest element")
            kind, element = kinds[0]
            strings = child.findall("notations/technical/string")
            frets = child.findall("notations/technical/fret")
            if (len(strings) > 1 or len(frets) > 1 or (frets and not strings)
                    or (kind == "pitched" and len(strings) != len(frets))
                    or (kind == "rest" and strings)):
                raise ScoreError("Expected an unambiguous TAB position")
            string = _number(strings[0].text, "string", 1, 4) if strings else None
            fret = _number(frets[0].text, "fret", 0, 24) if frets else None
            midi = _pitch(element) if kind == "pitched" else None
            markings = tuple(_xml_node(node) for node in child if node.tag in ("notations", "tie", "notehead", "play"))
            notes.append(Note(key, number, offset, duration, kind, midi, string, fret, markings))
            nodes[key] = child
            offset += duration
    if not any(note.kind != "rest" for note in notes):
        raise ScoreError("Score has no playable events")
    return _ParsedScore(root, tuple(notes), nodes)


def _require_four_string(notes: tuple[Note, ...]) -> None:
    for note in notes:
        if note.kind == "rest":
            continue
        if note.string not in OPEN_STRINGS or (note.midi is not None and note.fret is None):
            raise ScoreError(f"Note {note.key} has no verified four-string position")
        if note.midi is not None and OPEN_STRINGS[note.string] + note.fret != note.midi:
            raise ScoreError(f"Note {note.key} is not playable at its recorded position")


def _write_edit(node: ET.Element, edit: NoteEdit) -> None:
    pitch = node.find("pitch")
    if pitch is None:
        raise ScoreError("Only pitched notes can be edited")
    name = PITCH_NAMES[edit.midi % 12]
    # Keep enharmonic spelling on fingering-only changes and octave changes.
    if _pitch(pitch) % 12 == edit.midi % 12:
        original_midi = _pitch(pitch)
        octave = pitch.find("octave")
        octave.text = str(int(octave.text) + (edit.midi - original_midi) // 12)
    else:
        pitch.find("step").text = name[0]
        alt = pitch.find("alter")
        if name.endswith("#"):
            if alt is None:
                alt = ET.Element("alter")
                pitch.insert(1, alt)
            alt.text = "1"
        elif alt is not None:
            pitch.remove(alt)
        pitch.find("octave").text = str(edit.midi // 12 - 1)
        # Do not retain an explicit accidental that describes the old pitch.
        for accidental in node.findall("accidental"):
            node.remove(accidental)

    string = node.find("notations/technical/string")
    fret = node.find("notations/technical/fret")
    if string is None:
        notation = node.find("notations")
        if notation is None:
            notation = ET.SubElement(node, "notations")
        technical = notation.find("technical")
        if technical is None:
            technical = ET.SubElement(notation, "technical")
        string = ET.SubElement(technical, "string")
        fret = ET.SubElement(technical, "fret")
    string.text, fret.text = str(edit.string), str(edit.fret)


class ScoreProject:
    """One local document; neither branch can change the imported bytes."""

    def __init__(self, source: bytes, provenance: str):
        if not isinstance(provenance, str) or not provenance.strip():
            raise ScoreError("Source provenance is required")
        initial = Revision(0, source, _parse(source).notes)
        self._source = source
        self._provenance = provenance
        self._history: dict[Branch, list[Revision]] = {"original": [initial], "four-string": [initial]}
        # One active preview per branch. A newer preview supersedes the previous one.
        self._pending: dict[Branch, tuple[Preview, bytes, tuple[Note, ...]]] = {}

    @property
    def source_bytes(self) -> bytes:
        return self._source

    @property
    def provenance(self) -> str:
        return self._provenance

    def _revisions(self, branch: Branch) -> list[Revision]:
        if branch not in ("original", "four-string"):
            raise ScoreError("Unknown score branch")
        return self._history[branch]

    def current(self, branch: Branch) -> Revision:
        return self._revisions(branch)[-1]

    def _expect_current(self, branch: Branch, expected_revision: int) -> Revision:
        current = self.current(branch)
        if type(expected_revision) is not int or current.revision != expected_revision:
            raise ScoreError("Stale score revision")
        return current

    def preview(self, branch: Branch, expected_revision: int, edits: tuple[NoteEdit, ...]) -> Preview:
        current = self._expect_current(branch, expected_revision)
        if not isinstance(edits, tuple) or not edits or len(edits) > len(current.notes):
            raise ScoreError("Expected a nonempty bounded tuple of edits")
        parsed = _parse(current.musicxml)
        by_id = {note.key: note for note in parsed.notes}
        seen: set[str] = set()
        for edit in edits:
            if (not isinstance(edit, NoteEdit) or not isinstance(edit.key, str) or edit.key in seen
                    or not isinstance(edit.reason, str) or not 0 < len(edit.reason.strip()) <= 500):
                raise ScoreError("Each edit needs a unique note key and a reason")
            seen.add(edit.key)
            prior = by_id.get(edit.key)
            if prior is None or prior.midi is None:
                raise ScoreError("Unknown or unpitched edit target")
            node = parsed.nodes[edit.key]
            if any(x.tag in CONNECTED_MARKS for x in node.iter()):
                raise ScoreError("Connected or sounding-effect note edits are not yet supported")
            if (any(type(value) is not int for value in (edit.midi, edit.string, edit.fret))
                    or edit.string not in OPEN_STRINGS or not 0 <= edit.fret <= 24
                    or OPEN_STRINGS[edit.string] + edit.fret != edit.midi):
                raise ScoreError("Unplayable four-string edit position")
            if branch == "four-string" and (edit.midi - prior.midi) % 12:
                raise ScoreError("Four-string adjustments must retain pitch class")
            if (edit.midi, edit.string, edit.fret) == (prior.midi, prior.string, prior.fret):
                raise ScoreError("No-op note edit")
            _write_edit(node, edit)
        xml = ET.tostring(parsed.root, encoding="utf-8", xml_declaration=True)
        revised = _parse(xml).notes
        after_by_id = {note.key: note for note in revised}
        changes = tuple(NoteChange(by_id[edit.key], after_by_id[edit.key], edit.reason.strip()) for edit in edits)
        record = Preview(branch, expected_revision, changes)
        self._pending[branch] = (record, xml, revised)
        return record

    def _pending_proposal(self, preview: Preview) -> tuple[Preview, bytes, tuple[Note, ...]]:
        if not isinstance(preview, Preview):
            raise ScoreError("A preview from this score is required")
        self._expect_current(preview.branch, preview.base_revision)
        pending = self._pending.get(preview.branch)
        if pending is None or pending[0] is not preview:
            raise ScoreError("Unknown, canceled or superseded preview")
        return pending

    def cancel(self, preview: Preview) -> None:
        self._pending_proposal(preview)
        del self._pending[preview.branch]

    def confirm(self, preview: Preview) -> Revision:
        _, musicxml, notes = self._pending_proposal(preview)
        revisions = self._revisions(preview.branch)
        current = revisions[-1]
        updated = Revision(current.revision + 1, musicxml, notes, preview.changes, current.revision)
        revisions.append(updated)
        del self._pending[preview.branch]
        return updated

    def restore(self, branch: Branch, expected_revision: int) -> Revision:
        current = self._expect_current(branch, expected_revision)
        if current._undo_target is None:
            raise ScoreError("No previous revision to restore")
        revisions = self._revisions(branch)
        earlier = revisions[current._undo_target]
        restored = Revision(current.revision + 1, earlier.musicxml, earlier.notes, _undo_target=earlier._undo_target)
        revisions.append(restored)
        self._pending.pop(branch, None)
        return restored

    def export(self, branch: Branch) -> bytes:
        current = self.current(branch)
        if branch == "four-string":
            _require_four_string(current.notes)
        return current.musicxml
