// A mezzanine, a room on an upper storey and a loft are reached by a straight stair. By itself (auto) a stair is placed at
// the edge of the platform: it stands on the floor below, square to one edge, and climbs towards it. A stair goes where it
// stays inside the part and clear of the rooms on the floor it stands on and of the doors and gates in the outer walls;
// edges that face into the hall are tried first, then along an edge, then inside the platform along a free edge, through
// an opening in its floor (inside: true). A loft is reached towards its ridge or a gable, where there is headroom.
//
// A stair can also be an L stair: two flights and a square corner landing, a 90° turn (spec type 'L', turn 'left'/'right'),
// or a stair round a lift shaft (spec type 'wrap', turn, core 'lift'/'open'): three flights and two square corner landings
// round a rectangular eye, only through an opening in the platform's floor (inside: true), or a straight stair with a
// landing at the top (spec type 'top'): one flight (or more, with resting landings) along an edge outside the platform and a
// square landing at its head, on the edge, so that the climber steps off sideways.
// The visitor can place a stair by hand. The platform then keeps its stairs (at most two) on itself:
// room.stairs = [{auto:true, width?} | {edge, inside, up, offset, width}], where edge is the platform edge it stands at
// ('x0' its own Fremre gavl side, 'x1', 'y0', 'y1', or 'ridge' under the ridge of a loft), up the way it climbs and offset
// metres along that edge from the edge's start (its lower x or y). A platform without stairs (every older sketch) has one
// automatic stair; an empty list has none. A stair placed by hand is never moved or removed by the sketch: when it no
// longer fits it is drawn red and named in the checks. Pure: no DOM.
const ferroStairs = (() => {
  const WIDTH=1, MIN_WIDTH=.9, MAX_WIDTH=1.5, MAX=2, STEP=.1, EPS=1e-6;
  // Steps no higher than 18 cm and 25 cm deep: risers(rise) steps climb over one tread fewer, so that is the run.
  const RISE=.18, GOING=.25;
  // A technical mezzanine (a deck or loft) may be reached by a steep service stair (pitch 'steep', about 45°: 20 cm steps 20 cm
  // deep, 0,6-0,9 m wide) or, to a deck up to 6 m, a ladder (pitch 'ladder': 0,8 x 0,8 m, a rung every 28 cm at most). Without
  // a pitch every number is the ordinary stair's.
  const PITCH={steep:{rise:.2,going:.2,min:.6,max:.9,width:.7},ladder:{size:.8,rung:.28,max:6}};
  const LADDER=PITCH.ladder;
  // The pitch a spec asks for: only a straight stair (no type, or a top landing) can have one.
  const pit=spec=>(spec?.pitch==='steep' || spec?.pitch==='ladder') && (!spec.type || spec.type==='top')?spec.pitch:undefined;
  const risers=(rise,pitch)=>pitch==='ladder'?Math.max(2,Math.ceil(rise/LADDER.rung-1e-9)):pitch==='steep'?Math.max(2,Math.ceil(rise/PITCH.steep.rise-1e-9)):Math.max(2,Math.ceil(rise/RISE-1e-9));
  const going=pitch=>pitch==='steep'?PITCH.steep.going:GOING;
  // A rise above 3,3 m gets a resting landing («repos», TEK17) between the flights, each landing as long as the stair is wide
  // (at least 1 m). A landing takes the place of one tread at the join, so the treads are risers − flights.
  const LANDING_FROM=3.3, MIN_LANDING=1;
  const landed=(rise,pitch)=>pitch!=='ladder' && rise>LANDING_FROM+1e-9;
  const landing=width=>Math.max(MIN_LANDING,width ?? WIDTH);
  // The flights of a straight stair: one up to 3,3 m, else as few as keep every flight within 3,3 m. The risers are shared as
  // evenly as they go, so the biggest flight has ceil(risers / flights): it may need one more flight than rise / 3,3 says.
  const flightCount=(rise,pitch)=>{
    if(!landed(rise,pitch)) return 1;
    const n=risers(rise,pitch);
    let k=Math.max(2,Math.ceil(rise/LANDING_FROM-1e-9));
    while(k<n/2 && Math.ceil(n/k)*rise/n>LANDING_FROM+1e-9) k++;
    return k;
  };
  const run=(rise,width=WIDTH,pitch)=>{
    if(pitch==='ladder') return LADDER.size;
    const k=flightCount(rise,pitch), G=going(pitch);
    if(k===1) return Math.max(1.2,Math.ceil((risers(rise,pitch)-1)*G*10-1e-9)/10);
    return Math.ceil((risers(rise,pitch)-k)*G*10+(k-1)*landing(width)*10-1e-9)/10;
  };
  // The parts of a stair in its own coordinates, t metres from the foot along the climb and z metres above the foot:
  // {flights: [{t0, t1, z0, z1, steps}], landings: [{t0, t1, z}]}. One flight up to 3,3 m; above it flights with a
  // landing between each, the room the rectangle has beyond the landings and the treads shared out over the flights.
  function flights(s) {
    const pitch=pit(s), len=s.up[0]==='x'?s.w:s.d, n=risers(s.rise,pitch), k=flightCount(s.rise,pitch);
    if(k===1) return {flights:[{t0:0,t1:len,z0:0,z1:s.rise,steps:n}],landings:[]};
    const land=Math.min(landing(s.width),len/(k-1)), out={flights:[],landings:[]};
    // The length left for the flights goes to them in proportion to their treads (steps − 1); the earlier flights get the extra riser.
    const avail=len-land*(k-1);
    let t=0, done=0;
    for(let i=0;i<k;i++) {
      const steps=Math.floor(n/k)+(i<n%k?1:0), z0=s.rise*done/n, z1=i===k-1?s.rise:s.rise*(done+steps)/n;
      const t1=i===k-1?len:t+avail*(steps-1)/(n-k);
      out.flights.push({t0:t,t1,z0,z1,steps});
      if(i<k-1) {out.landings.push({t0:t1,t1:t1+land,z:z1});t=t1+land;}
      done+=steps;
    }
    return out;
  }
  // An L stair (type 'L') has two flights at a right angle and a square corner landing width × width between them; turn
  // ('left' | 'right', as seen walking up) says which way the climber turns at the landing. The landing counts as one tread,
  // so the n − 2 treads are shared: a on the first flight, b on the last (the one that arrives at the platform).
  // The placed stair keeps the bounding box of the whole: along its up (the last flight) width + b treads, across width + a.
  const treads=rise=>{const t=Math.max(0,risers(rise)-2);return {a:Math.ceil(t/2),b:Math.floor(t/2)};};
  const isL=spec=>spec?.type==='L';
  // A stair round a lift (type 'wrap'): three flights round an eye B wide (the shaft) and A long, a square landing W × W at
  // each end of the middle flight. The two landings count as treads: n − 3 treads, the middle flight has B / GOING, the
  // rest goes to the first flight (the extra one) and the last. A is the longer of the two flights, at least 1,5 m.
  // The placed stair keeps the bounding box: along its up (the last flight) A + W, across B + 2 W. null: too low a rise.
  const EYE=1.5, EYE_TREADS=Math.round(EYE/GOING), LIFT_HEIGHT=2.2;
  const isWrap=spec=>spec?.type==='wrap';
  // A straight stair with a landing at the top (type 'top'): outside the platform, climbing along one edge, with a square landing
  // width × landing(width) at the head end, level with the platform. Its flights are the stair's own (resting landings above
  // 3,3 m); only the top landing has to lie along the edge, the flights may reach past the end of the edge.
  const isTop=spec=>spec?.type==='top' && spec.pitch!=='ladder';
  // A U stair (type 'U'): two flights side by side, each width W, and one half landing W × 2W across their foot end. The
  // climber turns 180°; turn says which way (as seen walking up the first flight). The landing counts as one tread, so the
  // n − 2 treads are shared: a on the first flight, b on the last (the one that arrives at the platform). Bounding box:
  // along its up W + b treads, across 2 W. null: a rise too low for a tread on each flight.
  const isU=spec=>spec?.type==='U';
  const uTreads=rise=>{const t=Math.max(0,risers(rise)-2);return {a:Math.floor(t/2),b:Math.ceil(t/2)};};
  const bent=spec=>isWrap(spec)?'wrap':isTop(spec)?'top':isU(spec)?'U':isL(spec);
  const coreOf=spec=>spec?.core==='open'?'open':'lift';
  const wrapTreads=rise=>{
    const rest=risers(rise)-3-EYE_TREADS;
    return rest<2?null:{a:Math.ceil(rest/2),m:EYE_TREADS,b:Math.floor(rest/2)};
  };
  const eyeLength=rise=>{const t=wrapTreads(rise);return t?Math.max(EYE,Math.ceil(Math.max(t.a,t.b)*GOING*20-1e-9)/20):null;};
  // The part of a spec that makes its form: nothing for a straight stair.
  const formOf=spec=>({...(isL(spec)?{type:'L',turn:spec.turn}:isU(spec)?{type:'U',turn:spec.turn}:isTop(spec)?{type:'top'}:isWrap(spec)?{type:'wrap',turn:spec.turn,core:coreOf(spec)}:{}),...(pit(spec)?{pitch:pit(spec)}:{})});
  const size=(spec,rise)=>{
    const w=widthOf(spec), pitch=pit(spec);
    if(pitch==='ladder') return rise>LADDER.max+1e-9?null:{along:LADDER.size,across:LADDER.size};
    if(isWrap(spec)) {const A=eyeLength(rise);return A===null?null:{along:round(A+w),across:round(EYE+2*w)};}
    if(isTop(spec)) return {along:round(run(rise,w,pitch)+landing(w)),across:w};
    if(isU(spec)) {const {a,b}=uTreads(rise);return a<1?null:{along:round(w+b*GOING),across:round(2*w)};}
    if(!isL(spec)) return {along:run(rise,w,pitch),across:w};
    // Each flight needs a tread of its own: a rise this low has no L stair.
    const {a,b}=treads(rise);
    return a<1 || b<1?null:{along:round(w+b*GOING),across:round(w+a*GOING)};
  };
  const vec={'x+':[1,0],'x-':[-1,0],'y+':[0,1],'y-':[0,-1]};
  const dirOf=([x,y])=>x>0?'x+':x<0?'x-':y>0?'y+':'y-';
  // The parts of an L stair in the part's metres, from its bounding box s {x, y, w, d, up, width, turn, rise}:
  // {parts: [first flight, last flight], corner}. Each flight {x, y, w, d, up, z0, z1, steps}, the corner {x, y, w, d, z}.
  // In local (t along up, q across, q running the way the first flight climbs) the landing is t 0..W, q a..U at the foot
  // of the last flight, which runs t W..T on the q side beyond; the first flight is t 0..W, q 0..a. The head of the last
  // flight is flush with the box at t = T, like the head of a straight stair.
  // A rectangle of a stair's local frame in the part's metres: t along its up ut, q across in direction uq, from its corner o.
  function localRects(s,ut,uq) {
    const o=[ut[0]+uq[0]>0?s.x:s.x+s.w, ut[1]+uq[1]>0?s.y:s.y+s.d];
    return (t0,t1,q0,q1)=>{
      const A=[o[0]+ut[0]*t0+uq[0]*q0,o[1]+ut[1]*t0+uq[1]*q0], B=[o[0]+ut[0]*t1+uq[0]*q1,o[1]+ut[1]*t1+uq[1]*q1];
      return {x:round(Math.min(A[0],B[0])),y:round(Math.min(A[1],B[1])),w:round(Math.abs(B[0]-A[0])),d:round(Math.abs(B[1]-A[1]))};
    };
  }
  function lshape(s) {
    const W=widthOf(s), n=risers(s.rise), {a,b}=treads(s.rise), ut=vec[s.up];
    const uv=s.turn==='right'?[ut[1],-ut[0]]:[-ut[1],ut[0]];
    const rect=localRects(s,ut,uv);
    const A=a*GOING, T=W+b*GOING, U=W+A, z=s.rise*(a+1)/n;
    return {parts:[{...rect(0,W,0,A),up:dirOf(uv),z0:0,z1:round(z),steps:a+1},{...rect(W,T,A,U),up:s.up,z0:round(z),z1:s.rise,steps:b+1}],corner:{...rect(0,W,A,U),z:round(z)}};
  }
  // The parts of a U stair in the part's metres, from its bounding box s {x, y, w, d, up, width, turn, rise}:
  // {parts: [first flight, last flight], corner}. Local frame as for wrapshape with no eye (t along up, head end t = T flush
  // with the box, q running the way the half landing runs from the first flight to the last): the first flight climbs
  // against up at q 0..W, t W..W+a treads; the last climbs along up at q W..2W, t W..T; the half landing is t 0..W, q 0..2W.
  function ushape(s) {
    const W=widthOf(s), n=risers(s.rise), {a,b}=uTreads(s.rise), ut=vec[s.up], against=[-ut[0],-ut[1]];
    const uq=s.turn==='right'?[-against[1],against[0]]:[against[1],-against[0]], rect=localRects(s,ut,uq), T=W+b*GOING, z=s.rise*(a+1)/n;
    return {parts:[{...rect(W,W+a*GOING,0,W),up:dirOf(against),z0:0,z1:round(z),steps:a+1},{...rect(W,T,W,2*W),up:s.up,z0:round(z),z1:s.rise,steps:b+1}],corner:{...rect(0,W,0,2*W),z:round(z)}};
  }
  // The parts of a stair with a top landing in the part's metres, from its bounding box s {x, y, w, d, up, width, rise}:
  // {parts: [flights], corners: [resting landings between the flights, then the top landing]}. The flights are those of a
  // straight stair as long as the run (flights() on the flight part of the box), the top landing follows at the head end
  // of the box, level with the platform (z = rise).
  function topshape(s) {
    const W=widthOf(s), pitch=pit(s), R=run(s.rise,W,pitch), H=landing(W), ut=vec[s.up], rect=localRects(s,ut,[-ut[1],ut[0]]);
    const {flights:fl,landings}=flights({up:s.up,w:R,d:R,rise:s.rise,width:W,pitch});
    return {
      parts:fl.map(f=>({...rect(f.t0,f.t1,0,W),up:s.up,z0:round(f.z0),z1:round(f.z1),steps:f.steps})),
      corners:[...landings.map(l=>({...rect(l.t0,l.t1,0,W),z:round(l.z)})),{...rect(R,R+H,0,W),z:round(s.rise)}]
    };
  }
  // The parts of a stair round a lift in the part's metres, from its bounding box s {x, y, w, d, up, width, turn, rise}:
  // {parts: [first flight, middle flight, last flight], corners: [two landings], eye}. In local (t along up, q across, q
  // running the way the middle flight climbs) the head end is t = T = W + A, flush with the box like the head of a straight
  // stair. The first flight climbs against up at q 0..W, t W..T; the first landing is t 0..W, q 0..W; the middle flight
  // crosses t 0..W at q W..W+B; the second landing is t 0..W, q W+B..Q; the last flight climbs along up at q W+B..Q,
  // t W..T. The eye (the shaft) is t W..T, q W..W+B, open at the head end. turn is the way you turn at both landings.
  // turn is seen walking up the first flight, as for L: it turns that way at each landing. With up 'y-' (towards the top of
  // the sheet) and turn 'left' the first flight, at the left, climbs down the sheet from the head end (top) to C1, the
  // middle flight crosses to the right and the last flight climbs back up beside the eye:
  //     F1 | eye | F3        top = head end (flush with the box edge)
  //     F1 |     | F3
  //     C1 +-F2--+ C2        bottom = the landings
  function wrapshape(s) {
    const W=widthOf(s), n=risers(s.rise), t=wrapTreads(s.rise), A=eyeLength(s.rise), ut=vec[s.up], B=EYE;
    const against=[-ut[0],-ut[1]], uq=s.turn==='right'?[-against[1],against[0]]:[against[1],-against[0]];
    const rect=localRects(s,ut,uq), T=W+A, Q=B+2*W;
    const s1=t.a+1, s2=t.m+1, s3=t.b+1, z1=s.rise*s1/n, z2=s.rise*(s1+s2)/n;
    return {
      parts:[{...rect(W,T,0,W),up:dirOf(against),z0:0,z1:round(z1),steps:s1},
        {...rect(0,W,W,W+B),up:dirOf(uq),z0:round(z1),z1:round(z2),steps:s2},
        {...rect(W,T,W+B,Q),up:s.up,z0:round(z2),z1:s.rise,steps:s3}],
      corners:[{...rect(0,W,0,W),z:round(z1)},{...rect(0,W,W+B,Q),z:round(z2)}],
      eye:rect(W,T,W,W+B)
    };
  }
  const sides={y1:'langside A',y0:'langside B',x0:'fremre gavl',x1:'bakre gavl'};
  // The outer wall each edge of a platform faces, and the wall each climbing direction points to.
  const walls={y1:'sideA',y0:'sideB',x0:'front',x1:'back'};
  const toward={'x-':'front','x+':'back','y-':'sideB','y+':'sideA'};
  const edges=['y1','y0','x1','x0'], ups=['x+','x-','y+','y-'];
  // The way a stair square to an edge climbs: onto the platform.
  const square={y1:'y-',y0:'y+',x1:'x-',x0:'x+'};
  const round=v=>Math.round(v*1000)/1000;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const overlaps=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>EPS && Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y)>EPS;
  // The widths a stair may have, by pitch: {min, max, width: the default}. A ladder has one width.
  const widthRange=pitch=>pitch==='steep'?{min:PITCH.steep.min,max:PITCH.steep.max,width:PITCH.steep.width}:pitch==='ladder'?{min:LADDER.size,max:LADDER.size,width:LADDER.size}:{min:MIN_WIDTH,max:MAX_WIDTH,width:WIDTH};
  const widthOf=spec=>{const r=widthRange(pit(spec));return round(clamp(Number.isFinite(spec?.width)?spec.width:r.width,r.min,r.max));};
  // The pitch a stair to platform r really gets: only to a deck or loft (a ladder only to a deck), else the ordinary stair.
  const effective=(r,spec)=>{const p=pit(spec);return p && (r.level==='deck' || (r.level==='loft' && p==='steep'))?p:undefined;};
  // spec as the stair it makes at platform r: its pitch only where it counts.
  const normal=(r,spec)=>{const {pitch,...rest}=spec, p=effective(r,spec);return p?{...rest,pitch:p}:rest;};
  // The level a stair to this level stands on.
  const from=level=>level==='third'?'second':'ground';
  // The rise of a stair to a platform: from the floor it stands on to the floor of the platform (3. etasje: from 2. etasje).
  const riseOf=(model,r)=>ferroRooms.floorHeight(model,r.level,r)-ferroRooms.floorHeight(model,from(r.level));
  const rooms=model=>model.rooms || [];
  // The platforms that need a stair, in the order their stairs are placed: the biggest first. Rooms of a storey that touch
  // one another are reached through each other and share their stairs. Each group: {lead, rooms}.
  function groups(model) {
    const list=rooms(model).filter(r=>r.level!=='ground' && ferroRooms.allowed(model,r.level)), out=[], done=new Set();
    for(const r of list.slice().sort((a,b)=>ferroRooms.area(b)-ferroRooms.area(a))) {
      if(done.has(r.id)) continue;
      const group=[r];
      if(r.level!=='deck' && r.level!=='loft') for(let k=0;k<group.length;k++) for(const q of list) if(q.level===r.level && !group.includes(q) && touching(group[k],q)) group.push(q);
      group.forEach(q=>done.add(q.id));
      out.push({lead:r,rooms:group});
    }
    return out;
  }
  // The stairs a group asks for: those kept on its rooms, else one automatic stair at its biggest room.
  function wanted(g) {
    const kept=g.rooms.filter(q=>Array.isArray(q.stairs));
    if(!kept.length) return [{room:g.lead,spec:{auto:true},index:0,stored:false}];
    return kept.flatMap(q=>q.stairs.slice(0,MAX).map((spec,index)=>({room:q,spec,index,stored:true})));
  }
  // Every stair of the part: {x, y, w, d, up, edge, inside, to, index, level, from, rise, width, auto, arrival, invalid?}.
  // to is the room the stair belongs to, index its place in that room's list. A stair that finds no place: {missing: true}.
  // Stairs placed by hand are laid first, as they are; the automatic ones then find a place clear of them.
  function place(model) {
    const out=[], doors=doorways(model), all=groups(model).flatMap(g=>wanted(g).map(w=>({...w,g})));
    const fixed=all.filter(w=>!w.spec.auto).map(w=>({w,s:stairOf(model,w)}));
    for(const w of all) {
      const r=w.room, rise=riseOf(model,r), floor=from(r.level), pitch=effective(r,w.spec), width=widthOf({width:w.spec.width,pitch});
      const base={to:r.id,index:w.index,level:r.level,from:floor,rise,width,auto:!!w.spec.auto,...(pitch?{pitch}:{})};
      if(!w.spec.auto) {
        const s=fixed.find(q=>q.w===w).s;
        // Of two stairs placed by hand over each other, the later one is the one that does not fit.
        const ok=fits(model,r,s,[...rooms(model).filter(q=>q.level===floor),...out.filter(q=>q.from===floor && !q.missing)],doors);
        out.push({...s,...base,arrival:arrival(r,s),...(ok?{}:{invalid:true})});
        continue;
      }
      // A ladder is not offered above 6 m.
      if(pitch==='ladder' && !size({pitch},rise)) {out.push({...base,missing:true});continue;}
      const length=run(rise,width,pitch);
      const blockers=[...rooms(model).filter(q=>q.level===floor),...out.filter(s=>s.from===floor && !s.missing),
        ...fixed.filter(q=>q.s.from===floor && !out.some(o=>o.to===q.w.room.id && o.index===q.w.index)).map(q=>q.s)];
      const spot=candidates(r,length,model,width,pitch).find(s=>s.x>=-1e-6 && s.y>=-1e-6 && s.x+s.w<=model.length+1e-6 && s.y+s.d<=model.width+1e-6 &&
        !blockers.some(q=>ferroRooms.overlaps(q,s)) && !doors.some(q=>ferroRooms.overlaps(q,s)) &&
        // A stair through the floor of the platform stays clear of the other platforms of that level.
        (!s.inside || !rooms(model).some(q=>q.id!==r.id && q.level===r.level && ferroRooms.overlaps(q,s))));
      out.push(spot?{...spot,...base,arrival:arrival(r,spot)}:{...base,missing:true});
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
  function candidates(r,length,model,wide=WIDTH,pitch) {
    const WIDTH=wide, out=[], at=(lo,hi)=>[lo+.1,(lo+hi)/2-WIDTH/2,hi-WIDTH-.1].filter(v=>v>=lo-1e-6 && v+WIDTH<=hi+1e-6);
    if(r.level==='loft') {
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
    // A ladder stands square to an edge, outside, and nowhere else.
    if(pitch==='ladder') return out.map(s=>({...s,x:round(s.x),y:round(s.y)}));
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
  // ---- Stairs placed by hand ----
  // The ways a stair can stand at a platform, each a track along which it slides: {edge, inside, up, lo, hi} with the
  // offsets it may take. Square to an edge (climbing onto it), along an edge outside (climbing towards one end) and along
  // an edge inside, through an opening in the floor. A loft: through its floor under the ridge, or at a gable end.
  // L: false (straight), true (an L stair), 'U' (a U stair: square to an edge outside, or along an edge inside), 'wrap' (a stair round a lift: only inside a platform, never a loft) or 'top' (a stair
  // with a top landing: only along an edge outside, its flights may reach past the end of the edge but the landing may not).
  function tracks(model,r,length,width,L=false,pitch) {
    if(L && r.level==='loft') return [];
    if(L==='top') {
      const out=[], hold=landing(width), flight=length-hold;
      for(const edge of edges) {
        const len=edge[0]==='y'?r.w:r.d;
        for(const up of edge[0]==='y'?['x+','x-']:['y+','y-']) {
          const lo=up[1]==='+'?-flight:0, hi=up[1]==='+'?len-length:len-hold;
          if(hi>=lo-EPS) out.push({edge,inside:false,up,lo:round(lo),hi:round(Math.max(lo,hi))});
        }
      }
      return out;
    }
    if(L==='wrap' && !(length>0 && width>0)) return [];
    const out=[], add=(edge,inside,up,lo,hi)=>{if(hi>=lo-EPS && (L!=='wrap' || inside) && (L!=='U' || (inside?up[0]!==edge[0]:up===square[edge])) && (pitch!=='ladder' || (!inside && up===square[edge]))) out.push({edge,inside,up,lo:round(lo),hi:round(Math.max(lo,hi))});};
    if(r.level==='loft') {
      for(const up of ['x-','x+']) add('ridge',true,up,.1,r.w-length-.1);
      for(const up of ['y+','y-']) add('ridge',true,up,.1,r.w-width-.1);
      for(const edge of ['x1','x0']) add(edge,false,square[edge],0,r.d-width);
      return out;
    }
    for(const edge of edges) {
      const len=edge[0]==='y'?r.w:r.d, way=edge[0]==='y'?['x+','x-']:['y+','y-'];
      add(edge,false,square[edge],0,len-width);
      for(const up of way) add(edge,false,up,0,len-length);
      for(const up of way) add(edge,true,up,.1,len-length-.1);
    }
    return out;
  }
  // Whether a hand-placed stair asks for something that can exist: a known edge, a way up that fits it, a number.
  function sound(spec) {
    if(!spec || typeof spec!=='object' || !ups.includes(spec.up) || !Number.isFinite(spec.offset)) return false;
    if(spec.type!==undefined) {
      const turned=spec.edge!=='ridge' && (spec.turn==='left' || spec.turn==='right');
      // A stair round a lift stands inside, along an edge.
      const ok=spec.type==='L'?turned:spec.type==='wrap'?turned && spec.inside===true && edges.includes(spec.edge) && spec.up[0]!==spec.edge[0] && (spec.core===undefined || spec.core==='lift' || spec.core==='open'):
        spec.type==='top'?!spec.inside && edges.includes(spec.edge) && spec.up[0]!==spec.edge[0]:
        spec.type==='U'?turned && edges.includes(spec.edge) && (spec.inside?spec.up[0]!==spec.edge[0]:spec.up===square[spec.edge]):false;
      if(!ok) return false;
    }
    // A ladder stands square to an edge, outside.
    if(pit(spec)==='ladder' && (spec.edge==='ridge' || spec.inside===true || !edges.includes(spec.edge) || spec.up!==square[spec.edge])) return false;
    if(spec.edge==='ridge') return true;
    if(!edges.includes(spec.edge)) return false;
    return spec.up[0]===spec.edge[0]?!spec.inside && spec.up===square[spec.edge]:true;
  }
  // The rectangle a hand-placed stair takes on the floor it stands on.
  function shape(model,r,spec,dims) {
    spec=normal(r,spec);
    // A loft has no opening in its floor to turn in: a stair with a form on a loft is a straight one.
    if(r.level==='loft' && spec.type) {spec={edge:spec.edge,inside:spec.inside,up:spec.up,offset:spec.offset,width:spec.width};dims=null;}
    dims=dims || size(spec,riseOf(model,r));
    // A bent stair needs a rise it fits: else it has no size and does not fit.
    if(!dims) return {x:0,y:0,w:0,d:0,up:spec.up,edge:spec.edge,inside:true,from:from(r.level),...formOf(spec)};
    const w=dims.across, o=spec.offset, e=spec.edge, up=spec.up, L=dims.along;
    let s;
    if(e==='ridge') {
      const ridge=model.width/2;
      s=up[0]==='x'?{x:r.x+o,y:ridge-w/2,w:L,d:w}:{x:r.x+o,y:up==='y+'?ridge-L:ridge,w,d:L};
    } else {
      const along=(e[0]==='y'?r.x:r.y)+o;
      if(up[0]===e[0]) s={y1:{x:along,y:r.y+r.d,w,d:L},y0:{x:along,y:r.y-L,w,d:L},x1:{x:r.x+r.w,y:along,w:L,d:w},x0:{x:r.x-L,y:along,w:L,d:w}}[e];
      else if(!spec.inside) s={y1:{x:along,y:r.y+r.d,w:L,d:w},y0:{x:along,y:r.y-w,w:L,d:w},x1:{x:r.x+r.w,y:along,w,d:L},x0:{x:r.x-w,y:along,w,d:L}}[e];
      else s={y1:{x:along,y:r.y+r.d-w-.1,w:L,d:w},y0:{x:along,y:r.y+.1,w:L,d:w},x1:{x:r.x+r.w-w-.1,y:along,w,d:L},x0:{x:r.x+.1,y:along,w,d:L}}[e];
    }
    const out={x:round(s.x),y:round(s.y),w:round(s.w),d:round(s.d),up,edge:e,inside:e==='ridge' || !!spec.inside,from:from(r.level)};
    const rise=riseOf(model,r);
    if(pit(spec)) out.pitch=pit(spec);
    if(isL(spec)) Object.assign(out,formOf(spec),lshape({...out,width:widthOf(spec),turn:spec.turn,rise}));
    if(isU(spec)) Object.assign(out,formOf(spec),ushape({...out,width:widthOf(spec),turn:spec.turn,rise}));
    if(isTop(spec)) Object.assign(out,formOf(spec),topshape({...out,width:widthOf(spec),rise,pitch:pit(spec)}));
    if(isWrap(spec)) Object.assign(out,formOf(spec),wrapshape({...out,width:widthOf(spec),turn:spec.turn,rise}));
    return out;
  }
  function stairOf(model,w) {return sound(normal(w.room,w.spec))?shape(model,w.room,w.spec):{x:0,y:0,w:0,d:0,up:'x+',edge:'y1',inside:false,from:from(w.room.level)};}
  // A hand-placed stair fits where it stands inside the part, on free floor of the level below (clear of its rooms, the
  // other stairs and the doorways), meeting its platform at the head: inside the platform through an opening in its
  // floor clear of the other platforms of the level, or beside it, not through another platform.
  function fits(model,r,s,others,doors=doorways(model)) {
    if(!(s.w>EPS && s.d>EPS)) return false;
    if(!(s.x>=-EPS && s.y>=-EPS && s.x+s.w<=model.length+EPS && s.y+s.d<=model.width+EPS)) return false;
    if(others.some(q=>overlaps(q,s)) || doors.some(q=>overlaps(q,s))) return false;
    // An L stair beside the platform must arrive at it: with the wrong turn its last flight leads away.
    if(!s.inside && s.parts && !arrival(r,s)) return false;
    // A stair with a top landing has the whole landing along the edge it stands at.
    if(!s.inside && s.type==='top') {
      const a=arrival(r,s), lo=a.axis==='x'?r.x:r.y, hi=a.axis==='x'?r.x+r.w:r.y+r.d;
      if(a.lo<lo-EPS || a.hi>hi+EPS) return false;
    }
    const level=rooms(model).filter(q=>q.level===r.level && q.id!==r.id);
    if(s.inside) {
      if(!(s.x>=r.x-EPS && s.y>=r.y-EPS && s.x+s.w<=r.x+r.w+EPS && s.y+s.d<=r.y+r.d+EPS)) return false;
      if(r.level==='loft') {
        // Through the loft floor only where there is headroom: the head of the stair under the 1,9 m band.
        const band=ferroRooms.loftBand(model);
        if(!band) return false;
        const head=headPoint(s);
        if(head[1]<band[0]-EPS || head[1]>band[1]+EPS) return false;
      }
      return !level.some(q=>overlaps(q,s));
    }
    return ![r,...level].some(q=>overlaps(q,s));
  }
  // The middle of the top step: where the stair arrives.
  function headPoint(s) {
    if(s.parts) s=s.parts[s.parts.length-1];
    const alongX=s.up[0]==='x', rising=s.up[1]==='+';
    return alongX?[rising?s.x+s.w:s.x,s.y+s.d/2]:[s.x+s.w/2,rising?s.y+s.d:s.y];
  }
  // Where a stair arrives on its platform's edge, for the opening in the railing: {axis, at, lo, hi} (a run along axis at
  // the line at, from lo to hi), or null for a stair that comes up through the floor.
  function arrival(r,s) {
    if(s.inside) return null;
    // A stair with a top landing arrives at the landing, the last of its corners.
    if(s.type==='top' && s.corners) s={...s.corners[s.corners.length-1],up:s.up};
    else if(s.parts) s=s.parts[s.parts.length-1];
    const alongX=s.up[0]==='x', rising=s.up[1]==='+';
    const onY=Math.abs(s.y-(r.y+r.d))<EPS?r.y+r.d:Math.abs(s.y+s.d-r.y)<EPS?r.y:null;
    const onX=Math.abs(s.x-(r.x+r.w))<EPS?r.x+r.w:Math.abs(s.x+s.w-r.x)<EPS?r.x:null;
    if(onY!==null) {
      // Beside an edge along x: square, the whole width; along it, the last metre at the head.
      if(!alongX) return {axis:'x',at:onY,lo:s.x,hi:s.x+s.w};
      const land=Math.min(s.w,Math.max(s.d,WIDTH)), head=rising?s.x+s.w:s.x;
      return {axis:'x',at:onY,lo:round(rising?head-land:head),hi:round(rising?head:head+land)};
    }
    if(onX!==null) {
      if(alongX) return {axis:'y',at:onX,lo:s.y,hi:s.y+s.d};
      const land=Math.min(s.d,Math.max(s.w,WIDTH)), head=rising?s.y+s.d:s.y;
      return {axis:'y',at:onX,lo:round(rising?head-land:head),hi:round(rising?head:head+land)};
    }
    return null;
  }
  // The stair of room id at index in the list of place(), or null.
  const find=(model,id,index)=>place(model).find(s=>s.to===id && s.index===index) || null;
  // A hand-placed stair standing exactly where a stair of place() stands now.
  function specOf(model,s) {
    const r=rooms(model).find(q=>q.id===s.to);
    if(!r) return null;
    const ridge=r.level==='loft' && s.inside;
    const offset=ridge?s.x-r.x:s.edge[0]==='y'?s.x-r.x:s.y-r.y;
    return {edge:ridge?'ridge':s.edge,inside:!!s.inside,up:s.up,offset:round(offset),width:widthOf(s),...formOf(s)};
  }
  // What the other stairs and rooms of the level below leave free for stair index of room id: its context for fits().
  function context(model,id,index) {
    const r=rooms(model).find(q=>q.id===id);
    if(!r) return null;
    const floor=from(r.level), placed=place(model);
    const others=[...rooms(model).filter(q=>q.level===floor),...placed.filter(s=>s.from===floor && !s.missing && !(s.to===id && s.index===index))];
    const rise=riseOf(model,r), current=placed.find(s=>s.to===id && s.index===index);
    return {r,floor,others,doors:doorways(model),rise,dims:size(current || {},rise) || {along:0,across:0},current:current};
  }
  const centre=s=>[s.x+s.w/2,s.y+s.d/2];
  // Every place the stair could take, nearest to the point (its middle, in the part's metres) first among equals:
  // {any: the nearest place at all, ok: the nearest place where it fits}, each {spec, s, d}. only: limits the search to
  // one edge ({edge, inside}). A small detour keeps the stair on its own track and its own way up.
  // type: 'L' | 'wrap' | 'top' | 'straight' to change the form of the stair (it keeps its own otherwise), turn: the way an L or wrap stair
  // turns, core: 'lift' | 'open' for a stair round a lift.
  function nearest(model,id,index,point,{only=null,width=null,type=null,turn=null,core=null,pitch=null}={}) {
    const c=context(model,id,index);
    if(!c) return {any:null,ok:null};
    const cur=c.current && !c.current.missing?specOf(model,c.current):null;
    let any=null, ok=null, form=type===null?cur?.type:type;
    // pitch: 'normal' | 'steep' | 'ladder' to change the pitch (it keeps its own otherwise). Only a straight stair, or one with a top
    // landing (not with a ladder), has a pitch: a form that cannot keep it takes the stair back to the ordinary one.
    let at=pitch===null?cur?.pitch:pitch==='normal'?undefined:pitch;
    if(at==='ladder' && form==='top') {if(pitch!==null) form='straight';else at=undefined;}
    if(at && form && form!=='top' && form!=='straight') at=undefined;
    const w=width ?? widthOf({width:at===cur?.pitch?(cur?.width ?? c.current?.width):undefined,pitch:at});
    const kind=form==='L'?{type:'L',turn:turn || cur?.turn || 'left'}:form==='wrap'?{type:'wrap',turn:turn || cur?.turn || 'left',core:core || cur?.core || 'lift'}:form==='top'?{type:'top'}:form==='U'?{type:'U',turn:turn || cur?.turn || 'left'}:{};
    if(at) kind.pitch=at;
    const dims=size({width:w,...kind},c.rise);
    if(!dims) return {any:null,ok:null};
    // An L stair arrives only with the right turn at a place: the turn given (or its own) is kept where it works, else the other.
    const kinds=kind.type==='L'?[kind,{...kind,turn:kind.turn==='left'?'right':'left'}]:[kind];
    for(const t of tracks(model,c.r,dims.along,dims.across,bent(kind),at)) {
      if(only && ((only.edge!==undefined && t.edge!==only.edge) || !!t.inside!==!!only.inside)) continue;
      const stay=cur && cur.edge===t.edge && !!cur.inside===!!t.inside?0:.15, turn=cur && cur.up===t.up?0:.01;
      const n=Math.floor((t.hi-t.lo)/STEP+EPS), offsets=new Set([t.lo,t.hi]);
      for(let k=0;k<=n;k++) offsets.add(round(Math.ceil((t.lo-EPS)/STEP)*STEP+k*STEP));
      for(const offset of offsets) {
        if(offset<t.lo-EPS || offset>t.hi+EPS) continue;
        const [x,y]=centre(shape(model,c.r,{edge:t.edge,inside:t.inside,up:t.up,offset:round(offset),width:w,...kind},dims)), d=Math.hypot(x-point[0],y-point[1])+stay+turn;
        kinds.forEach((k,i)=>{
          const spec={edge:t.edge,inside:t.inside,up:t.up,offset:round(offset),width:w,...k}, s=shape(model,c.r,spec,dims), dk=d+(i?.05:0);
          if(i===0 && (!any || d<any.d-EPS)) any={spec,s,d};
          if((!ok || dk<ok.d-EPS) && fits(model,c.r,s,c.others,c.doors)) ok={spec,s,d:dk};
        });
      }
    }
    return {any,ok};
  }
  // A stair dragged so its middle is at point: the nearest place where it fits, while that is close to the pointer.
  // Over a place where it does not fit it stays where it was (spec: null) and ghost shows where the pointer is.
  // A pointer further than FAR from every place the stair could take is not over a place for it: the ghost then stands
  // where the pointer is, as the stair stands now.
  const SLIDE=.5, FAR=1.2;
  function drag(model,id,index,point,opts) {
    const {any,ok}=nearest(model,id,index,point,opts);
    if(!any) return {spec:null,ghost:null};
    const [ax,ay]=centre(any.s);
    if(Math.hypot(ax-point[0],ay-point[1])>FAR) {
      const now=find(model,id,index), w=now && !now.missing?now.w:any.s.w, d=now && !now.missing?now.d:any.s.d;
      return {spec:null,ghost:{x:round(point[0]-w/2),y:round(point[1]-d/2),w,d,up:now?.up || any.s.up,from:any.s.from}};
    }
    if(ok && ok.d<=any.d+SLIDE) return {spec:ok.spec,ghost:null};
    return {spec:null,ghost:any.s};
  }
  // One step along the edge the stair stands at: as far as it fits, at most by metres. null when it cannot move.
  function step(model,id,index,by) {
    const c=context(model,id,index);
    if(!c?.current || c.current.missing) return null;
    const spec=specOf(model,c.current), t=tracks(model,c.r,c.dims.along,c.dims.across,bent(spec),spec.pitch).find(q=>q.edge===spec.edge && !!q.inside===!!spec.inside && q.up===spec.up);
    if(!t) return null;
    const want=round(clamp(spec.offset+by,t.lo,t.hi));
    let best=null;
    const n=Math.ceil(Math.abs(want-spec.offset)/STEP-EPS);
    for(let k=1;k<=n;k++) {
      const offset=k===n?want:round(spec.offset+Math.sign(by)*k*STEP), q={...spec,offset};
      if(fits(model,c.r,shape(model,c.r,q,c.dims),c.others,c.doors)) best=q; else if(best) break;
    }
    return best;
  }
  // The ways up a stair can take where it stands (its edge, inside or not, at its place along the edge): each {up, spec, fits}.
  function ways(model,id,index) {
    const c=context(model,id,index);
    if(!c?.current || c.current.missing) return [];
    const spec=specOf(model,c.current);
    return tracks(model,c.r,c.dims.along,c.dims.across,bent(spec),spec.pitch).filter(t=>t.edge===spec.edge && !!t.inside===!!spec.inside).map(t=>{
      let q={...spec,up:t.up,offset:round(clamp(spec.offset,t.lo,t.hi))};
      const ok=x=>fits(model,c.r,shape(model,c.r,x,c.dims),c.others,c.doors);
      // Turned the other way up an L stair may need the other turn to arrive at the platform.
      if(isL(q) && !ok(q)) {const other={...q,turn:q.turn==='left'?'right':'left'};if(ok(other)) q=other;}
      return {up:t.up,spec:q,fits:ok(q)};
    });
  }
  // The edges a stair of this platform can stand at, in the order they are offered: {edge, inside, fits}.
  function places(model,id,index) {
    const c=context(model,id,index);
    if(!c) return [];
    const width=widthOf(c.current), out=[], dims=c.dims;
    for(const t of tracks(model,c.r,dims.along,dims.across,bent(c.current),c.current.pitch)) {
      let q=out.find(o=>o.edge===t.edge && o.inside===!!t.inside);
      if(!q) out.push(q={edge:t.edge,inside:!!t.inside,fits:false});
      if(q.fits) continue;
      const form=formOf(c.current), forms=form.type==='L'?[form,{...form,turn:form.turn==='left'?'right':'left'}]:[form];
      for(let o=t.lo;o<=t.hi+EPS && !q.fits;o=round(o+STEP)) q.fits=forms.some(f=>fits(model,c.r,shape(model,c.r,{...t,offset:o,width,...f},dims),c.others,c.doors));
    }
    return out;
  }
  // Whether stair index of room id would fit as spec, the other stairs staying where they are.
  function test(model,id,index,spec) {
    const c=context(model,id,index);
    if(!c) return false;
    spec=normal(c.r,spec);
    return sound(spec) && fits(model,c.r,shape(model,c.r,spec,size(spec,c.rise)),c.others,c.doors);
  }
  // The platform a stair goes to, as named inside a sentence: «mesanin», «lager 2», «2. etasje», «loft».
  function target(model,id) {
    const r=rooms(model).find(q=>q.id===id);
    if(!r) return '';
    const t=r.level==='deck' || r.level==='loft'?ferroRooms.names(rooms(model))(r):ferroRooms.titles[r.level];
    return /^[A-ZÆØÅ]{2,}/.test(t)?t:t.charAt(0).toLowerCase()+t.slice(1);
  }
  // The range along its edge a stair can slide: {lo, hi}.
  function range(model,id,index) {
    const c=context(model,id,index);
    if(!c?.current || c.current.missing) return null;
    const spec=specOf(model,c.current), t=tracks(model,c.r,c.dims.along,c.dims.across,bent(spec),spec.pitch).find(q=>q.edge===spec.edge && !!q.inside===!!spec.inside && q.up===spec.up);
    return t?{lo:t.lo,hi:t.hi}:null;
  }
  // A new stair for a platform: the first free automatic place, as a stair placed by hand. null when there is none.
  function fresh(model,id,width=WIDTH) {
    const r=rooms(model).find(q=>q.id===id);
    if(!r) return null;
    const probe={...model,rooms:rooms(model).map(q=>q.id===id?{...q,stairs:[...(Array.isArray(q.stairs)?q.stairs:[{auto:true}]),{auto:true,width}]}:q)};
    const s=place(probe).find(q=>q.to===id && q.index===(Array.isArray(r.stairs)?r.stairs.length:1));
    return s && !s.missing?specOf(probe,s):null;
  }
  // How many stairs reach the platform of room id (its whole group), and whether one more may be added.
  function count(model,id) {
    const g=groups(model).find(q=>q.rooms.some(r=>r.id===id));
    return g?place(model).filter(s=>g.rooms.some(r=>r.id===s.to)).length:0;
  }
  // The platforms that can take another stair: room ids, one per group (its biggest room).
  function open(model) {
    return groups(model).filter(g=>place(model).filter(s=>g.rooms.some(r=>r.id===s.to)).length<MAX).map(g=>g.lead.id);
  }
  // Platforms whose stairs were all taken away: [room id], one per group.
  function bare(model) {
    return groups(model).filter(g=>wanted(g).length===0).map(g=>g.lead.id);
  }
  // Stairs from a link: plain data only, at most two. Never throws.
  function clean(list) {
    if(!Array.isArray(list)) return undefined;
    const out=[];
    for(const raw of list.slice(0,MAX)) {
      if(!raw || typeof raw!=='object') continue;
      const asked=raw.pitch==='steep' || raw.pitch==='ladder'?raw.pitch:undefined;
      const wide=p=>Number.isFinite(raw.width)?{width:widthOf({width:raw.width,pitch:p})}:{};
      if(raw.auto===true) {out.push({auto:true,...(asked?{pitch:asked}:{}),...wide(asked)});continue;}
      const spec={edge:raw.edge,inside:raw.inside===true,up:raw.up,offset:Number.isFinite(raw.offset)?round(clamp(raw.offset,-200,200)):NaN};
      const turned=(raw.turn==='left' || raw.turn==='right') && spec.edge!=='ridge';
      if(raw.type==='L' && turned) Object.assign(spec,{type:'L',turn:raw.turn});
      if(raw.type==='wrap' && turned && spec.inside) Object.assign(spec,{type:'wrap',turn:raw.turn,core:coreOf(raw)});
      // A top landing stands along an edge outside: a square or inside stair loses the type and stays a straight stair.
      if(raw.type==='U' && turned && sound({...spec,type:'U',turn:raw.turn})) Object.assign(spec,{type:'U',turn:raw.turn});
      if(raw.type==='top' && sound({...spec,type:'top'})) spec.type='top';
      // A pitch stays only on a straight stair (or one with a top landing); a ladder only square to an edge, outside.
      const pitch=asked && (!spec.type || spec.type==='top') && sound({...spec,pitch:asked})?asked:undefined;
      Object.assign(spec,wide(pitch),pitch?{pitch}:{});
      if(sound(spec)) out.push(spec);
    }
    return out;
  }
  // One line for the summary: «Trapp til mesanin · rett · 1,0 m bred · 17 trinn · ved fremre gavl».
  // to: the platform's name in a sentence; wall: the name of an outer wall by its key, in a sentence.
  const fmtW=new Intl.NumberFormat('nb-NO',{minimumFractionDigits:1,maximumFractionDigits:2});
  const turnName=s=>s.turn==='left'?'venstre':'høyre';
  function describe(s,to,wall=k=>sides[{sideA:'y1',sideB:'y0',front:'x0',back:'x1'}[k]]) {
    if(s.missing) return 'Trapp til '+to+' · plassering avklares';
    const where=s.level==='loft' && s.inside?'inne i loftet under mønet':
      (s.inside?(s.level==='deck'?'inne i dekket ved ':'inne i etasjen ved '):'ved ')+wall(walls[s.edge]);
    const pitch=pit(s);
    if(pitch==='ladder') return 'Trapp til '+to+' · leider'+(s.rise>3?' med ryggbøyle':'')+' · '+risers(s.rise,pitch)+' trinn · '+where+(s.invalid?' · får ikke plass der den står':'');
    return 'Trapp til '+to+' · '+(pitch==='steep'?(s.type==='top'?'driftstrapp med topprepos':'driftstrapp'):s.type==='L'?'L-trapp (sving '+turnName(s)+')':s.type==='U'?'U-trapp (sving '+turnName(s)+')':s.type==='wrap'?(s.core==='open'?'trapp rundt åpent trapperom':'trapp rundt løfteplattform (sving '+turnName(s)+')'):s.type==='top'?'rett med topprepos':'rett')+' · '+fmtW.format(s.width ?? WIDTH)+' m bred · '+risers(s.rise,pitch)+' trinn · '+(landed(s.rise) && !s.type?'med repos · ':'')+where+(s.invalid?' · får ikke plass der den står':'');
  }
  return {WIDTH,MIN_WIDTH,MAX_WIDTH,MAX,RISE,GOING,risers,run,landed,landing,flights,size,form:formOf,PITCH,LADDER_MAX:LADDER.max,widthRange,LIFT_HEIGHT,EYE,LANDING_FROM,sides,walls,toward,square,from,place,candidates,tracks,shape,fits,sound,
    headPoint,find,riseOf,specOf,nearest,test,target,drag,step,ways,places,range,fresh,count,open,bare,clean,describe,widthOf,groups};
})();
