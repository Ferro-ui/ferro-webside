// A mezzanine, a room on an upper storey and a loft are reached by a straight stair, placed by itself at the edge of the
// platform: it stands on the floor below, square to one edge, and climbs towards it. A stair goes where it stays inside the
// part and clear of the rooms on the floor it stands on; edges that face into the hall are tried first. Pure: no DOM.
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
    const L=model.length, W=model.width, out=[], done=new Set();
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
      const spot=candidates(r,length).find(s=>s.x>=-1e-6 && s.y>=-1e-6 && s.x+s.w<=L+1e-6 && s.y+s.d<=W+1e-6 &&
        !blockers.some(q=>ferroRooms.overlaps(q,s)));
      out.push(spot?{...spot,to:r.id,level:r.level,from:floor,rise}:{to:r.id,level:r.level,from:floor,rise,missing:true});
    }
    return out;
  }
  function touching(a,b) {
    const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), oy=Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y);
    return (ox>=-1e-6 && oy>1e-6) || (oy>=-1e-6 && ox>1e-6);
  }
  // Places along each edge, outside the platform; up: the way the stair climbs. First square to the edge, climbing
  // straight onto it; then along the edge, ending beside a corner of the platform, for a platform too near a wall for that.
  function candidates(r,length) {
    const out=[], at=(lo,hi)=>[lo+.1,(lo+hi)/2-WIDTH/2,hi-WIDTH-.1].filter(v=>v>=lo-1e-6 && v+WIDTH<=hi+1e-6);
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
    return out.map(s=>({...s,x:Math.round(s.x*1000)/1000,y:Math.round(s.y*1000)/1000}));
  }
  return {WIDTH,RISE,GOING,risers,run,sides,from,place};
})();
