#!/usr/bin/env python3
"""Night Road Study 01 — deterministic procedural audio and reference notation."""
import array, collections, hashlib, json, math, pathlib, random, struct, sys, wave
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
ROOT.mkdir(parents=True, exist_ok=True)
RATE, BPM, BARS, SUB = 44100, 80, 16, 16
STEP = 60 / BPM / 4
FRAMES = round(RATE * BARS * SUB * STEP)
TAU = math.tau
OPEN = {1:43, 2:38, 3:33, 4:28}
TUNE = {1:"G", 2:"D", 3:"A", 4:"E"}
# Positions/durations in sixteenth-notes. Standard four-string tuning.
# Pin a handful of articulations explicitly; no inferred ground truth.
B = {
 1:[(0,4,4,0),(6,2,4,3),(8,4,3,2),(14,2,4,0)],
 2:[(0,4,3,0),(4,2,3,3),(8,4,3,2),(14,2,4,3)],
 3:[(0,4,4,0),(4,4,3,3,"slide-start",1),(8,4,3,5,"slide-stop",1),(14,2,3,2)],
 4:[(0,2,4,0,"palm"),(4,2,4,0,"palm"),(6,2,4,3),(8,4,3,2),(14,2,3,0)],
 5:[(0,4,3,0),(4,2,3,2),(6,1,3,None,"dead"),(8,4,2,2),(14,2,3,3)],
 6:[(0,4,4,3),(4,1,4,3,"ghost"),(6,2,4,5),(8,4,3,0),(14,2,3,2)],
 7:[(0,4,4,0),(4,2,3,2),(8,4,3,3),(12,4,3,5,"tie-start",1)],
 8:[(0,4,3,5,"tie-stop",1),(4,2,3,3),(8,4,3,2),(12,4,4,0)],
 9:[(0,4,3,0),(4,4,2,7,"slide-start",2),(8,4,2,4,"slide-stop",2),(14,2,3,3)],
10:[(0,4,4,3),(4,2,4,3,"palm"),(8,4,3,0),(14,2,3,2)],
11:[(0,4,4,0),(6,1,4,None,"dead"),(8,2,4,0),(10,2,4,0),(14,2,3,5)],
12:[(0,4,3,2),(4,2,3,2),(8,1,3,2,"ghost"),(10,2,3,3),(12,4,3,5)],
13:[(0,4,3,0),(4,2,3,3),(8,4,2,2),(14,2,3,3)],
14:[(0,4,4,3),(4,2,4,5),(6,1,4,None,"dead"),(8,2,3,0,"palm"),(12,4,3,2)],
15:[(0,6,4,0),(6,2,3,2),(8,4,3,3),(14,2,3,2)],
16:[(0,4,4,0),(4,2,4,3),(8,8,4,0)],
}
DURATION = {1:("16th",False),2:("eighth",False),3:("eighth",True),4:("quarter",False),6:("quarter",True),8:("half",False),12:("half",True),16:("whole",False)}
NAME = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"]
notes = []
for m, rows in B.items():
    limit = 0
    for k, row in enumerate(rows):
        start, n, string, fret, *extra = row
        kind, link = (extra+[None,None])[:2]
        assert start >= limit and start+n <= SUB and n in DURATION
        assert (fret is None) == (kind=="dead")
        limit = start+n
        tick = (m-1)*SUB + start
        notes.append(dict(id=f"m{m:02d}-n{k+1:02d}", bar=m, step=start, duration_steps=n, start_s=round(tick*STEP,6), duration_s=round(n*STEP,6), string=string, fret=fret, midi=(None if fret is None else OPEN[string]+fret), technique=kind or "normal", group=link))
pairs={}
for n in notes:
    if n["technique"] in ("slide-start","slide-stop","tie-start","tie-stop"):
        pairs.setdefault((n["technique"].split("-")[0],n["group"]), []).append(n)
for (kind,g), (a,b) in pairs.items():
    assert a["string"]==b["string"] and abs(a["start_s"]+a["duration_s"]-b["start_s"])<1e-7
    a["target_id"],b["source_id"]=b["id"], a["id"]
    if kind=="slide":
        assert a["midi"] != b["midi"]
        a["direction"] = "up" if a["midi"]<b["midi"] else "down"
    else:
        assert a["midi"]==b["midi"]
