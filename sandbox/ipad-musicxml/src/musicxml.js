const MAX_BYTES = 4 * 1024 * 1024;
const MAX_BARS = 600;
const MAX_NOTES = 24000;

// Viewer objects never own the backup bytes.
export function readScore(buffer, name, alphaTab) {
  if (!/\.(?:musicxml|xml)$/i.test(name) || !buffer.byteLength || buffer.byteLength > MAX_BYTES) throw new Error('unsupported input');
  const source = new Uint8Array(buffer).slice();
  const text = new TextDecoder('utf-8',{fatal:true}).decode(source);
  if (/<!ENTITY\b/i.test(text) || /<!DOCTYPE[^>]*\[/i.test(text) ||
      /^\s*<\?xml\b[^>]*encoding\s*=\s*['"](?!utf-8['"])[^'"]+/i.test(text)) throw new Error('unsupported XML declaration');
  // Strip only the standard external MusicXML DTD, before either parser.
  // Every other DTD/entity declaration is outside this bounded prototype.
  const body = text.replace(/<!DOCTYPE\s+score-partwise\s+PUBLIC\s+(['"])-\/\/Recordare\/\/DTD MusicXML (?:[1-4]\.0|3\.1) Partwise\/\/EN\1\s+(['"])https?:\/\/www\.musicxml\.org\/dtds\/partwise\.dtd\2\s*>/i,'');
  if (/<!DOCTYPE\b/i.test(body) || body.includes('\0')) throw new Error('unsupported DTD');
  const doc = new DOMParser().parseFromString(body,'application/xml');
  if (doc.documentElement.nodeName !== 'score-partwise' || doc.querySelector('parsererror')) throw new Error('not score-partwise');
  const parts = Array.from(doc.querySelectorAll('score-partwise > part'));
  if (!parts.length || parts.length > 16 || parts.some(part => part.querySelectorAll('measure').length > MAX_BARS) ||
      doc.querySelectorAll('note').length > MAX_NOTES) throw new Error('score too large');
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(viewXml(doc,body,parts)));
  const track = score.tracks.find(t => t.staves.some(s => s.showTablature && s.tuning.length &&
    s.bars.some(b => b.voices.some(v => v.beats.some(beat => beat.notes.some(n => n.isStringed))))));
  if (!track || !score.masterBars.length || score.masterBars.length > MAX_BARS) throw new Error('no supported TAB');
  const staff = track.staves.find(s => s.showTablature && s.tuning.length);
  const beats = staff.bars.flatMap(b => b.voices.flatMap(v => v.beats));
  const first = beats.find(b => b.notes.some(n => n.isStringed));
  if (!first) throw new Error('no TAB notes');
  const note = first.notes.find(n => n.isStringed);
  const notes=beats.flatMap(b=>b.notes);
  const effects=[notes.filter(n=>n.slideOutType).length,notes.filter(n=>n.isPalmMute).length,notes.filter(n=>n.isDead).length].join(':');
  return {name, source, score, track, effects, strings:staff.tuning.length,
    firstNote:[staff.tuning.length-note.string+1,note.fret,first.duration].join(':')};
}

// alphaTab treats unpitched x heads as percussion. Convert only explicitly
// muted, string-positioned notes on a declared TAB staff in the viewer copy.
// No pitch, fret, technique or encoding change is written to user backups.
function viewXml(doc, body, parts) {
  let changed=false;
  for(const part of parts) {
    const tablature=new Set(Array.from(part.querySelectorAll('attributes > clef'))
      .filter(c=>c.querySelector('sign')?.textContent.trim()==='TAB')
      .map(c=>c.getAttribute('number')||'1'));
    for(const n of part.querySelectorAll('measure > note')) {
      const staff=n.querySelector(':scope > staff')?.textContent.trim()||'1';
      const unpitched=n.querySelector(':scope > unpitched');
      const technical=n.querySelector(':scope > notations > technical');
      if(!tablature.has(staff) || !unpitched || !/^[1-8]$/.test(technical?.querySelector('string')?.textContent.trim()??'') ||
        n.querySelector(':scope > notehead')?.textContent.trim().toLowerCase()!=='x' ||
        n.querySelector(':scope > play > mute')?.textContent.trim()!=='on') continue;
      const pitch=doc.createElement('pitch');
      const step=doc.createElement('step'), octave=doc.createElement('octave');
      step.textContent='C';octave.textContent='4'; // unplayed placeholder, never exported
      pitch.append(step,octave);
      unpitched.replaceWith(pitch);
      if(!technical.querySelector('fret')) {
        const fret=doc.createElement('fret');fret.textContent='0';technical.append(fret);
      }
      changed=true;
    }
  }
  return changed ? new XMLSerializer().serializeToString(doc) : body;
}

export const MAX_INPUT_BYTES = MAX_BYTES;
