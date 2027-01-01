// Ordered pairs first. Each new level adds one choice. Every other level
// also asks the player to remember one more step. No tempo changes here.
export const LEVELS = Object.freeze([2,2,3,3,4,4,5,5,6].map((size,i) =>
  Object.freeze({pool:i+2,size})));

export function ladderProblem(rule) {
  const within = (value,min,max) => Number.isSafeInteger(value) && value>=min && value<=max;
  if (!rule || typeof rule !== 'object' || Array.isArray(rule) ||
      !within(rule.pool,2,10) || !within(rule.size,2,10) ||
      !['rise','order','return'].includes(rule.kind) ||
      (rule.start !== null && !within(rule.start,0,127)) || !within(rule.rank,0,10*9**9))
    return 'Choose 2–10 notes, 2–10 steps, a valid starting pitch and a supported order.';
  if (rule.kind !== 'return' && rule.size > rule.pool)
    return 'Choose more notes, fewer steps or allow notes to come back.';
  return null;
}

// Count completions of a prefix. A bit represents one distinct pitch.
// A returning walk needs only its last pitch, and rising combinations
// need no mask either. At most 10 × 9^9 results fit exactly in a Number.
export function phraseSpace(pitches, rule, maxLeap, fixed = []) {
  const problem = ladderProblem(rule);
  if (problem) throw Error(problem);
  const {kind,size,pool} = rule;
  if (pitches.length !== pool || pitches.some((p,i)=>!Number.isInteger(p) ||
      p<0 || p>127 || (i && p<=pitches[i-1])) ||
      !Number.isInteger(maxLeap) || maxLeap<0 || maxLeap>36)
    throw Error('Use distinct pitches in ascending order and a valid maximum jump.');
  const memo = new Map();
  function allowed(i, step, last, mask) {
    if (fixed[step] != null && fixed[step] !== i) return false;
    if (last!==-1 && (last===i || Math.abs(pitches[last]-pitches[i]) > maxLeap)) return false;
    if (kind==='rise') return i>last;
    return !(mask & (1<<i));
  }
  const include = (mask,i) => kind==='order' ? mask | (1<<i) : 0;
  function ways(step,last,mask) {
    if (step===size) return 1;
    const key = (step*11+last+1)*1024+mask;
    if (memo.has(key)) return memo.get(key);
    let count = 0;
    for (let i=0;i<pool;i++) {
      if (allowed(i,step,last,mask)) count += ways(step+1,i,include(mask,i));
    }
    memo.set(key,count);
    return count;
  }
  const total = ways(0,-1,0);
  // One-based rank. Begin new levels with the high notes so the first
  // example changes even when the previous level had the same length.
  // Traversal order rotates only. Each branch still appears exactly once.
  function at(rank, introduce = false) {
    if (!Number.isSafeInteger(rank) || rank<1 || rank>total)
      throw Error('Choose a pattern number in this level.');
    const result = [];
    let last = -1, mask = 0;
    for (let step=0;step<size;step++) {
      const start = introduce ? (pool - (size-step)%pool)%pool : 0;
      for (let offset=0;offset<pool;offset++) {
        const i=(offset+start)%pool;
        if (!allowed(i,step,last,mask)) continue;
        const next = include(mask,i), count = ways(step+1,i,next);
        if (rank > count) { rank -= count; continue; }
        result.push(i);
        last = i;
        mask = next;
        break;
      }
    }
    return result;
  }
  return {total,at};
}
