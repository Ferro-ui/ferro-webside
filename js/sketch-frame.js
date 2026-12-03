// The steel frame of the principle sketch: where the frames, gable columns and bracing go, and the axis grid that names them.
// Rules: frames along the length and gable columns across the width are evenly spaced, never more than 6 m apart,
// so there is never a lone short end bay. Bracing sits in an end bay, one braced bay per started 30 m of length,
// spread from one end to the other. Axis numbers follow the frames (1, 2, 3 …), letters follow the column lines
// across the width (A at Langside A, then B, C …).
const ferroFrame=(()=>{
  const MAX=6, BRACE=30;
  // Number of equal bays for a span: as few as possible without going over 6 m.
  const count=span=>Math.max(1,Math.ceil(span/MAX-1e-9));
  const lines=span=>{const n=count(span);return Array.from({length:n+1},(_,i)=>span*i/n);};
  // 0 → A, 25 → Z, 26 → AA.
  function letter(i) {
    let s='';
    for(let n=i+1;n>0;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s;
    return s;
  }
  function grid(model) {
    const frames=lines(model.length), columns=lines(model.width);
    return {
      frames, columns,
      numbers:frames.map((at,i)=>({at,label:String(i+1)})),
      // Letters start at Langside A (y = width) and run towards Langside B (y = 0).
      letters:columns.map((_,i)=>({at:columns[columns.length-1-i],label:letter(i)}))
    };
  }
  // Indices of the braced bays (0 is the bay between frame 1 and 2).
  function braced(model) {
    const bays=count(model.length), want=Math.min(bays,Math.max(1,Math.ceil(model.length/BRACE-1e-9)));
    if(want===1) return [0];
    const set=new Set();
    for(let k=0;k<want;k++) set.add(Math.round(k*(bays-1)/(want-1)));
    return [...set].sort((a,b)=>a-b);
  }
  return {MAX,BRACE,count,lines,letter,grid,braced};
})();
