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
  // Pure: what an older sketch means today. Unknown or removed fields are dropped; nothing throws.
  // A roof colour from an older sketch is dropped: the roof is always drawn dark.
  function migrate(saved) {
    const out={...(saved && typeof saved==='object'?saved:{})};
    for(const name of [...oldNotes,'cold','roofColor']) delete out[name];
    Object.assign(out,envelope);
    out.cover=cover(saved);
    out.comment=comment(saved);
    return out;
  }
  return {envelope,covers,coverDefault,cover,comment,migrate,LIMIT};
})();
