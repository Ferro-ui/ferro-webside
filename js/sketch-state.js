// Older sketches (share links) carry choices the sketch no longer offers. The building is now described as
// sandwich panels on walls and roof, and the visitor writes anything else in one comment.
const ferroSketchState=(()=>{
  const envelope={wall:'horizontal',cover:'sandwich'};
  // Separate comments from older sketches, in the order they used to be printed.
  const oldNotes=['projectNote','envelopeNote','planNote'];
  const LIMIT=3000;
  function comment(saved) {
    if(typeof saved?.comment==='string') return saved.comment.slice(0,LIMIT);
    return oldNotes.map(name=>typeof saved?.[name]==='string'?saved[name].trim():'').filter(Boolean).join('\n\n').slice(0,LIMIT);
  }
  // Pure: what an older sketch means today. Unknown or removed fields are dropped; nothing throws.
  function migrate(saved) {
    const out={...(saved && typeof saved==='object'?saved:{})};
    for(const name of [...oldNotes,'cold']) delete out[name];
    Object.assign(out,envelope);
    out.comment=comment(saved);
    return out;
  }
  return {envelope,comment,migrate,LIMIT};
})();
