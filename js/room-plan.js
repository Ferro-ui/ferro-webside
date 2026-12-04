// Rooms are free rectangles inside one building part, on one level: {id, level, x, y, w, d, name, use, height?, insulation?}.
// Metres in the part's own plan: x along its length from Fremre gavl, y across it from Langside B.
// Rooms on the same level may touch but never overlap, and they stay inside the part. Whatever floor of the ground level
// no room covers is the open hall. A mezzanine is a platform on its own level (height: its deck height), a loft lies on the
// wall tops under a gable roof. Pure geometry: no DOM.
const ferroRooms=(()=>{
  const titles={ground:'1. etasje',deck:'Mesanin',second:'2. etasje',third:'3. etasje',loft:'Loft'};
  const order=Object.keys(titles);
  const storeys=['ground','second','third'];
  // What a room is used for, offered in this order. Older sketches may still carry Produksjon or Butikk; they keep them.
  const uses=['Kontor','Møterom','Spiserom','Garderobe','WC','Teknisk rom','Bod','Lager','Verksted','Gang','Vindfang/Hall','Åpent areal','Annet'];
  const older=['Produksjon','Butikk'];
  // Rooms where a small floor is normal: no tip about rooms under 6 m².
  const smallUses=['WC','Bod','Teknisk rom','Garderobe','Vindfang/Hall'];
  // Circulation: a corridor or an open area has no door of its own (people walk through it), is always reachable, and an open area
  // has no walls of its own either. The rooms that open onto it get their door in the shared wall as for any neighbouring room.
  const openUses=['Gang','Åpent areal'];
  const insulations=['Avklares','Isolert','Uisolert'];
  const palette={Kontor:'#dfbd8c','Møterom':'#e3a98f',Spiserom:'#ead27f',Garderobe:'#a8d5b8',WC:'#9fd0d6','Teknisk rom':'#c2b0d8',
    Bod:'#d3c6b1',Lager:'#c4cd9b',Verksted:'#7ab0cb',Gang:'#eceae4','Vindfang/Hall':'#e0e3dc','Åpent areal':'#f3f2ee',Annet:'#c9cfd4',Produksjon:'#c4add1',Butikk:'#d8a6a0'};
  // A mezzanine is a steel platform, not a room: its own cool grey-blue, unlike any use.
  const upperColors={deck:'#a9bccf',loft:'#b6ced9'};
  // The use a typed name points to: «Kontor 2» is an office, «Toalett» a WC. '' when the name says nothing.
  const synonyms={toalett:'WC',wc:'WC',dusj:'Garderobe',omkledning:'Garderobe',pauserom:'Spiserom',pauseplass:'Spiserom',kantine:'Spiserom',lunsjrom:'Spiserom',
    teknisk:'Teknisk rom',tavlerom:'Teknisk rom',bøttekott:'Bod',vaskerom:'Bod',lagerrom:'Lager',møte:'Møterom',verksted:'Verksted',kontor:'Kontor',korridor:'Gang',gang:'Gang',vindfang:'Vindfang/Hall',entré:'Vindfang/Hall',åpent:'Åpent areal'};
  function useFor(name) {
    const n=(name || '').trim().toLowerCase();
    if(!n) return '';
    const exact=uses.find(u=>n===u.toLowerCase() || n.startsWith(u.toLowerCase()+' '));
    if(exact) return exact;
    const word=Object.keys(synonyms).find(k=>n.startsWith(k));
    return word?synonyms[word]:'';
  }
  // A storey needs 2.5 m of wall height: two storeys need 5 m, three 7.5 m.
  const STOREY=2.5, MIN=1, STEP=.1, SNAP=.3, MAX=60, EPS=1e-6;
  const round=n=>Math.round(n*1000)/1000;
  const grid=n=>Math.round(n/STEP)*STEP;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const area=r=>r.w*r.d;
  // Realistic Ferro roof pitches in degrees: what a roof gets when the customer gives none, and the range they may type.
  const PITCH={gable:10,mono:6,min:1,max:30};
  const validPitch=v=>Number.isFinite(v) && v>=PITCH.min && v<=PITCH.max;
  const tanDeg=d=>Math.tan(d*Math.PI/180);
  // Rise from eaves to ridge (gable) or to the high eaves (mono). A typed pitch wins, then a rise saved by an older link, then the default pitch.
  function roofRise(model) {
    if(model.roof!=='gable' && model.roof!=='mono') return 0;
    const run=model.roof==='gable'?model.width/2:model.width;
    if(validPitch(model.pitch)) return run*tanDeg(model.pitch);
    if(model.roof==='gable' && Number.isFinite(model.ridgeRise)) return model.ridgeRise;
    return Math.min(run*tanDeg(PITCH[model.roof]),model.height*.55);
  }
  const ridgeRise=model=>roofRise({...model,roof:'gable'});
  // The pitch in degrees the drawn rise corresponds to.
  const pitchOf=model=>Math.atan(roofRise(model)/(model.roof==='mono'?model.width:model.width/2))*180/Math.PI;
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
  // A mezzanine deck lies from 0,5 m up to 0,5 m under the wall top.
  const deckRange=model=>[.5,Math.max(.5,Math.round((model.height-.5)*100)/100)];
  // Floor height of a level. The upper storeys share the wall height evenly between the storeys in use, unless the visitor
  // set the floor of 2. etasje (model.floor2) or 3. etasje (model.floor3): a hall with an office part often has a tall
  // 1. etasje (about 5 m) under a lower 2. etasje. A set floor that no longer fits the walls is kept within them.
  function floorHeight(model,level,item) {
    if(level==='ground') return 0;
    if(level==='deck') return Number.isFinite(item?.height)?item.height:deckDefault(model);
    if(level==='loft') return model.height;
    const third=(model.rooms || []).some(r=>r.level==='third'), n=third?3:2, even=model.height*storeys.indexOf(level)/n;
    if(level==='second') {
      if(!Number.isFinite(model.floor2)) return even;
      return Math.max(STOREY,Math.min(model.floor2,model.height-STOREY*(third?2:1)));
    }
    const second=floorHeight(model,'second');
    const want=Number.isFinite(model.floor3)?model.floor3:Number.isFinite(model.floor2)?second+(model.height-second)/2:even;
    return Math.max(second+STOREY,Math.min(want,model.height-STOREY));
  }
  // The floor heights a storey can be given: {lo, hi}, each storey at least 2,5 m high.
  function floorRange(model,level) {
    const third=(model.rooms || []).some(r=>r.level==='third');
    if(level==='second') return {lo:STOREY,hi:Math.max(STOREY,model.height-STOREY*(third?2:1))};
    const second=floorHeight(model,'second');
    return {lo:second+STOREY,hi:Math.max(second+STOREY,model.height-STOREY)};
  }
  // A floor above a room takes 0,4 m of build-up (beams, deck and flooring) under its surface.
  const BUILDUP=.4, CLEAR=2.2, LOFT_HEAD=1.9;
  // The lowest floor above a room that lies over it: an upper storey or a mezzanine overlapping it. Infinity when none.
  function floorAbove(model,item) {
    const z=floorHeight(model,item.level,item), rooms=model.rooms || [];
    let best=Infinity;
    for(const r of rooms) {
      if(r.id===item.id || r.level==='loft' || !overlaps(r,item)) continue;
      const zr=floorHeight(model,r.level,r);
      if(zr>z+EPS) best=Math.min(best,zr);
    }
    // A whole storey above counts where it has rooms over this one; the wall top is the limit otherwise.
    return best;
  }
  // The highest clear height a room may have: up to the floor above it less its build-up, else up to the wall top.
  function heightLimit(model,item) {
    const z=floorHeight(model,item.level,item), above=floorAbove(model,item);
    return round(Number.isFinite(above)?above-BUILDUP-z:model.height-z);
  }
  // The room's own ceiling height above its floor, as drawn: what the visitor set (never above the floor over it),
  // else about the clear height up to the floor above or the wall top.
  function roomHeight(model,item) {
    if(item.level==='deck' || item.level==='loft') return null;
    const max=heightLimit(model,item);
    return Number.isFinite(item.height)?Math.min(item.height,max):max;
  }
  // A mezzanine and a room on an upper storey that lie over each other need 2,2 m between their floors.
  function clash(model,a,b) {
    if(a.level===b.level || !overlaps(a,b)) return false;
    const deck=[a,b].find(r=>r.level==='deck'), room=[a,b].find(r=>storeys.includes(r.level) && r.level!=='ground');
    if(!deck || !room) return false;
    return Math.abs(floorHeight(model,'deck',deck)-floorHeight(model,room.level,room))<CLEAR-EPS;
  }
  // The headroom under a gable roof y metres from Langside B, measured from the wall tops (the loft floor).
  const roofAt=(model,y)=>ridgeRise(model)*(1-Math.abs(2*y/model.width-1));
  // The band across the part where a loft has 1,9 m of headroom: [y0, y1], or null when the roof is too low for it.
  function loftBand(model) {
    if(model.roof!=='gable') return null;
    const rise=ridgeRise(model);
    if(rise<LOFT_HEAD+EPS) return null;
    const half=model.width/2*(1-LOFT_HEAD/rise);
    return [round(model.width/2-half),round(model.width/2+half)];
  }
  // A loft is offered only when that band is at least 2 m wide.
  const loftUseful=model=>{const b=loftBand(model);return !!b && b[1]-b[0]>=2-EPS;};
  // The floor of a loft that counts: only where it has 1,9 m of headroom.
  function loftArea(model,r) {
    const b=loftBand(model);
    if(!b) return 0;
    return round(r.w*Math.max(0,Math.min(r.y+r.d,b[1])-Math.max(r.y,b[0])));
  }
  const inside=(r,L,W)=>r.x>=-EPS && r.y>=-EPS && r.x+r.w<=L+EPS && r.y+r.d<=W+EPS;
  const overlaps=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>EPS && Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y)>EPS;
  const onLevel=(rooms,level,except)=>rooms.filter(r=>r.level===level && (except===undefined || r.id!==except));
  // Quick heights for a mezzanine deck: 2,4 · 2,7 · 3,0 m and half the wall height. A chip is off outside the range or on a clash.
  function deckChips(model,r) {
    const [lo,hi]=deckRange(model), now=floorHeight(model,'deck',r);
    return [{label:'2,4',value:'2.4',h:2.4},{label:'2,7',value:'2.7',h:2.7},{label:'3,0',value:'3',h:3},{label:'Halv vegghøyde',value:'half',h:deckDefault(model)}].map(c=>
      ({label:c.label,value:c.value,h:c.h,on:Math.abs(c.h-now)<1e-9,off:c.h<lo-1e-9 || c.h>hi+1e-9 || !fits(model,model.rooms || [],{...r,height:c.h})}));
  }
  // True when item stands inside the part and clear of every other room on its level.
  function fits(model,rooms,item) {
    if(!inside(item,model.length,model.width) || onLevel(rooms,item.level,item.id).some(r=>overlaps(r,item))) return false;
    // A mezzanine may not lie closer than 2,2 m above or below a room of an upper storey.
    const all={...model,rooms:[...rooms.filter(r=>r.id!==item.id),item]};
    return !rooms.some(r=>r.id!==item.id && clash(all,r,item));
  }
  // Rooms that do not fit where they are: outside the part, over an earlier room of their level, or too close to a floor
  // above or below. They are kept, drawn in red and left out of the areas until the visitor moves them or makes them smaller.
  function misfits(model,rooms=model.rooms || []) {
    const out=new Set(), ok=[];
    for(const r of rooms) {
      if(fits({...model,rooms},ok,r)) ok.push(r); else out.add(r.id);
    }
    return out;
  }
  // Whether the storey floor key ('floor2' | 'floor3') may take value in model without more rooms misfitting than now: a
  // floor that puts the storey within 2,2 m of a mezzanine is refused. value undefined: the storeys share the height again.
  const storeyFloorOk=(model,key,value)=>misfits({...model,[key]:value}).size<=misfits(model).size;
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
    // A room that does not fit where it stands (after the part got smaller) is not held back: it goes where it is dragged.
    if(!at(it.x,it.y)) return {x,y,blocked:!at(x,y)};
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
    const stuck=!fits(model,rooms,it), ok=q=>stuck || fits(model,rooms,{...it,...q});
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
        if(!fits(model,rooms,q)) continue;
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
        name:typeof raw.name==='string'?raw.name.slice(0,40):'',use:uses.includes(raw.use) || older.includes(raw.use)?raw.use:raw.level==='ground'?'Kontor':'Lager'};
      if(Number.isFinite(raw.height) && raw.height>=.5 && raw.height<=30) r.height=round(raw.height);
      if(r.level==='loft') r.insulation=insulations.includes(raw.insulation)?raw.insulation:'Avklares';
      // A door the visitor placed. Without one (every older sketch) the room gets its door by itself (doorOf).
      if(raw.door && sideKeys.includes(raw.door.side) && Number.isFinite(raw.door.t)) r.door={side:raw.door.side,t:round(raw.door.t)};
      // Extra doors (at most MAX_EXTRA_DOORS), placed the same way as the first.
      if(Array.isArray(raw.doors)) {
        const extra=raw.doors.filter(d=>d && sideKeys.includes(d.side) && Number.isFinite(d.t)).slice(0,MAX_EXTRA_DOORS).map(d=>({side:d.side,t:round(d.t)}));
        if(extra.length) r.doors=extra;
      }
      // Stairs the visitor placed or took away (js/sketch-stairs.js). Without a list (every older sketch) the platform
      // gets its stair by itself.
      if(r.level!=='ground' && Array.isArray(raw.stairs) && typeof ferroStairs!=='undefined') r.stairs=ferroStairs.clean(raw.stairs);
      if(out.some(q=>q.level===r.level && overlaps(q,r))) continue;
      out.push(r);if(id) ids.add(id);
    }
    for(const r of out) if(!r.id) {r.id=nextId(out);}
    return out;
  }
  // After the part changes size: every room keeps its size. It is moved back inside the part, and to the nearest free
  // place when it now runs into another room. A room that finds no place stays where it was moved to and does not fit
  // (misfits); the names of those rooms are returned. Nothing is deleted or made smaller.
  function fitInside(model,rooms) {
    const L=model.length, W=model.width, kept=[], stuck=[];
    for(const r of rooms) {
      let q={...r,x:round(clamp(r.x,0,Math.max(0,L-r.w))),y:round(clamp(r.y,0,Math.max(0,W-r.d)))};
      if(!fits(model,kept,q)) {
        const spot=freeSpot(model,kept,q.level,q.w,q.d,[q.x,q.y],false);
        if(spot) q={...q,...spot}; else stuck.push(label(r));
      }
      kept.push(q);
    }
    rooms.splice(0,rooms.length,...kept);
    return stuck;
  }
  // Inner doors. A room on a storey has one door, 0,9 m wide, in one of its four walls ('x0' the wall at its own x, 'x1' the
  // opposite one, 'y0' and 'y1' likewise), t metres from the wall's start (its lower x or y end). Never in an outer wall.
  // By itself the door goes in the wall with the longest stretch facing free floor, in the middle of that stretch; a room
  // with no such wall opens into a neighbouring room; a room whose every wall is an outer wall has no inner door.
  const DOOR=.9, MAX_EXTRA_DOORS=4, sideKeys=['x0','x1','y0','y1'];
  const walled=r=>r.level==='ground' || storeys.includes(r.level);
  const sideLength=(r,side)=>side[0]==='x'?r.d:r.w;
  function onOuter(model,r,side) {
    return side==='x0'?r.x<=EPS:side==='x1'?r.x+r.w>=model.length-EPS:side==='y0'?r.y<=EPS:r.y+r.d>=model.width-EPS;
  }
  // Stretches of a room's wall (in its own t) that another room of the level lies against.
  function neighbours(rooms,r,side,only=null) {
    const out=[], line=side==='x0'?r.x:side==='x1'?r.x+r.w:side==='y0'?r.y:r.y+r.d;
    for(const q of rooms) {
      if(q.id===r.id || q.level!==r.level || (only && !only(q))) continue;
      const touch=side[0]==='x'?Math.abs((side==='x0'?q.x+q.w:q.x)-line)<EPS:Math.abs((side==='y0'?q.y+q.d:q.y)-line)<EPS;
      if(!touch) continue;
      const [a,b]=side[0]==='x'?[Math.max(q.y,r.y)-r.y,Math.min(q.y+q.d,r.y+r.d)-r.y]:[Math.max(q.x,r.x)-r.x,Math.min(q.x+q.w,r.x+r.w)-r.x];
      if(b-a>EPS) out.push([a,b]);
    }
    return out.sort((a,b)=>a[0]-b[0]);
  }
  // The parts of [lo, hi] not inside any of the stretches.
  function minus(lo,hi,cuts) {
    let out=[[lo,hi]];
    for(const [a,b] of cuts) out=out.flatMap(([u,v])=>[[u,Math.min(v,a)],[Math.max(u,b),v]]).filter(([u,v])=>v-u>EPS);
    return out;
  }
  const doorWidth=r=>Math.min(DOOR,Math.max(.6,Math.min(r.w,r.d)-.2));
  // Where a door may stand in a wall: 0,1 m clear of the corners. Free floor first, then a neighbouring room.
  function doorPlaces(model,rooms,r,side) {
    const len=sideLength(r,side), w=doorWidth(r);
    if(onOuter(model,r,side) || len<w+.2-EPS) return null;
    const near=neighbours(rooms,r,side), free=minus(.1,len-.1,near).filter(([a,b])=>b-a>=w-EPS);
    return {len,w,free,near:near.map(([a,b])=>[Math.max(a,.1),Math.min(b,len-.1)]).filter(([a,b])=>b-a>=w-EPS)};
  }
  // Rank of a wall for the automatic door: 3 a wall against a Gang, Vindfang/Hall or Åpent areal, 2 a wall facing free
  // floor, 1 a wall into another room. Within a rank the longest free stretch wins, as before.
  const circulation=q=>q.use==='Gang' || q.use==='Vindfang/Hall' || q.use==='Åpent areal';
  // taken: doors already standing in the room ({side,t,w}); their stretches are not used again.
  function placeDoor(model,rooms,r,taken=[]) {
    let best=null;
    for(const side of sideKeys) {
      const at=doorPlaces(model,rooms,r,side);
      if(!at) continue;
      const cuts=taken.filter(d=>d.side===side).map(d=>[d.t,d.t+d.w]).sort((a,b)=>a[0]-b[0]);
      const keep=list=>list.flatMap(([a,b])=>minus(a,b,cuts)).filter(([a,b])=>b-a>=at.w-EPS);
      const free=keep(at.free), near=keep(at.near);
      const circ=keep(neighbours(rooms,r,side,circulation).map(([a,b])=>[Math.max(a,.1),Math.min(b,at.len-.1)]).filter(([a,b])=>b-a>=at.w-EPS));
      const span=free.reduce((m,q)=>q[1]-q[0]>m[1]-m[0]?q:m,[0,0]), freeLen=span[1]-span[0];
      const cspan=circ.reduce((m,q)=>q[1]-q[0]>m[1]-m[0]?q:m,[0,0]), circLen=cspan[1]-cspan[0];
      const room=near[0], rank=circLen>=at.w-EPS?3:freeLen>=at.w-EPS?2:room?1:0;
      if(!rank) continue;
      const score=[rank,rank===3?circLen:0,freeLen,room?room[1]-room[0]:0,at.len];
      const better=!best || (()=>{for(let i=0;i<score.length;i++) {if(score[i]>best.score[i]+EPS) return true;if(score[i]<best.score[i]-EPS) return false;}return false;})();
      if(better) {
        const [a,b]=rank===3?cspan:rank===2?span:room;
        best={score,side,t:round(clamp(grid((a+b)/2-at.w/2),a,b-at.w)),w:at.w,into:rank===1?'room':'free'};
      }
    }
    return best && {side:best.side,t:best.t,w:best.w,into:best.into};
  }
  // The door of a room: the one the visitor placed while its wall still allows it, else the automatic one; null when none.
  function doorOf(model,rooms,r) {
    if(!walled(r) || openUses.includes(r.use)) return null;
    if(r.door) {
      const at=doorPlaces(model,rooms,r,r.door.side);
      if(at) {
        const t=round(clamp(r.door.t,.1,at.len-.1-at.w));
        return {side:r.door.side,t,w:at.w,into:at.free.some(([a,b])=>t>=a-EPS && t+at.w<=b+EPS)?'free':'room'};
      }
    }
    return placeDoor(model,rooms,r);
  }
  // The extra door a room could get now: the best wall place not used yet, or null.
  function addDoor(model,rooms,r) {
    const d=placeDoor(model,rooms,r,doorsOf(model,rooms,r));
    return d && {side:d.side,t:d.t};
  }
  const MAX_DOORS=MAX_EXTRA_DOORS+1;
  // All placed doors of a room: the first (doorOf, may be automatic) and then each extra one (r.doors), clamped like a
  // manual door. An extra door that would overlap another one is left out. Each carries index: 0 the first, k the k-th extra
  // (its place in r.doors plus one).
  function doorsOf(model,rooms,r) {
    const first=doorOf(model,rooms,r);
    if(!first) return [];
    const out=[{...first,index:0}];
    (r.doors || []).forEach((raw,i)=>{
      const at=doorPlaces(model,rooms,r,raw.side);
      if(!at) return;
      const t=round(clamp(raw.t,.1,at.len-.1-at.w));
      if(out.some(d=>d.side===raw.side && t<d.t+d.w-EPS && d.t<t+at.w-EPS)) return;
      out.push({side:raw.side,t,w:at.w,into:at.free.some(([a,b])=>t>=a-EPS && t+at.w<=b+EPS)?'free':'room',index:i+1});
    });
    return out;
  }
  // A door dragged to the point (x, y) of the part: onto the nearest wall of the room that may take a door, snapped to 0.1 m.
  function dragDoor(model,rooms,r,x,y) {
    let best=null;
    for(const side of sideKeys) {
      const at=doorPlaces(model,rooms,r,side);
      if(!at) continue;
      const line=side==='x0'?r.x:side==='x1'?r.x+r.w:side==='y0'?r.y:r.y+r.d;
      const off=side[0]==='x'?Math.abs(x-line):Math.abs(y-line), along=(side[0]==='x'?y-r.y:x-r.x)-at.w/2;
      if(!best || off<best.off) best={off,side,t:round(clamp(grid(along),.1,at.len-.1-at.w))};
    }
    return best && {side:best.side,t:best.t};
  }
  // The wall line a door stands in and the stretch it takes on that line, in the part's own metres.
  function doorLine(r,d) {
    const x=d.side[0]==='x';
    return {axis:x?'y':'x',at:d.side==='x0'?r.x:d.side==='x1'?r.x+r.w:d.side==='y0'?r.y:r.y+r.d,start:(x?r.y:r.x)+d.t,end:(x?r.y:r.x)+d.t+d.w};
  }
  // Whether a room can be reached: through its inner door, or through an outer door or gate in an outer wall it stands against.
  // placed: the outer openings as laid out (js/openings.js).
  function reachable(model,rooms,r,placed=[]) {
    if(!walled(r) || openUses.includes(r.use) || doorsOf(model,rooms,r).length) return true;
    if(r.level!=='ground') return true;
    const walls={x0:['front',r.y,r.y+r.d],x1:['back',r.y,r.y+r.d],y0:['sideB',r.x,r.x+r.w],y1:['sideA',r.x,r.x+r.w]};
    return sideKeys.some(side=>onOuter(model,r,side) && placed.some(o=>o.type!=='window' && o.wall===walls[side][0] && Math.min(o.end,walls[side][2])-Math.max(o.start,walls[side][1])>.5-EPS));
  }
  // The inner walls of a level as runs along the part: every room edge that is not an outer wall, each line drawn once,
  // with a gap where a door stands. {axis:'x' (a run along x at y = at) | 'y', at, start, end}.
  function wallRuns(model,rooms,level) {
    const items=rooms.filter(r=>r.level===level && walled(r) && r.use!=='Åpent areal'), runs=[];
    for(const r of items) for(const side of sideKeys) {
      if(onOuter(model,r,side)) continue;
      const x=side[0]==='x', at=side==='x0'?r.x:side==='x1'?r.x+r.w:side==='y0'?r.y:r.y+r.d;
      runs.push({axis:x?'y':'x',at:round(at),start:x?r.y:r.x,end:x?r.y+r.d:r.x+r.w});
    }
    const merged=[];
    for(const q of runs.sort((a,b)=>a.axis.localeCompare(b.axis) || a.at-b.at || a.start-b.start)) {
      const last=merged.at(-1);
      if(last && last.axis===q.axis && Math.abs(last.at-q.at)<EPS && q.start<=last.end+EPS) last.end=Math.max(last.end,q.end);
      else merged.push({...q});
    }
    const gaps=items.map(r=>{return doorsOf(model,items,r).map(d=>doorLine(r,d));}).flat();
    return merged.flatMap(q=>minus(q.start,q.end,gaps.filter(g=>g.axis===q.axis && Math.abs(g.at-q.at)<EPS).map(g=>[g.start,g.end]))
      .map(([start,end])=>({axis:q.axis,at:q.at,start:round(start),end:round(end)})));
  }
  // The text of a room in the plan: name, «5 × 4 m» and «20 m²», set as large as fits in a box of w × h sheet units.
  // charW: a character's width per unit of font size; lineH: line height per unit of size. Lines go from the bottom up
  // when they do not fit; a long name takes two lines; «…» only when even the smallest size cannot hold the name.
  // Returns {size, lines} (lines empty when nothing fits).
  function labelLines(name,extra,w,h,{sizes=[13,12,11,10,9,8],charW=.56,lineH=1.25}={}) {
    const wrap=(text,max)=>{
      if(text.length<=max) return [text];
      const out=[''];
      for(const word of text.split(/\s+/)) {
        const cur=out.at(-1), next=cur?cur+' '+word:word;
        if(next.length<=max) out[out.length-1]=next;
        else if(word.length>max) return null;
        else out.push(word);
      }
      return out.filter(Boolean);
    };
    for(const size of sizes) {
      const max=Math.floor(w/(size*charW)), rows=Math.floor(h/(size*lineH));
      if(max<3 || rows<1) continue;
      // A word is never broken: a name with a word longer than the line is set smaller instead.
      const head=wrap(name,max);
      if(!head || head.length>2 || head.length>rows || head.some(l=>l.length>max)) continue;
      const lines=[...head];
      for(const e of extra) if(lines.length<rows && e.length<=max) lines.push(e); else break;
      return {size,lines};
    }
    const size=sizes.at(-1), max=Math.floor(w/(size*charW));
    if(max>=3 && h>=size*lineH) return {size,lines:[name.slice(0,max-1)+'…']};
    return {size,lines:[]};
  }
  return {BUILDUP,CLEAR,LOFT_HEAD,floorAbove,heightLimit,clash,misfits,storeyFloorOk,roofAt,loftBand,loftUseful,loftArea,titles,order,smallUses,openUses,useFor,DOOR,MAX_DOORS,doorOf,doorsOf,addDoor,placeDoor,dragDoor,doorLine,reachable,wallRuns,onOuter,labelLines,storeys,uses,insulations,STOREY,MIN,STEP,SNAP,MAX,ridgeRise,roofRise,pitchOf,PITCH,validPitch,color,label,names,allowed,storeyNeed,deckDefault,deckRange,deckChips,floorHeight,floorRange,roomHeight,
    inside,overlaps,fits,targets,snapPosition,snapEdge,reach,move,resize,freeSpot,largestFree,hall,levels,below,nextId,restore,fitInside,area};
})();
