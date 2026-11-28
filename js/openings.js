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
  function restore(saved, model) {
    if (Array.isArray(saved.openings)) return saved.openings.filter(valid);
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
  // Positions in a single row on one wall without rescaling, or null when the widths do not fit.
  function positions(model,wall) {
    const groups=model.openings.map((g,i)=>({g,i})).filter(({g})=>g.wall===wall);
    const span=spanOf(model,wall), used=groups.reduce((n,{g})=>n+g.count*g.width,0);
    if(!groups.length || used>span+1e-8) return null;
    const count=groups.reduce((n,{g})=>n+g.count,0), gap=Math.max(0,span-used)/(count+1);
    const out=[];
    let start=gap;
    for(const {g,i} of groups) for(let k=0;k<g.count;k++) {
      out.push({group:i,start,end:start+g.width});
      start+=g.width+gap;
    }
    return out;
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
  function layout(model) {
    const placed=[], issues=[], limit=limits(model);
    for(const wall of Object.keys(walls)) {
      if(!model.openings.some(g=>g.wall===wall)) continue;
      const row=positions(model,wall);
      if(!row || row.some(({group})=>model.openings[group].height>limit[group]+1e-8)) {
        issues.push(walls[wall]+' – åpningene får ikke plass i den viste veggflaten.');
        continue;
      }
      for(const {group,start,end} of row) {
        const g=model.openings[group];
        const bottom=g.type==='window'?Math.max(0,(model.height-g.height)*.5):0;
        placed.push({type:g.type,wall,start,end,bottom,top:bottom+g.height});
      }
    }
    return {placed,issues};
  }
  return {walls,types,restore,layout,example,rise,wallTop,clearance,positions,limits};
})();
