// Older sketches (share links) carry choices the sketch no longer offers. Walls are sandwich panels, the roof is
// either TRP with roofing or a sandwich roof, and the visitor writes anything else in one comment.
const ferroSketchState=(()=>{
  const envelope={wall:'horizontal'};
  // The roof build-up: its value in the sketch and how the summary names it.
  const covers={membrane:'TRP + taktekking',sandwich:'Sandwichpanel (SW)'};
  const coverDefault='membrane';
  // «TRP uten taktekking» and «Annen løsning» are no longer offered; both read as TRP with roofing.
  const cover=saved=>Object.hasOwn(covers,saved?.cover)?saved.cover:coverDefault;
  // Separate comments from older sketches, in the order they used to be printed.
  const oldNotes=['projectNote','envelopeNote','planNote'];
  const LIMIT=3000;
  function comment(saved) {
    if(typeof saved?.comment==='string') return saved.comment.slice(0,LIMIT);
    return oldNotes.map(name=>typeof saved?.[name]==='string'?saved[name].trim():'').filter(Boolean).join('\n\n').slice(0,LIMIT);
  }
  // A side wing (sidefløy) from an older sketch is a building part of its own today: same size and place,
  // flat roof, standing against the same wall of the main building. Terraces and balconies stay as they are.
  function wings(saved,out) {
    const parts=saved?.parts, L=saved?.length, W=saved?.width;
    if(!parts || typeof parts!=='object' || !(L>0 && W>0)) return;
    const list=Array.isArray(out.bodies)?out.bodies.slice():[], keep={};
    let id=Math.max(1,...list.map(b=>b?.id).filter(Number.isInteger))+1;
    const round=n=>Math.round(n*1000)/1000;
    for(const [side,s] of Object.entries(parts)) {
      if(s?.type!=='wing') {keep[side]=s;continue;}
      if(!['sideA','sideB','front','back'].includes(side) || ![s.share,s.position,s.depth,s.height].every(Number.isFinite)) continue;
      const span=side.startsWith('side')?L:W, along=span*Math.max(.05,Math.min(1,s.share)), start=(span-along)*Math.max(0,Math.min(1,s.position));
      list.push({id:id++,existing:false,attach:{to:1,side,offset:round(start)},turn:side.startsWith('side')?0:1,
        length:round(along),width:round(s.depth),height:round(s.height),roof:'flat',cover:out.cover,wallColor:saved.wallColor,openings:[]});
    }
    out.parts=keep;
    if(list.length) out.bodies=list;
  }
  // Pure: what an older sketch means today. Unknown or removed fields are dropped; nothing throws.
  // A roof colour from an older sketch is dropped: the roof is always drawn dark.
  // Sketches saved before windows sat 0,9 m above the floor by default: a window without a chosen sill keeps the place
  // it had then (half way up the wall, on the base wall at least), so an old link opens unchanged.
  const VERSION=3;
  function oldSills(part,fallback={}) {
    const h=Number.isFinite(part?.height)?part.height:fallback.height;
    const base=(part?.base ?? fallback.base)!==false && part?.existing!==true;
    if(!Array.isArray(part?.openings) || !(h>0)) return;
    part.openings=part.openings.map(g=>{
      if(!g || g.type!=='window' || Number.isFinite(g.sill) || !(g.height>0)) return g;
      const middle=Math.max(0,(h-g.height)*.5);
      return {...g,sill:Math.round((base?Math.max(middle,Math.min(.9,Math.max(0,h-g.height))):middle)*1000)/1000};
    });
  }
  function migrate(saved) {
    const out={...(saved && typeof saved==='object'?saved:{})};
    if(out.sketchVersion!==VERSION) {
      oldSills(out);
      if(Array.isArray(out.bodies)) out.bodies=out.bodies.map(b=>{const c={...b};oldSills(c,out);return c;});
    }
    for(const name of [...oldNotes,'cold','roofColor']) delete out[name];
    Object.assign(out,envelope);
    out.cover=cover(saved);
    out.comment=comment(saved);
    wings(saved,out);
    return out;
  }
  // Undo: a deep copy of every building part as it is now, and putting such a copy back into the same list
  // (the list object is kept, so whoever holds it sees the old parts again). One step back is all the editor keeps.
  const snapshot=bodies=>JSON.parse(JSON.stringify(bodies));
  function restore(bodies,snap) {
    bodies.splice(0,bodies.length,...JSON.parse(JSON.stringify(snap)));
    return bodies;
  }
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  return {VERSION,envelope,covers,coverDefault,cover,comment,migrate,LIMIT,snapshot,restore,same};
})();
