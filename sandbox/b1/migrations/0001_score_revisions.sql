CREATE TABLE scores (
    score_id TEXT NOT NULL PRIMARY KEY,
    provenance TEXT NOT NULL CHECK (length(provenance) > 0),
    xml_text TEXT NOT NULL CHECK (length(xml_text) > 0)
) STRICT;

CREATE TABLE score_revisions (
    score_id TEXT NOT NULL REFERENCES scores (score_id),
    branch TEXT NOT NULL CHECK (branch IN ('original', 'four-string')),
    revision INTEGER NOT NULL CHECK (revision >= 0),
    parent_revision INTEGER,
    xml_text TEXT NOT NULL CHECK (length(xml_text) > 0),
    reason TEXT NOT NULL CHECK (length(reason) > 0),
    undo_target INTEGER,
    PRIMARY KEY (score_id, branch, revision),
    FOREIGN KEY (score_id, branch, parent_revision)
        REFERENCES score_revisions (score_id, branch, revision),
    FOREIGN KEY (score_id, branch, undo_target)
        REFERENCES score_revisions (score_id, branch, revision),
    CHECK ((revision = 0 AND parent_revision IS NULL AND undo_target IS NULL)
        OR (revision > 0 AND parent_revision IS NOT NULL AND parent_revision = revision - 1)),
    CHECK (undo_target IS NULL OR (undo_target >= 0 AND undo_target < parent_revision))
) STRICT;

-- A single score insertion publishes the immutable source and both streams.
CREATE TRIGGER seed_score_revisions AFTER INSERT ON scores
BEGIN
    INSERT INTO score_revisions (score_id, branch, revision, xml_text, reason)
    VALUES (NEW.score_id, 'original', 0, NEW.xml_text, 'import'),
           (NEW.score_id, 'four-string', 0, NEW.xml_text, 'import');
END;

CREATE TRIGGER scores_no_update BEFORE UPDATE ON scores
BEGIN
    SELECT RAISE(ABORT, 'score source is immutable');
END;

CREATE TRIGGER scores_no_delete BEFORE DELETE ON scores
BEGIN
    SELECT RAISE(ABORT, 'score source is immutable');
END;

CREATE TRIGGER scores_no_replace BEFORE INSERT ON scores
WHEN EXISTS (SELECT 1 FROM scores WHERE score_id = NEW.score_id)
BEGIN
    SELECT RAISE(ABORT, 'score source already exists');
END;

CREATE TRIGGER revisions_no_update BEFORE UPDATE ON score_revisions
BEGIN
    SELECT RAISE(ABORT, 'score revisions are append-only');
END;

CREATE TRIGGER revisions_no_delete BEFORE DELETE ON score_revisions
BEGIN
    SELECT RAISE(ABORT, 'score revisions are append-only');
END;

CREATE TRIGGER revisions_no_replace BEFORE INSERT ON score_revisions
WHEN EXISTS (
    SELECT 1 FROM score_revisions
    WHERE score_id = NEW.score_id AND branch = NEW.branch AND revision = NEW.revision
)
BEGIN
    SELECT RAISE(ABORT, 'score revision already exists');
END;
