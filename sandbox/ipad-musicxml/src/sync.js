// Only synthetic labels reach this in-memory destination. There is no transport.
export class MemorySync {
  #current;
  #accepted = new Map();
  constructor(payload) { this.#current = {revision:0,payload}; }
  read() { return {...this.#current}; }
  apply({id,expected,payload}) {
    const prior=this.#accepted.get(id);
    if(prior) return prior.expected===expected && prior.payload===payload ?
      {status:'replayed',revision:prior.revision} : {status:'id-mismatch',revision:this.#current.revision};
    if(expected!==this.#current.revision) return {status:'conflict',revision:this.#current.revision};
    const revision=expected+1;
    this.#current={revision,payload};
    this.#accepted.set(id,{expected,payload,revision});
    return {status:'accepted',revision};
  }
}
export function exercise(mode) {
  const target=new MemorySync('synthetic baseline');
  const operation={id:'this-device',expected:0,payload:'synthetic local snapshot'};
  if(mode==='conflict') target.apply({id:'other-device',expected:0,payload:'synthetic competing snapshot'});
  else target.apply(operation); // The first receipt is deliberately ignored.
  return target.apply(operation);
}
