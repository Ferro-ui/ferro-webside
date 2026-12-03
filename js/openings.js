const ferroOpenings = (() => {
  const walls = {front:'Fremre gavl',back:'Bakre gavl',sideA:'Langside A',sideB:'Langside B'};
  const types = {window:'Vindu',door:'Dør',gate:'Port'};
  function example(type) {
    const defaults = {window:[1.2,1.2,'sideA'],door:[1,2.1,'sideA'],gate:[4,4,'front']};
    const [width,height,wall] = defaults[type];
    return {type,count:1,width,height,wall};
  }
  function valid(g) {
    return g && Object.hasOwn(types,g.type) && Object.hasOwn(walls,g.wall) &&
      Number.isInteger(g.count) && g.count>0 && g.count<=999 &&
      [g.width,g.height].every(n=>Number.isFinite(n) && n>0 && n<=200);
  }
  const corner=.3, eps=1e-8;
  const finite=(n,max=200)=>Number.isFinite(n) && n>=0 && n<=max;
  // x (start along the wall) and sill are optional. A wall is either laid out automatically
  // (no group has x) or placed by hand (every group has x and count 1); anything else falls back to automatic.
  function tidy(groups) {
    const out=groups.map(g=>{
      const c={type:g.type,count:g.count,width:g.width,height:g.height,wall:g.wall};
      if(finite(g.x)) c.x=g.x;
      if(finite(g.sill)) c.sill=g.sill;
      return c;
    });
    for(const wall of Object.keys(walls)) {
      const on=out.filter(g=>g.wall===wall);
      if(on.some(g=>'x' in g) && !on.every(g=>'x' in g && g.count===1)) on.forEach(g=>delete g.x);
    }
    return out;
  }
  function restore(saved, model) {
    if (Array.isArray(saved.openings)) return tidy(saved.openings.filter(valid));
    const groups=[];
    const round=n=>Math.max(.01,Math.round(n*100)/100);
    const oldCount=[0,1,2,3].includes(saved.gates)?saved.gates:1;
    if(oldCount) {
      const width=round(Math.min(model.width/(oldCount+1)*.73,model.height*.82));
      groups.push({type:'gate',count:oldCount,width,height:round(Math.min(model.height*.74,width*1.28)),wall:saved.end==='back'?'back':'front'});
    }
    if(saved.windows!==false) for(const wall of ['sideA','sideB']) {
      groups.push({type:'window',count:1,width:round(model.length*.89),height:round(model.height*.27),wall});
    }
    return groups;
  }
  const spanOf=(model,wall)=>wall.startsWith('side')?model.length:model.width;
  // Roof rise above the eaves, as drawn: the gable uses the ridge rise, a mono roof slopes up towards Langside A.
  const rise=model=>model.roof==='gable'?ferroRooms.ridgeRise(model):model.roof==='mono'?Math.min(model.width*.14,model.height*.55):0;
  // Wall height at t metres along the facade, measured the same way the drawing places openings.
  function wallTop(model,wall,t) {
    const r=rise(model);
    if(wall.startsWith('side')) return model.height+(model.roof==='mono' && wall==='sideA'?r:0);
    const y=Math.min(Math.max(t,0),model.width);
    return model.height+r*(model.roof==='mono'?y/model.width:model.roof==='gable'?1-Math.abs(2*y/model.width-1):0);
  }
  // The roof profile is straight or peaked, so the lowest point over an opening is at one of its side edges.
  const clearance=(model,wall,a,b)=>Math.min(wallTop(model,wall,a),wallTop(model,wall,b));
  const pinned=(model,wall)=>model.openings.some(g=>g.wall===wall && Number.isFinite(g.x));
  // Positions on one wall. Hand-placed walls keep their x; automatic walls are spread evenly in a single row,
  // or null when the widths do not fit.
  function positions(model,wall) {
    const groups=model.openings.map((g,i)=>({g,i})).filter(({g})=>g.wall===wall);
    if(!groups.length) return null;
    if(pinned(model,wall)) return groups.map(({g,i})=>({group:i,copy:0,start:g.x,end:g.x+g.width})).sort((a,b)=>a.start-b.start);
    const span=spanOf(model,wall), used=groups.reduce((n,{g})=>n+g.count*g.width,0);
    if(used>span+eps) return null;
    const count=groups.reduce((n,{g})=>n+g.count,0), gap=Math.max(0,span-used)/(count+1);
    const out=[];
    let start=gap;
    for(const {g,i} of groups) for(let k=0;k<g.count;k++) {
      out.push({group:i,copy:k,start,end:start+g.width});
      start+=g.width+gap;
    }
    return out;
  }
  // Seen in the facade drawing, Langside B and Bakre gavl run right to left. Converts a start along the wall
  // to the distance from the left corner and back (the formula is its own inverse).
  function fromLeft(model,wall,start,width) {
    return wall==='sideB' || wall==='back'?spanOf(model,wall)-start-width:start;
  }
  const round1=n=>Math.round(n*10)/10;
  // Start of an opening dragged to start, kept on the wall with 0.3 m to each corner and snapped to 0.1 m.
  function snap(model,wall,start,width) {
    const span=spanOf(model,wall), lo=corner, hi=span-corner-width;
    if(hi<lo) return Math.max(0,Math.round((span-width)/2*1000)/1000);
    const step=Math.min(hi,Math.max(lo,round1(start)));
    return step<lo-eps?lo:step>hi+eps?hi:Math.round(step*1000)/1000;
  }
  // Turns an automatic wall into hand-placed openings at their current positions. Returns a function mapping
  // an old (group, copy) to the new group index.
  function pin(model,wall) {
    const keys=new Map();
    if(pinned(model,wall) || !model.openings.some(g=>g.wall===wall)) {
      return (group)=>group;
    }
    const span=spanOf(model,wall);
    let row=positions(model,wall);
    if(!row) {
      const items=model.openings.flatMap((g,i)=>g.wall===wall?Array.from({length:g.count},(_,k)=>({g,i,k})):[]);
      row=items.map(({g,i,k},n)=>{const start=Math.max(0,Math.min(span-g.width,span*(n+.5)/items.length-g.width/2));return {group:i,copy:k,start,end:start+g.width};});
    }
    const next=[];
    model.openings.forEach((g,i)=>{
      if(g.wall!==wall) {keys.set(i+':0',next.length);next.push(g);return;}
      for(const p of row.filter(p=>p.group===i)) {
        keys.set(i+':'+p.copy,next.length);
        const c={...g,count:1,x:Math.round(p.start*1000)/1000};next.push(c);
      }
    });
    model.openings.splice(0,model.openings.length,...next);
    return (group,copy=0)=>keys.get(group+':'+copy) ?? keys.get(group+':0');
  }
  // A new opening of this type centred at t on the wall, as a hand-placed group. The wall is pinned first.
  function placeAt(model,type,wall,t) {
    pin(model,wall);
    const g=example(type), span=spanOf(model,wall);
    g.wall=wall;
    if(g.width>span-2*corner) g.width=Math.max(.5,round1((span-2*corner)*.5));
    const limit=clearance(model,wall,t-g.width/2,t+g.width/2);
    if(g.height>limit) g.height=Math.max(.5,round1(limit*(type==='window'?.5:.85)));
    g.x=freeSpot(model,wall,snap(model,wall,t-g.width/2,g.width),g.width);
    model.openings.push(g);
    return model.openings.length-1;
  }
  // Nearest start to x where an opening of this width fits between the corners and the hand-placed openings
  // on the wall, 0.3 m clear of each. x itself when it is free, or when there is no such place.
  function freeSpot(model,wall,x,width) {
    const span=spanOf(model,wall);
    // A stretch of wall covered by another building part counts as taken, with the corner distance on both sides.
    const taken=[...model.openings.filter(o=>o.wall===wall && Number.isFinite(o.x)).map(o=>[o.x-corner,o.x+o.width+corner]),
      ...coveredOn(model,wall).map(([a,b])=>[a-corner,b+corner])].sort((a,b)=>a[0]-b[0]);
    const gaps=[];
    let from=corner;
    for(const [a,b] of taken) {if(a>from) gaps.push([from,a]);from=Math.max(from,b);}
    if(span-corner>from) gaps.push([from,span-corner]);
    let best=null;
    for(const [a,b] of gaps) {
      if(b-a<width-eps) continue;
      const v=Math.min(b-width,Math.max(a,x));
      // On the 0.1 m grid where the gap allows it.
      const grid=round1(v), at=grid>=a-eps && grid+width<=b+eps?grid:v;
      if(!best || Math.abs(at-x)<Math.abs(best-x)) best=at;
    }
    return best===null?x:round3(best);
  }
  // Stretches of a wall covered by another building part (model.covered, from js/sketch-bodies.js): no openings there.
  const coveredOn=(model,wall)=>model.covered?.[wall] || [];
  const onCovered=(model,wall,a,b)=>coveredOn(model,wall).some(([c,d])=>Math.min(b,d)-Math.max(a,c)>eps);
  // Openings that a new building part now covers move to the nearest free place on the same wall, or go when there is none.
  // Returns what went: [{type, wall}].
  function clearCovered(model) {
    const gone=[];
    for(const wall of Object.keys(walls)) {
      if(!coveredOn(model,wall).length) continue;
      const row=positions(model,wall);
      if(!row || !row.some(p=>onCovered(model,wall,p.start,p.end))) continue;
      pin(model,wall);
      for(let i=0;i<model.openings.length;i++) {
        const g=model.openings[i];
        if(g.wall!==wall || !onCovered(model,wall,g.x,g.x+g.width)) continue;
        model.openings.splice(i,1);
        const x=freeSpot(model,wall,snap(model,wall,g.x,g.width),g.width);
        if(onCovered(model,wall,x,x+g.width) || x<corner-eps || x+g.width>spanOf(model,wall)-corner+eps ||
          model.openings.some(o=>o.wall===wall && Number.isFinite(o.x) && Math.min(o.x+o.width,x+g.width)-Math.max(o.x,x)>eps)) {gone.push({type:g.type,wall});i--;continue;}
        g.x=x;model.openings.splice(i,0,g);
      }
    }
    return gone;
  }
  // Copy of a hand-placed opening next to it: to the right when there is room, otherwise to the left.
  function duplicate(model,index) {
    const g=model.openings[index], span=spanOf(model,g.wall), gap=.5;
    const c={...g};
    const right=g.x+g.width+gap, left=g.x-gap-g.width;
    c.x=freeSpot(model,g.wall,snap(model,g.wall,right+g.width<=span-corner+eps || left<corner?right:left,g.width),g.width);
    model.openings.push(c);
    return model.openings.length-1;
  }
  // Highest each group may be: the lowest clear height over all its copies. Groups that do not fit in a row are measured centred on the wall.
  function limits(model) {
    const out=model.openings.map(g=>{const a=(spanOf(model,g.wall)-g.width)/2;return clearance(model,g.wall,a,a+g.width);});
    for(const wall of Object.keys(walls)) {
      const placed=positions(model,wall);
      if(!placed) continue;
      const seen=new Set();
      for(const {group,start,end} of placed) {
        const c=clearance(model,wall,start,end);
        out[group]=seen.has(group)?Math.min(out[group],c):c;
        seen.add(group);
      }
    }
    return out;
  }
  // Height above the floor: a window's sill (brystning), a door's or gate's threshold (terskel). Doors and gates stand on the floor unless raised.
  // The concrete base wall (betongbrystning): 1200 mm, of which 900 mm stands above the floor and 300 mm below it.
  // Every new building part has it unless the visitor takes it away (model.base===false); one that stands there already has none.
  const base={top:.9,below:.3,text:'Betongbrystning 1200 mm (300 + 900)'};
  const hasBase=model=>model.base!==false && model.existing!==true;
  // A window without a chosen sill sits halfway up the wall, and over the base wall when there is one, as far as the wall allows.
  const sill=(model,g)=>{
    if(Number.isFinite(g.sill)) return g.sill;
    if(g.type!=='window') return 0;
    const middle=Math.max(0,(model.height-g.height)*.5);
    return hasBase(model)?Math.max(middle,Math.min(base.top,Math.max(0,model.height-g.height))):middle;
  };
  const round3=n=>Math.round(n*1000)/1000;
  // Free stretch of wall for a hand-placed opening: 0.3 m from each corner and from the openings on either side.
  // The opening's own place always counts as free, so an older sketch that is too tight never jumps.
  function room(model,index) {
    const g=model.openings[index], span=spanOf(model,g.wall);
    let lo=corner, hi=span-corner;
    for(const [a,b] of coveredOn(model,g.wall)) {
      if(b<=g.x+eps) lo=Math.max(lo,b+corner);
      else if(a>=g.x+g.width-eps) hi=Math.min(hi,a-corner);
    }
    model.openings.forEach((o,i)=>{
      if(i===index || o.wall!==g.wall || !Number.isFinite(o.x)) return;
      if(o.x+o.width<=g.x+eps) lo=Math.max(lo,o.x+o.width+corner);
      else if(o.x>=g.x+g.width-eps) hi=Math.min(hi,o.x-corner);
    });
    return {lo:Math.min(lo,g.x),hi:Math.max(hi,g.x+g.width)};
  }
  // Start of a hand-placed opening moved to x: on a 0.1 m grid, inside its free stretch, never over another opening.
  function moveTo(model,index,x) {
    const g=model.openings[index], {lo,hi}=room(model,index), max=hi-g.width;
    if(!Number.isFinite(x) || max<lo-eps) return g.x;
    return round3(Math.min(max,Math.max(lo,round1(x))));
  }
  // Highest sill or threshold that keeps the opening under the roof line, and the value kept in that range on a 0.1 m grid.
  const sillMax=(model,index)=>Math.max(0,limits(model)[index]-model.openings[index].height);
  function lift(model,index,value) {
    if(!Number.isFinite(value)) return sill(model,model.openings[index]);
    return round3(Math.min(sillMax(model,index),Math.max(0,round1(value))));
  }
  // Largest width and height for an opening where it stands. A hand-placed opening keeps to its free stretch;
  // the height leaves room for the sill or threshold under the roof line.
  function sizeLimits(model,index) {
    const g=model.openings[index], span=spanOf(model,g.wall);
    const r=Number.isFinite(g.x)?room(model,index):{lo:corner,hi:span-corner};
    return {width:Math.max(.1,round3(r.hi-r.lo)),height:Math.max(.1,round3(limits(model)[index]-sill(model,g)))};
  }
  // New width and height, kept inside sizeLimits. A wider hand-placed opening grows to the right and slides left when it meets something.
  function resize(model,index,{width,height}={}) {
    const g=model.openings[index];
    if(Number.isFinite(width) && width>0) {
      // The free stretch is measured before the opening changes, while it still sits between its neighbours.
      const free=Number.isFinite(g.x)?room(model,index):null, max=sizeLimits(model,index).width;
      g.width=round3(Math.min(max,width));
      if(free) g.x=round3(Math.max(free.lo,Math.min(g.x,free.hi-g.width)));
    }
    if(Number.isFinite(height) && height>0) g.height=round3(Math.min(sizeLimits(model,index).height,height));
    return g;
  }
  function layout(model) {
    const placed=[], issues=[], limit=limits(model);
    for(const wall of Object.keys(walls)) {
      if(!model.openings.some(g=>g.wall===wall)) continue;
      const row=positions(model,wall);
      // Hand-placed openings are always drawn where they are; the checks explain any conflict.
      if(!row || (!pinned(model,wall) && row.some(({group})=>model.openings[group].height>limit[group]+1e-8))) {
        issues.push(walls[wall]+' – åpningene får ikke plass i den viste veggflaten.');
        continue;
      }
      for(const {group,copy,start,end} of row) {
        const g=model.openings[group];
        placed.push({type:g.type,wall,start,end,bottom:sill(model,g),top:sill(model,g)+g.height,group,copy});
      }
    }
    return {placed,issues};
  }
  return {base,hasBase,walls,types,restore,tidy,layout,clearCovered,onCovered,example,rise,wallTop,clearance,positions,limits,pinned,fromLeft,snap,pin,placeAt,freeSpot,duplicate,sill,spanOf,corner,room,moveTo,sillMax,lift,sizeLimits,resize};
})();