truth=dict(title="夜路練習曲 01", provenance="original procedural synthesis; no imported audio samples", time_signature=[4,4], bpm=BPM, measures=BARS, seconds=FRAMES/RATE, string_open_midi=OPEN, columns_per_bar=SUB, notation_pitch_basis="sounding concert pitch; no octave transposition in reference", notes=notes,
           separate_range_fixture=dict(midi=27, note="D#1", context="not in this WAV", eadg_min_midi=28, adapted_note="D#2", adapted_midi=39, string=3, fret=6))
(ROOT/"answer.events.json").write_text(json.dumps(truth,ensure_ascii=False,indent=2)+"\n",encoding="utf8")

def el(p, tag, val=None, **attrs):
    x=ET.SubElement(p,tag,attrs)
    if val is not None:x.text=str(val)
    return x

xml=ET.Element("score-partwise", {"version":"4.0"})
el(el(xml,"work"),"work-title",truth["title"])
pl=el(xml,"part-list")
sp=el(pl,"score-part",id="P1")
el(sp,"part-name","Electric Bass (sounding pitch)")
el(sp,"part-abbreviation","Bass")
part=el(xml,"part",id="P1")
def duration(n, span):
    el(n,"duration",span)
def n_type(n, span):
    typ,dot=DURATION[span]
    el(n,"type",typ)
    if dot: el(n,"dot")
def rest(bar, length):
    # Emit only representable durations. Split awkward gaps.
    while length:
        take=max(k for k in DURATION if k<=length)
        n=el(bar,"note"); el(n,"rest"); duration(n,take); n_type(n,take)
        length-=take
