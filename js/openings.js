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
      if(g.type==='window' && finite(g.sill)) c.sill=g.sill;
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
    g.x=snap(model,wall,t-g.width/2,g.width);
    model.openings.push(g);
    return model.openings.length-1;
  }
  // Copy of a hand-placed opening next to it: to the right when there is room, otherwise to the left.
  function duplicate(model,index) {
    const g=model.openings[index], span=spanOf(model,g.wall), gap=.5;
    const c={...g};
    const right=g.x+g.width+gap, left=g.x-gap-g.width;
    c.x=snap(model,g.wall,right+g.width<=span-corner+eps || left<corner?right:left,g.width);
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
  const sill=(model,g)=>g.type!=='window'?0:Number.isFinite(g.sill)?g.sill:Math.max(0,(model.height-g.height)*.5);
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
  return {walls,types,restore,tidy,layout,example,rise,wallTop,clearance,positions,limits,pinned,fromLeft,snap,pin,placeAt,duplicate,sill,spanOf,corner};
})();
