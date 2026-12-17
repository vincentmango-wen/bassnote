const bassOpen={E:28,A:33,D:38,G:43};
const allowable = new Set(['id','onset','duration','string','fret','palm','dead','slide']);
const copy = (x) => structuredClone(x);
const freeze = (x) => {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    for (const v of Object.values(x)) freeze(v);
    Object.freeze(x);
  }
  return x;
};
const need=(check,message)=>{if(!check)throw Error(message);};
const make=(id,measure,onset,string,fret,dead=false)=>({
  id,measure,onset,duration:240,string,fret:dead?null:fret,pitch:dead?null:bassOpen[string]+fret,palm:false,dead,slide:null,
});
export const sample=freeze([
 make('12-1',12,0,'E',12), make('12-2',12,240,'E',13),
 make('12-3',12,480,'A',3),make('12-4',12,720,'A',5),
 make('12-5',12,960,'E',0,true), make('16-1',16,0,'E',0)
]);
export function textExample(text,scope){
 if(text==='第 12 小節第 3 個音改成滑到第 5 格'){
   return {edits:[{id:'12-3',slide:{to:'12-4',fret:5}}]};
 }
 if(text==='這段改成掌根悶音'){
   need(scope.selected?.length,'clarify: select notes first');
   return {edits:scope.selected.map(id=>({id,palm:true}))};
 }
 throw Error('clarify: this is a fixture, not a live language model');
}
function bars(scope){
 const v=scope.measures??[scope.measure];
 need(Array.isArray(v)&&v.length>=1&&v.length<=4&&v.every(n=>Number.isSafeInteger(n)&&n>0),'scope at most 4 bars');
 return new Set(v);
}
function derive(n){
 need(Object.hasOwn(bassOpen,n.string),'invalid string');
 need(typeof n.palm==='boolean'&&typeof n.dead==='boolean','invalid articulation');
 need(Number.isInteger(n.onset)&&n.onset>=0&&Number.isInteger(n.duration)&&n.duration>0&&n.onset+n.duration<=1920,'invalid timing');
 if(n.dead){
   need(!n.palm&&n.slide===null,'dead note cannot carry pitched techniques');
   n.fret=null;n.pitch=null;
 }else{
   need(Number.isInteger(n.fret)&&n.fret>=0&&n.fret<=24,'invalid fret');
   n.pitch=bassOpen[n.string]+n.fret;
 }
}
function validateAll(notes){
 const prev=new Map();
 const byId=new Map(notes.map(n=>[n.id,n]));
 for(const n of notes){
   if(n.slide!==null){
     need(n.slide&&Object.keys(n.slide).length===2&&typeof n.slide.to==='string'&&Number.isInteger(n.slide.fret),'invalid slide shape');
     const tgt=byId.get(n.slide.to);
     need(tgt&&!tgt.dead&&(tgt.measure>n.measure||(tgt.measure===n.measure&&tgt.onset>n.onset)),'invalid slide target');
     need(tgt.string===n.string,'slide must stay on same string');
     need(tgt.fret===n.slide.fret&&n.fret!==tgt.fret,'invalid slide target fret');
   }
 }
 for(const n of [...notes].sort((a,b)=>a.measure-b.measure||a.onset-b.onset)){
   const key=n.measure;
   need(n.onset>=(prev.get(key)??0),'overlap in this monophonic trial');
   prev.set(key,n.onset+n.duration);
 }
}
export function makeStore(notes){
 const original=freeze(copy(notes));
 let current=original, revision=0;
 const previous=[],next=[],pending=new WeakMap();
 const snapshot=(n)=>({rev:revision,notes:copy(n)});
 const view=()=>snapshot(current);
 return {
  read:view, original:()=>({rev:0,notes:copy(original)}),
  preview(payload,scope){
   const changes=payload.edits;const allowed=bars(scope);
   need(Array.isArray(changes)&&changes.length>0&&changes.length<=32,'invalid edit count');
   const updated=copy(current), byId=new Map(updated.map(n=>[n.id,n])), touched=new Set();
   for(const e of changes){
     need(e&&Object.keys(e).length>1&&Object.keys(e).every(k=>allowable.has(k)),'invalid edit shape');
     const n=byId.get(e.id);
     need(n&&allowed.has(n.measure)&&(!scope.selectionOnly||scope.selected?.includes(n.id)),'out of scope');
     need(!touched.has(n.id),'duplicate edit'); touched.add(n.id);
     Object.assign(n,copy(e));derive(n);
   }
   validateAll(updated);
   const diff=updated.flatMap((after,i)=>JSON.stringify(after)===JSON.stringify(current[i])?[]:[{id:after.id,before:copy(current[i]),after:copy(after)}]);
   need(diff.length,'no actual change');
   const box=freeze({rev:revision,diff});
   pending.set(box,freeze(updated));
   return box;
  },
  accept(box,confirmed){
    need(box&&pending.has(box),'unknown proposal');
    const stored=pending.get(box);pending.delete(box);
    need(box.rev===revision,'stale proposal');
    if(confirmed!==true)return view();
    previous.push(current);current=stored;next.length=0;revision++;
    return view();
  },
  undo(){need(previous.length,'nothing to undo');next.push(current);current=previous.pop();revision++;return view();},
  redo(){need(next.length,'nothing to redo');previous.push(current);current=next.pop();revision++;return view();},
 };
}
