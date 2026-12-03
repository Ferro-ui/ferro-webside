// A building is one or more parts. Part 1 is the main building from the first step; every further part stands
// against a wall of an earlier part, square to it, touches it along that wall and never overlaps another part.
// Global coordinates are the main building's: x along its length (Fremre gavl at x = 0), y across it (Langside B at y = 0).
// A part's own walls keep their usual names in its own frame; turn (quarter turns, counter-clockwise) places that
// frame in the global one, so a part's ridge or slope can run either way. Pure geometry: no DOM.
const ferroBodies=(()=>{
  const MAX=4, EPS=1e-6, TOUCH=.5, SNAP=.3;
  // Outward directions of the walls, in quarter turns from +x.
  const ORDER=['back','sideA','front','sideB'];
  const sides=['sideA','sideB','front','back'];
  const turnOf=w=>ORDER.indexOf(w);
  // The global side a part's own wall faces, and the part's own wall that faces a global side.
  const globalSide=(turn,wall)=>ORDER[(turnOf(wall)+turn)%4];
  const localWall=(turn,side)=>ORDER[(turnOf(side)-turn+8)%4];
  const round=n=>Math.round(n*1000)/1000;
  // Extent of a part on the ground: [along x, along y].
  const extent=b=>b.turn%2?[b.width,b.length]:[b.length,b.width];
  // Along a side of a rectangle: its length and where it starts.
  const span=(r,side)=>side==='sideA' || side==='sideB'?r.x1-r.x0:r.y1-r.y0;
  const start=(r,side)=>side==='sideA' || side==='sideB'?r.x0:r.y0;
  // Size of a part along the wall it stands against and out from it.
  const along=(b,side)=>{const [gx,gy]=extent(b);return side==='sideA' || side==='sideB'?gx:gy;};
  const out=(b,side)=>{const [gx,gy]=extent(b);return side==='sideA' || side==='sideB'?gy:gx;};
  // The rectangle of a part standing against side of rectangle p at offset along it.
  function against(p,side,offset,b) {
    const a=along(b,side), d=out(b,side);
    if(side==='sideA') return {x0:p.x0+offset,x1:p.x0+offset+a,y0:p.y1,y1:p.y1+d};
    if(side==='sideB') return {x0:p.x0+offset,x1:p.x0+offset+a,y0:p.y0-d,y1:p.y0};
    if(side==='front') return {x0:p.x0-d,x1:p.x0,y0:p.y0+offset,y1:p.y0+offset+a};
    return {x0:p.x1,x1:p.x1+d,y0:p.y0+offset,y1:p.y0+offset+a};
  }
  // Global rectangles of all parts, in list order. A part whose parent is missing gets null.
  function layout(bodies) {
    const byId=new Map(), out=[];
    bodies.forEach((b,i)=>{
      let r=null;
      if(i===0) {const [gx,gy]=extent(b);r={x0:0,y0:0,x1:gx,y1:gy};}
      else {const p=byId.get(b.attach?.to);if(p) r=against(p,b.attach.side,b.attach.offset,b);}
      out.push(r);if(r) byId.set(b.id,r);
    });
    return out;
  }
  // Where a part's own (0, 0) is in the global frame, and how its own axes turn.
  function origin(r,turn) {return [[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]][turn%4];}
  const rotate=(turn,[u,v])=>[[u,v],[-v,u],[-u,-v],[v,-u]][turn%4];
  function toGlobal(r,turn,point) {const [ox,oy]=origin(r,turn),[u,v]=rotate(turn,point);return [ox+u,oy+v];}
  function toLocal(r,turn,[x,y]) {const [ox,oy]=origin(r,turn);return rotate((4-turn%4)%4,[x-ox,y-oy]);}
  const overlap=(a0,a1,b0,b1)=>Math.min(a1,b1)-Math.max(a0,b0);
  // True when two rectangles share floor area.
  const overlaps=(a,b)=>overlap(a.x0,a.x1,b.x0,b.x1)>EPS && overlap(a.y0,a.y1,b.y0,b.y1)>EPS;
  // The stretch where rectangle a touches rectangle b, as a side of a and global coordinates along it, or null.
  function touch(a,b) {
    const ox=overlap(a.x0,a.x1,b.x0,b.x1), oy=overlap(a.y0,a.y1,b.y0,b.y1);
    if(ox>EPS && Math.abs(a.y1-b.y0)<EPS) return {side:'sideA',lo:Math.max(a.x0,b.x0),hi:Math.min(a.x1,b.x1)};
    if(ox>EPS && Math.abs(a.y0-b.y1)<EPS) return {side:'sideB',lo:Math.max(a.x0,b.x0),hi:Math.min(a.x1,b.x1)};
    if(oy>EPS && Math.abs(a.x0-b.x1)<EPS) return {side:'front',lo:Math.max(a.y0,b.y0),hi:Math.min(a.y1,b.y1)};
    if(oy>EPS && Math.abs(a.x1-b.x0)<EPS) return {side:'back',lo:Math.max(a.y0,b.y0),hi:Math.min(a.y1,b.y1)};
    return null;
  }
  // A point on a global side of rectangle r at coordinate c along it.
  const onSide=(r,side,c)=>side==='sideA'?[c,r.y1]:side==='sideB'?[c,r.y0]:side==='front'?[r.x0,c]:[r.x1,c];
  // Distance along a part's own wall for a global point on it: t runs along x for the long walls and along y for the gables.
  const along1=(wall,[u,v])=>wall==='sideA' || wall==='sideB'?u:v;
  // Stretches of each of part i's own walls covered by other parts: {wall: [[from, to], …]} in metres along the wall.
  function covered(bodies,rects,i) {
    const result={front:[],back:[],sideA:[],sideB:[]}, r=rects[i], turn=bodies[i].turn || 0;
    if(!r) return result;
    rects.forEach((q,j)=>{
      if(j===i || !q) return;
      const t=touch(r,q);
      if(!t) return;
      const wall=localWall(turn,t.side);
      const a=along1(wall,toLocal(r,turn,onSide(r,t.side,t.lo))), b=along1(wall,toLocal(r,turn,onSide(r,t.side,t.hi)));
      result[wall].push([round(Math.min(a,b)),round(Math.max(a,b))]);
    });
    for(const w of sides) result[w].sort((a,b)=>a[0]-b[0]);
    return result;
  }
  // Every place where two parts meet: {a, b, side (of a), lo, hi}.
  function junctions(rects) {
    const out=[];
    rects.forEach((a,i)=>rects.forEach((b,j)=>{
      if(j<=i || !a || !b) return;
      const t=touch(a,b);
      if(t) out.push({a:i,b:j,...t});
    }));
    return out;
  }
  // The outer edges of the whole building: every edge of every part, less the stretches shared with another part.
  function outline(rects) {
    const edges=[];
    rects.forEach((r,i)=>{
      if(!r) return;
      for(const side of sides) {
        let pieces=[[start(r,side),start(r,side)+span(r,side)]];
        rects.forEach((q,j)=>{
          if(j===i || !q) return;
          const t=touch(r,q);
          if(!t || t.side!==side) return;
          pieces=pieces.flatMap(([a,b])=>[[a,Math.min(b,t.lo)],[Math.max(a,t.hi),b]]).filter(([a,b])=>b-a>EPS);
        });
        for(const [a,b] of pieces) edges.push({body:i,side,from:onSide(r,side,a),to:onSide(r,side,b)});
      }
    });
    return edges;
  }
  const bounds=rects=>{
    const list=rects.filter(Boolean);
    return {x0:Math.min(...list.map(r=>r.x0)),y0:Math.min(...list.map(r=>r.y0)),x1:Math.max(...list.map(r=>r.x1)),y1:Math.max(...list.map(r=>r.y1))};
  };
  // Offsets that keep a part against the wall: flush within it, or covering all of it when the part is longer.
  function range(parent,side,length) {
    const s=span(parent,side);
    return length<=s+EPS?[0,round(s-length)]:[round(s-length),0];
  }
  // An offset on a 0.1 m grid inside the range, drawn to a corner or the middle when it is within 0.3 m of one.
  function snap(parent,side,length,offset) {
    const [lo,hi]=range(parent,side,length);
    const v=Math.max(lo,Math.min(hi,offset));
    for(const mark of [lo,hi,(lo+hi)/2]) if(Math.abs(v-mark)<=SNAP) return round(mark);
    return round(Math.max(lo,Math.min(hi,Math.round(v*10)/10)));
  }
  // Same-orientation rules for every part after the first: touches its parent along at least 0.5 m, overlaps nothing.
  function problems(bodies,rects=layout(bodies)) {
    const out=[];
    bodies.forEach((b,i)=>{
      if(i===0) return;
      const r=rects[i], p=rects.findIndex((_,k)=>bodies[k].id===b.attach?.to);
      if(!r || p<0) {out.push({kind:'detached',body:i});return;}
      const t=touch(r,rects[p]);
      if(!t || t.hi-t.lo<TOUCH-EPS) out.push({kind:'detached',body:i});
    });
    rects.forEach((a,i)=>rects.forEach((q,j)=>{if(j>i && a && q && overlaps(a,q)) out.push({kind:'overlap',body:j,other:i});}));
    return out;
  }
  const valid=bodies=>!problems(bodies).length;
  // After a change of size, every further part is kept against its wall: its offset is drawn back into the wall's range.
  // Changes the offsets in place and returns what still does not fit.
  function settle(bodies) {
    let rects=layout(bodies);
    bodies.forEach((b,i)=>{
      if(!i) return;
      const p=bodies.findIndex(q=>q.id===b.attach.to);
      if(p<0 || !rects[p]) return;
      const [lo,hi]=range(rects[p],b.attach.side,along(b,b.attach.side));
      b.attach.offset=round(Math.max(lo,Math.min(hi,b.attach.offset)));
      rects=layout(bodies);
    });
    return problems(bodies,rects);
  }
  // Quarter turn that gives the roof its direction against the wall it stands on.
  // Gable: the ridge runs along the wall or out from it. Mono: the high side is against the wall or away from it.
  function turnFor(roof,side,way) {
    const parentDir=(turnOf(side)+2)%4; // direction from the new part towards the wall it stands against
    // A part's own Langside A (the high side of a mono roof) faces quarter turn (1 + turn).
    if(roof==='mono') return way==='away'?(parentDir+1)%4:(parentDir+3)%4;
    const lengthAlongX=way==='along'?side==='sideA' || side==='sideB':side==='front' || side==='back';
    return lengthAlongX?0:1;
  }
  // Which way a part's roof runs relative to the wall it stands against: 'along' / 'out' for a gable, 'toward' / 'away' for a mono roof.
  function wayOf(b) {
    const side=b.attach?.side;
    if(!side) return '';
    if(b.roof==='mono') {
      // The high side of a mono roof faces the part's own Langside A.
      const high=globalSide(b.turn || 0,'sideA'), parentDir=ORDER[(turnOf(side)+2)%4];
      return high===parentDir?'toward':'away';
    }
    const ridgeX=(b.turn || 0)%2===0;
    return ridgeX===(side==='sideA' || side==='sideB')?'along':'out';
  }
  // Older and shared sketches: parts that are not plain data, or do not fit, are left out with everything standing on them.
  function restore(list,main) {
    const kept=[{id:1,turn:0,length:main.length,width:main.width}];
    if(!Array.isArray(list)) return [];
    const out=[];
    for(const raw of list.slice(0,MAX-1)) {
      if(!raw || typeof raw!=='object') continue;
      const {id,turn,length,width,height,attach}=raw;
      if(!Number.isInteger(id) || id<2 || kept.some(b=>b.id===id)) continue;
      if(![length,width].every(n=>Number.isFinite(n) && n>=.5 && n<=200) || !(Number.isFinite(height) && height>=.5 && height<=30)) continue;
      if(![0,1,2,3].includes(turn) || !attach || !sides.includes(attach.side) || !Number.isFinite(attach.offset) || !kept.some(b=>b.id===attach.to)) continue;
      const body={...raw,attach:{to:attach.to,side:attach.side,offset:round(attach.offset)},existing:raw.existing===true};
      if(!valid([...kept,body])) continue;
      kept.push(body);out.push(body);
    }
    return out;
  }
  // One axis grid for the whole building. Each new part brings its frame lines (frame: js/sketch-frame.js); lines less than
  // 0.1 m apart are one axis. Numbers run along x from Fremre gavl, letters along y from Langside A, over all parts.
  // An existing building brings no lines. Each axis lists the parts it runs through.
  function grid(bodies,rects,frame) {
    const xs=[], ys=[];
    bodies.forEach((b,i)=>{
      const r=rects[i];
      if(!r || b.existing) return;
      const g=frame.grid(b), odd=(b.turn || 0)%2===1;
      for(const t of g.frames) {const [x,y]=toGlobal(r,b.turn || 0,[t,0]);(odd?ys:xs).push({at:odd?y:x,body:i});}
      for(const t of g.columns) {const [x,y]=toGlobal(r,b.turn || 0,[0,t]);(odd?xs:ys).push({at:odd?x:y,body:i});}
    });
    const merge=list=>{
      list.sort((a,b)=>a.at-b.at);
      const out=[];
      for(const q of list) {
        const last=out.at(-1);
        if(last && q.at-last.first<=.1+EPS) {last.items.push(q.at);if(!last.bodies.includes(q.body)) last.bodies.push(q.body);}
        else out.push({first:q.at,items:[q.at],bodies:[q.body]});
      }
      return out.map(a=>({at:round(a.items.reduce((n,v)=>n+v,0)/a.items.length),bodies:a.bodies}));
    };
    const numbers=merge(xs).map((a,i)=>({...a,label:String(i+1)}));
    const letters=merge(ys).reverse().map((a,i)=>({...a,label:frame.letter(i)}));
    return {numbers,letters};
  }
  // One name per part, the same everywhere: Hovedbygg, then Tilbygg 1, Tilbygg 2 in order; a building that stands
  // there already is Eksisterende bygg. Next to an existing building every new part is a tilbygg, the first one too.
  function names(list) {
    const existing=list.filter(b=>b?.existing).length, plain=!existing;
    let n=0, e=0;
    return list.map((b,i)=>{
      if(b?.existing) {e++;return existing>1?'Eksisterende bygg '+e:'Eksisterende bygg';}
      if(plain && i===0) return 'Hovedbygg';
      n++;
      return 'Tilbygg '+n;
    });
  }
  return {MAX,TOUCH,sides,names,grid,globalSide,localWall,extent,span,start,along,out,against,layout,origin,toGlobal,toLocal,overlaps,touch,onSide,
    covered,junctions,outline,bounds,range,snap,problems,valid,settle,turnFor,wayOf,restore};
})();
