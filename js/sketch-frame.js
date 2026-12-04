// The steel frame of the principle sketch: where the frames, gable columns and bracing go, and the axis grid that names them.
// Rules: frames along the length and gable columns across the width are evenly spaced, never more than 6 m apart,
// so there is never a lone short end bay. Bracing sits in an end bay, one braced bay per started 30 m of length,
// spread from one end to the other. Axis numbers follow the frames (1, 2, 3 …), letters follow the column lines
// across the width (A at Langside A, then B, C …).
// A body may carry its own bay lengths along the length (bays): they replace the even spacing while they add up to the length.
const ferroFrame=(()=>{
  const MAX=6, BRACE=30, MIN_BAY=2, MAX_BAY=8, TOL=.02, MAX_LIST=80;
  // Number of equal bays for a span: as few as possible without going over 6 m.
  const count=span=>Math.max(1,Math.ceil(span/MAX-1e-9));
  const lines=span=>{const n=count(span);return Array.from({length:n+1},(_,i)=>span*i/n);};
  // 0 → A, 25 → Z, 26 → AA.
  function letter(i) {
    let s='';
    for(let n=i+1;n>0;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s;
    return s;
  }
  const round2=n=>Math.round(n*100)/100;
  // The visitor's own bays along the length: 1–80 numbers of 2–8 m that add up to the length (within 2 cm), else null.
  function custom(model) {
    const list=model && model.bays;
    if(!Array.isArray(list) || list.length<1 || list.length>MAX_LIST) return null;
    if(!list.every(n=>typeof n==='number' && Number.isFinite(n) && n>=MIN_BAY-1e-9 && n<=MAX_BAY+1e-9)) return null;
    const out=list.map(round2);
    return Math.abs(out.reduce((a,b)=>a+b,0)-model.length)<=TOL+1e-9?out:null;
  }
  // The bays along the length: the custom ones, or the even ones.
  function spacing(model) {
    const own=custom(model);
    if(own) return own;
    const l=lines(model.length);
    return l.slice(1).map((x,i)=>x-l[i]);
  }
  function grid(model) {
    const own=custom(model);
    let frames;
    if(own) {
      let sum=0;
      frames=[0,...own.map(b=>Math.round((sum+=b)*1000)/1000)];
      frames[frames.length-1]=model.length;
    } else frames=lines(model.length);
    const columns=lines(model.width);
    return {
      frames, columns,
      numbers:frames.map((at,i)=>({at,label:String(i+1)})),
      // Letters start at Langside A (y = width) and run towards Langside B (y = 0).
      letters:columns.map((_,i)=>({at:columns[columns.length-1-i],label:letter(i)}))
    };
  }
  // Indices of the braced bays (0 is the bay between frame 1 and 2).
  function braced(model) {
    const bays=spacing(model).length, want=Math.min(bays,Math.max(1,Math.ceil(model.length/BRACE-1e-9)));
    if(want===1) return [0];
    const set=new Set();
    for(let k=0;k<want;k++) set.add(Math.round(k*(bays-1)/(want-1)));
    return [...set].sort((a,b)=>a-b);
  }
  // «5,4 + 2x6 + 5,4» → [5.4,6,6,5.4]. Separators + ; or space, comma or dot decimals, 3x6 repeats. Empty → [], nonsense → null.
  function parse(text) {
    const t=String(text ?? '').trim();
    if(!t) return [];
    const out=[];
    for(const part of t.split(/[+;\s]+/).filter(Boolean)) {
      const m=part.match(/^(?:(\d+)[x×*])?(\d+(?:[.,]\d+)?)$/i);
      if(!m) return null;
      const n=Number(m[2].replace(',','.')), times=m[1]?Number(m[1]):1;
      if(!Number.isFinite(n) || times<1 || out.length+times>MAX_LIST) return null;
      for(let i=0;i<times;i++) out.push(n);
    }
    return out;
  }
  const fmt=n=>String(round2(n)).replace('.',',');
  // [5.4,6,6,5.4] → «5,4 + 6 + 6 + 5,4».
  const format=bays=>bays.map(fmt).join(' + ');
  // '' when the list fits the length, else what is wrong with it, in Norwegian.
  function problem(list,length) {
    if(!list.every(n=>Number.isFinite(n) && n>=MIN_BAY-1e-9 && n<=MAX_BAY+1e-9)) return 'Hver akseavstand må være mellom '+MIN_BAY+' og '+MAX_BAY+' m.';
    const sum=list.reduce((a,b)=>a+b,0);
    if(Math.abs(sum-length)>TOL+1e-9) return 'Summen er '+fmt(sum)+' m, men lengden er '+fmt(length)+' m.';
    return '';
  }
  return {MAX,BRACE,MIN_BAY,MAX_BAY,TOL,count,lines,letter,custom,spacing,grid,braced,parse,format,problem};
})();
