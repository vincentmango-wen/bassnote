"""Bound SQL used by the private B1 Worker and offline SQLite contract tests."""

INSERT_SCORE = """
INSERT INTO scores (score_id, provenance, xml_text)
VALUES (?1, ?2, ?3)
RETURNING score_id
"""

# The immutable, contiguous stream makes its greatest revision its current head.
# CAS and append are one write statement. An empty result is a rejected save.
INSERT_REVISION = """
INSERT INTO score_revisions (
    score_id, branch, revision, parent_revision, xml_text, reason, undo_target
)
SELECT head.score_id, head.branch, head.revision + 1, head.revision, ?4, ?5, ?6
FROM score_revisions AS head
WHERE head.score_id = ?1 AND head.branch = ?2 AND head.revision = ?3
  AND NOT EXISTS (
      SELECT 1 FROM score_revisions AS newer
      WHERE newer.score_id = head.score_id AND newer.branch = head.branch
        AND newer.revision > head.revision
  )
  AND (?6 IS NULL OR EXISTS (
      SELECT 1 FROM score_revisions AS target
      WHERE target.score_id = head.score_id AND target.branch = head.branch
        AND target.revision = ?6 AND target.revision < head.revision
        AND target.xml_text = ?4
  ))
RETURNING revision
"""

GET_SCORE = """
SELECT score_id, provenance, xml_text FROM scores WHERE score_id = ?1
"""

GET_HEAD = """
SELECT score_id, branch, revision, parent_revision, xml_text, reason, undo_target
FROM score_revisions
WHERE score_id = ?1 AND branch = ?2
ORDER BY revision DESC LIMIT 1
"""

GET_REVISION = """
SELECT score_id, branch, revision, parent_revision, xml_text, reason, undo_target
FROM score_revisions
WHERE score_id = ?1 AND branch = ?2 AND revision = ?3
"""

LIST_REVISIONS = """
SELECT revision, parent_revision, reason, undo_target
FROM score_revisions
WHERE score_id = ?1 AND branch = ?2
ORDER BY revision DESC
"""
