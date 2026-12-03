// Older sketches laid the plan out in zones: shares of the building split by a tree of cuts, with rooms as cuts inside a zone
// and a mezzanine, upper storeys and a loft per zone. Today the plan is free rectangles (js/room-plan.js); this file reads the
// old layout and gives the same rooms as rectangles at the places the old plan drew them. Pure: no DOM.
const ferroZones = (() => {
  const zoneNames=['Verksted','Lager','Kontor','Produksjon','Butikk','Annet'];
  const pair=(axis,first,second)=>({axis,first,second});
  const ids=node=>Number.isInteger(node)?[node]:[...ids(node.first),...ids(node.second)];
  function restore(tree,count) {
    function valid(n,d) {
      return Number.isInteger(n)?n>=0 && n<count:
        d<count && n && ['x','y'].includes(n.axis) && valid(n.first,d+1) && valid(n.second,d+1);
    }
    if(valid(tree,0) && ids(tree).length===count && new Set(ids(tree)).size===count) return tree;
    return Array.from({length:count},(_,i)=>i).reduceRight((other,i)=>pair('x',i,other));
  }
  function layout(tree,zones,length,width) {
    const boxes=[];
    function visit(n,x,y,w,h) {
      if(Number.isInteger(n)) {boxes[n]={x,y,w,h};return;}
      const sum=group=>group.reduce((s,i)=>s+zones[i].share,0);
      const ratio=sum(ids(n.first))/(sum(ids(n.first))+sum(ids(n.second)));
      if(n.axis==='x') {visit(n.first,x,y,w*ratio,h);visit(n.second,x+w*ratio,y,w*(1-ratio),h);}
      else {visit(n.first,x,y,w,h*ratio);visit(n.second,x,y+h*ratio,w,h*(1-ratio));}
    }
    visit(tree,0,0,length,width);return {boxes};
  }
  // A zone's rooms on one level were a tree of cuts relative to the zone ({axis, ratio, children}), or a list of names in older links.
  const leaf=(name='')=>({name});
  function read(node,depth=0) {
    if(!node || depth>64) return leaf();
    if((node.axis==='x' || node.axis==='y') && Number.isFinite(node.ratio) && node.ratio>0 && node.ratio<1 && node.children?.length===2)
      return {axis:node.axis,ratio:node.ratio,children:node.children.map(child=>read(child,depth+1))};
    return leaf(typeof node.name==='string'?node.name.slice(0,40):'');
  }
  function fromList(rooms) {
    if(!Array.isArray(rooms)) return leaf();
    const items=rooms.filter(r=>r && typeof r.name==='string');
    const weight=r=>Number.isFinite(r.weight) && r.weight>0?r.weight:1;
    function partition(i) {
      if(i>=items.length) return leaf();
      const first=leaf(items[i].name.slice(0,40));
      if(i===items.length-1) return first;
      const total=items.slice(i).reduce((n,r)=>n+weight(r),0);
      return {axis:'y',ratio:weight(items[i])/total,children:[first,partition(i+1)]};
    }
    return partition(0);
  }
  function cells(tree) {
    const out=[];
    (function visit(node,x,y,w,h) {
      if(!node.children) {out.push({name:node.name || '',x,y,w,h});return;}
      const f=node.ratio;
      if(node.axis==='x') {visit(node.children[0],x,y,w*f,h);visit(node.children[1],x+w*f,y,w*(1-f),h);}
      else {visit(node.children[0],x,y,w,h*f);visit(node.children[1],x,y+h*f,w,h*(1-f));}
    })(tree,0,0,1,1);
    return out;
  }
  // The run along the ridge each zone's loft had: zones side by side across the hall shared theirs.
  function loftRuns(zones,tree,length) {
    const runs=[];
    function measure(node) {
      if(Number.isInteger(node)) return {id:node,share:zones[node].share,loftShare:zones[node].loft?zones[node].share:0};
      const a=measure(node.first),b=measure(node.second);
      return {axis:node.axis,a,b,share:a.share+b.share,loftShare:a.loftShare+b.loftShare};
    }
    function place(node,x,w) {
      if(!node.loftShare) return;
      if(node.id!==undefined){runs[node.id]={x,w};return;}
      const ratio=node.axis==='x'?node.a.share/node.share:node.a.loftShare/node.loftShare;
      place(node.a,x,w*ratio);place(node.b,x+w*ratio,w*(1-ratio));
    }
    place(measure(tree),0,length);
    return runs;
  }
  const percent=(value,min,max,fallback)=>Number.isInteger(value)?Math.max(min,Math.min(max,value)):fallback;
  const round=n=>Math.round(n*1000)/1000;
  // The old plan of one building part as rooms. part: {length, width, height, roof, stories, zones, zoneTree}.
  // The biggest unnamed room on the ground (or one the row tool called «Åpent areal») stays the open hall; every other
  // ground cell becomes a room named as before, used as its zone was. Mezzanine, upper storeys and loft follow at their places.
  function toRooms(part) {
    const list=part?.zones, L=part?.length, W=part?.width, H=part?.height;
    if(!Array.isArray(list) || !list.length || list.length>5 || !(L>0 && W>0 && H>0)) return [];
    if(!list.every(z=>z && zoneNames.includes(z.name) && Number.isInteger(z.share) && z.share>=5) || list.reduce((n,z)=>n+z.share,0)!==100) return [];
    const zones=list.map(z=>{
      const layouts={};
      for(const level of ['ground','deck','second','third','loft']) layouts[level]=z.layouts?.[level]?read(z.layouts[level]):fromList(z[level]);
      const deckLength=percent(z.deckLength,10,100,100), depth=percent(z.depth,10,100,50);
      return {...z,layouts,deckLength,depth,deckX:percent(z.deckX,0,100-deckLength,0),deckY:percent(z.deckY,0,100-depth,0),
        loftWidth:percent(z.loftWidth,10,95,50),loftLength:percent(z.loftLength,10,100,100)};
    });
    const tree=restore(part.zoneTree,zones.length), {boxes}=layout(tree,zones,L,W);
    const stories=[1,2,3].includes(part.stories)?part.stories:1, runs=loftRuns(zones,tree,L);
    const out=[];
    const add=(level,surface,zone,cell,extra={})=>out.push({level,x:round(surface.x+surface.w*cell.x),y:round(surface.y+surface.h*cell.y),
      w:round(surface.w*cell.w),d:round(surface.h*cell.h),name:cell.name.trim(),use:zone.name,...extra});
    const ground=zones.flatMap((z,i)=>cells(z.layouts.ground).map(cell=>({z,cell,box:boxes[i],area:boxes[i].w*boxes[i].h*cell.w*cell.h})));
    const open=c=>!c.cell.name.trim() || c.cell.name.trim()==='Åpent areal';
    const hall=ground.filter(open).sort((a,b)=>b.area-a.area)[0];
    for(const c of ground) if(c!==hall) add('ground',c.box,c.z,c.cell);
    zones.forEach((z,i)=>{
      const b=boxes[i];
      if(z.mezzanine===true) {
        const deck={x:b.x+b.w*z.deckX/100,y:b.y+b.h*z.deckY/100,w:b.w*z.deckLength/100,h:b.h*z.depth/100};
        for(const cell of cells(z.layouts.deck)) add('deck',deck,z,cell,{height:round(H/(stories*2))});
      }
      if(stories>=2) for(const cell of cells(z.layouts.second)) add('second',b,z,cell);
      if(stories===3) for(const cell of cells(z.layouts.third)) add('third',b,z,cell);
      if(z.loft===true && part.roof==='gable' && runs[i]) {
        const run=runs[i], h=W*z.loftWidth/100, w=run.w*z.loftLength/100;
        const insulation=['Isolert','Uisolert'].includes(z.loftInsulation)?z.loftInsulation:'Avklares';
        for(const cell of cells(z.layouts.loft)) add('loft',{x:run.x+(run.w-w)/2,y:(W-h)/2,w,h},z,cell,{insulation});
      }
    });
    return out.map((r,i)=>({id:i+1,...r}));
  }
  return {restore,layout,read,fromList,cells,loftRuns,toRooms};
})();