mute_marks={"palm":"P.M.","dead":"Dead note","ghost":"Ghost note"}
for m in range(1,BARS+1):
    bar=el(part,"measure",number=str(m))
    if m==1:
        att=el(bar,"attributes"); el(att,"divisions",4)
        tm=el(att,"time"); el(tm,"beats",4); el(tm,"beat-type",4)
        cl=el(att,"clef"); el(cl,"sign","TAB"); el(cl,"line",4)
        staff=el(att,"staff-details"); el(staff,"staff-lines",4)
        for line in range(1,5):
            tuning=el(staff,"staff-tuning",line=str(line))
            string=5-line
            el(tuning,"tuning-step",TUNE[string]); el(tuning,"tuning-octave",OPEN[string]//12-1)
        direction=el(bar,"direction",placement="above")
        metro=el(el(direction,"direction-type"),"metronome")
        el(metro,"beat-unit","quarter"); el(metro,"per-minute",BPM)
        el(direction,"sound",tempo=str(BPM))
    at=0
    for rec in [n for n in notes if n["bar"]==m]:
        rest(bar,rec["step"]-at)
        typ=rec["technique"]; midi=rec["midi"]; span=rec["duration_steps"]
        if typ in mute_marks:
            el(el(el(bar,"direction",placement="above"),"direction-type"),"words",mute_marks[typ])
        n=el(bar,"note",id=rec["id"])
        if midi is None:
            un=el(n,"unpitched"); el(un,"display-step",TUNE[rec["string"]]); el(un,"display-octave",OPEN[rec["string"]]//12-1)
        else:
            p=el(n,"pitch"); pitch=NAME[midi%12]
            el(p,"step",pitch[0])
            if len(pitch)>1: el(p,"alter",1)
            el(p,"octave",midi//12-1)
        duration(n,span)
        if typ.startswith("tie-"): el(n,"tie",type=typ[4:])
        n_type(n,span)
        if typ=="dead": el(n,"notehead","x")
        if typ=="ghost": el(n,"notehead","normal",parentheses="yes")
        nt=el(n,"notations")
        if typ.startswith("tie-"): el(nt,"tied",type=typ[4:],number="1")
        if typ.startswith("slide-"):
            el(nt,"slide",type=typ[6:],number=str(rec["group"]),**{"line-type":"solid"})
        te=el(nt,"technical")
        el(te,"string",rec["string"])
        if rec["fret"] is not None: el(te,"fret",rec["fret"])
        if typ in ("dead","palm"): el(el(n,"play"),"mute","palm" if typ=="palm" else "on")
        at=rec["step"]+span
    rest(bar,SUB-at)
ET.indent(xml)
ET.ElementTree(xml).write(ROOT/"answer.musicxml",encoding="utf-8",xml_declaration=True)

lines=["# 夜路練習曲 01 · Answer TAB","", "80 BPM · 4/4 · 16 bars · E–A–D–G (sounding) · 48 seconds", "",
"Each column is a sixteenth-note. Numbers are frets; x = dead/unpitched, p = palm mute, g = weak pitched ghost, / = slide up, \\ = slide down, ~ = tied onset, = = tied continuation. Bracketed ID references match answer.events.json. Review expressiveness on the original bass stem; synthesized hits are not real performance evidence.",""]
byid={n["id"]:n for n in notes}
for m in range(1,BARS+1):
    cells=[["·"]*16 for _ in range(4)]
    labels=[]
    for n in [x for x in notes if x["bar"]==m]:
        tag=n["technique"]; f=str(n["fret"]); hold="—"
        if tag=="palm": f+="p"
        if tag=="dead": f="x"
        if tag=="ghost": f+="g"
        if tag=="slide-start": f+=" /" if n["direction"]=="up" else " \\"
        if tag=="slide-stop": f=(" / " if byid[n["source_id"]]["direction"]=="up" else " \\ ")+f
        if tag=="tie-start": f+="~"
        if tag=="tie-stop": f="="+f; hold="="
        for i in range(n["step"],n["step"]+n["duration_steps"]):cells[n["string"]-1][i]=hold
        cells[n["string"]-1][n["step"]]=f
        if tag!="normal": labels.append(f'{n["id"]}: {tag}' + (" "+n.get("target_id",n.get("source_id",""))).rstrip())
    lines+=["## Bar "+str(m),"","    "+"".join(f"{s:5}" for s in ("1","e","&","a","2","e","&","a","3","e","&","a","4","e","&","a"))]
    for i,s in enumerate(cells,1): lines.append("    "+TUNE[i]+" |"+"".join(f"{x:5}" for x in s)+"|")
    lines+=[""]+([", ".join(labels),""] if labels else [])
(ROOT/"answer-tab.md").write_text("\n".join(lines),encoding="utf-8")

rng=random.Random(4980810)
bass=array.array("f",[0.0])*FRAMES
drums=array.array("f",[0.0])*FRAMES
def add(x, i, value):
    if i < len(x): x[i]+=value
for n in notes:
    typ=n["technique"]
    if typ=="tie-stop": continue
    st=round(n["start_s"]*RATE)
    dur=n["duration_s"]+(byid[n["target_id"]]["duration_s"] if typ=="tie-start" else 0)
    size=round(dur*RATE)
    if n["midi"] is None:
        # Damp filtered noise: identifiable rhythmic onset without steady oscillator.
        state=0
        for j in range(min(size,round(.09*RATE))):
            t=j/RATE
            state=.72*state+.28*rng.uniform(-1,1)
            amp=(1-math.exp(-t/.0015))*math.exp(-t/.019)
            add(bass,st+j,.65*amp*state)
        continue
    f0=440*2**((n["midi"]-69)/12)
    f1=440*2**((byid[n["target_id"]]["midi"]-69)/12) if typ=="slide-start" else f0
    phase=0
    amp0=.47 if typ!="ghost" else .13
    decay=.11 if typ=="palm" else 1.35
    attack=.004 if typ!="slide-stop" else .012
    for j in range(size):
        t=j/RATE
        if typ=="slide-start":
            portion=min(1,max(0,(t/dur-.60)/.40))
            f=f0*(f1/f0)**portion
        else: f=f0
        phase+=TAU*f/RATE
        env=(1-math.exp(-t/attack))*math.exp(-t/decay)*min(1,5*(size-j)/RATE/.06)
        sig=math.sin(phase)+.24*math.sin(2*phase)+.095*math.sin(3*phase)+.035*math.sin(5*phase)
        add(bass,st+j,amp0*env*sig)

for m in range(BARS):
    for beat in range(8):
        a=round((m*SUB+beat*2)*STEP*RATE)
        # Seeded procedural closed hat; no sourced loops.
        prev=0
        for j in range(round(.052*RATE)):
            noise=rng.uniform(-1,1); t=j/RATE
            add(drums,a+j,(.079 if beat%2==0 else .051)*(noise-prev)*math.exp(-t/.010))
            prev=noise
        if beat in (0,4) or (m in (2,6,8,14) and beat==3):
            for j in range(round(.16*RATE)):
                t=j/RATE
                phase=TAU*(47*t+1.6*(1-math.exp(-t/.020)))
                add(drums,a+j,.38*math.sin(phase)*(1-math.exp(-t/.002))*math.exp(-t/.033))
        if beat in (2,6):
            lp=0
            for j in range(round(.115*RATE)):
                t=j/RATE; q=rng.uniform(-1,1); lp=.22*q+.78*lp
                add(drums,a+j,(.18*(q-lp)+.13*math.sin(TAU*166*t)*math.exp(-t/.018))*math.exp(-t/.031))
def write_audio(name, data):
    peak=max(abs(v) for v in data)
    assert 0<peak<1,(name,peak)
    pcm=array.array("h",(round(v*32767) for v in data))
    if sys.byteorder=="big": pcm.byteswap()
    with wave.open(str(ROOT/name),"wb") as f:
        f.setparams((1,2,RATE,0,"NONE","not compressed")); f.writeframes(pcm.tobytes())
    return dict(peak_dBFS=round(20*math.log10(peak),2),rms_dBFS=round(20*math.log10(math.sqrt(sum(v*v for v in data)/len(data))),2))
measurements={}
measurements["night-road-01.bass.wav"]=write_audio("night-road-01.bass.wav",bass)
measurements["night-road-01.mix.wav"]=write_audio("night-road-01.mix.wav",array.array("f",(.9*a+.58*b for a,b in zip(bass,drums))))

# Gate: re-read output and structurally verify independent XML against event truth.
out=ET.parse(ROOT/"answer.musicxml")
assert len(out.findall(".//measure"))==16 and out.find(".//per-minute").text=="80"
for measure in out.findall(".//measure"):
    assert sum(int(n.findtext("duration")) for n in measure.findall("note"))==16
for rec in notes:
    n=out.find(f'.//note[@id="{rec["id"]}"]')
    assert n is not None and n.findtext("notations/technical/string")==str(rec["string"])
    assert n.findtext("duration")==str(rec["duration_steps"])
    if rec["midi"] is None:
        assert n.find("unpitched") is not None and n.findtext("notehead")=="x" and n.findtext("play/mute")=="on"
    else:
        p=n.find("pitch")
        assert p is not None and (int(p.findtext("octave"))+1)*12+NAME.index(p.findtext("step"))+int(p.findtext("alter","0"))==rec["midi"]
        assert n.findtext("notations/technical/fret")==str(rec["fret"])
    tag=rec["technique"]
    if tag=="palm": assert n.findtext("play/mute")=="palm"
    if tag=="ghost": assert n.find("notehead").get("parentheses")=="yes"
    for prefix,path in (("slide-","notations/slide"),("tie-","notations/tied")):
        if tag.startswith(prefix):
            assert n.find(path).get("type")==tag[len(prefix):]
            assert n.find(path).get("number")==str(rec["group"])
bass_sha=None
for name in measurements:
    with wave.open(str(ROOT/name),"rb") as f:
        assert (f.getnchannels(),f.getsampwidth(),f.getframerate(),f.getnframes(),f.getcomptype())==(1,2,RATE,FRAMES,"NONE")
    measurements[name]["sha256"]=hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
assert len({x["sha256"] for x in measurements.values()})==2
report=dict(duration_s=FRAMES/RATE, frame_count=FRAMES, sample_rate=RATE, sample_width_bits=16,
            channels=1, note_events=len(notes), technique_event_counts=dict(collections.Counter(n["technique"] for n in notes)),
            audio=measurements, checks=["wave format / duration","distinct tracks / headroom","each MusicXML measure sums to four beats","MusicXML round-trip XML parse: event IDs, pitch, fret, duration, slide/tie pairing and mute/ghost fields"])
(ROOT/"verify.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
print(json.dumps(report,ensure_ascii=False,indent=2))
