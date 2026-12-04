// The building as plain solids for the 3D model view: metres, z up, every part in its own frame (x along its length from
// Fremre gavl, y across from Langside B) with the origin and turn that place it in the main building's frame (js/sketch-bodies.js).
// Every rule comes from the pure helpers (openings, rooms, stairs, massing, colours); this module only turns their answers
// into walls with holes, roof planes, boxes and flights. No DOM.
const ferroGeometry=(()=>{
  const EPS=1e-6, THICK=.1, TOP=.15, SIDES=['front','back','sideA','sideB'];
  const round=n=>Math.round(n*1000)/1000;
  const LOOK={existing:'#dfe3e7',ground:'#c9ced4',glass:'#9ec9e0',door:'#5d6b78',gate:'#8c9aa6',base:'#b3b3ae',wall:'#e8e4dc',lift:'#a8bccb',terrace:'#b9a889',deck:'#a9bccf'};
  const ROLE={deck:'deck',loft:'loft',second:'floor',third:'floor'};
  // The part with every field the helpers read present.
  const modelOf=b=>({...b,openings:b.openings || [],rooms:b.rooms || [],parts:b.parts || {},base:b.base,ridgeRise:b.ridgeRise ?? null});
  const box=(role,min,max,color)=>({kind:'box',role,min:min.map(round),max:max.map(round),color});
  // The line of a wall in the part's frame: its start, its end, and the direction t runs along it.
  function wallLine(m,wall) {
    const L=m.length, W=m.width;
    return {front:{a:[0,0],b:[0,W]},back:{a:[L,0],b:[L,W]},sideB:{a:[0,0],b:[L,0]},sideA:{a:[0,W],b:[L,W]}}[wall];
  }
  // Outline of a wall in (t, z): up the wall top as ferroOpenings.wallTop gives it, with the apex of a gable.
  function outline(m,wall) {
    const span=ferroOpenings.spanOf(m,wall), top=t=>ferroOpenings.wallTop(m,wall,t);
    const pts=[[0,0],[span,0],[span,top(span)]];
    if(!wall.startsWith('side') && m.roof==='gable') pts.push([span/2,top(span/2)]);
    pts.push([0,top(0)]);
    return pts.map(([t,z])=>[round(t),round(z)]);
  }
  function roofPlanes(m,color) {
    const L=m.length, W=m.width, h=m.height, r=ferroOpenings.rise(m);
    const quad=pts=>({kind:'roof',points:pts.map(p=>p.map(round)),color});
    if(m.roof==='gable') return [quad([[0,0,h],[L,0,h],[L,W/2,h+r],[0,W/2,h+r]]),quad([[0,W,h],[0,W/2,h+r],[L,W/2,h+r],[L,W,h]])];
    if(m.roof==='mono') return [quad([[0,0,h],[L,0,h],[L,W,h+r],[0,W,h+r]])];
    return [quad([[0,0,h],[L,0,h],[L,W,h],[0,W,h]])];
  }
  // The base wall (betongbrystning) along a wall, left open where a door or gate reaches down into it.
  function baseBoxes(m,wall,placed) {
    const span=ferroOpenings.spanOf(m,wall), top=ferroOpenings.base.top;
    const cuts=placed.filter(o=>o.wall===wall && o.type!=='window' && o.bottom<top-EPS).map(o=>[o.start,o.end]).sort((a,b)=>a[0]-b[0]);
    const runs=[];
    let from=0;
    for(const [a,b] of cuts) {if(a-from>EPS) runs.push([from,a]);from=Math.max(from,b);}
    if(span-from>EPS) runs.push([from,span]);
    const L=m.length, W=m.width, out=0;
    return runs.map(([t0,t1])=>{
      const lo=wall==='front'?[-out,t0]:wall==='back'?[L-THICK,t0]:wall==='sideB'?[t0,-out]:[t0,W-THICK];
      const hi=wall==='front'?[THICK,t1]:wall==='back'?[L+out,t1]:wall==='sideB'?[t1,THICK]:[t1,W+out];
      return box('base',[...lo,0],[...hi,top],LOOK.base);
    });
  }
  function walls(m,color) {
    const {placed}=ferroOpenings.layout(m), out=[];
    for(const wall of SIDES) {
      const {a,b}=wallLine(m,wall), on=placed.filter(o=>o.wall===wall);
      out.push({kind:'wall',wall,a,b,outline:outline(m,wall),
        holes:on.map(o=>({t0:round(o.start),t1:round(o.end),z0:round(o.bottom),z1:round(o.top)})),thickness:THICK,color});
      for(const o of on) out.push({kind:'opening',type:o.type,wall,t0:round(o.start),t1:round(o.end),z0:round(o.bottom),z1:round(o.top),
        color:o.type==='window'?LOOK.glass:o.type==='door'?LOOK.door:LOOK.gate});
      if(ferroOpenings.hasBase(m)) out.push(...baseBoxes(m,wall,placed));
    }
    return out;
  }
  // Rooms that count: their level exists on this part and they fit inside it.
  function rooms(m) {
    const stuck=ferroRooms.misfits(m);
    return m.rooms.filter(r=>ferroRooms.allowed(m,r.level) && !stuck.has(r.id));
  }
  // A slab for every room above the ground, its top at the level's floor height and ferroRooms.BUILDUP thick.
  function slabs(m,list) {
    return list.filter(r=>r.level!=='ground').map(r=>{
      const z=ferroRooms.floorHeight(m,r.level,r);
      return box(ROLE[r.level] || 'floor',[r.x,r.y,z-ferroRooms.BUILDUP],[r.x+r.w,r.y+r.d,z],ferroRooms.color(r));
    });
  }
  // The inner walls of each storey: the wall runs less the doors, and a header above each door.
  function partitions(m,list) {
    const out=[], doorTop=ferroOpenings.example('door').height, half=THICK/2;
    const slab=(axis,at,from,to,z0,z1)=>axis==='y'?box('partition',[at-half,from,z0],[at+half,to,z1],LOOK.wall):box('partition',[from,at-half,z0],[to,at+half,z1],LOOK.wall);
    for(const level of ferroRooms.storeys) {
      const items=list.filter(r=>r.level===level && r.use!=='Åpent areal');
      if(!items.length) continue;
      const z0=ferroRooms.floorHeight(m,level);
      // Clear height of a line: the tallest room that has an edge on it.
      const heightAt=(axis,at,from,to)=>{
        const on=items.filter(r=>{
          const [lo,hi]=axis==='y'?[r.x,r.x+r.w]:[r.y,r.y+r.d], [s0,s1]=axis==='y'?[r.y,r.y+r.d]:[r.x,r.x+r.w];
          return (Math.abs(lo-at)<EPS || Math.abs(hi-at)<EPS) && Math.min(s1,to)-Math.max(s0,from)>EPS;
        });
        return on.length?Math.max(...on.map(r=>ferroRooms.roomHeight(m,r))):m.height-z0;
      };
      for(const run of ferroRooms.wallRuns(m,items,level)) {
        const h=heightAt(run.axis,run.at,run.start,run.end);
        if(run.end-run.start>EPS && h>EPS) out.push(slab(run.axis,run.at,run.start,run.end,z0,z0+h));
      }
      const seen=new Set();
      for(const r of items) for(const d of ferroRooms.doorsOf(m,items,r)) {
        if(ferroRooms.onOuter(m,r,d.side)) continue;
        const line=ferroRooms.doorLine(r,d), key=[line.axis,line.at,line.start,line.end].join();
        const h=heightAt(line.axis,line.at,line.start,line.end);
        if(seen.has(key) || h<=doorTop+EPS) continue;
        seen.add(key);
        out.push(slab(line.axis,line.at,line.start,line.end,z0+doorTop,z0+h));
      }
    }
    return out;
  }
  // Rectangle of a flight's stretch t0..t1 counted from the foot of the stair along its way up.
  function stretch(s,t0,t1) {
    const {x,y,w,d}=s;
    switch(s.up) {
      case 'x+': return {x:x+t0,y,w:t1-t0,d};
      case 'x-': return {x:x+w-t1,y,w:t1-t0,d};
      case 'y+': return {x,y:y+t0,w,d:t1-t0};
      default: return {x,y:y+d-t1,w,d:t1-t0};
    }
  }
  const flight=(r,up,z0,z1,steps)=>({kind:'flight',x:round(r.x),y:round(r.y),w:round(r.w),d:round(r.d),up,z0:round(z0),z1:round(z1),steps});
  const landing=(r,z)=>box('landing',[r.x,r.y,z-.1],[r.x+r.w,r.y+r.d,z],LOOK.deck);
  function stairs(m) {
    if(!m.rooms.some(r=>r.level!=='ground')) return [];
    const out=[];
    for(const s of ferroStairs.place(m)) {
      if(s.missing) continue;
      const base=ferroRooms.floorHeight(m,s.from);
      // Any stair the helper hands over in parts (L, wrap and later forms): its flights, and its landings in corner or corners.
      if(Array.isArray(s.parts) && s.parts.length) {
        for(const q of s.parts) out.push(flight(q,q.up,base+q.z0,base+q.z1,q.steps));
        for(const c of [].concat(s.corners || [],s.corner || [])) out.push(landing(c,base+c.z));
        if(s.type==='wrap' && s.core!=='open' && s.eye) out.push(box('lift',[s.eye.x,s.eye.y,base],[s.eye.x+s.eye.w,s.eye.y+s.eye.d,base+s.rise+ferroStairs.LIFT_HEIGHT],LOOK.lift));
        continue;
      }
      const {flights,landings}=ferroStairs.flights(s);
      for(const f of flights) out.push(flight(stretch(s,f.t0,f.t1),s.up,base+f.z0,base+f.z1,f.steps));
      for(const l of landings) out.push(landing(stretch(s,l.t0,l.t1),base+l.z));
    }
    return out;
  }
  // Wings, terraces and balconies against the main walls (js/sketch-massing.js).
  function massing(m,color) {
    return ferroMassing.parts(m).map(p=>{
      if(p.type==='wing') return box('wing',[p.x,p.y,0],[p.x+p.w,p.y+p.d,p.top],color);
      if(p.type==='terrace') return box('terrace',[p.x,p.y,0],[p.x+p.w,p.y+p.d,TOP],LOOK.terrace);
      return box('balcony',[p.x,p.y,p.floor-.2],[p.x+p.w,p.y+p.d,p.floor],LOOK.deck);
    });
  }
  function solidsOf(b) {
    const m=modelOf(b);
    // A building that stands there already is a plain box.
    if(b.existing===true) return [box('ground',[0,0,0],[m.length,m.width,m.height],LOOK.existing)];
    const color=ferroColors.hex('wall',m.wallColor), list=rooms(m);
    return [box('ground',[0,0,-.1],[m.length,m.width,0],LOOK.ground),...walls(m,color),...roofPlanes(m,ferroColors.hex('roof')),
      ...slabs(m,list),...partitions(m,list),...stairs({...m,rooms:list}),...massing(m,color)];
  }
  // Body-local points of a solid, for the bounds.
  function points(s) {
    if(s.kind==='wall') {
      const z=Math.max(...s.outline.map(p=>p[1]));
      return [[s.a[0],s.a[1],0],[s.b[0],s.b[1],z]];
    }
    if(s.kind==='opening') return [];
    if(s.kind==='roof') return s.points;
    if(s.kind==='box') return [s.min,s.max];
    return [[s.x,s.y,s.z0],[s.x+s.w,s.y+s.d,s.z1]];
  }
  function scene(bodies) {
    const rects=ferroBodies.layout(bodies), out=[];
    let x0=Infinity, y0=Infinity, x1=-Infinity, y1=-Infinity, z1=0;
    bodies.forEach((b,i)=>{
      const r=rects[i];
      if(!r) return;
      const turn=b.turn || 0, solids=solidsOf(b);
      for(const s of solids) for(const [x,y,z] of points(s)) {
        const [gx,gy]=ferroBodies.toGlobal(r,turn,[x,y]);
        x0=Math.min(x0,gx);x1=Math.max(x1,gx);y0=Math.min(y0,gy);y1=Math.max(y1,gy);z1=Math.max(z1,z);
      }
      out.push({id:b.id,existing:b.existing===true,origin:ferroBodies.origin(r,turn).map(round),turn,solids,steel:ferroSteel.members(modelOf(b))});
    });
    if(!out.length) x0=y0=x1=y1=0;
    return {units:'m',bounds:{x0:round(x0),y0:round(y0),x1:round(x1),y1:round(y1),z1:round(z1)},bodies:out};
  }
  return {scene};
})();
