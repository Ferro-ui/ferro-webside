// Rooms are free rectangles inside one building part, on one level: {id, level, x, y, w, d, name, use, height?, insulation?}.
// Metres in the part's own plan: x along its length from Fremre gavl, y across it from Langside B.
// Rooms on the same level may touch but never overlap, and they stay inside the part. Whatever floor of the ground level
// no room covers is the open hall. A mezzanine is a platform on its own level (height: its deck height), a loft lies on the
// wall tops under a gable roof. Pure geometry: no DOM.
const ferroRooms=(()=>{
  const titles={ground:'1. etasje',deck:'Mesanin',second:'2. etasje',third:'3. etasje',loft:'Loft'};
  const order=Object.keys(titles);
  const storeys=['ground','second','third'];
  const uses=['Verksted','Lager','Kontor','Produksjon','Butikk','Annet'];
  const insulations=['Avklares','Isolert','Uisolert'];
  const palette={Verksted:'#7ab0cb',Lager:'#afc6ac',Kontor:'#dfbd8c',Produksjon:'#c4add1',Butikk:'#d8a6a0',Annet:'#c9cfd4'};
  const upperColors={deck:'#d3b789',loft:'#b6ced9'};
  // A storey needs 2.5 m of wall height: two storeys need 5 m, three 7.5 m.
  const STOREY=2.5, MIN=1, STEP=.1, SNAP=.3, MAX=60, EPS=1e-6;
  const round=n=>Math.round(n*1000)/1000;
  const grid=n=>Math.round(n/STEP)*STEP;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const area=r=>r.w*r.d;
  const ridgeRise=model=>model.ridgeRise ?? Math.min(model.width*.14,model.height*.55);
  const color=item=>upperColors[item.level] || palette[item.use] || palette.Annet;
  // The name a room goes by: its own name, else what it is used for. A mezzanine and a loft are called that.
  const label=item=>item.name?.trim() || (item.level==='deck'?'Mesanin':item.level==='loft'?'Loft':item.use);
  // The names rooms are shown with: rooms of one part that would share a name are numbered in the order they were made
  // («Kontor 1», «Kontor 2»). Returns a function from a room (or its id) to its name.
  function names(rooms=[]) {
    const count=new Map(), seen=new Map(), out=new Map();
    for(const r of rooms) count.set(label(r),(count.get(label(r)) || 0)+1);
    for(const r of rooms) {
      const base=label(r);
      if(count.get(base)<2) {out.set(r.id,base);continue;}
      const k=(seen.get(base) || 0)+1;seen.set(base,k);out.set(r.id,base+' '+k);
    }
    return r=>out.get(typeof r==='object'?r?.id:r) ?? (typeof r==='object' && r?label(r):'');
  }
  // Whether the part can have anything on a level: a loft only under a gable roof, a storey only with the wall height for it.
  function allowed(model,level) {
    if(level==='ground' || level==='deck') return true;
    if(level==='loft') return model.roof==='gable';
    return model.height>=STOREY*(storeys.indexOf(level)+1)-EPS;
  }
  const storeyNeed=level=>STOREY*(storeys.indexOf(level)+1);
  const deckDefault=model=>Math.max(.5,Math.round(model.height/2*10)/10);
  // Floor height of a level. The upper storeys share the wall height evenly between the storeys in use.
  function floorHeight(model,level,item) {
    if(level==='ground') return 0;
    if(level==='deck') return Number.isFinite(item?.height)?item.height:deckDefault(model);
    if(level==='loft') return model.height;
    const n=(model.rooms || []).some(r=>r.level==='third')?3:2;
    return model.height*storeys.indexOf(level)/n;
  }
  // The room's own ceiling height above its floor, as drawn: what the visitor set, else up to the next storey or the wall top.
  function roomHeight(model,item) {
    if(item.level==='deck' || item.level==='loft') return null;
    const z=floorHeight(model,item.level);
    if(Number.isFinite(item.height)) return item.height;
    const next=storeys.slice(storeys.indexOf(item.level)+1).find(l=>(model.rooms || []).some(r=>r.level===l));
    // A room under a mezzanine reaches up to the deck.
    const decks=item.level==='ground'?(model.rooms || []).filter(r=>r.level==='deck' && overlaps(r,item)).map(r=>floorHeight(model,'deck',r)):[];
    return round(Math.min(next?floorHeight(model,next):model.height,...decks)-z);
  }
  const inside=(r,L,W)=>r.x>=-EPS && r.y>=-EPS && r.x+r.w<=L+EPS && r.y+r.d<=W+EPS;
  const overlaps=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>EPS && Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y)>EPS;
  const onLevel=(rooms,level,except)=>rooms.filter(r=>r.level===level && (except===undefined || r.id!==except));
  // True when item stands inside the part and clear of every other room on its level.
  function fits(model,rooms,item) {
    return inside(item,model.length,model.width) && !onLevel(rooms,item.level,item.id).some(r=>overlaps(r,item));
  }
  // Lines a moving room is drawn to: the outer walls, the edges of every other room of the part and its centre lines.
  function targets(model,rooms,id,axis) {
    const size=axis==='x'?model.length:model.width, out=[{at:0},{at:size},{at:size/2,centre:true}];
    for(const r of rooms) if(r.id!==id) out.push({at:axis==='x'?r.x:r.y},{at:axis==='x'?r.x+r.w:r.y+r.d});
    return out;
  }
  // A position along one axis for a room of this size: drawn to a line within 0.3 m, else on the 0.1 m grid.
  function snapPosition(pos,size,lines) {
    let best=null;
    for(const t of lines) for(const off of t.centre?[0,size,size/2]:[0,size]) {
      const d=Math.abs(pos+off-t.at);
      if(d<=SNAP+EPS && (!best || d<best.d-EPS)) best={d,pos:t.at-off};
    }
    return round(best?best.pos:grid(pos));
  }
  // An edge drawn to a line within 0.3 m, else on the 0.1 m grid.
  function snapEdge(pos,lines) {
    let best=null;
    for(const t of lines) {const d=Math.abs(pos-t.at);if(d<=SNAP+EPS && (!best || d<best.d-EPS)) best={d,at:t.at};}
    return round(best?best.at:grid(pos));
  }
  // The last value on the way from a value that fits (from) to the wanted one (to) that still fits, in 0.1 m steps.
  function reach(from,to,ok) {
    if(Math.abs(to-from)<EPS) return to;
    const dir=Math.sign(to-from), n=Math.min(4000,Math.ceil(Math.abs(to-from)/STEP-EPS));
    let best=from;
    for(let k=1;k<=n;k++) {
      const v=k===n?to:round(from+dir*k*STEP);
      if(!ok(v)) return best;
      best=v;
    }
    return best;
  }
  // Moves room id towards (x, y): snapped, kept inside the part, and stopped where it would run into another room.
  // Returns {x, y, blocked}; the rooms are not changed.
  function move(model,rooms,id,want) {
    const it=rooms.find(r=>r.id===id);
    if(!it) return null;
    const L=model.length, W=model.width;
    const x=round(clamp(snapPosition(want.x,it.w,targets(model,rooms,id,'x')),0,Math.max(0,L-it.w)));
    const y=round(clamp(snapPosition(want.y,it.d,targets(model,rooms,id,'y')),0,Math.max(0,W-it.d)));
    const at=(u,v)=>fits(model,rooms,{...it,x:u,y:v});
    // Along x first, then y, and the other way round: the one that gets closer wins, so a room slides along another.
    const a=reach(it.x,x,u=>at(u,it.y)), b=reach(it.y,y,v=>at(a,v));
    const c=reach(it.y,y,v=>at(it.x,v)), d=reach(it.x,x,u=>at(u,c));
    const [nx,ny]=Math.hypot(x-a,y-b)<=Math.hypot(x-d,y-c)+EPS?[a,b]:[d,c];
    return {x:nx,y:ny,blocked:Math.abs(nx-x)>EPS || Math.abs(ny-y)>EPS};
  }
  // Pulls one or two edges of room id: edges {x0, x1, y0, y1} give the wanted place of each moving edge.
  // At least 1 × 1 m, inside the part, snapped and stopped by other rooms. Returns {x, y, w, d, blocked}.
  function resize(model,rooms,id,edges) {
    const it=rooms.find(r=>r.id===id);
    if(!it) return null;
    const L=model.length, W=model.width;
    let r={x:it.x,y:it.y,w:it.w,d:it.d}, blocked=false;
    const ok=q=>fits(model,rooms,{...it,...q});
    const lines=axis=>targets(model,rooms,id,axis);
    if(Number.isFinite(edges.x1)) {
      const want=clamp(snapEdge(edges.x1,lines('x')),r.x+MIN,L), got=reach(r.x+r.w,want,v=>ok({...r,w:round(v-r.x)}));
      blocked||=Math.abs(got-want)>EPS;r.w=round(got-r.x);
    }
    if(Number.isFinite(edges.x0)) {
      const right=r.x+r.w, want=clamp(snapEdge(edges.x0,lines('x')),0,right-MIN), got=reach(r.x,want,v=>ok({...r,x:v,w:round(right-v)}));
      blocked||=Math.abs(got-want)>EPS;r.x=got;r.w=round(right-got);
    }
    if(Number.isFinite(edges.y1)) {
      const want=clamp(snapEdge(edges.y1,lines('y')),r.y+MIN,W), got=reach(r.y+r.d,want,v=>ok({...r,d:round(v-r.y)}));
      blocked||=Math.abs(got-want)>EPS;r.d=round(got-r.y);
    }
    if(Number.isFinite(edges.y0)) {
      const bottom=r.y+r.d, want=clamp(snapEdge(edges.y0,lines('y')),0,bottom-MIN), got=reach(r.y,want,v=>ok({...r,y:v,d:round(bottom-v)}));
      blocked||=Math.abs(got-want)>EPS;r.y=got;r.d=round(bottom-got);
    }
    return {...r,blocked};
  }
  // A free place for a w × d room on a level, as near as possible to the point near (metres), or null.
  // A size that does not fit anywhere is tried smaller, down to 1 × 1 m, unless shrink is false.
  function freeSpot(model,rooms,level,w,d,near=[0,0],shrink=true) {
    const L=model.length, W=model.width, same=onLevel(rooms,level);
    const sizes=(shrink?[[w,d],[Math.min(w,3),Math.min(d,3)],[2,2],[MIN,MIN]]:[[w,d]]).map(([a,b])=>[round(Math.min(a,L)),round(Math.min(b,W))]);
    for(const [sw,sd] of sizes) {
      const xs=new Set([0,round(L-sw),...same.flatMap(r=>[round(r.x+r.w),round(r.x-sw),r.x,round(r.x+r.w-sw)])]);
      const ys=new Set([0,round(W-sd),...same.flatMap(r=>[round(r.y+r.d),round(r.y-sd),r.y,round(r.y+r.d-sd)])]);
      let best=null;
      for(const x of xs) for(const y of ys) {
        const q={id:-1,level,x,y,w:sw,d:sd};
        if(!fits(model,same,q)) continue;
        const dx=Math.max(x-near[0],0,near[0]-x-sw), dy=Math.max(y-near[1],0,near[1]-y-sd), dist=Math.hypot(dx,dy);
        if(!best || dist<best.dist-EPS || (Math.abs(dist-best.dist)<EPS && (y<best.y-EPS || (Math.abs(y-best.y)<EPS && x<best.x)))) best={x,y,w:sw,d:sd,dist};
      }
      if(best) return {x:best.x,y:best.y,w:best.w,d:best.d};
    }
    return null;
  }
  // The roomiest free rectangle of a level (for the open hall's label), or null when the rooms cover it all.
  function largestFree(model,rooms,level='ground') {
    const L=model.length, W=model.width, same=onLevel(rooms,level);
    const xs=[...new Set([0,L,...same.flatMap(r=>[r.x,r.x+r.w])].map(round))].filter(v=>v>=0 && v<=L).sort((a,b)=>a-b);
    const ys=[...new Set([0,W,...same.flatMap(r=>[r.y,r.y+r.d])].map(round))].filter(v=>v>=0 && v<=W).sort((a,b)=>a-b);
    const free=ys.slice(0,-1).map((y,j)=>xs.slice(0,-1).map((x,i)=>{
      const c={x:(x+xs[i+1])/2,y:(y+ys[j+1])/2};
      return !same.some(r=>c.x>r.x && c.x<r.x+r.w && c.y>r.y && c.y<r.y+r.d);
    }));
    let best=null;
    for(let top=0;top<free.length;top++) {
      const open=xs.slice(0,-1).map(()=>true);
      for(let bottom=top;bottom<free.length;bottom++) {
        open.forEach((o,i)=>{open[i]=o && free[bottom][i];});
        const h=ys[bottom+1]-ys[top];
        for(let i=0;i<open.length;i++) {
          if(!open[i]) continue;
          let k=i;while(k+1<open.length && open[k+1]) k++;
          const w=xs[k+1]-xs[i];
          // A label needs room both ways: a long thin strip counts as no more than three times as long as it is wide.
          const short=Math.min(w,h), score=short*Math.min(Math.max(w,h),3*short)+short*1e-3;
          if(!best || score>best.score) best={x:xs[i],y:ys[top],w,d:h,score};
          i=k;
        }
      }
    }
    return best && best.w*best.d>EPS?{x:best.x,y:best.y,w:best.w,d:best.d}:null;
  }
  // The open hall: the ground floor no room covers.
  function hall(model,rooms=model.rooms || []) {
    return round(model.length*model.width-onLevel(rooms,'ground').reduce((n,r)=>n+area(r),0));
  }
  // The levels that have something on them, in building order; 1. etasje is always there.
  function levels(model,rooms=model.rooms || []) {
    return order.filter(l=>l==='ground' || rooms.some(r=>r.level===l && (l!=='loft' || model.roof==='gable')));
  }
  // The level a plan of an upper level shows faintly underneath.
  function below(model,level,rooms=model.rooms || []) {
    if(level==='ground') return null;
    if(level==='deck' || level==='second') return 'ground';
    if(level==='third') return 'second';
    return [...storeys].reverse().find(l=>l==='ground' || rooms.some(r=>r.level===l));
  }
  const nextId=rooms=>Math.max(0,...rooms.map(r=>r.id).filter(Number.isInteger))+1;
  // Rooms from a link or an older sketch: plain data only, inside the part, no overlaps on a level. Never throws.
  function restore(list,model) {
    if(!Array.isArray(list)) return [];
    const out=[], ids=new Set();
    for(const raw of list.slice(0,MAX)) {
      if(!raw || typeof raw!=='object' || !order.includes(raw.level)) continue;
      if(![raw.x,raw.y,raw.w,raw.d].every(Number.isFinite) || raw.w<.05 || raw.d<.05) continue;
      let id=Number.isInteger(raw.id) && raw.id>0 && !ids.has(raw.id)?raw.id:0;
      const w=round(Math.min(raw.w,model.length)), d=round(Math.min(raw.d,model.width));
      const r={id,level:raw.level,x:round(clamp(raw.x,0,model.length-w)),y:round(clamp(raw.y,0,model.width-d)),w,d,
        name:typeof raw.name==='string'?raw.name.slice(0,40):'',use:uses.includes(raw.use)?raw.use:raw.level==='ground'?'Kontor':'Lager'};
      if(Number.isFinite(raw.height) && raw.height>=.5 && raw.height<=30) r.height=round(raw.height);
      if(r.level==='loft') r.insulation=insulations.includes(raw.insulation)?raw.insulation:'Avklares';
      if(out.some(q=>q.level===r.level && overlaps(q,r))) continue;
      out.push(r);if(id) ids.add(id);
    }
    for(const r of out) if(!r.id) {r.id=nextId(out);}
    return out;
  }
  // After the part changes size: every room is kept inside it, moved first, made smaller if it must,
  // and moved to the nearest free place when it now runs into another room. Rooms that find no place go; their names are returned.
  function fitInside(model,rooms) {
    const L=model.length, W=model.width, kept=[], gone=[];
    for(const r of rooms) {
      const w=round(Math.min(r.w,L)), d=round(Math.min(r.d,W));
      let q={...r,w,d,x:round(clamp(r.x,0,L-w)),y:round(clamp(r.y,0,W-d))};
      if(!fits(model,kept,q)) {
        const spot=freeSpot(model,kept,q.level,q.w,q.d,[q.x,q.y],false);
        if(!spot) {gone.push(label(r));continue;}
        q={...q,...spot};
      }
      kept.push(q);
    }
    rooms.splice(0,rooms.length,...kept);
    return gone;
  }
  return {titles,order,storeys,uses,insulations,STOREY,MIN,STEP,SNAP,MAX,ridgeRise,color,label,names,allowed,storeyNeed,deckDefault,floorHeight,roomHeight,
    inside,overlaps,fits,targets,snapPosition,snapEdge,reach,move,resize,freeSpot,largestFree,hall,levels,below,nextId,restore,fitInside,area};
})();
