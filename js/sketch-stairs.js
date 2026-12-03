// A mezzanine, a room on an upper storey and a loft are reached by a straight stair, placed by itself at the edge of the
// platform: it stands on the floor below, square to one edge, and climbs towards it. A stair goes where it stays inside the
// part and clear of the rooms on the floor it stands on and of the doors and gates in the outer walls; edges that face into
// the hall are tried first, then along an edge, then inside the platform along a free edge, through an opening in its floor
// (inside: true). A loft is reached towards its ridge or a gable, where there is headroom. Pure: no DOM.
const ferroStairs = (() => {
  const WIDTH=1;
  // Steps no higher than 18 cm and 25 cm deep: risers(rise) steps climb over one tread fewer, so that is the run.
  const RISE=.18, GOING=.25;
  const risers=rise=>Math.max(2,Math.ceil(rise/RISE-1e-9));
  const run=rise=>Math.max(1.2,Math.ceil((risers(rise)-1)*GOING*10-1e-9)/10);
  const sides={y1:'langside A',y0:'langside B',x0:'fremre gavl',x1:'bakre gavl'};
  // The level a stair to this level stands on.
  const from=level=>level==='third'?'second':'ground';
  // One stair per platform. Rooms side by side on an upper storey share one stair.
  function place(model) {
    const rooms=(model.rooms || []).filter(r=>r.level!=='ground' && ferroRooms.allowed(model,r.level));
    const L=model.length, W=model.width, out=[], done=new Set(), doors=doorways(model);
    for(const r of rooms.slice().sort((a,b)=>ferroRooms.area(b)-ferroRooms.area(a))) {
      if(done.has(r.id)) continue;
      // Rooms of a storey that touch this one are reached through it.
      if(r.level!=='deck' && r.level!=='loft') {
        const group=[r];
        for(let k=0;k<group.length;k++) for(const q of rooms) if(q.level===r.level && !group.includes(q) && touching(group[k],q)) group.push(q);
        group.forEach(q=>done.add(q.id));
      } else done.add(r.id);
      const rise=ferroRooms.floorHeight(model,r.level,r), length=run(rise), floor=from(r.level);
      const blockers=[...(model.rooms || []).filter(q=>q.level===floor),...out.filter(s=>s.from===floor && !s.missing)];
      const spot=candidates(r,length,model).find(s=>s.x>=-1e-6 && s.y>=-1e-6 && s.x+s.w<=L+1e-6 && s.y+s.d<=W+1e-6 &&
        !blockers.some(q=>ferroRooms.overlaps(q,s)) && !doors.some(q=>ferroRooms.overlaps(q,s)) &&
        // A stair through the floor of the platform stays clear of the other platforms of that level.
        (!s.inside || !(model.rooms || []).some(q=>q.id!==r.id && q.level===r.level && ferroRooms.overlaps(q,s))));
      out.push(spot?{...spot,to:r.id,level:r.level,from:floor,rise}:{to:r.id,level:r.level,from:floor,rise,missing:true});
    }
    return out;
  }
  // The floor in front of each door and gate in the outer walls, 1,2 m deep: no stair stands there.
  function doorways(model) {
    if(!Array.isArray(model.openings) || typeof ferroOpenings==='undefined') return [];
    const D=1.2, L=model.length, W=model.width;
    return ferroOpenings.layout(model).placed.filter(o=>o.type!=='window' && o.bottom<.5).map(o=>({
      front:{x:0,y:o.start,w:D,d:o.end-o.start},back:{x:L-D,y:o.start,w:D,d:o.end-o.start},
      sideB:{x:o.start,y:0,w:o.end-o.start,d:D},sideA:{x:o.start,y:W-D,w:o.end-o.start,d:D}})[o.wall]);
  }
  function touching(a,b) {
    const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y);
    return (ox>=-1e-6 && oy>1e-6) || (oy>=-1e-6 && ox>1e-6);
  }
  // Places along each edge, outside the platform; up: the way the stair climbs. First square to the edge, climbing
  // straight onto it; then along the edge, ending beside a corner of the platform, for a platform too near a wall for that.
  function candidates(r,length,model) {
    const out=[], at=(lo,hi)=>[lo+.1,(lo+hi)/2-WIDTH/2,hi-WIDTH-.1].filter(v=>v>=lo-1e-6 && v+WIDTH<=hi+1e-6);
    const round=v=>Math.round(v*1000)/1000;
    if(r.level==='loft') {
      // Up through the loft floor beside a gable, arriving at the ridge where the headroom is; else from a gable end.
      // Along the ridge, through an opening in the loft floor, up towards a gable; then across, arriving at the ridge;
      // then outside the loft at a gable end. The opening is always under the ridge, where there is headroom.
      const ridge=model.width/2;
      if(length<=r.w-.2) out.push({x:r.x+.1,y:ridge-WIDTH/2,w:length,d:WIDTH,up:'x-',edge:'x0',inside:true},{x:r.x+r.w-.1-length,y:ridge-WIDTH/2,w:length,d:WIDTH,up:'x+',edge:'x1',inside:true});
      for(const x of [r.x+.1,r.x+r.w-.1-WIDTH]) out.push({x,y:ridge-length,w:WIDTH,d:length,up:'y+',edge:'x0',inside:true},{x,y:ridge,w:WIDTH,d:length,up:'y-',edge:'x0',inside:true});
      for(const t of at(r.y,r.y+r.d)) out.push({x:r.x+r.w,y:t,w:length,d:WIDTH,up:'x-',edge:'x1'},{x:r.x-length,y:t,w:length,d:WIDTH,up:'x+',edge:'x0'});
      return out.map(s=>({...s,x:round(s.x),y:round(s.y)}));
    }
    for(const edge of ['y1','x1','y0','x0']) for(const t of edge[0]==='y'?at(r.x,r.x+r.w):at(r.y,r.y+r.d)) {
      const s=edge==='y1'?{x:t,y:r.y+r.d,w:WIDTH,d:length,up:'y-'}:edge==='y0'?{x:t,y:r.y-length,w:WIDTH,d:length,up:'y+'}:
        edge==='x1'?{x:r.x+r.w,y:t,w:length,d:WIDTH,up:'x-'}:{x:r.x-length,y:t,w:length,d:WIDTH,up:'x+'};
      out.push({...s,edge});
    }
    for(const edge of ['y1','y0','x1','x0']) {
      const band=edge==='y1'?r.y+r.d:edge==='y0'?r.y-WIDTH:edge==='x1'?r.x+r.w:r.x-WIDTH;
      if(edge[0]==='y') out.push({x:r.x,y:band,w:length,d:WIDTH,up:'x-',edge},{x:r.x+r.w-length,y:band,w:length,d:WIDTH,up:'x+',edge});
      else out.push({x:band,y:r.y,w:WIDTH,d:length,up:'y-',edge},{x:band,y:r.y+r.d-length,w:WIDTH,d:length,up:'y+',edge});
    }
    // Inside the platform along a free edge, through an opening in its floor, arriving at the far end of the opening.
    for(const edge of ['y1','y0','x1','x0']) {
      const band=edge==='y1'?r.y+r.d-WIDTH-.1:edge==='y0'?r.y+.1:edge==='x1'?r.x+r.w-WIDTH-.1:r.x+.1;
      if(edge[0]==='y' && length<=r.w-.2) out.push({x:r.x+.1,y:band,w:length,d:WIDTH,up:'x+',edge,inside:true},{x:r.x+r.w-.1-length,y:band,w:length,d:WIDTH,up:'x-',edge,inside:true});
      if(edge[0]==='x' && length<=r.d-.2) out.push({x:band,y:r.y+.1,w:WIDTH,d:length,up:'y+',edge,inside:true},{x:band,y:r.y+r.d-.1-length,w:WIDTH,d:length,up:'y-',edge,inside:true});
    }
    return out.map(s=>({...s,x:Math.round(s.x*1000)/1000,y:Math.round(s.y*1000)/1000}));
  }
  return {WIDTH,RISE,GOING,risers,run,sides,from,place};
})();
