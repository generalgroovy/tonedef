// Single tones only. A reproducible fixture for comparing detector versions.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { makeDetector, hzFor, centsFrom } = await import(
  pathToFileURL(path.resolve(process.argv[2] || '.', 'src/pitch.js'))
);
let seed=418;
const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1);
for (const [label,base,second,third,floor] of [
  ['regular',1,.5,.18,.005],['strong second',.16,1,.12,.005],
  ['strong third',.22,.1,1,.005],['noisy',1,.4,.19,.04],
  ['sine',1,0,0,0],
]) {
  const count={samples:0,within10:0,wrongOctave:0,unreadable:0};
  for (const rate of [44100,48000,96000]) {
    const {size,detect}=makeDetector(rate);
    for(let midi=23;midi<=88;midi++) {
      const detune=(midi%5-2)*11;
      const hz=hzFor(midi+detune/100);
      const data=Float32Array.from({length:size}, (_,i)=>{
        const t=i/rate, angle=t*hz*2*Math.PI;
        return .14*Math.exp(-2*t)*(base*Math.sin(angle+.17)+second*Math.sin(2*angle+.21)+third*Math.sin(3*angle)) + noise()*floor;
      });
      const value=detect(data);
      count.samples++;
      if (value==null) count.unreadable++;
      else {
        const error=Math.abs(centsFrom(value,midi)-detune);
        if (error<=10) count.within10++;
        if (Math.abs(error-1200)<20) count.wrongOctave++;
      }
    }
  }
  console.log(label,JSON.stringify(count));
}
