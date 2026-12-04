// Project the same concept geometry into an axonometric view, a plan or a gable elevation. One building part:
// drawFerroSketch below puts several parts on one sheet, each in its own frame (model.turn, model.shift, model.frame).
// Margins kept round a drawing fitted into the free area of the sheet: room for dimension lines, chips and level marks.
function frameMargins(dimensioned,levelMarks) {
  return dimensioned?{mx:125,my:107}:levelMarks?{mx:105,my:88}:{mx:85,my:88};
}
function drawFerroBody(drawing, model, view, angle, interactive=false) {
  const {length, width, height, roof, elevationWall, placed} = model;
  const studio=view==='volume';
  const {layer,level,wall,cover,tilt}=model;
  // The outside of the 3D model is shaded like a rendering; facades and the drawing sheet stay line drawings.
  const rendered=studio && layer==='shell', steelView=studio && layer==='steel';
  const scene=(rendered || steelView) && model.scene===true;
  // ink: the printed sheets. Every view becomes a line drawing in dark ink on white, and the symbols it uses
  // are noted in model.legend (a Set) for the sheet's key. Only the PDF asks for it; the editor never does.
  const ink=model.ink===true;
  const use=key=>{if(ink && model.legend) model.legend.add(key);};
  // bare: a drawing for a printed sheet that sets its own dimensions, levels and names around it (js/sketch-pdf.js).
  const bare=ink && model.bare===true;
  const outlineView=view==='facade' || (studio && layer==='drawing') || ink;
  const dimensioned=studio && (layer==='drawing' || (layer==='shell' && model.measurements)) && model.annotate!==false && !bare;
  const moduleWidth=1.1; // Sketch spacing of the sandwich panel seams.
  const prefix=(interactive?'ferro-live':'ferro-sheet-'+model.level)+(model.idSuffix || '');
  // compose: drawn as one part among several. The sheet's sky and ground, plan labels and person come from the caller.
  const compose=!!model.compose, existing=model.existing===true;
  // The rooms of this part (js/room-plan.js). A building that stands there already has none of ours.
  const rooms=existing?[]:(model.rooms || []);
  // The concrete base wall at the foot of the outer walls (js/openings.js): 900 mm above the floor, 300 mm below.
  const baseWall=ferroOpenings.hasBase(model), baseTop=ferroOpenings.base.top, baseBelow=ferroOpenings.base.below;
  // A facade with the base wall carries its two level marks on the left: room is kept for them.
  const baseMarks=baseWall && view==='facade' && !model.compose && model.dims!==false && !bare;
  const finish={gable:'#e6edf6',side:'#f7f9fc',glass:'#d6ebf8',shutter:'#e4e8eb','roof-lit':'#fafbfd','roof-shade':'#e9eef4',seam:'#93a7ba'};
  // Printed, the walls and roof are white or nearly so; the faint tone only tells the planes apart.
  if(model.ink===true) Object.assign(finish,{gable:'#f0f3f7',side:'#fafbfc','roof-lit':'#fdfdfe','roof-shade':'#f1f4f7'});
  // In the open model a building that stands there already is a closed, light grey box.
  if(model.existing===true && view==='volume' && model.layer==='open' && model.ink!==true) Object.assign(finish,{gable:'#e2e5e8',side:'#eceef0','roof-lit':'#f1f2f4','roof-shade':'#e3e6e9'});
  // A building that stands there already is drawn light grey, without panel joints.
  const wallHex=existing?'#dfe3e7':ferroColors.hex('wall',model.wallColor), roofHex=existing?'#c9ced4':ferroColors.hex('roof');
  function tone(hex,k) {
    const n=parseInt(hex.slice(1),16),f=v=>Math.max(0,Math.min(255,Math.round(v*k)));
    return 'rgb('+f(n>>16)+','+f(n>>8&255)+','+f(n&255)+')';
  }
  // The light is fixed to the camera (upper left, slightly in front), so every angle reads the same way.
  const LV=[-.42,.52,.74];
  function lit(nx,ny,nz) {
    const c=Math.cos(angle),s=Math.sin(angle);
    return .64+.42*Math.max(0,(nx*c-ny*s)*LV[0]+(nx*s+ny*c)*LV[1]+nz*LV[2]);
  }
  const wallLight={front:lit(-1,0,0),back:lit(1,0,0),sideA:lit(0,1,0),sideB:lit(0,-1,0)};
  const plan = view === 'plan', elevation = view === 'facade';
  const nearX = Math.sin(angle) >= 0 ? length : 0;
  const nearY = Math.cos(angle) >= 0 ? width : 0;
  const gableX = elevationWall === 'back' ? length : 0;
  const isSide = elevationWall.startsWith('side');
  const rise=ferroOpenings.rise(model);
  const top = y => height + rise * (roof === 'mono' ? y / width : 1 - Math.abs(2 * y / width - 1));
  const folds = roof === 'gable' ? [0, width / 2, width] : [0, width];
  const art = document.createDocumentFragment();
  function element(tag, attrs, content) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (content !== undefined) node.textContent = content;
    art.append(node);
    return node;
  }
  // On a printed sheet a building that stands there already is drawn in thin grey lines over a light hatch.
  const greyInk='#8d98a3';
  function line(a, b, stroke = '#b0c2cb', weight = 1, dash = '') {
    if(outlineView) {
      stroke=weight>=1.5?'#20395d':ink?'#5f6d7c':'#8996a6';
      weight=weight>=1.5?weight*.73:weight*.62;
    }
    if(ink && existing) {stroke=greyInk;weight=Math.min(weight,.9);}
    return element('line', {x1:a[0], y1:a[1], x2:b[0], y2:b[1], stroke, 'stroke-width':weight, 'stroke-dasharray':dash});
  }
  function face(points, fill, stroke = '#b9cbd1', weight = 1) {
    if(outlineView && stroke!=='none') stroke='#354457';
    const node=element('polygon', {points:points.map(p => p.join(',')).join(' '), fill, stroke, 'stroke-width':weight, 'stroke-linejoin':'round'});
    if(ink && existing) {
      if(stroke!=='none') {node.setAttribute('stroke',greyInk);node.setAttribute('stroke-width',Math.min(weight,.9));}
      if(fill!=='none' && fill!=='transparent') {node.setAttribute('fill','#f6f7f8');node.setAttribute('data-hatch','1');}
      use('existing');
    }
    return node;
  }
  function label(x, y, value, size = 15, anchor = 'middle', fill = '#20395d') {
    if(ink) fill=existing?'#5b6571':'#20395d';
    return element('text', {x,y, fill, 'font-family':'Helvetica Neue,Arial,sans-serif', 'font-size':size, 'font-weight':600, 'text-anchor':anchor}, value);
  }
  // A part in a composed sheet: its plan is turned by quarter turns and every view is moved by shift (sheet units before scaling).
  const turn=model.turn || 0, [shiftU,shiftV]=model.shift || [0,0];
  function project(x, y, z) {
    if (plan) {const q=[[x,y],[-y,x],[-x,-y],[y,-x]][turn];return [q[0]+shiftU,q[1]+shiftV];}
    if (elevation) return [shiftU+(isSide ? (elevationWall==='sideA'?x:length-x) : (gableX===0?y:width-y)), -z];
    return [shiftU+x*Math.cos(angle)-y*Math.sin(angle), shiftV+(x*Math.sin(angle)+y*Math.cos(angle))*tilt-z*Math.sqrt(1-tilt*tilt)];
  }
  // The axes follow the structural lines of the steel (js/sketch-steel.js): frames along, column lines across. Without it, the
  // even frame grid.
  const steelRules=typeof ferroSteel!=='undefined'?ferroSteel:null;
  const parts=ferroMassing.parts(model), frameGrid=steelRules?steelRules.grid(model):ferroFrame.grid(model);
  const stations=frameGrid.frames, columns=frameGrid.columns;
  const corners = [];
  for(const b of parts) for(const x of [b.x,b.x+b.w]) for(const y of [b.y,b.y+b.d]) {
    corners.push(project(x,y,b.floor),project(x,y,b.top));
  }
  for (const x of [0,length]) for (const y of folds) for (const z of [0,top(y)]) corners.push(project(x,y,z));
  const bodyCorners=corners.slice();
  // The interactive outside view measures the building with real dimension lines on the ground,
  // offset outward past any wing, terrace or balcony on that wall.
  const groundDims=interactive && (rendered || steelView);
  const sx=nearX?1:-1, sy=nearY?1:-1;
  // Scale figures on the live scene: a person by a door, and a vehicle in front of the widest gate on a visible wall.
  const nearWalls=[nearX?'back':'front',nearY?'sideA':'sideB'];
  const ground=(side,t,out)=>({front:[-out,t],back:[length+out,t],sideA:[t,width+out],sideB:[t,-out]})[side];
  let person=null, vehicle=null;
  if(scene && model.scaleFigures) {
    // The steel frame has no doors or gates yet: the person stands at the near corner.
    const door=!steelView && nearWalls.map(w=>placed.find(o=>o.type==='door' && o.wall===w)).find(Boolean);
    if(door) {
      const span=door.wall.startsWith('side')?length:width, t=door.end+.9<=span?door.end+.9:door.start-.9;
      person=ground(door.wall,t,1.4);
    } else if(steelView) person=[nearX-sx*2.5,nearY-sy*1.5]; // Inside the first bay, clear of the axis tags.
    else person=[nearX+sx*1.06,nearY+sy*1.06];
    const gate=!steelView && model.scaleVehicle && placed.filter(o=>o.type==='gate' && nearWalls.includes(o.wall)).sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0];
    if(gate) {
      // Local parts: [from wall, to wall, half width, bottom, top, colour]; the cab faces the gate, 1.6 m clear of the wall.
      const truck=gate.top-gate.bottom>=3.4 && gate.end-gate.start>=3;
      const pieces=truck?[[1.6,3.6,1.17,.55,2.75,'#3f6c9f'],[3.8,10,1.25,.95,3.6,'#eef1f4']]:[[1.6,2.5,1,.5,1.35,'#3f6c9f'],[2.5,6.8,1,.45,2.3,'#eef1f4']];
      const centre=(gate.start+gate.end)/2, long=gate.wall.startsWith('side');
      // A terrace or wing in front of the gate pushes the vehicle out past it.
      const clear=Math.max(0,...parts.filter(b=>b.side===gate.wall && (long?b.x<gate.end && b.x+b.w>gate.start:b.y<gate.end && b.y+b.d>gate.start)).map(b=>long?b.d:b.w));
      const boxes=pieces.map(([a0,a1,half,z0,z1,color])=>{
        const [x0,y0]=ground(gate.wall,centre-half,a0+clear),[x1,y1]=ground(gate.wall,centre+half,a1+clear);
        return [Math.min(x0,x1),Math.min(y0,y1),z0,Math.max(x0,x1),Math.max(y0,y1),z1,color];
      });
      vehicle={wall:gate.wall,depth:(truck?10:6.8)+clear,boxes,centre:ground(gate.wall,centre,(truck?5.8:4.2)+clear),
        wheels:(truck?[2.6,7.7,8.9]:[2.3,5.9]).map(a=>ground(gate.wall,centre,a+clear)),half:truck?1.25:1};
    }
  }
  const gap=Math.max(1.8,.05*Math.max(length,width));
  // How far terraces, balconies and other building parts reach out past a wall (model.reach: other parts, by own wall).
  const reach=side=>Math.max(model.reach?.[side] || 0,...parts.filter(b=>b.side===side).map(b=>side.startsWith('side')?b.d:b.w));
  // Each line stays outside the parts on its wall and outside a vehicle parked in front of it.
  const offset=side=>Math.max(gap+reach(side),vehicle?.wall===side?vehicle.depth+.6:0);
  const farY=width-nearY;
  let dimY=nearY+sy*offset(nearY?'sideA':'sideB');
  let dimX=nearX+sx*offset(nearX?'back':'front');
  const heightY=farY-sy*(1.6+reach(nearY?'sideB':'sideA'));
  if(vehicle) for(const [x0,y0,,x1,y1,z1] of vehicle.boxes) for(const x of [x0,x1]) for(const y of [y0,y1]) corners.push(project(x,y,0),project(x,y,z1));
  if(person) corners.push(project(...person,0),project(...person,1.8));
  // Room kept free on the right for overlaid controls (the level buttons on the open model), in sheet units.
  const inset = plan || elevation ? 0 : Math.max(0, Math.min(240, model.rightInset || 0));
  const dimEnds=()=>groundDims?[project(0,dimY,0),project(length,dimY,0),project(dimX,0,0),project(dimX,width,0),project(nearX,heightY,0),project(nearX,heightY,height)]:[];
  function fit() {
    if(model.frame) return model.frame;
    const all=[...corners,...dimEnds()], xs=all.map(q=>q[0]), ys=all.map(q=>q[1]);
    const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
    // The live editor gives the free part of the sheet (model.area): the drawing is fitted into it, clear of the popover.
    if(model.area) return {left,right,high,low,...ferroResize.frameIn({left,right,high,low},model.area,frameMargins(dimensioned,baseMarks))};
    return {left,right,high,low,scale:Math.min(((dimensioned?470:baseMarks?430:550)-inset*.6)/(right-left),(dimensioned?225:265)/(low-high))};
  }
  // The frame's axis tags sit 22 to 30 sheet units outside the walls; the dimension lines go beyond them.
  // Tags closer than a tag's width to their neighbour are set out in two rows, so they never overlap.
  const tagRow={numbers:0,letters:0}, tagK=Math.max(1,Math.min(2,model.tagScale || 1)), TAG=19*tagK, ROW=20*tagK;
  if(steelView && groundDims) for(let i=0;i<3;i++) {
    const s=fit().scale, o=project(0,0,0), unit=q=>Math.hypot(q[0]-o[0],q[1]-o[1])*s;
    const alongX=unit(project(1,0,0)), alongY=unit(project(0,1,0));
    tagRow.numbers=Math.min(...stations.slice(1).map((x,i)=>x-stations[i]))*alongX<TAG?ROW:0;
    tagRow.letters=Math.min(...columns.slice(1).map((y,i)=>y-columns[i]))*alongY<TAG?ROW:0;
    dimY=nearY+sy*Math.max(offset(nearY?'sideA':'sideB'),reach(nearY?'sideA':'sideB')+(40*tagK+tagRow.numbers)/alongY);
    dimX=nearX+sx*Math.max(offset(nearX?'back':'front'),reach(nearX?'back':'front')+(40*tagK+tagRow.letters)/alongX);
  }
  // measure: only the points the sheet has to hold, for the caller to fit several parts at once.
  if(model.measure) return [...corners,...dimEnds()];
  const fitted=fit(), {left,right,high,low,scale}=fitted;
  const ox = model.frame?model.frame.ox:fitted.ox ?? 360-inset/2+(baseMarks?40:0)-(left+right)*scale/2, oy = model.frame?model.frame.oy:fitted.oy ?? 215-(high+low)*scale/2;
  function p(x, y, z = 0) {
    const [u,v] = project(x,y,z);
    return [ox+u*scale,oy+v*scale];
  }
  const defs=element('defs',{});
  function define(tag,attrs,children=[]) {
    const node=element(tag,attrs);
    for(const [childTag,childAttrs] of children) node.append(element(childTag,childAttrs));
    defs.append(node);
  }
  if(scene) {
    define('filter',{id:prefix+'-blur',x:'-30%',y:'-30%',width:'160%',height:'160%'},[['feGaussianBlur',{stdDeviation:7}]]);
    define('linearGradient',{id:prefix+'-sky',x1:0,y1:0,x2:0,y2:1},[['stop',{offset:0,'stop-color':'#dfecf9'}],['stop',{offset:.6,'stop-color':'#f6f9fd'}],['stop',{offset:1,'stop-color':'#fff'}]]);
    define('radialGradient',{id:prefix+'-ground'},[['stop',{offset:0,'stop-color':'#d5dde6'}],['stop',{offset:.72,'stop-color':'#e4e9ef'}],['stop',{offset:1,'stop-color':'#e4e9ef','stop-opacity':0}]]);
  }
  // Paint the sheet inside the SVG so the editor and PDF share the white ground.
  if(!compose) element('rect',{width:720,height:440,fill:scene?'url(#'+prefix+'-sky)':'#fff'});
  function hull(points) {
    points=points.slice().sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lower=[],upper=[];
    for(const q of points){while(lower.length>1 && cross(lower[lower.length-2],lower[lower.length-1],q)<=0) lower.pop();lower.push(q);}
    for(const q of points.reverse()){while(upper.length>1 && cross(upper[upper.length-2],upper[upper.length-1],q)<=0) upper.pop();upper.push(q);}
    return lower.slice(0,-1).concat(upper.slice(0,-1));
  }
  // Soft shadow on the ground: it falls to the right and away from the camera, away from the light.
  function groundShadow(boxes,opacity) {
    const c=Math.cos(angle),s=Math.sin(angle),sx=.62*c-.5*s,sy=-.62*s-.5*c,points=[];
    for(const [x,y,h] of boxes) points.push(p(x,y),p(x+sx*h,y+sy*h));
    const shade=face(hull(points),'#1d3250','none',0);shade.dataset.shadow='';
    shade.setAttribute('opacity',opacity);shade.setAttribute('filter','url(#'+prefix+'-blur)');shade.setAttribute('pointer-events','none');
  }
  if(scene && !compose) {
    const [cx,cy]=p(length/2,width/2);
    element('ellipse',{cx,cy:cy+18,rx:352,ry:298*tilt,fill:'url(#'+prefix+'-ground)','pointer-events':'none'});
  }
  if(scene && rendered) {
    const points=[];
    for(const x of [0,length]) for(const y of folds) points.push([x,y,top(y)],[x,y,0]);
    for(const b of parts) if(b.type==='wing') for(const x of [b.x,b.x+b.w]) for(const y of [b.y,b.y+b.d]) points.push([x,y,b.top]);
    groundShadow(points,.2);
  }
  function wallPoint(wall,t,z=0,out=0) {
    if(wall==='front' || wall==='back') return p(wall==='front'?-out:length+out,t,z);
    return p(t,wall==='sideA'?width+out:-out,z);
  }
  const selection=interactive?model.selection:null;
  const navy='#20395d';
  // Interactive sheets: every opening gets a focusable hit area of at least model.hit drawing units.
  // In the plan the area grows outward from the wall only, so it never covers the rooms inside.
  function hitArea(points,key,text,outward) {
    const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]),min=model.hit || 0;
    let x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const grow=(lo,hi,dir)=>{
      if(!dir) {const m=Math.max(hi-lo,min);return [(lo+hi-m)/2,(lo+hi+m)/2];}
      return dir<0?[lo-Math.max(min-4,0),hi+4]:[lo-4,hi+Math.max(min-4,0)];
    };
    [x0,x1]=grow(x0,x1,outward?.[0]);[y0,y1]=grow(y0,y1,outward?.[1]);
    return element('rect',{x:x0,y:y0,width:x1-x0,height:y1-y0,fill:'transparent',tabindex:0,role:'button','aria-label':text,'data-key':key,class:'hit'});
  }
  function outline(points,closed=true) {
    // Closed outlines sit 3 units outside the shape, so the frame reads apart from the opening's own edge.
    if(closed) {
      const cx=points.reduce((n,q)=>n+q[0],0)/points.length,cy=points.reduce((n,q)=>n+q[1],0)/points.length;
      points=points.map(([x,y])=>{const d=Math.hypot(x-cx,y-cy) || 1;return [x+(x-cx)/d*3,y+(y-cy)/d*3];});
    }
    for(const [color,weight] of [['#fff',6],[navy,3]]) {
      const node=element(closed?'polygon':'polyline',{points:points.map(q=>q.join(',')).join(' '),fill:'none',stroke:color,'stroke-width':weight,'stroke-linejoin':'miter','pointer-events':'none'});
      node.dataset.selection='';
    }
  }
  // Wall thickness on the plan: outer walls as a filled band 0,25 m thick inside the outline, inner walls 0,1 m.
  const WALL=.25, INNER=.1;
  const seg=(a,b)=>({x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
  // The level whose plan shows an opening: the storey its middle height falls in, else 1. etasje.
  function planLevelOf(op) {
    const mid=(op.bottom+op.top)/2;
    let at='ground';
    for(const lv of ['second','third']) if(levelRooms(lv).length && mid>=zOf(lv)-1e-6) at=lv;
    return at;
  }
  // Points of a quarter circle round o, from e (the closed leaf) to l (the open leaf).
  const arc=(o,e,l)=>Array.from({length:9},(_,i)=>{const t=i/8*Math.PI/2;return [o[0]+(e[0]-o[0])*Math.cos(t)+(l[0]-o[0])*Math.sin(t),o[1]+(e[1]-o[1])*Math.cos(t)+(l[1]-o[1])*Math.sin(t)];});
  // An outer opening in the wall band of the plan: a window as glass between the two faces of the wall, a door as its leaf
  // swung inwards with its arc, a gate as a dashed line across the gap. Printed doors and gates are drawn by the sheet code.
  function planOpening(wall,op) {
    const {start:a,end:b,type}=op, q=(t,d)=>wallPoint(wall,t,0,-d), stroke=ink?'#20395d':'#36586a';
    const draw=(tag,attrs)=>{const n=element(tag,{...attrs,'pointer-events':'none'});return n;};
    if(type==='window') {
      face([q(a,0),q(b,0),q(b,WALL),q(a,WALL)],ink?'#e3f0f9':'#cfe6f5','none').setAttribute('pointer-events','none');
      for(const d of [0,WALL]) draw('line',{...seg(q(a,d),q(b,d)),stroke,'stroke-width':ink?.7:1});
      draw('line',{...seg(q(a,WALL/2),q(b,WALL/2)),stroke:ink?'#5f6d7c':'#5b88a8','stroke-width':ink?.5:.9});
      return;
    }
    if(ink) return;
    for(const t of [a,b]) draw('line',{...seg(q(t,0),q(t,WALL)),stroke,'stroke-width':1.2});
    if(type==='door') {
      const hinge=q(a,WALL), leaf=q(a,WALL+b-a), shut=q(b,WALL);
      draw('line',{...seg(hinge,leaf),stroke,'stroke-width':1.5});
      draw('polyline',{points:arc(hinge,shut,leaf).map(v=>v.join(',')).join(' '),fill:'none',stroke,'stroke-width':.8,'stroke-dasharray':'3 2'});
    } else draw('line',{...seg(q(a,WALL/2),q(b,WALL/2)),stroke,'stroke-width':1.2,'stroke-dasharray':'6 3'});
  }
  // The outer walls of this level as a band inside the outline, open where an opening of the level stands and where
  // another building part covers the wall. Gables run between the long walls, so the corners are drawn once.
  function outerBands() {
    const fill=existing?(ink?'#b6bec6':'#aab4be'):ink?'#20395d':'#4b6276';
    for(const w of Object.keys(ferroOpenings.walls)) {
      const span=w.startsWith('side')?length:width, from=w.startsWith('side')?0:WALL, to=w.startsWith('side')?span:span-WALL;
      let parts=[[from,to]];
      const cuts=[...(model.covered?.[w] || []),...placed.filter(o=>o.wall===w && planLevelOf(o)===level).map(o=>[o.start,o.end])];
      for(const [u,v] of cuts) parts=parts.flatMap(([a,b])=>[[a,Math.min(b,u)],[Math.max(a,v),b]]).filter(([a,b])=>b-a>1e-6);
      for(const [a,b] of parts) {
        const q=(t,d)=>wallPoint(w,t,0,-d), band=face([q(a,0),q(b,0),q(b,WALL),q(a,WALL)],fill,'none');
        band.setAttribute('pointer-events','none');band.dataset.wall='outer';
      }
    }
    use('edge');
  }
  // A plan on a printed sheet (js/sketch-pdf.js) is drawn as a building plan: the outer walls as a sandwich wall of
  // SHEET_WALL outside the axis rectangle (two lines, a light fill between, the outer line heavier), the steel columns
  // standing on the level as small black squares, and the openings in the wall with their swings and sizes.
  // data-pen names the line's role; the sheet sets its weight on paper from it (cut, visible, thin).
  const sheetPlan=plan && bare && !existing, SHEET_WALL=.15;
  const penned=(tag,attrs,pen)=>element(tag,{...attrs,'data-pen':pen,'pointer-events':'none'});
  const formatSize=v=>(Math.round(v*10)/10).toFixed(1).replace('.',',');
  function sheetWalls() {
    const T=SHEET_WALL, out=(w,t,d)=>wallPoint(w,t,0,d);
    for(const w of Object.keys(ferroOpenings.walls)) {
      const span=w.startsWith('side')?length:width;
      let pieces=[[0,span]];
      const cuts=[...(model.covered?.[w] || []),...placed.filter(o=>o.wall===w && planLevelOf(o)===level).map(o=>[o.start,o.end])];
      for(const [u,v] of cuts) pieces=pieces.flatMap(([a,b])=>[[a,Math.min(b,u)],[Math.max(a,v),b]]).filter(([a,b])=>b-a>1e-6);
      for(const [a,b] of pieces) {
        // The corners belong to the long walls' fill; both outer lines run on to the outer corner.
        const atStart=a<1e-6, atEnd=b>span-1e-6, side=w.startsWith('side');
        const fa=side && atStart?-T:a, fb=side && atEnd?span+T:b, la=atStart?-T:a, lb=atEnd?span+T:b;
        const fill=element('polygon',{points:[out(w,fa,0),out(w,fb,0),out(w,fb,T),out(w,fa,T)].map(q=>q.join(',')).join(' '),fill:'#e4e8ec',stroke:'none','pointer-events':'none'});
        fill.dataset.wall='outer';
        penned('line',{...seg(out(w,la,T),out(w,lb,T)),stroke:'#20395d','stroke-width':2.6,'stroke-linecap':'square'},'cut');
        penned('line',{...seg(out(w,a,0),out(w,b,0)),stroke:'#20395d','stroke-width':1.8,'stroke-linecap':'square'},'visible');
        for(const [t,end] of [[a,atStart],[b,atEnd]]) if(!end) penned('line',{...seg(out(w,t,0),out(w,t,T)),stroke:'#20395d','stroke-width':1.8},'visible');
      }
    }
    use('wall');
  }
  // An opening in the sheet's wall: a window as three thin lines through the wall, a door as its leaf swung inwards a
  // quarter turn with the arc it sweeps, a gate as a thin dashed line across. Doors and gates carry their size inside.
  function sheetOpening(wall,op) {
    const {start:a,end:b,type}=op, T=SHEET_WALL, q=(t,d)=>wallPoint(wall,t,0,d), stroke='#20395d';
    const pts=list=>list.map(v=>v.join(',')).join(' ');
    if(type==='window') {
      for(const d of [0,T/2,T]) penned('line',{...seg(q(a,d),q(b,d)),stroke,'stroke-width':.9},'thin').dataset.window='';
      use('pwindow');return;
    }
    const w=b-a, h=op.top-op.bottom;
    let reach;
    if(type==='door') {
      const hinge=q(a,0), shut=q(b,0), leaf=q(a,-w);
      penned('line',{...seg(hinge,leaf),stroke,'stroke-width':1.8},'visible').dataset.doorLeaf='';
      penned('polyline',{points:pts(arc(hinge,shut,leaf)),fill:'none',stroke,'stroke-width':.9},'thin').dataset.doorSwing='';
      use('pdoor');reach=w+.5;
    } else {
      penned('line',{...seg(q(a,T/2),q(b,T/2)),stroke,'stroke-width':.9,'stroke-dasharray':'5 3'},'thin').dataset.gateLine='';
      use('pgate');reach=.9;
    }
    // The size beside the opening, inside the building: read along the wall from the middle of the opening.
    const text=(type==='door'?'DØR '+formatSize(w):'PORT '+formatSize(w)+'×'+formatSize(h));
    if(!(w>0 && h>0)) return;
    const mid=(a+b)/2, from=q(mid,0), to=q(mid,-reach), dx=to[0]-from[0], dy=to[1]-from[1], size=9;
    const flat=Math.abs(dx)>=Math.abs(dy);
    const x=flat?to[0]:to[0], y=flat?to[1]+size*.35:to[1]+(dy>0?size*.9:-size*.25);
    const anchor=flat?(dx>0?'start':'end'):'middle';
    const n=element('text',{x,y,fill:'#20395d','font-family':'Helvetica Neue,Arial,sans-serif','font-size':size,'font-weight':400,'text-anchor':anchor,'pointer-events':'none'},text);
    n.dataset.openingLabel=type;
  }
  // The steel columns that stand on this level (js/sketch-steel.js): a filled square of the profile's size, at least
  // 1 mm on paper when the sheet tells its scale (model.inkPt: points per drawing unit).
  function sheetColumns() {
    if(!steelRules) return;
    const lv=level || 'ground';
    const z=lv==='ground'?0:lv==='deck'?Math.min(...levelRooms('deck').map(r=>zOf('deck',r)),Infinity):zOf(lv);
    if(!Number.isFinite(z)) return;
    const least=model.inkPt>0?(72/25.4)/model.inkPt:0;
    for(const m of steelRules.members(model)) {
      if(!/column/i.test(m.kind) || m.a[2]>z+1e-6 || Math.max(m.a[2],m.b[2])<z+.5) continue;
      const [cx,cy]=p(m.a[0],m.a[1]), s=Math.max(Math.max(m.depth,m.width)*scale,least);
      if(![cx,cy,s].every(Number.isFinite)) continue;
      const n=element('rect',{x:cx-s/2,y:cy-s/2,width:s,height:s,fill:'#20395d',stroke:'none','pointer-events':'none'});
      n.dataset.column=m.kind;
    }
    use('column');
  }
  // Inner walls 0,1 m thick along the room edges of this level, with a gap and a swung leaf at each room's door.
  function innerWalls() {
    const fill=ink?'#20395d':'#5d7083', items=levelRooms(level);
    for(const run of ferroRooms.wallRuns(levelModel,rooms,level)) {
      const span=run.axis==='x'?length:width, a=Math.max(0,run.start-INNER/2), b=Math.min(span,run.end+INNER/2);
      const pts=run.axis==='x'?[p(a,run.at-INNER/2),p(b,run.at-INNER/2),p(b,run.at+INNER/2),p(a,run.at+INNER/2)]:[p(run.at-INNER/2,a),p(run.at+INNER/2,a),p(run.at+INNER/2,b),p(run.at-INNER/2,b)];
      const band=face(pts,fill,'none');band.setAttribute('pointer-events','none');band.dataset.wall='inner';
    }
    for(const r of items) {
      for(const d of ferroRooms.doorsOf(levelModel,rooms,r)) {
      const g=ferroRooms.doorLine(r,d), inward={x0:[1,0],x1:[-1,0],y0:[0,1],y1:[0,-1]}[d.side];
      const at=(t,k)=>g.axis==='x'?p(t+inward[0]*k,g.at+inward[1]*k):p(g.at+inward[0]*k,t+inward[1]*k);
      const hinge=at(g.start,0), shut=at(g.end,0), leaf=at(g.start,d.w), stroke=ink?'#20395d':'#36586a';
      for(const t of [g.start,g.end]) element('line',{...seg(at(t,-INNER/2),at(t,INNER/2)),stroke,'stroke-width':ink?.9:1.1,'pointer-events':'none'});
      element('line',{...seg(hinge,leaf),stroke,'stroke-width':ink?1:1.4,'pointer-events':'none'});
      element('polyline',{points:arc(hinge,shut,leaf).map(v=>v.join(',')).join(' '),fill:'none',stroke:ink?'#5f6d7c':stroke,'stroke-width':ink?.6:.8,'pointer-events':'none'});
      use('pdoor');
      // Only the selected room's door, and only a strip along the wall, so the room itself is still dragged by its middle.
      if(interactive && chosenRoom===r) {
        const box=[at(g.start,-.25),at(g.end,-.25),at(g.end,.25),at(g.start,.25)];
        const hit=element('polygon',{points:box.map(v=>v.join(',')).join(' '),fill:'transparent',class:'room-door','data-room-door':r.id,'data-door-index':d.index,'aria-hidden':'true'});
        hit.style.cursor='grab';
      }
      }
    }
  }
  let pictureOnly=false;
  function openings(wall) {
    const dragging=interactive && model.dragging===wall && !plan;
    if(dragging) {
      // While dragging, the 0.3 m next to each corner is shaded: openings stay out of it.
      const span=wall.startsWith('side')?length:width, c=ferroOpenings.corner;
      for(const [t0,t1] of [[0,c],[span-c,span]]) {
        const z1=Math.min(ferroOpenings.wallTop(model,wall,t0),ferroOpenings.wallTop(model,wall,t1));
        const zone=face([wallPoint(wall,t0,0),wallPoint(wall,t1,0),wallPoint(wall,t1,z1),wallPoint(wall,t0,z1)],'#b4472f','none');
        zone.setAttribute('fill-opacity',.16);zone.setAttribute('pointer-events','none');
      }
    }
    for(const op of placed.filter(o=>o.wall===wall && (!plan || planLevelOf(o)===level))) {
      const {start:a,end:b,bottom,top,type}=op;
      const q=(t,z)=>wallPoint(wall,t,z);
      const edge={window:'#477799',door:'#516e56',gate:'#94662c'}[type];
      const key=interactive && op.group!==undefined && !pictureOnly?'o:'+op.group+':'+op.copy:'';
      const chosen=key && selection?.kind==='opening' && selection.group===op.group && selection.copy===op.copy;
      const name=ferroOpenings.types[type]+' '+(op.group+1)+' på '+ferroOpenings.walls[wall];
      if(plan && ink) {
        // An opening on a stretch of wall that another part covers is not drawn on a sheet.
        if(bare && model.covered?.[wall]?.some(([u,v])=>a<v-1e-6 && b>u+1e-6)) continue;
        // Printed plan: a window is a pale glass band in the wall line; a door and a gate leave a gap between two jambs,
        // the door with its leaf swung inwards, the gate with a dashed line across.
        const inner=(t,d)=>wallPoint(wall,t,0,-d), jamb=Math.max(4/scale,.25);
        const band=(stroke,weight)=>element('line',{x1:q(a,0)[0],y1:q(a,0)[1],x2:q(b,0)[0],y2:q(b,0)[1],stroke,'stroke-width':weight});
        if(sheetPlan) {sheetOpening(wall,op);continue;}
        if(type==='window') {planOpening(wall,op);use('pwindow');continue;}
        band('#fff',4.6);
        // On a sheet a door is its leaf and the arc it swings through; the wall line stops at the opening.
        if(bare && type==='door') {
          const leaf=inner(a,b-a), arc=Array.from({length:9},(_,i)=>{const t=i/8*Math.PI/2, o=q(a,0), e=q(b,0);return [o[0]+(e[0]-o[0])*Math.cos(t)+(leaf[0]-o[0])*Math.sin(t),o[1]+(e[1]-o[1])*Math.cos(t)+(leaf[1]-o[1])*Math.sin(t)];});
          element('line',{x1:q(a,0)[0],y1:q(a,0)[1],x2:leaf[0],y2:leaf[1],stroke:'#20395d','stroke-width':1.1});
          element('polyline',{points:arc.map(v=>v.join(',')).join(' '),fill:'none',stroke:'#5f6d7c','stroke-width':.6});
          use('pdoor');continue;
        }
        for(const t of [a,b]) element('line',{x1:wallPoint(wall,t,0,jamb)[0],y1:wallPoint(wall,t,0,jamb)[1],x2:inner(t,jamb)[0],y2:inner(t,jamb)[1],stroke:'#20395d','stroke-width':1.3});
        if(type==='door') {
          const leaf=inner(a,b-a);
          element('line',{x1:q(a,0)[0],y1:q(a,0)[1],x2:leaf[0],y2:leaf[1],stroke:'#20395d','stroke-width':1});
          element('line',{x1:leaf[0],y1:leaf[1],x2:q(b,0)[0],y2:q(b,0)[1],stroke:'#5f6d7c','stroke-width':.6,'stroke-dasharray':'2 2'});
          use('pdoor');
        } else {
          element('line',{x1:q(a,0)[0],y1:q(a,0)[1],x2:q(b,0)[0],y2:q(b,0)[1],stroke:'#20395d','stroke-width':.8,'stroke-dasharray':'5 3'});
          use('pgate');
        }
        continue;
      }
      if(!plan) use(type==='window'?'glass':type);
      if(plan) {
        planOpening(wall,op);
        if(chosen) outline([q(a,0),q(b,0)],false);
        if(key) hitArea([q(a,0),q(b,0)],key,name,{front:[-1,0],back:[1,0],sideA:[0,1],sideB:[0,-1]}[wall]);
        continue;
      }
      const k=wallLight[wall];
      const fill=rendered?{window:tone('#8fb3d0',k+.12),door:tone('#3a4c64',k+.08),gate:tone('#c6cdd5',k)}[type]:{window:finish.glass,door:'#263e5b',gate:finish.shutter}[type];
      const inset=Math.min((b-a)*.065,(top-bottom)*.07,2.4/scale);
      face([q(a,bottom),q(b,bottom),q(b,top),q(a,top)],rendered?'#2b3a4f':'#1e3249',rendered?'#2b3a4f':'#adc0cf',1.1).dataset.opening=type;
      const l=a+inset,r=b-inset,sill=bottom+inset,head=top-inset;
      face([q(a,top),q(b,top),q(r,head),q(l,head)],'#233c57','none');
      face([q(a,bottom),q(l,sill),q(l,head),q(a,top)],rendered?tone('#8095aa',k):ink?'#c9d2db':'#8095aa','none');
      face([q(l,sill),q(r,sill),q(r,head),q(l,head)],fill,'none');
      if(rendered && type==='gate') {
        for(let i=1;i<8;i++) {const z=sill+(head-sill)*i/8;line(q(l,z),q(r,z),tone('#c6cdd5',k*.8),.9);}
        // Tall gates get a row of small panes, as industrial sectional doors usually have.
        if(top-bottom>=3) for(let j=0;j<3;j++) {
          const u=l+(r-l)*(.12+j*.27),v=u+(r-l)*.22,lo=bottom+(top-bottom)*.62,hi=bottom+(top-bottom)*.77;
          face([q(u,lo),q(v,lo),q(v,hi),q(u,hi)],tone('#8fb3d0',k+.1),'#2f3f55',.6);
        }
      } else if(rendered && type==='window') {
        if((b-a)*scale>35) line(q((l+r)/2,sill),q((l+r)/2,head),'#2b3a4f',1.6);
        const glint=face([q(l,head),q(l+(r-l)*.6,head),q(l,sill+(head-sill)*.2)],'#fff','none');
        glint.setAttribute('opacity',.3);glint.setAttribute('pointer-events','none');
      } else if(rendered) {
        line(q(a+(b-a)*.66,top*.48),q(a+(b-a)*.85,top*.48),tone('#c6cdd5',k),2);
      } else if(type==='gate') {
        for(let i=1;i<8;i++) {
          const z=sill+(head-sill)*i/8;
          line(q(l,z),q(r,z),'#657e94',.9);
          line(q(l,z+inset*.24),q(r,z+inset*.24),'#dbe5ec',.65);
        }
      } else if(type==='window') {
        line(q(a,top),q(b,top),'#e8f3f9',1.4);
        if((b-a)*scale>35) line(q((l+r)/2,sill),q((l+r)/2,head),'#48657e',1.6);
        line(q(l,sill),q(r,sill),'#c9e5ef',1.3);
      } else {
        line(q(a+(b-a)*.66,top*.48),q(a+(b-a)*.85,top*.48),'#e8eff5',2);
      }
      if(chosen) outline([q(a,bottom),q(b,bottom),q(b,top),q(a,top)]);
      if(key) hitArea([q(a,bottom),q(b,bottom),q(b,top),q(a,top)],key,name);
    }
  }
  function dimension(a,b,value,vertical=false) {
    use('dim');
    line(a,b,'#93b2c1',ink?1.2:1);
    for (const q of [a,b]) line([q[0]-4,q[1]+4],[q[0]+4,q[1]-4],'#678097',ink?1.6:1);
    const x = (a[0]+b[0])/2, y = (a[1]+b[1])/2;
    label(x+(vertical?9:0), y+(vertical?4:-8), value, 15,vertical?'start':'middle');
  }
  function drawingAnnotations() {
    const ink='#20395d';
    const corner=p(nearX,nearY);
    const centre=p(length/2,width/2);
    function span(end,value) {
      const dx=end[0]-corner[0],dy=end[1]-corner[1],dist=Math.hypot(dx,dy);
      if(dist<35) return;
      let nx=-dy/dist,ny=dx/dist;
      if((centre[0]-corner[0])*nx+(centre[1]-corner[1])*ny>0) {nx=-nx;ny=-ny;}
      const offset=(q,n)=>[q[0]+nx*n,q[1]+ny*n];
      const a=offset(corner,23),b=offset(end,23);
      for(const q of [corner,end]) {
        line(offset(q,3),offset(q,29));
        const [x,y]=offset(q,23);
        line([x-3,y+4],[x+3,y-4],ink,1.6);
      }
      line(a,b,ink,1.3);
      const text=label((a[0]+b[0])/2,(a[1]+b[1])/2+4,String(Math.round(value*1000)),15,'middle',ink);
      text.setAttribute('paint-order','stroke');text.setAttribute('stroke','#fff');text.setAttribute('stroke-width',5);
    }
    if(!groundDims) {
      use('dim');
      span(p(length-nearX,nearY),length);
      span(p(nearX,width-nearY),width);
    }
    const levelText=z=>z===0?'±0,000':'+'+z.toFixed(3).replace('.',',');
    const roofName={gable:'Møne',mono:'Høy raft',flat:'Tak'}[roof];
    const yTop=roof==='gable'?width/2:roof==='mono'?width:nearY;
    const rightmost=points=>points.reduce((a,b)=>a[0]>b[0]?a:b);
    const peak=rightmost([p(0,yTop,top(yTop)),p(length,yTop,top(yTop))]);
    const foot=rightmost([p(0,0),p(0,width),p(length,0),p(length,width)]);
    use('level');
    // A printed sheet of several parts: the caller sets the level marks of all parts out together, so none overlap.
    if(ink && compose && model.marks) {
      model.marks.push({point:peak,caption:roofName+' '+levelText(top(yTop)),baseline:Math.max(77,peak[1]-10),existing});
      model.marks.push({point:foot,caption:'OK gulv '+levelText(0),baseline:Math.max(foot[1]+23,peak[1]+43),existing});
      return;
    }
    function levelMark(point,caption,baseline) {
      const x=636;
      line(point,[x-12,baseline],ink,1,'4 3');
      face([[x-12,baseline],[x-5,baseline-6],[x-19,baseline-6]],ink,'none');
      line([x-19,baseline-6],[702,baseline-6],ink,1.4);
      label(700,baseline-11,caption,13,'end',ink);
    }
    levelMark(peak,roofName+' '+levelText(top(yTop)),Math.max(77,peak[1]-10));
    levelMark(foot,'OK gulv '+levelText(0),Math.max(foot[1]+23,peak[1]+43));
    label(22,411,(parts.length?'Hovedbygg  ':'Ytre mål  ')+Math.round(length*1000)+' × '+Math.round(width*1000)+' mm',15,'start',ink);
    label(698,411,'Koter i m · relativt til gulv',13,'end',ink);
  }
  function drawCladding(side) {
    if(wall==='other' || existing) return;
    const end=side==='front' || side==='back';
    const span=end?width:length;
    const profile=end?folds:[0,span];
    const head=end?top:()=>top(side==='sideA'?width:0);
    const q=(t,z)=>wallPoint(side,t,z),k=wallLight[side];
    // Clip the joints to the actual roof slope.
    const outline=[q(0,0),q(span,0),...profile.slice().reverse().map(t=>q(t,head(t)))];
    const id=prefix+'-cladding-'+side;
    const clip=element('clipPath',{id});
    clip.append(face(outline,'white','none'));defs.append(clip);
    const joints=element('g',{'clip-path':'url(#'+id+')','data-cladding':side});
    const horizontal=wall==='horizontal';
    const increment=wall==='sheet'?span/(end?40:50):moduleWidth;
    const limit=horizontal?Math.max(...profile.map(head)):span;
    const bevel=Math.min(.018,increment*.02);
    // Over a base wall the panels start on top of it, and so do their joints.
    const from=horizontal && baseWall?baseTop:0;
    // On a sheet the joints are drawn at their real spacing only where they lie far enough apart on paper (model.inkPt:
    // points per drawing unit); closer than that every second or fourth, or none.
    const every=bare?ferroSheets.jointStep(increment*scale*(model.inkPt || 0)*25.4/72):1;
    for(let i=1;every && from+i*increment<limit-1e-7;i++){
      const t=from+i*increment;
      const point=(u,offset)=>horizontal?q(u,t+offset):q(t+offset,u);
      const lo=!horizontal && baseWall?baseTop:0,hi=horizontal?span:head(t);
      if(ink) {if(i%every===0) joints.append(line(point(lo,0),point(hi,0),'#8497a6',1.1));continue;}
      const joint=rendered?face([point(lo,-bevel),point(hi,-bevel),point(hi,0),point(lo,0)],tone(wallHex,k*.8),tone(wallHex,k*.86),.65):
        face([point(lo,-bevel),point(hi,-bevel),point(hi,0),point(lo,0)],'#8497a6',finish.seam,.65);
      joint.dataset.station=String(Math.round(t*1000));
      joints.append(joint);
    }
    // Lying panels on a long wall meet at the frame lines, from the plinth up to the eave.
    if(rendered && horizontal && !end) for(const t of stations.slice(1,-1)) line(q(t,baseWall?baseTop:plinth),q(t,head(t)),tone(wallHex,k*.78),1.1);
  }
  // The base wall as a concrete band along the foot of a wall, painted before the openings so doors and gates cut through it.
  // It takes the place of the plinth strip. In a facade the 300 mm under the floor shows as a dashed outline.
  function baseBand(side) {
    const span=side.startsWith('side')?length:width,q=(t,z)=>wallPoint(side,t,z);
    const band=face([q(0,0),q(span,0),q(span,baseTop),q(0,baseTop)],rendered?tone('#b3b5b0',wallLight[side]):ink?'#e6e7e4':'#d9dbd6',rendered?tone('#b3b5b0',wallLight[side]*.72):'#6f7670',.8);
    band.setAttribute('data-base','');use('base');
    if(elevation) {
      const below=face([q(0,0),q(span,0),q(span,-baseBelow),q(0,-baseBelow)],'none','#6f7670',.8);
      below.setAttribute('stroke-dasharray','5 3');below.setAttribute('data-base','below');
    }
  }
  // The two level marks of the base wall, left of a facade: OK brystning +0,900 and UK brystning −0,300.
  // The text ends just left of the wall; its line runs under it, as long as the text is wide where it is shown.
  function baseLevels(x,yOf) {
    const marks=[[baseTop,'OK brystning +0,900'],[-baseBelow,'UK brystning −0,300']];
    const wide=text=>text.length*(ink && model.inkPt?10*.7*.56/model.inkPt:5.8);
    let next=Infinity;
    for(const [z,text] of marks.slice().reverse()) {
      const y=yOf(z), textY=Math.min(y-3,next-13), start=x-14-wide(text)-14;next=textY;
      line([start,y],[x-6,y],'#20395d',1.5);
      face([[start+8,y],[start+13,y-5],[start+3,y-5]],'#20395d','none');
      if(textY<y-4) line([x-12,y],[x-12,textY+2],'#20395d',.8);
      label(x-14,textY,text,10,'end','#20395d').setAttribute('pointer-events','none');
    }
    use('level');
  }
  // A grey plinth band at the foot of a wall; painted before the openings so gates and doors cut through it.
  function plinthBand(side) {
    if(existing || baseWall) return;
    const span=side.startsWith('side')?length:width,q=(t,z)=>wallPoint(side,t,z);
    face([q(0,0),q(span,0),q(span,plinth),q(0,plinth)],tone('#8f98a3',wallLight[side]),'none');
  }
  const plinth=Math.min(.35,height*.08);
  // Interactive outside views: each visible wall is a focusable target (Enter opens its colour and «Legg til her»).
  // It takes no pointer events; a tap is matched to the wall by geometry, so openings on top keep their own taps.
  const wallPick=interactive && ((studio && layer==='shell') || elevation);
  function wallTarget(side,outline) {
    if(!wallPick) return;
    const node=element('polygon',{points:outline.map(q=>q.join(',')).join(' '),fill:'transparent',stroke:'none','pointer-events':'none',tabindex:0,role:'button',
      'aria-label':'Vegg: '+ferroOpenings.walls[side],'data-key':'w:'+side,class:'hit-surface'});
    return node;
  }
  // A facade of several parts on a sheet: the part nearest the viewer has the heaviest outline, parts further back lighter ones.
  function sheetEdge(node) {
    if(!(bare && elevation && model.compose) || existing) return node;
    const rank=Math.min(2,model.depthRank || 0);
    node.setAttribute('stroke-width',[1.9,1.1,.8][rank]);
    if(rank===2) node.setAttribute('stroke','#7b8794');
    return node;
  }
  function gable(x) {
    const side=x===0?'front':'back',k=wallLight[side];
    const outline=[p(x,0),p(x,width),...folds.slice().reverse().map(y=>p(x,y,top(y)))];
    if(rendered) face(outline,tone(wallHex,k),tone(wallHex,k*.7),.9); else sheetEdge(face(outline,finish.gable));
    use('edge');drawCladding(side);if(baseWall) baseBand(side); else if(rendered) plinthBand(side);wallTarget(side,outline);openings(side);
  }
  const formatArea=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:1});
  let roomOutline=null, roofShapes=[], handlesRoof=null;
  // In the open 3D model every room is a hit area. Levels are painted bottom up, so the topmost visible room wins.
  const roomPick=interactive && studio && layer==='open';
  const hallFill=existing?'#eef1f4':'#e4ecf1', hallName=model.purpose || 'Lager';
  // What a level shows: its rooms; a loft only under a gable roof.
  const levelRooms=lv=>rooms.filter(r=>r.level===lv && (lv!=='loft' || roof==='gable'));
  const levelModel={...model,rooms};
  const zOf=(lv,item)=>ferroRooms.floorHeight(levelModel,lv,item);
  const roomName=ferroRooms.names(rooms);
  // Rooms that do not fit where they are (the part got smaller): drawn with a red edge and «får ikke plass».
  const stuck=interactive?ferroRooms.misfits(levelModel):new Set();
  const chosenRoom=interactive && (plan || roomPick) && selection?.kind==='room'?rooms.find(r=>r.id===selection.id):null;
  // A room's floor. ghost: a room of the level below, drawn faintly under the plan of an upper level.
  function roomSlab(r,{interior=false,ghost=false,holes=[]}={}) {
    const z=zOf(r.level,r), corners=[p(r.x,r.y,z),p(r.x+r.w,r.y,z),p(r.x+r.w,r.y+r.d,z),p(r.x,r.y+r.d,z)];
    if(ghost) {
      const g=face(corners,'#dfe6ec','#8ea3b4',1.1);
      g.setAttribute('stroke-dasharray','5 4');g.setAttribute('fill-opacity',.45);g.setAttribute('pointer-events','none');g.dataset.ghost='';
      return;
    }
    if(interior && r.level!=='ground') {
      // An upper floor and a mezzanine deck show their 0,4 m build-up on the sides that face the camera.
      const lip=r.level==='loft'?Math.min(3/scale,.12):ferroRooms.BUILDUP, xx=nearX===0?r.x:r.x+r.w, yy=nearY===0?r.y:r.y+r.d;
      face([p(xx,r.y,z),p(xx,r.y+r.d,z),p(xx,r.y+r.d,z-lip),p(xx,r.y,z-lip)],ink?'#c9d0d7':'#61788d','none');
      face([p(r.x,yy,z),p(r.x+r.w,yy,z),p(r.x+r.w,yy,z-lip),p(r.x,yy,z-lip)],ink?'#dde2e7':'#899fb2','none');
    }
    const tint=ink?'#eceff2':ferroRooms.color(r);
    // A floor with a stair coming up through it: the floor round the opening, the opening itself left open.
    if(holes.length) for(const q of cutOut(r,holes)) face([p(q.x,q.y,z),p(q.x+q.w,q.y,z),p(q.x+q.w,q.y+q.d,z),p(q.x,q.y+q.d,z)],tint,'none').setAttribute('pointer-events','none');
    const slab=face(corners,holes.length?'transparent':tint,'#374f59',ink?1.1:plan?1.8:1.4);
    for(const h of holes) face([p(h.x,h.y,z),p(h.x+h.w,h.y,z),p(h.x+h.w,h.y+h.d,z),p(h.x,h.y+h.d,z)],'none','#374f59',1.1).setAttribute('pointer-events','none');
    use('room');
    if(stuck.has(r.id)) {slab.setAttribute('stroke','#c0392b');slab.setAttribute('stroke-width',2.4);slab.setAttribute('stroke-dasharray','6 3');slab.setAttribute('fill-opacity',.6);slab.dataset.misfit='';}
    slab.dataset.floor=r.level;
    // Choosing the platform for a new stair: the ones that can take it stand out.
    if(interactive && model.stairTargets?.includes(r.id)) {slab.setAttribute('stroke','#2f7fc1');slab.setAttribute('stroke-width',3.2);slab.setAttribute('stroke-dasharray','8 4');slab.dataset.stairTarget='';}
    if(interactive && (plan || roomPick)) {
      for(const [k,v] of Object.entries({tabindex:0,role:'button','aria-label':roomName(r)+', '+ferroRooms.titles[r.level].toLowerCase()+', '+formatArea.format(r.w*r.d)+' m²','data-key':'r:'+r.id})) slab.setAttribute(k,v);
    }
    if(chosenRoom===r) roomOutline={corners,z};
  }
  // Name, size and area in the middle of a room in the plan («Kontor 1», «5 × 4 m», «20 m²»), as large as the room allows,
  // clear of the handles of a selected room. Lines go from the bottom when the room is small; a long name takes two lines.
  // On screen the text grows with model.labelScale so it stays readable on a small sheet.
  const textScale=ink?1:Math.max(1,Math.min(2.2,model.labelScale || 1));
  // Lengths to two decimals («8,75 m») and levels as on a drawing («±0,000», «+3,000»).
  const formatLength=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
  const levelMark=z=>Math.abs(z)<5e-4?'±0,000':(z>0?'+':'−')+Math.abs(z).toFixed(3).replace('.',',');
  function roomLabel(r) {
    const a=p(r.x,r.y), b=p(r.x+r.w,r.y+r.d), [cx,cy]=p(r.x+r.w/2,r.y+r.d/2);
    const free=chosenRoom===r?Math.max(model.hit || 0,18):0, w=Math.abs(b[0]-a[0])-free-4, h=Math.abs(b[1]-a[1])-free-4;
    const extra=[...(stuck.has(r.id)?['får ikke plass']:[]),formatLength.format(r.w)+' × '+formatLength.format(r.d)+' m',formatArea.format(r.w*r.d)+' m²'];
    const lay=ferroRooms.labelLines(roomName(r),extra,w,h,{sizes:[13,12,11,10,9,8].map(n=>n*textScale)});
    if(!lay.lines.length) return;
    const lineH=lay.size*1.25, names=lay.lines.length-extra.filter(e=>lay.lines.includes(e)).length;
    lay.lines.forEach((text,i)=>{
      const sub=i>=names, size=sub?lay.size*.85:lay.size;
      const t=label(cx,cy-(lay.lines.length-1)*lineH/2+i*lineH+lay.size*.35,text,size,'middle',text==='får ikke plass'?'#b03024':sub?'#364f5a':'#17303e');
      t.setAttribute('pointer-events','none');halo(t);
    });
  }
  // A white edge round text on the drawing, so lines under it (the ridge, a wall) never cut through the letters.
  function halo(t) {t.setAttribute('paint-order','stroke');t.setAttribute('stroke','#fff');t.setAttribute('stroke-width',ink?2.5:3.5);t.setAttribute('stroke-linejoin','round');return t;}
  // The open hall in the plan: the building type and the floor no room covers, in the biggest free stretch.
  function hallLabel() {
    if(existing) return;
    // Stairs standing in the hall are kept clear of the label too.
    const ground=levelRooms('ground').filter(r=>!stuck.has(r.id)), steps=stairs.filter(q=>q.from==='ground').map(q=>({...q,level:'ground'}));
    const free=ferroRooms.largestFree(levelModel,[...ground,...steps],'ground');
    if(!free) return;
    const a=p(free.x,free.y), b=p(free.x+free.w,free.y+free.d), [cx,cy]=p(free.x+free.w/2,free.y+free.d/2);
    const w=Math.abs(b[0]-a[0]), h=Math.abs(b[1]-a[1]);
    if(w<hallName.length*(ink?6.5:9)+12 || h<22) return;
    const showArea=h>=38;
    const mask=node=>{if(ink) {node.setAttribute('stroke','#fff');node.setAttribute('stroke-width',3);}return node;};
    mask(label(cx,cy+(showArea?(ink?-2:-3):5),hallName,14,'middle','#33506a')).setAttribute('pointer-events','none');
    if(showArea) mask(label(cx,cy+(ink?11:15),formatArea.format(ferroRooms.hall(levelModel,ground))+' m²',11,'middle','#4d677d')).setAttribute('pointer-events','none');
  }
  // Grips on the edges and corners of the selected room, each with a hit area of at least model.hit sheet units.
  function roomHandles(r,z) {
    const hs=Math.max(model.hit || 0,16), x0=r.x, x1=r.x+r.w, y0=r.y, y1=r.y+r.d, xm=(x0+x1)/2, ym=(y0+y1)/2;
    const o=p(0,0,z), ex=p(1,0,z), ey=p(0,1,z), vx=[ex[0]-o[0],ex[1]-o[1]], vy=[ey[0]-o[0],ey[1]-o[1]];
    const cursor=v=>Math.abs(v[0])>=Math.abs(v[1])?'ew-resize':'ns-resize';
    const corners=[['x0y0',[x0,y0]],['x1y0',[x1,y0]],['x1y1',[x1,y1]],['x0y1',[x0,y1]]];
    // A small room (less than two and a half grips across on the sheet) gets only its four corner grips, set just outside it,
    // so the room itself stays free to be dragged.
    const across=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]), small=Math.min(across(p(x0,ym,z),p(x1,ym,z)),across(p(xm,y0,z),p(xm,y1,z)))<2.5*hs;
    const spots=small?corners:[['x0',[x0,ym],vx],['x1',[x1,ym],vx],['y0',[xm,y0],vy],['y1',[xm,y1],vy],...corners];
    const mid=p(xm,ym,z);
    for(const [edge,[x,y],v] of spots) {
      let [cx,cy]=p(x,y,z);
      const corner=!v;
      if(small) {const d=Math.hypot(cx-mid[0],cy-mid[1]) || 1, out=hs*.6;cx+=(cx-mid[0])/d*out;cy+=(cy-mid[1])/d*out;}
      let cur=v && cursor(v);
      if(corner) {
        const sx=edge[1]==='1'?1:-1, sy=edge[3]==='1'?1:-1, d=[vx[0]*sx+vy[0]*sy,vx[1]*sx+vy[1]*sy];
        cur=d[0]*d[1]>0?'nwse-resize':'nesw-resize';
      }
      const g=element('g',{'data-room-handle':edge,class:'room-handle',style:'cursor:'+cur,'aria-hidden':'true'});
      g.append(element('rect',{x:cx-hs/2,y:cy-hs/2,width:hs,height:hs,fill:'transparent'}));
      if(corner) g.append(element('rect',{x:cx-5,y:cy-5,width:10,height:10,fill:'#fff',stroke:navy,'stroke-width':2}));
      else g.append(element('circle',{cx,cy,r:5.5,fill:'#fff',stroke:navy,'stroke-width':2}));
    }
  }
  // While a room is dragged: a dashed guide across the part for each line it has snapped to (another room's edge, the centre).
  function guideLines(z) {
    if(!interactive || !Array.isArray(model.guides)) return;
    for(const g of model.guides) {
      const a=g.axis==='x'?p(g.at,0,z):p(0,g.at,z), b=g.axis==='x'?p(g.at,width,z):p(length,g.at,z);
      const node=element('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#2f7fc1','stroke-width':1.2,'stroke-dasharray':'5 4','pointer-events':'none'});
      node.dataset.guide=g.axis;
    }
  }
  // A selected room that runs into another room or a wall while it is moved: a thin red line around it.
  function blockedOutline(corners) {
    const node=element('polygon',{points:corners.map(q=>q.join(',')).join(' '),fill:'none',stroke:'#c0392b','stroke-width':2,'pointer-events':'none'});
    node.dataset.blocked='';
  }
  // Room polygons share edges, including partial edges at T-junctions.
  // Paint each continuous wall once so adjacent rooms do not double its opacity. Each edge may carry its own z and top.
  function transparentWalls(edges,z,ceiling) {
    const runs=new Map(), epsilon=1e-7;
    for(const edge of edges) {
      const key=edge.axis+edge.at.toFixed(7)+'|'+(edge.z ?? z)+'|'+(typeof (edge.top ?? ceiling)==='function'?'f':(edge.top ?? ceiling));
      if(!runs.has(key)) runs.set(key,[]);
      runs.get(key).push(edge);
    }
    const walls=[];
    for(const run of runs.values()) {
      run.sort((a,b)=>a.start-b.start);
      let wall;
      for(const edge of run) {
        if(wall && edge.start<=wall.end+epsilon) wall.end=Math.max(wall.end,edge.end);
        else {wall={...edge};walls.push(wall);}
      }
    }
    const depth=w=>{
      const mid=(w.start+w.end)/2;
      return w.axis==='x'?mid*Math.sin(angle)+w.at*Math.cos(angle):w.at*Math.sin(angle)+mid*Math.cos(angle);
    };
    // A stretch of outer wall that another building part covers is no outer wall: no pane there.
    const pieces=[];
    for(const w of walls) {
      const alongX=w.axis==='x', name=alongX?(Math.abs(w.at)<epsilon?'sideB':Math.abs(w.at-width)<epsilon?'sideA':''):(Math.abs(w.at)<epsilon?'front':Math.abs(w.at-length)<epsilon?'back':'');
      let parts=[[w.start,w.end]];
      for(const [a,b] of (name && model.covered?.[name]) || []) parts=parts.flatMap(([u,v])=>[[u,Math.min(v,a)],[Math.max(u,b),v]]).filter(([u,v])=>v-u>epsilon);
      for(const [u,v] of parts) pieces.push({...w,start:u,end:v});
    }
    walls.splice(0,walls.length,...pieces);
    walls.sort((a,b)=>depth(a)-depth(b));
    for(const w of walls) {
      const alongX=w.axis==='x', far=alongX?nearY!==w.at:nearX!==w.at, bottom=w.z ?? z, cap=w.top ?? ceiling;
      const outside=Math.abs(w.at)<epsilon || Math.abs(w.at-(alongX?width:length))<epsilon;
      const point=(t,h)=>alongX?p(t,w.at,h):p(w.at,t,h);
      const roofCut=typeof cap==='function';
      const knots=[w.start];
      if(roofCut && !alongX && w.start<width/2 && w.end>width/2) knots.push(width/2);
      knots.push(w.end);
      const top=knots.map(t=>point(t,roofCut?cap(alongX?w.at:t):cap));
      // Printed: the walls are only their edges, so the rooms behind them read clearly.
      const pane=face([point(w.end,bottom),point(w.start,bottom),...top],ink?'none':alongX?'#c3e3f1':'#9fc9e1','#627e95',ink?(outside?.8:.6):outside?1.1:.8);
      if(!ink) pane.setAttribute('fill-opacity',outside?(far?.21:.10):.17);
      pane.setAttribute('stroke-opacity',outside?.68:.49);
      use('edge');
      for(let i=1;i<top.length;i++) line(top[i-1],top[i],outside?'#7c96aa':'#8da6b8',outside?1.3:.85);
    }
  }
  // The four walls of a room as edges for transparentWalls, from its floor to its ceiling.
  function roomEdges(r) {
    const z=zOf(r.level,r), top=r.level==='loft'?topLine:z+ferroRooms.roomHeight(levelModel,r);
    return [{axis:'x',at:r.y,start:r.x,end:r.x+r.w,z,top},{axis:'x',at:r.y+r.d,start:r.x,end:r.x+r.w,z,top},
      {axis:'y',at:r.x,start:r.y,end:r.y+r.d,z,top},{axis:'y',at:r.x+r.w,start:r.y,end:r.y+r.d,z,top}];
  }
  const topLine=y=>top(y);
  function longWall(y) {
    const sideWall=y===width?'sideA':'sideB',k=wallLight[sideWall];
    const outline=[p(0,y),p(length,y),p(length,y,top(y)),p(0,y,top(y))];
    if(rendered) face(outline,tone(wallHex,k),tone(wallHex,k*.7),.9); else sheetEdge(face(outline,finish.side));
    use('edge');drawCladding(sideWall);if(baseWall) baseBand(sideWall); else if(rendered) plinthBand(sideWall);
    wallTarget(sideWall,outline);openings(sideWall);
  }
  // The main volume separates attachments on its far faces from those on its near faces.
  const vx=elevation?(isSide?0:elevationWall==='front'?-1:1):Math.sin(angle);
  const vy=elevation?(isSide?(elevationWall==='sideA'?1:-1):0):Math.cos(angle);
  const partDepth=b=>(b.x+b.w/2)*vx+(b.y+b.d/2)*vy;
  parts.sort((a,b)=>partDepth(a)-partDepth(b));
  const inFront=b=>({front:-vx,back:vx,sideA:vy,sideB:-vy})[b.side]>0;
  // A wing, terrace or balcony: its faces carry its side, and one face is focusable on interactive sheets.
  function partTarget(node,b) {
    if(!interactive || !node) return;
    node.dataset.partSide=b.side;
    if(node.hasAttribute('tabindex')) return;
    for(const [k,v] of Object.entries({tabindex:0,role:'button','aria-label':ferroMassing.types[b.type]+' ved '+ferroOpenings.walls[b.side],'data-key':'p:'+b.side})) node.setAttribute(k,v);
    if(model.selection?.kind==='part' && model.selection.side===b.side) node.dataset.chosen='';
  }
  function drawPart(b) {
    const ring=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.d],[b.x,b.y+b.d]];
    const rect=z=>ring.map(([x,y])=>p(x,y,z));
    const floor=rect(b.floor),cap=rect(b.top);
    const wing=b.type==='wing', balcony=b.type==='balcony';
    const palette={wood:'#e3dbc9',wall:'#e3eaf1',edge:'#617185'};
    const name=ferroMassing.types[b.type];
    if(plan){
      if(level!=='ground' && !(wing && zOf(level)<b.height && !['deck','loft'].includes(level)) &&
        !(balcony && ['second','third'].includes(level) && Math.abs(zOf(level)-b.floor)<height/4)) return;
      const outline=face(floor,ink?'#fff':wing?'#c1ced7':palette.wood,palette.edge,ink?(wing?2.2:1.1):1.8);
      outline.dataset.part=b.type;partTarget(outline,b);
      if(balcony && level==='ground') outline.setAttribute('stroke-dasharray','5 3');
      const mid=p(b.x+b.w/2,b.y+b.d/2);
      if(Math.min(b.w,b.d)*scale>19 && b.w*scale>name.length*6)
        label(mid[0],mid[1]+4,name,11,'middle','#253c51');
      return;
    }
    const open=studio && layer==='open', steelView=studio && layer==='steel';
    if(open && model.section!=='all' && balcony && b.floor>zOf(model.section)+.01) return;
    const visible=[vy<0?0:2,vx<0?3:1],attached={sideA:0,sideB:2,front:1,back:3}[b.side];
    if(wing && steelView) {
      partTarget(face(floor,'#e3e8ee','#aab7c6'),b);
      for(let i=0;i<4;i++){line(floor[i],cap[i],'#2a4366',3);line(cap[i],cap[(i+1)%4],'#2a4366',2.6);}
      return;
    }
    if(wing){
      const base=face(floor,'#c1d0d8',palette.edge);
      for(const i of visible){
        const j=(i+1)%4, k=lit(...[[0,-1],[1,0],[0,1],[-1,0]][i],0);
        const pane=face([floor[i],floor[j],cap[j],cap[i]],rendered?tone(wallHex,k):i%2?palette.wall:'#eef3f7',rendered?tone(wallHex,k*.7):palette.edge);
        if(interactive) pane.dataset.partSide=b.side;
        if(open){pane.setAttribute('fill-opacity','.23');continue;}
        const seam=rendered?tone(wallHex,k*.86):'#8ea1b3';
        if(wall==='horizontal') for(let z=moduleWidth;z<b.top;z+=moduleWidth) line(p(...ring[i],z),p(...ring[j],z),seam,.85);
        if(wall==='vertical' || wall==='sheet'){
          const distance=Math.hypot(ring[j][0]-ring[i][0],ring[j][1]-ring[i][1]);
          for(let t=wall==='vertical'?moduleWidth:.45;t<distance;t+=wall==='vertical'?moduleWidth:.45){
            const x=ring[i][0]+(ring[j][0]-ring[i][0])*t/distance,y=ring[i][1]+(ring[j][1]-ring[i][1])*t/distance;
            line(p(x,y,0),p(x,y,b.top),seam,.8);
          }
        }
      }
      if(!open) {const top=face(cap,rendered?tone(roofHex,lit(0,0,1)):'#d1dde7',rendered?tone(roofHex,.55):palette.edge,1.6);top.dataset.part=b.type;partTarget(top,b);}
      else partTarget(base,b);
    } else {
      const slab=face(floor,palette.wood,'#666b69',1.7);slab.dataset.part=b.type;partTarget(slab,b);
      for(let i=1;i<Math.min(32,Math.ceil(b.w/.2));i++){
        const x=b.x+b.w*i/Math.min(32,Math.ceil(b.w/.2));
        line(p(x,b.y,b.floor),p(x,b.y+b.d,b.floor),'#b09c80',.8);
      }
      if(balcony) for(let i=0;i<4;i++){
        if(i===attached) continue;
        const j=(i+1)%4;
        line(cap[i],cap[j],'#677f94',2);
        for(const k of [i,j]) line(floor[k],cap[k],'#788e9f',1.7);
        const panels=Math.min(18,Math.ceil(Math.hypot(ring[j][0]-ring[i][0],ring[j][1]-ring[i][1])/1.4));
        for(let k=1;k<panels;k++){
          const t=k/panels,x=ring[i][0]+(ring[j][0]-ring[i][0])*t,y=ring[i][1]+(ring[j][1]-ring[i][1])*t;
          line(p(x,y,b.floor),p(x,y,b.top),'#8296a4',1.2);
        }
      }
    }
  }
  // Stairs up to the platforms (js/sketch-stairs.js). In the plan a stair shows on the floor it stands on, with an arrow up,
  // and dashed on the level it reaches; in 3D its steps climb to the platform edge.
  const stairs=existing || !rooms.some(r=>r.level!=='ground')?[]:ferroStairs.place(levelModel).filter(s=>!s.missing && levelRooms(s.level).length);
  // On the live sheet every stair of the part being edited can be picked, and the selected one is outlined.
  // A stair placed by hand that no longer fits is drawn with a red edge.
  const stairPick=interactive && (plan || roomPick);
  const stairChosen=s=>stairPick && selection?.kind==='stair' && selection.room===s.to && selection.index===s.index;
  const red='#c0392b';
  function stairTarget(points,s) {
    if(!stairPick) return;
    // In the plan the target is at least model.hit units across, so a narrow stair can still be pressed on a phone.
    if(plan) {
      const xs=points.map(q=>q[0]), ys=points.map(q=>q[1]), min=model.hit || 0, grow=(lo,hi)=>{const m=Math.max(hi-lo,min);return [(lo+hi-m)/2,(lo+hi+m)/2];};
      const [x0,x1]=grow(Math.min(...xs),Math.max(...xs)), [y0,y1]=grow(Math.min(...ys),Math.max(...ys));
      points=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
    }
    const n=element('polygon',{points:points.map(q=>q.join(',')).join(' '),fill:'transparent',stroke:'none',tabindex:0,role:'button',class:'hit stair-hit',
      'aria-label':'Trapp til '+ferroStairs.target(levelModel,s.to)+(s.invalid?', får ikke plass':''),'data-key':'s:'+s.to+':'+s.index});
    if(stairChosen(s)) n.dataset.chosen='';
  }
  // The stair's outline on the sheet: its footprint in the plan, the box from its foot to its head in 3D.
  function stairHull(s,base=0) {
    const pts=[];
    for(const [x,y] of [[s.x,s.y],[s.x+s.w,s.y],[s.x+s.w,s.y+s.d],[s.x,s.y+s.d]]) {pts.push(p(x,y,plan?0:base));if(!plan) pts.push(p(x,y,base+s.rise));}
    return plan?pts:hull(pts);
  }
  function stairMarks(s,base=0) {
    const pts=stairHull(s,base);
    if(s.invalid && interactive) {
      const n=element('polygon',{points:pts.map(q=>q.join(',')).join(' '),fill:red,'fill-opacity':.12,stroke:red,'stroke-width':2.2,'stroke-dasharray':'6 3','pointer-events':'none'});
      n.dataset.misfit='stair';
    }
    if(stairChosen(s)) outline(pts);
    stairTarget(pts,s);
  }
  // While a stair is dragged over a place where it does not fit: a thin red ghost where the pointer is.
  function stairGhost(z=0) {
    const g=interactive && model.stairGhost;
    if(!g) return;
    const pts=[[g.x,g.y],[g.x+g.w,g.y],[g.x+g.w,g.y+g.d],[g.x,g.y+g.d]].map(([x,y])=>p(x,y,z));
    const n=element('polygon',{points:pts.map(q=>q.join(',')).join(' '),fill:'none',stroke:red,'stroke-width':1.4,'stroke-dasharray':'4 3','pointer-events':'none'});
    n.dataset.ghost='stair';
  }
  // A rectangle less the rectangles cut out of it, as up to four rectangles per cut.
  function cutOut(r,holes) {
    let pieces=[{x:r.x,y:r.y,w:r.w,d:r.d}];
    for(const h of holes) pieces=pieces.flatMap(q=>{
      const x0=Math.max(q.x,h.x), x1=Math.min(q.x+q.w,h.x+h.w), y0=Math.max(q.y,h.y), y1=Math.min(q.y+q.d,h.y+h.d);
      if(x1-x0<1e-6 || y1-y0<1e-6) return [q];
      return [{x:q.x,y:q.y,w:q.w,d:y0-q.y},{x:q.x,y:y1,w:q.w,d:q.y+q.d-y1},{x:q.x,y:y0,w:x0-q.x,d:y1-y0},{x:x1,y:y0,w:q.x+q.w-x1,d:y1-y0}].filter(c=>c.w>1e-6 && c.d>1e-6);
    });
    return pieces;
  }
  const stairBase=s=>s.from && s.from!=='ground'?zOf(s.from):0;
  // The frame of a stair, or of one flight or landing of it: t metres from its foot along the climb, u across it, h up.
  function stairFrame(q) {
    const alongX=q.up[0]==='x', rising=q.up[1]==='+', run=alongX?q.w:q.d, across=alongX?q.d:q.w;
    const at=(t,u,h)=>{
      const along=rising?t:run-t;
      return p(alongX?q.x+along:q.x+u,alongX?q.y+u:q.y+along,plan?0:h);
    };
    return {alongX,rising,run,across,at};
  }
  // The lift of a stair round a lift: a translucent box in the eye from z0 to z1 (levels, in metres), its walls from the far
  // side to the near one, the lid last when top is set. The part below a platform's floor goes with the stair, the part
  // above it is painted after the platform, so the platform does not cover it.
  function liftBox(s,z0,z1,top=false) {
    const e=s.eye, fill=ink?'#dfe4e8':'#a8bccb', mark=n=>{n.setAttribute('fill-opacity',ink?.5:.35);n.dataset.stair='';n.dataset.lift='';n.setAttribute('pointer-events','none');return n;};
    const x1=e.x+e.w, y1=e.y+e.d, xm=e.x+e.w/2, ym=e.y+e.d/2;
    const sides=[[[e.x,ym],[[e.x,e.y],[e.x,y1]]],[[x1,ym],[[x1,e.y],[x1,y1]]],[[xm,e.y],[[e.x,e.y],[x1,e.y]]],[[xm,y1],[[e.x,y1],[x1,y1]]]]
      .map(([c,[a,b]])=>({depth:c[0]*Math.sin(angle)+c[1]*Math.cos(angle),a,b})).sort((u,v)=>u.depth-v.depth);
    for(const q of sides) mark(face([p(...q.a,z0),p(...q.b,z0),p(...q.b,z1),p(...q.a,z1)],fill,'#36586a',1.1));
    if(top) mark(face([p(e.x,e.y,z1),p(x1,e.y,z1),p(x1,y1,z1),p(e.x,y1,z1)],fill,'#36586a',1.1));
  }
  // The part of a lift above the floor of the platform the stair climbs to.
  function liftTop(s) {
    if(plan || s.type!=='wrap' || s.core==='open' || !s.eye) return;
    const base=stairBase(s);
    liftBox(s,base+s.rise,base+s.rise+ferroStairs.LIFT_HEIGHT,true);
  }
  function drawStair(s,arriving=false,marks=true) {
    // An L stair: two flights and a square corner landing between them (s.parts, s.corner), a bend in the plan arrow. A stair
    // round a lift: three flights, two corner landings (s.corners) and the eye between the flights (s.eye).
    // A stair with a top landing: its flights (s.parts) and its landings (s.corners), the last at the head.
    const landings=s.corners || (s.corner?[s.corner]:[]), bentStair=!!s.parts && landings.length>0 && s.type!==undefined;
    const L=bentStair && (s.type==='L' || s.type==='U') && landings.length===1, corner=L?{...landings[0],up:s.up}:null;
    const wrap=bentStair && s.type==='wrap' && !!s.eye && landings.length===2, corners=wrap?landings.map(c=>({...c,up:s.up})):null;
    const top=bentStair && s.type==='top', topLandings=top?landings.map(c=>({...c,up:s.up})):null;
    const edge='#36586a', fill=ink?'#fff':'#d9edf4', F=stairFrame(s), {run,across,at}=F;
    use('stair');
    const quad=(pts,color,weight=.85)=>{const n=face(pts,ink && color==='#8ea5af'?'#dfe4e8':color,edge,weight);n.dataset.stair='';n.setAttribute('pointer-events','none');return n;};
    // The arrow points up the stair on the floor it starts from, and down from the floor it reaches.
    const arrow=(a,b,head=true)=>{
      const shaft=line(a,b,'#204760',1.6);shaft.setAttribute('pointer-events','none');if(arriving) shaft.setAttribute('stroke-dasharray','5 3');
      if(!head) return;
      const d=Math.hypot(b[0]-a[0],b[1]-a[1]) || 1, ux=(b[0]-a[0])/d, uy=(b[1]-a[1])/d, k=Math.min(7,d*.3);
      quad([b,[b[0]-ux*k-uy*k*.55,b[1]-uy*k+ux*k*.55],[b[0]-ux*k+uy*k*.55,b[1]-uy*k-ux*k*.55]],'#204760',0);
    };
    if(plan) {
      // A stair through the platform's own floor: on the upper plan its opening in the floor is left white.
      const footprint=q=>{
        const f=stairFrame(q);
        const box=quad([f.at(0,0),f.at(f.run,0),f.at(f.run,f.across),f.at(0,f.across)],arriving?(s.inside?'#fff':'none'):fill,arriving?1:1.1);
        if(arriving && !s.inside) box.setAttribute('stroke-dasharray','4 3');
        if(interactive && s.invalid) {box.setAttribute('stroke',red);box.setAttribute('stroke-width',2);}
        return f;
      };
      // One tread line per step of each flight: a flight climbs steps risers over steps − 1 treads. A landing is a plain
      // rectangle between two flights: only its two edges are drawn, no tread lines across it.
      const cross=(f,t,w)=>{const n=line(f.at(t,0),f.at(t,f.across),'#5d7f92',w);n.setAttribute('pointer-events','none');if(arriving) n.setAttribute('stroke-dasharray','3 3');};
      let back;
      if(wrap) {
        const fl=s.parts.map(footprint), fc=corners.map(footprint), e=s.eye, ec=[[e.x,e.y],[e.x+e.w,e.y],[e.x+e.w,e.y+e.d],[e.x,e.y+e.d]].map(([x,y])=>p(x,y));
        s.parts.forEach((q,i)=>{for(let j=1;j<q.steps;j++) cross(fl[i],fl[i].run*j/q.steps,.8);});
        // The eye: outlined, with a cross for the lift; left open (white) above the floor on the upper plan.
        const lift=s.core!=='open', hole=quad(ec,arriving?'#fff':lift?(ink?'#fff':'#eef3f6'):'none',arriving?1:.9);
        if(interactive && s.invalid) {hole.setAttribute('stroke',red);hole.setAttribute('stroke-width',2);}
        if(lift) for(const [a,b] of [[0,2],[1,3]]) {const n=line(ec[a],ec[b],'#5d7f92',.9);n.setAttribute('pointer-events','none');if(arriving) n.setAttribute('stroke-dasharray','3 3');}
        const ls=9*textScale, ew=Math.abs(ec[2][0]-ec[0][0]), eh=Math.abs(ec[2][1]-ec[0][1]);
        if(lift && !bare && ew>ls*3 && eh>ls*1.8) halo(label((ec[0][0]+ec[2][0])/2,(ec[0][1]+ec[2][1])/2+ls*.35,'Heis',ls,'middle','#204760')).setAttribute('pointer-events','none');
        // Two bends: the foot of the first flight, the middle of each landing, the head of the last flight.
        const m1=fc[0].at(fc[0].run/2,fc[0].across/2), m2=fc[1].at(fc[1].run/2,fc[1].across/2);
        const foot=arriving?fl[0].at(.25,fl[0].across/2):fl[0].at(.15,fl[0].across/2), head=arriving?fl[2].at(fl[2].run-.15,fl[2].across/2):fl[2].at(fl[2].run-.1,fl[2].across/2);
        const path=arriving?[head,m2,m1,foot]:[foot,m1,m2,head];
        arrow(path[0],path[1],false);arrow(path[1],path[2],false);arrow(path[2],path[3]);
        back=fl[0].at(-.6,fl[0].across/2);
      } else if(top) {
        // The flights with their tread lines, the landings as plain rectangles; one arrow from the foot to the middle of the top landing.
        const fl=s.parts.map(footprint), fc=topLandings.map(footprint), last=fc[fc.length-1];
        s.parts.forEach((q,i)=>{for(let j=1;j<q.steps;j++) cross(fl[i],fl[i].run*j/q.steps,.8);});
        const foot=fl[0].at(arriving?.25:.15,fl[0].across/2), mid=last.at(last.run/2,last.across/2);
        arrow(arriving?mid:foot,arriving?foot:mid);
        back=fl[0].at(-.6,fl[0].across/2);
      } else if(L) {
        const [f1,f2]=s.parts.map(footprint), fc=footprint(corner);
        for(const [q,f] of [[s.parts[0],f1],[s.parts[1],f2]]) for(let j=1;j<q.steps;j++) cross(f,f.run*j/q.steps,.8);
        // One bend: the foot of the first flight, the middle of the landing, the head of the last flight.
        const mid=fc.at(fc.run/2,fc.across/2);
        const foot=arriving?f1.at(.25,f1.across/2):f1.at(.15,f1.across/2), head=arriving?f2.at(f2.run-.15,f2.across/2):f2.at(f2.run-.1,f2.across/2);
        const [a,b]=arriving?[head,foot]:[foot,head];
        arrow(a,mid,false);arrow(mid,b);
        back=f1.at(-.6,f1.across/2);
      } else {
        footprint(s);
        const {flights,landings}=ferroStairs.flights(s);
        for(const f of flights) for(let j=1;j<f.steps;j++) cross(F,f.t0+(f.t1-f.t0)*j/f.steps,.8);
        for(const l of landings) {cross(F,l.t0,1);cross(F,l.t1,1);}
        arrow(arriving?at(run-.15,across/2):at(.15,across/2),arriving?at(.25,across/2):at(run-.1,across/2));
        back=at(-.6,across/2);
      }
      stairMarks(s);
      // «opp» at the foot, «ned» at the head, beside the stair where there is room on the sheet.
      const size=10*textScale;
      if(!bare) halo(label(back[0],back[1]+size*.35,arriving?'ned':'opp',size,'middle','#204760')).setAttribute('pointer-events','none');
      return;
    }
    const base=s.from && s.from!=='ground'?zOf(s.from):0, h=v=>base+v;
    // A steel stair that reads against the light floors: a faint footprint on the floor, mid-blue treads in two shades,
    // dark risers, a solid stringer plate on each side and a handrail 0,9 m above the nosings on both sides.
    const tread=ink?['#fff','#f1f4f7']:['#9db3c4','#b4c6d3'], riser=ink?'#dfe4e8':'#56718a', plate=ink?'#e6eaee':'#3f5b72';
    // One flight (or a landing) q of the stair: parts is its {flights, landings} in its own frame. skip: the side (u) left
    // open, where another flight joins a landing; joined: the landing meets a flight at its head end.
    const piece=(q,parts,skip=null,joined=false)=>{
      const {alongX,rising,run,across,at}=stairFrame(q);
      // Climbing towards the camera: the lower steps are further away and are painted first; the risers face away then.
      const up=alongX?[rising?1:-1,0]:[0,rising?1:-1], toward=up[0]*Math.sin(angle)+up[1]*Math.cos(angle)>0;
      const d0=at(0,0,0), d1=at(0,across,0), nearU=d1[1]>d0[1]?across:0, farU=across-nearU;
      const foot=quad([at(0,0,h(0)),at(run,0,h(0)),at(run,across,h(0)),at(0,across,h(0))],ink?'none':'#5d7f92',0);
      if(!ink) foot.setAttribute('fill-opacity',.16);
      // A stringer plate follows each flight, and runs level along each landing.
      const stringer=u=>{
        if(u===skip) return;
        for(const f of parts.flights) quad([at(f.t0,u,h(f.z0)),at(f.t1,u,h(f.z1)),at(f.t1,u,h(f.z1-.3)),at(Math.min(f.t0+.4,f.t1),u,h(f.z0))],plate,.8);
        for(const l of parts.landings) quad([at(l.t0,u,h(l.z)),at(l.t1,u,h(l.z)),at(l.t1,u,h(l.z-.3)),at(l.t0,u,h(l.z-.3))],plate,.8);
      };
      // The handrail follows each flight and is level across each landing, with a post at the ends and the middle.
      const RAIL=.9, rail=u=>{
        if(u===skip) return;
        const bar=(t0,z0,t1,z1)=>{
          const n=line(at(t0,u,h(z0+RAIL)),at(t1,u,h(z1+RAIL)),ink?'#36586a':'#1f3a52',ink?1.1:1.8);n.setAttribute('pointer-events','none');n.dataset.handrail='';
          for(const k of [0,.5,1]) {const t=t0+(t1-t0)*k, z=z0+(z1-z0)*k, post=line(at(t,u,h(z)),at(t,u,h(z+RAIL)),ink?'#5d7f92':'#36586a',ink?.7:1);post.setAttribute('pointer-events','none');}
        };
        for(const f of parts.flights) bar(f.t0,f.z0,f.t1,f.z1);
        for(const l of parts.landings) bar(l.t0,l.z,l.t1,l.z);
      };
      rail(farU);
      stringer(farU);
      // Everything that is stood on, from the foot up: a tread (and its riser, seen only from below) per step and a slab per
      // landing. Climbing towards the camera the lower parts are further away and go first; otherwise the order turns.
      const ops=[];
      for(const f of parts.flights) for(let j=0;j<f.steps;j++) {
        const t0=f.t0+(f.t1-f.t0)*j/f.steps, t1=f.t0+(f.t1-f.t0)*(j+1)/f.steps, h0=h(f.z0+(f.z1-f.z0)*j/f.steps), h1=h(f.z0+(f.z1-f.z0)*(j+1)/f.steps);
        ops.push({t:t0,draw:()=>{
          if(!toward) quad([at(t0,0,h0),at(t0,across,h0),at(t0,across,h1),at(t0,0,h1)],riser);
          quad([at(t0,0,h1),at(t1,0,h1),at(t1,across,h1),at(t0,across,h1)],tread[j%2]);
        }});
      }
      // A landing is a flat slab with a thin front face: on the side the camera sees (the head end when climbing towards it).
      for(const l of parts.landings) ops.push({t:l.t0,draw:()=>{
        const zl=h(l.z), te=toward?l.t1:l.t0;
        quad([at(l.t0,0,zl),at(l.t1,0,zl),at(l.t1,across,zl),at(l.t0,across,zl)],tread[0]);
        if(!(joined && toward)) quad([at(te,0,zl),at(te,across,zl),at(te,across,zl-.08),at(te,0,zl-.08)],riser);
      }});
      ops.sort((a,b)=>a.t-b.t);
      if(!toward) ops.reverse();
      for(const op of ops) op.draw();
      stringer(nearU);
      rail(nearU);
    };
    if(wrap) {
      // Three flights, two landing slabs and the lift in the eye, the one further from the camera first.
      const cuts=q=>({flights:[{t0:0,t1:q.up[0]==='x'?q.w:q.d,z0:q.z0,z1:q.z1,steps:q.steps}],landings:[]});
      const depth=q=>(q.x+q.w/2)*Math.sin(angle)+(q.y+q.d/2)*Math.cos(angle);
      const lf=stairFrame(corners[0]), positive=s.parts[1].up[1]==='+';
      // The sides of the landings where the middle flight joins are left without plate and rail.
      const open=[positive?lf.across:0,positive?0:lf.across];
      const list=s.parts.map(q=>({q,draw:()=>piece(q,cuts(q))}));
      corners.forEach((c,i)=>list.push({q:c,draw:()=>piece(c,{flights:[],landings:[{t0:0,t1:lf.run,z:c.z}]},open[i],true)}));
      if(s.core!=='open') list.push({q:s.eye,draw:()=>liftBox(s,base,base+s.rise)});
      list.sort((u,w)=>depth(u.q)-depth(w.q));
      for(const o of list) o.draw();
    } else if(top) {
      // The flights and the landings, the one further from the camera first.
      const cuts=q=>({flights:[{t0:0,t1:q.up[0]==='x'?q.w:q.d,z0:q.z0,z1:q.z1,steps:q.steps}],landings:[]});
      const depth=q=>(q.x+q.w/2)*Math.sin(angle)+(q.y+q.d/2)*Math.cos(angle);
      const list=s.parts.map(q=>({q,draw:()=>piece(q,cuts(q))}));
      topLandings.forEach(c=>list.push({q:c,draw:()=>piece(c,{flights:[],landings:[{t0:0,t1:stairFrame(c).run,z:c.z}]},null,true)}));
      list.sort((u,w)=>depth(u.q)-depth(w.q));
      for(const o of list) o.draw();
    } else if(L) {
      // Flight, landing slab and flight, the one further from the camera first (the same depth as the rooms are sorted by).
      const [a,b]=s.parts, cuts=q=>({flights:[{t0:0,t1:q.up[0]==='x'?q.w:q.d,z0:q.z0,z1:q.z1,steps:q.steps}],landings:[]});
      const lf=stairFrame(corner), flat={flights:[],landings:[{t0:0,t1:lf.run,z:s.corner.z}]};
      // The side of the landing where the first flight joins is left without plate and rail.
      const open=s.type==='U'?null:a.up[1]==='+'?0:lf.across;
      const depth=q=>(q.x+q.w/2)*Math.sin(angle)+(q.y+q.d/2)*Math.cos(angle);
      const list=[{q:a,draw:()=>piece(a,cuts(a))},{q:corner,draw:()=>piece(corner,flat,open,true)},{q:b,draw:()=>piece(b,cuts(b))}];
      list.sort((u,w)=>depth(u.q)-depth(w.q));
      for(const o of list) o.draw();
    } else piece(s,ferroStairs.flights(s));
    if(marks) stairMarks(s,base);
  }
  // beyond: the tag goes 22 units past this point (a wing or terrace in front of the wall), the leader still starts at origin.
  // extra: further out, for the second row of a dense grid. r shrinks only when even two rows would touch.
  function axisTag(origin,toward,text,beyond=origin,extra=0,r=8*tagK) {
    const dx=toward[0]-origin[0],dy=toward[1]-origin[1],d=Math.hypot(dx,dy);
    if(d<.01) return;
    const reachOut=Math.hypot(beyond[0]-origin[0],beyond[1]-origin[1])+22*tagK+extra;
    const cx=origin[0]+dx/d*reachOut,cy=origin[1]+dy/d*reachOut;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) tagCorners.push([cx+u*(r+1),cy+v*(r+1)]);
    line(origin,[cx,cy],'#7393aa',1,'4 2');
    element('circle',{cx,cy,r,fill:'#eaf2fa',stroke:'#65849b','stroke-width':1,'data-axis-tag':text});
    label(cx,cy+r*.46,text,Math.min(10*tagK,r*1.25),'middle','#20395d');
  }
  const tagCorners=[];
  // One tag per frame line along the length (numbers) and per column line across the near gable (letters).
  function axes(planView) {
    const y=planView?width:nearY,x=planView?0:nearX;
    const delta=y===0?-1:1, out=x===0?-1:1;
    const tags=(list,at,toward,beyond,stagger)=>{
      const points=list.map(({at:t})=>at(t));
      const gap=Math.min(...points.slice(1).map((q,i)=>Math.hypot(q[0]-points[i][0],q[1]-points[i][1])));
      const rows=stagger || gap<TAG?2:1, r=Math.max(4.5*tagK,Math.min(8*tagK,(rows===2?gap*2:gap)/2-1.5));
      list.forEach(({at:t,label:text},i)=>axisTag(at(t),toward(t),text,planView?undefined:beyond(t),rows===2 && i%2?ROW:0,r));
    };
    tags(frameGrid.numbers,t=>p(t,y),t=>p(t,y+delta),t=>p(t,y+delta*reach(y?'sideA':'sideB')),tagRow.numbers);
    tags(frameGrid.letters,t=>p(x,t),t=>p(x+out,t),t=>p(x+out*reach(x?'back':'front'),t),tagRow.letters);
  }
  // Thin dashed lines across a facade at each floor above the ground: «+3,000 2. etasje», «+2,800 mesanin».
  function facadeLevels() {
    const at=new Map(), add=(z,text)=>{const k=Math.round(z*1000);at.set(k,[...(at.get(k) || []),text]);};
    for(const lv of ['second','third']) if(levelRooms(lv).length) add(zOf(lv),ferroRooms.titles[lv]);
    for(const r of levelRooms('deck')) if(!(at.get(Math.round(zOf('deck',r)*1000)) || []).includes('mesanin')) add(zOf('deck',r),'mesanin');
    const span=isSide?length:width, ends=[wallPoint(elevationWall,0),wallPoint(elevationWall,span)], left=Math.min(ends[0][0],ends[1][0]);
    for(const [k,texts] of at) {
      const z=k/1000, a=wallPoint(elevationWall,0,z), b=wallPoint(elevationWall,span,z);
      const n=element('line',{...seg(a,b),stroke:ink?'#5f6d7c':'#4f6a80','stroke-width':.9,'stroke-dasharray':'6 4','pointer-events':'none'});n.dataset.level=String(z);
      halo(label(left-6,a[1]+4,levelMark(z)+' '+texts.join(' / '),11,'end','#20395d')).setAttribute('pointer-events','none');
    }
  }
  // The gables by name, written along them just outside; the long walls are named by the caller of this helper.
  function wallNames(x,y,ex,ey) {
    const size=12*textScale, rot=(lx,ly,text,deg)=>{const t=halo(label(lx,ly,text,size,'middle','#445e75'));t.setAttribute('transform','rotate('+deg+' '+lx+' '+ly+')');t.setAttribute('pointer-events','none');return t;};
    // On a small screen the measurement chips are large and stand outside the walls: the names go just inside instead.
    const inside=textScale>1.2?WALL*scale+size*1.1:0;
    rot(x-8,(y+ey)/2,ferroOpenings.walls.front,-90);
    rot(ex+8-inside,(y+ey)/2,ferroOpenings.walls.back,90);
    return {sideA:ferroOpenings.walls.sideA,sideB:ferroOpenings.walls.sideB};
  }
  // «1. etasje ±0,000», «Mesanin +3,000»: the level a plan shows and the height of its floor.
  function levelCaption() {
    const z=level==='deck'?Math.min(...levelRooms('deck').map(r=>zOf('deck',r)),Infinity):zOf(level);
    return ferroRooms.titles[level]+' '+levelMark(Number.isFinite(z)?z:0);
  }
  // While a room is selected: how far it stands from the nearest wall or room on each side, measured through its middle.
  function roomGaps(r) {
    const others=levelRooms(r.level).filter(q=>q.id!==r.id), mx=r.x+r.w/2, my=r.y+r.d/2, blue='#2f7fc1';
    const sides=[['x',-1],['x',1],['y',-1],['y',1]];
    for(const [axis,dir] of sides) {
      const from=axis==='x'?(dir<0?r.x:r.x+r.w):(dir<0?r.y:r.y+r.d), span=axis==='x'?length:width;
      let to=dir<0?0:span;
      for(const q of others) {
        const across=axis==='x'?q.y<r.y+r.d-1e-6 && q.y+q.d>r.y+1e-6:q.x<r.x+r.w-1e-6 && q.x+q.w>r.x+1e-6;
        if(!across) continue;
        const edge=axis==='x'?(dir<0?q.x+q.w:q.x):(dir<0?q.y+q.d:q.y);
        if(dir<0?edge<=from+1e-6 && edge>to:edge>=from-1e-6 && edge<to) to=edge;
      }
      const gap=Math.abs(to-from);
      if(gap<.05) continue;
      const a=axis==='x'?p(from,my):p(mx,from), b=axis==='x'?p(to,my):p(mx,to);
      if(Math.hypot(b[0]-a[0],b[1]-a[1])<22) continue;
      const n=element('line',{...seg(a,b),stroke:blue,'stroke-width':1.1,'stroke-dasharray':'4 3','pointer-events':'none'});n.dataset.gap=axis;
      for(const e of [a,b]) element('circle',{cx:e[0],cy:e[1],r:2.2,fill:blue,'pointer-events':'none'});
      const m=[(a[0]+b[0])/2,(a[1]+b[1])/2], size=11*textScale;
      halo(label(m[0]+(axis==='y'?4:0),m[1]+(axis==='x'?-4:size*.35),formatLength.format(Math.round(gap*100)/100)+' m',size,axis==='y'?'start':'middle',blue)).setAttribute('pointer-events','none');
    }
  }
  if(!plan) parts.filter(b=>!inFront(b)).forEach(drawPart);
  if (plan) {
    const shown=levelRooms(level), full=[p(0,0),p(length,0),p(length,width),p(0,width)];
    // On a sheet of several parts the caller draws the outer line and the junctions, so the parts' own edges stay unstroked.
    const edge=(bare && compose) || sheetPlan?'none':'#879bad';
    if(level==='ground') {face(full,ink?'#fff':hallFill,edge,ink?2.2:1.2).dataset.hall='';if(ink && !existing) use('hall');}
    else {
      face(full,ink?'#fff':'#f2f5f8',edge,ink?2.2:1).dataset.plate='';
      if(!ink) for(const r of levelRooms(ferroRooms.below(levelModel,level,rooms))) roomSlab(r,{ghost:true});
    }
    // Every platform and storey above this level, dashed: it lies above the cut. A printed sheet shows the next one up
    // and writes its names itself; the screen names each platform in its corner.
    const aboveLevels=ferroRooms.order.slice(ferroRooms.order.indexOf(level)+1).filter(l=>l!=='loft' && levelRooms(l).length);
    const aboveCut=()=>{
      for(const lv of bare?aboveLevels.slice(0,1):aboveLevels) for(const r of levelRooms(lv)) {
        const z=zOf(level), outline=face([p(r.x,r.y,z),p(r.x+r.w,r.y,z),p(r.x+r.w,r.y+r.d,z),p(r.x,r.y+r.d,z)],'none','#20395d',.9);
        outline.setAttribute('stroke-dasharray','6 4');outline.setAttribute('pointer-events','none');outline.dataset.above=lv;use('above');
      }
    };
    const aboveNames=()=>{
      if(bare) return;
      for(const lv of aboveLevels) for(const r of levelRooms(lv)) {
        const a=p(r.x,r.y), b=p(r.x+r.w,r.y+r.d), x=Math.min(a[0],b[0])+4, y=Math.min(a[1],b[1])+11*textScale;
        const text=(lv==='deck'?roomName(r):roomName(r)+' · '+ferroRooms.titles[lv].toLowerCase())+' over';
        if(Math.abs(b[0]-a[0])>text.length*5.6*textScale+8) halo(label(x,y,text,10*textScale,'start','#20395d')).setAttribute('pointer-events','none');
      }
    };
    if(ink && !bare) aboveCut();
    for(const r of shown) roomSlab(r);
    if(!existing) {innerWalls();}
    if(sheetPlan) {sheetWalls();sheetColumns();}
    else outerBands();
    if(bare || !ink) aboveCut();
    // Stairs on the floor they start from, and dashed where they arrive, over the rooms.
    for(const s of stairs.filter(q=>q.from===level)) drawStair(s);
    if(level!=='ground') for(const s of stairs.filter(q=>q.level===level)) drawStair(s,true);
    stairGhost();
    const top=[...ferroRooms.storeys].reverse().find(l=>l==='ground' || levelRooms(l).length);
    const ridge=()=>{
      if(!(roof==='gable' && (level===top || level==='loft'))) return;
      const a=p(0,width/2), b=p(length,width/2);
      line(a,b,'#314c63',ink?1.2:1.5,'7 5');art.lastChild.setAttribute('pointer-events','none');use('above');
      // «Møne» just inside the wall it starts from, above the line, so it never meets the gable's name outside.
      if((!compose || interactive) && !bare) {const at=p(WALL+.3,width/2), note=halo(label(at[0]+4,at[1]-6,'Møne',11*textScale,'start','#445e75'));note.setAttribute('pointer-events','none');}
    };
    // The ridge goes under every name: the names carry a white edge.
    ridge();
    if(level==='ground' && !bare) hallLabel();
    // An upper level is open to the floor below where it has no room or platform.
    if(level!=='ground' && !existing && !bare && shown.length) {
      const steps=stairs.filter(q=>q.level===level).map(q=>({...q,level}));
      const free=ferroRooms.largestFree(levelModel,[...shown,...steps],level);
      if(free) {
        const a=p(free.x,free.y), b=p(free.x+free.w,free.y+free.d), [cx,cy]=p(free.x+free.w/2,free.y+free.d/2), size=12*textScale;
        if(Math.abs(b[0]-a[0])>size*6 && Math.abs(b[1]-a[1])>size*1.6) halo(label(cx,cy+size*.35,'Åpent ned',size,'middle','#4d677d')).setAttribute('pointer-events','none');
      }
    }
    if(!bare) for(const r of shown) roomLabel(r);
    aboveNames();
    Object.keys(ferroOpenings.walls).forEach(openings);
    parts.forEach(drawPart);
    if(roomOutline) {
      outline(roomOutline.corners);
      if(model.blocked===chosenRoom.id) blockedOutline(roomOutline.corners);
      if(chosenRoom.level===level) {guideLines(0);roomGaps(chosenRoom);roomHandles(chosenRoom,0);}
    }
    const minX=Math.min(0,...parts.map(b=>b.x)),maxX=Math.max(length,...parts.map(b=>b.x+b.w));
    const minY=Math.min(0,...parts.map(b=>b.y)),maxY=Math.max(width,...parts.map(b=>b.y+b.d));
    const [x,y]=p(minX,minY),[ex,ey]=p(maxX,maxY);
    if(!compose && !bare) {
      // All four walls by name, close to them; the width is measured beyond Bakre gavl.
      const names=wallNames(x,y,ex,ey);
      // Langside B between the wall and its dimension line, so the measurement chip never covers it.
      halo(label((x+ex)/2,ey+(model.showAxes?44:8+12*textScale),names.sideA,12*textScale,'middle','#445e75'));
      halo(label((x+ex)/2,textScale>1.2?y+WALL*scale+13*textScale:y-5,names.sideB,12*textScale,'middle','#445e75'));
      dimension([x,y-10-14*textScale],[ex,y-10-14*textScale],formatArea.format(maxX-minX)+' m');
      dimension([ex+34,y],[ex+34,ey],formatArea.format(maxY-minY)+' m',true);
      if(!ink || !model.inkPt) halo(label(x,ey+(model.showAxes?64:16+26*textScale),levelCaption(),12*textScale,'start','#20395d'));
    }
  } else if (elevation) {
    // On a sheet the roof shows above a long wall where it rises behind it (a saltak, or a pulttak seen from its low side).
    if(bare && isSide && rise>.01 && !existing) {
      const y=elevationWall==='sideA'?width:0, crest=roof==='gable'?width/2:width-y;
      if(top(crest)>top(y)+.01) {
        face([p(0,y,top(y)),p(length,y,top(y)),p(length,crest,top(crest)),p(0,crest,top(crest))],finish['roof-lit'],'#354457',1);
        const seams={membrane:5,trp:38,sandwich:14,other:1}[cover] || 5;
        for(let i=1;i<seams;i++) line(p(length*i/seams,y,top(y)),p(length*i/seams,crest,top(crest)),'#8497a6',.9);
      }
    }
    if(isSide) longWall(elevationWall==='sideA'?width:0);
    else gable(gableX);
    if(!bare) facadeLevels();
    const span=isSide?length:width;
    const first=wallPoint(elevationWall,0), last=wallPoint(elevationWall,span);
    if(baseMarks) baseLevels(Math.min(first[0],last[0]),z=>wallPoint(elevationWall,0,z)[1]);
    // In a facade of several parts only the selected part carries its own measurements; the caller adds the rest.
    if(model.dims!==false && !bare) {
      // Under a base wall the line goes below its dashed foot.
      const drop=24+(baseWall?baseBelow*scale+10:0);
      if(model.dims!=='height') dimension([first[0],first[1]+drop],[last[0],last[1]+drop],formatArea.format(span)+' m');
      const base=first[0]<last[0]?last:first;
      dimension([base[0]+14,base[1]],[base[0]+14,base[1]-height*scale],formatArea.format(height)+' m',true);
    }
    const op=selection?.kind==='opening' && placed.find(o=>o.wall===elevationWall && o.group===selection.group && o.copy===selection.copy);
    if(op) {
      // Distances of the selected opening to both corners, read left to right as drawn.
      const xs=[0,op.start,op.end,span].map(t=>wallPoint(elevationWall,t)[0]).sort((a,b)=>a-b), y=first[1]+50+(baseWall?baseBelow*scale:0);
      const values=[xs[1]-xs[0],xs[2]-xs[1],xs[3]-xs[2]].map(v=>v/scale);
      for(let k=0;k<3;k++) if(xs[k+1]-xs[k]>2) dimension([xs[k],y],[xs[k+1],y],formatArea.format(Math.round(values[k]*100)/100)+' m');
    }
  } else if(layer==='steel' && existing) {
    // A building that stands there already gets no frame of ours: only its outline, dashed.
    const ring=[[0,0],[length,0],[length,width],[0,width]];
    face(ring.map(([x,y])=>p(x,y)),'#eef1f4','#b9c3ce',1);
    const ghost=(a,b)=>line(a,b,'#9aa7b5',1.1,'5 4');
    for(const [x,y] of ring) ghost(p(x,y),p(x,y,top(y)));
    for(const x of [0,length]) for(let i=1;i<folds.length;i++) ghost(p(x,folds[i-1],top(folds[i-1])),p(x,folds[i],top(folds[i])));
    for(const y of folds) ghost(p(0,y,top(y)),p(length,y,top(y)));
  } else if(layer==='steel') {
    // The load-bearing frame as Ferro builds it (js/sketch-steel.js): every member a line along its centre, as thick as the
    // profile is deep. Intermediate frames carry a truss or one beam, gables stand on columns. Painted back to front by frame.
    const steel='#2a4366', web='#3f5d86', s=Math.sin(angle), c=Math.cos(angle);
    const g=.4;
    face([p(-g,-g),p(length+g,-g),p(length+g,width+g),p(-g,width+g)],'#e3e8ee','#aab7c6',1);
    const plate=(x,y)=>{const [bx,by]=p(x,y);element('rect',{x:bx-5,y:by-2.2,width:10,height:4.4,fill:'#7f8fa3'});};
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    // Stroke by kind and depth: columns and rafters 2,4–3,2, chords 2,4, webs 1,3, eave beams 1,8.
    const stroke=m=>{
      switch(m.kind) {
        case 'column': return [steel,clamp(2.4+(m.depth-.1)*8,2.4,3.2)];
        case 'rafter': return [steel,clamp(2.4+(m.depth-.2)*2,2.4,3.2)];
        case 'chord': return [steel,clamp(2.2+(m.depth-.13)*3,2.2,2.6)];
        case 'web': return [web,1.3];
        case 'eaveBeam': return [steel,1.8];
        case 'gableColumn': return [steel,2.2];
        case 'deckColumn': return [steel,2];
        case 'deckBeam': return m.role==='secondary'?[web,1.4]:[steel,1.9];
        default: return [steel,clamp(1.6+m.depth*2,1.6,2.2)];
      }
    };
    const member=m=>{
      const [color,weight]=stroke(m);
      if(m.a[2]<=1e-6 && /column/i.test(m.kind)) plate(m.a[0],m.a[1]);
      line(p(...m.a),p(...m.b),color,weight).setAttribute('stroke-linecap','round');
    };
    const list=steelRules?steelRules.members(model):[];
    // Each member that stands in one frame line goes with that frame; the rest (eave beams, floor ties, deck beams) after.
    const lines=steelRules?.lines(model)?.frames || [];
    const groups=lines.map(()=>[]), loose=[];
    for(const m of list) {
      let k=-1;
      if(Math.abs(m.a[0]-m.b[0])<1e-3) {
        const d=lines.map(x=>Math.abs(x-m.a[0])), i=d.indexOf(Math.min(...d));
        if(i>=0 && d[i]<.5) k=i;
      }
      (k<0?loose:groups[k]).push(m);
    }
    const depth=m=>(m.a[1]+m.b[1])/2*c;
    lines.map((x,i)=>({x,i})).sort((u,w)=>u.x*s-w.x*s).forEach(({i})=>{
      const start=art.childNodes.length;
      groups[i].slice().sort((u,w)=>depth(u)-depth(w)).forEach(member);
      // On entering the layer the frames rise one after another, from the front gable backwards.
      if(model.assemble) {const nodes=[...art.childNodes].slice(start);element('g',{'data-frame':'',style:'--i:'+i}).append(...nodes);}
    });
    loose.sort((u,w)=>((u.a[0]+u.b[0])*s-(w.a[0]+w.b[0])*s)/2+depth(u)-depth(w)).forEach(member);
    const ghost={'stroke-dasharray':'3 5',opacity:.7};
    for(const x of [0,length]) for(let i=1;i<folds.length;i++) {
      const node=line(p(x,folds[i-1],top(folds[i-1])),p(x,folds[i],top(folds[i])),'#8fa2ba',1);
      for(const [k,v] of Object.entries(ghost)) node.setAttribute(k,v);
    }
  } else if(layer==='open' && bare) {
    // The open model on a sheet: the floor, the two far walls as light outlines (the near ones are cut away), every room
    // as a toned box from its floor to its ceiling and every mezzanine as a slab at its deck height, painted back to front.
    const ring=[[0,0],[length,0],[length,width],[0,width]];
    face(ring.map(([x,y])=>p(x,y)),'#eef1f4','#20395d',1.3);use('floor');
    const farX=length-nearX, wallLine=(a,b)=>{const n=line(a,b,'#9aa6b2',.9);n.setAttribute('stroke','#9aa6b2');n.setAttribute('stroke-width',.6);};
    for(const y of folds) wallLine(p(farX,y),p(farX,y,top(y)));
    for(let i=1;i<folds.length;i++) wallLine(p(farX,folds[i-1],top(folds[i-1])),p(farX,folds[i],top(folds[i])));
    wallLine(p(nearX,farY),p(nearX,farY,top(farY)));
    wallLine(p(0,farY,top(farY)),p(length,farY,top(farY)));
    if(roof==='gable') wallLine(p(nearX,width/2,top(width/2)),p(farX,width/2,top(width/2)));
    use('edge');
    const depth=r=>(r.x+r.w/2)*Math.sin(angle)+(r.y+r.d/2)*Math.cos(angle);
    const box=(r,z0,z1,tones,holes=[])=>{
      const xs=[r.x,r.x+r.w], ys=[r.y,r.y+r.d], X=nearX?xs[1]:xs[0], Y=nearY?ys[1]:ys[0];
      const edge='#20395d', w=.9;
      if(z1-z0>1e-6) {
        face([p(X,ys[0],z0),p(X,ys[1],z0),p(X,ys[1],z1),p(X,ys[0],z1)],tones[0],edge,w);
        face([p(xs[0],Y,z0),p(xs[1],Y,z0),p(xs[1],Y,z1),p(xs[0],Y,z1)],tones[1],edge,w);
      }
      // A stair through the deck: the deck round its opening, and the opening's edge.
      if(holes.length) {
        for(const q of cutOut(r,holes)) face([p(q.x,q.y,z1),p(q.x+q.w,q.y,z1),p(q.x+q.w,q.y+q.d,z1),p(q.x,q.y+q.d,z1)],tones[2],'none');
        face([p(xs[0],ys[0],z1),p(xs[1],ys[0],z1),p(xs[1],ys[1],z1),p(xs[0],ys[1],z1)],'none',edge,w);
        for(const h of holes) face([p(h.x,h.y,z1),p(h.x+h.w,h.y,z1),p(h.x+h.w,h.y+h.d,z1),p(h.x,h.y+h.d,z1)],'none',edge,w);
      } else face([p(xs[0],ys[0],z1),p(xs[1],ys[0],z1),p(xs[1],ys[1],z1),p(xs[0],ys[1],z1)],tones[2],edge,w);
    };
    for(const lv of ferroRooms.order) {
      // A stair through a platform's floor goes under the platform, and shows through its opening.
      const through=stairs.filter(q=>q.level===lv && q.inside);
      for(const s of through) drawStair(s);
      for(const r of levelRooms(lv).sort((a,b)=>depth(a)-depth(b))) {
        const z=zOf(lv,r);
        if(lv==='deck') {
          box(r,z-.25,z,['#c3ccd5','#ced6de','#dde3e9'],through.filter(q=>ferroRooms.overlaps(q,r)));use('deck');
          const ring=[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.d],[r.x,r.y+r.d]];
          for(let k=0;k<4;k++) {const a=ring[k],b=ring[(k+1)%4];line(p(...a,z+1),p(...b,z+1),'#5f7a8e',1.1);line(p(...a,z),p(...a,z+1),'#7b93a5',.9);}
        } else if(lv==='loft') box(r,z,z,['','','#dde3e9']);
        else {box(r,z,z+ferroRooms.roomHeight(levelModel,r),['#cfd8e0','#dbe2e8','#e9edf1']);use('room');}
      }
      for(const s of stairs.filter(q=>q.level===lv && !q.inside)) drawStair(s);
      for(const s of through) liftTop(s);
    }
  } else if(layer==='open' && !existing) {
    const openStart=art.childNodes.length;
    // The two walls away from the camera stand as light walls with their base wall and openings; the two near walls are
    // cut away to their outline, so the rooms read clearly. Openings here are pictures only, not things to pick.
    const farX=length-nearX, farY=width-nearY, farWalls=[farX===0?'front':'back',farY===0?'sideB':'sideA'], nearWalls=[nearX===0?'front':'back',nearY===0?'sideB':'sideA'];
    pictureOnly=true;
    for(const w of farWalls) {
      const span=w.startsWith('side')?length:width, q=(t,z)=>wallPoint(w,t,z);
      const profile=w.startsWith('side')?[0,span]:folds, head=t=>ferroOpenings.wallTop(model,w,t);
      face([q(0,0),q(span,0),...profile.slice().reverse().map(t=>q(t,head(t)))],ink?'#f4f6f8':'#eef2f6','#a3b4c3',.9).setAttribute('fill-opacity',ink?1:.92);
      if(baseWall) baseBand(w);
      openings(w);
    }
    pictureOnly=false;
    face([p(0,0),p(length,0),p(length,width),p(0,width)],ink?'#f7f8f9':hallFill);
    const depth=r=>(r.x+r.w/2)*Math.sin(angle)+(r.y+r.d/2)*Math.cos(angle);
    const onOuterEdge=(a,b)=>(Math.abs(a[0]-b[0])<1e-6 && (Math.abs(a[0])<1e-6 || Math.abs(a[0]-length)<1e-6)) || (Math.abs(a[1]-b[1])<1e-6 && (Math.abs(a[1])<1e-6 || Math.abs(a[1]-width)<1e-6));
    const shownNames=[];
    for(const lv of ferroRooms.order) {
      const items=levelRooms(lv).sort((a,b)=>depth(a)-depth(b));
      if(lv==='ground' || items.length) {
        // Columns under a mezzanine, at its free corners and at most 6 m apart along its free edges.
        if(lv==='deck') for(const r of items) {
          const z=zOf(lv,r)-ferroRooms.BUILDUP, ring=[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.d],[r.x,r.y+r.d]], posts=new Map();
          for(let k=0;k<4;k++) {
            const a=ring[k], b=ring[(k+1)%4];
            if(onOuterEdge(a,b)) continue;
            const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/6-1e-9));
            for(let i=0;i<=n;i++) {const q=[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n];posts.set(q.map(v=>v.toFixed(2)).join(),q);}
          }
          for(const q of [...posts.values()].sort((u,v)=>(u[0]*Math.sin(angle)+u[1]*Math.cos(angle))-(v[0]*Math.sin(angle)+v[1]*Math.cos(angle)))) {
            const n=line(p(...q,0),p(...q,z),'#4f6a80',2.4);n.setAttribute('stroke-linecap','round');n.dataset.column='';
          }
        }
        // A stair further from the camera than the platform it climbs to is painted before the platform, so it goes behind it.
        // A stair further from the camera than the platform it climbs to is painted before the platform, so it goes behind
        // it; one that comes up through the platform's floor always is, and shows through the opening cut in the floor.
        const own=stairs.filter(q=>q.level===lv), target=q=>items.find(r=>r.id===q.to) || items[0], behind=q=>q.inside || depth(q)<depth(target(q));
        for(const q of own.filter(behind)) drawStair(q,false,!q.inside);
        for(const r of items) {roomSlab(r,{interior:true,holes:own.filter(q=>q.inside && ferroRooms.overlaps(q,r))});shownNames.push(r);}
        // Seen through the opening, a stair in the floor is picked over the floor round it.
        for(const q of own.filter(q=>q.inside)) {liftTop(q);stairMarks(q,stairBase(q));}
        if(lv==='deck') for(const r of items) {
          // A railing 1 m above the deck along its free edges, open where a stair arrives.
          const z=zOf(lv,r)+1, ring=[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.d],[r.x,r.y+r.d]];
          const arrive=stairs.filter(q=>q.to===r.id && q.arrival);
          for(let k=0;k<4;k++) {
            const a=ring[k], b=ring[(k+1)%4];
            if(onOuterEdge(a,b)) continue;
            const alongX=Math.abs(a[1]-b[1])<1e-6, lo=alongX?Math.min(a[0],b[0]):Math.min(a[1],b[1]), hi=alongX?Math.max(a[0],b[0]):Math.max(a[1],b[1]), at=alongX?a[1]:a[0];
            let parts=[[lo,hi]];
            for(const q of arrive) {
              const g=q.arrival;
              if(g.axis!==(alongX?'x':'y') || Math.abs(g.at-at)>1e-6) continue;
              const [u,v]=[g.lo,g.hi];
              parts=parts.flatMap(([m,n])=>[[m,Math.min(n,u)],[Math.max(m,v),n]]).filter(([m,n])=>n-m>1e-6);
            }
            for(const [m,n] of parts) {
              const A=alongX?[m,at]:[at,m], B=alongX?[n,at]:[at,n];
              line(p(...A,z),p(...B,z),'#5f7a8e',1.3).dataset.railing='';
              for(const P of [A,B]) line(p(...P,z-1),p(...P,z),'#7b93a5',.9);
            }
          }
        }
        const edges=lv==='deck'?[]:items.flatMap(roomEdges).filter(e=>!(Math.abs(e.at)<1e-6 || Math.abs(e.at-(e.axis==='x'?width:length))<1e-6));
        if(edges.length) transparentWalls(edges,0,height);
        for(const q of own.filter(q=>!behind(q))) drawStair(q);
      }
      if(lv===model.section) break;
    }
    if(model.stairGhost) stairGhost(zOf(model.stairGhost.from || 'ground'));
    // The near walls, cut away: their outline, the top of the base wall and the openings in them, as thin lines.
    for(const w of nearWalls) {
      const span=w.startsWith('side')?length:width, q=(t,z)=>wallPoint(w,t,z), head=t=>ferroOpenings.wallTop(model,w,t);
      const profile=w.startsWith('side')?[0,span]:folds;
      const ring=face([q(0,0),q(span,0),...profile.slice().reverse().map(t=>q(t,head(t)))],'none','#8ea3b4',.9);ring.setAttribute('stroke-dasharray','6 4');
      if(baseWall) line(q(0,baseTop),q(span,baseTop),'#8a9097',.9,'3 3');
      for(const op of placed.filter(o=>o.wall===w)) {
        const n=face([q(op.start,op.bottom),q(op.end,op.bottom),q(op.end,op.top),q(op.start,op.top)],'none',op.type==='window'?'#477799':op.type==='door'?'#516e56':'#94662c',1.1);
        n.setAttribute('stroke-dasharray','4 2');
      }
    }
    // Each room's name on its floor.
    for(const r of shownNames) {
      const z=zOf(r.level,r)+.02, c=p(r.x+r.w/2,r.y+r.d/2,z), a=p(r.x,r.y,z), b=p(r.x+r.w,r.y+r.d,z), size=11*textScale, text=roomName(r);
      if(Math.abs(b[0]-a[0])+Math.abs(b[1]-a[1])>text.length*size*.6) halo(label(c[0],c[1]+size*.35,text,size,'middle','#17303e')).setAttribute('pointer-events','none');
    }
    // Only rooms and their grips take clicks: walls and stairs let them through, the rest of the picture rotates the model.
    if(roomOutline) {
      const tint=face(roomOutline.corners,navy,'none');
      tint.setAttribute('fill-opacity',.16);tint.dataset.selection='';
      outline(roomOutline.corners);
      if(model.blocked===chosenRoom.id) blockedOutline(roomOutline.corners);
      guideLines(roomOutline.z);roomHandles(chosenRoom,roomOutline.z);
    }
    // The roof as a faint outline: the eaves, the gable profiles and the ridge, or the high side of a pulttak.
    if(model.section==='all' || model.section==='loft' || model.section===[...ferroRooms.order].reverse().find(l=>levelRooms(l).length)) {
      for(const x of [0,length]) for(let i=1;i<folds.length;i++) line(p(x,folds[i-1],top(folds[i-1])),p(x,folds[i],top(folds[i])),'#849bad',1.2);
      for(const y of folds) {
        const n=line(p(0,y,top(y)),p(length,y,top(y)),'#849bad',y===width/2 && roof==='gable'?1.35:1.1,y===width/2 && roof==='gable'?'7 3':'');
        n.dataset.roofLine='';
      }
      if(!ink && roof!=='flat') face([p(farX,0,height),...folds.map(y=>p(farX,y,top(y))),p(farX,width,height)],'#b4d9ed','none').setAttribute('fill-opacity',.13);
    }
    // Only rooms and their grips take clicks: walls, roof lines and stairs let them through, the rest rotates the model.
    if(roomPick) for(const node of [...art.childNodes].slice(openStart)) if(!node.dataset?.key && !node.dataset?.roomHandle) node.setAttribute('pointer-events','none');
  } else {
    gable(nearX);
    longWall(nearY);
    // The folded verge sits just outside the gable, casting a thin shadow over the cladding.
    const trim=Math.min(height*.045,width*.018,length*.012);
    const outerX=nearX===0?-trim:length+trim;
    for(let i=1;i<folds.length;i++) {
      const a=folds[i-1], b=folds[i];
      face([p(outerX,a,top(a)),p(outerX,b,top(b)),p(outerX,b,top(b)-trim),p(outerX,a,top(a)-trim)],rendered?tone(roofHex,.6):ink?'#cfd8e1':'#5a7591','#8fa7bb',.65);
      face([p(nearX,a,top(a)),p(nearX,b,top(b)),p(outerX,b,top(b)),p(outerX,a,top(a))],rendered?tone(roofHex,.8):'#d5e0e9','none');
    }
    // Folded corner flashing and the plinth follow the visible wall edges.
    for(const x of [0,length]) line(p(x,nearY),p(x,nearY,top(nearY)),rendered?tone(wallHex,.62):'#9bb1c6',rendered?1.4:2);
    if(!rendered) {
      line(p(nearX,0),p(nearX,width),'#687f93',2.4);
      line(p(0,nearY),p(length,nearY),'#879bab',2.4);
    }
    // The far roof plane is painted first, so rotating across the ridge preserves occlusion.
    const roofPlanes=folds.slice(1).map((y,i)=>[folds[i],y]);
    if (nearY===0) roofPlanes.reverse();
    roofShapes=roofPlanes.map(([a,b])=>[p(0,a,top(a)),p(length,a,top(a)),p(length,b,top(b)),p(0,b,top(b))]);
    const pitch=Math.atan2(rise,roof==='gable'?width/2:width);
    roofPlanes.forEach(([a,b])=>{
      const plane=[p(0,a,top(a)),p(length,a,top(a)),p(length,b,top(b)),p(0,b,top(b))];
      const seams={membrane:5,trp:38,sandwich:14,other:1}[cover];
      if(rendered) {
        // The plane faces away from its high edge: the sideB half of a gable roof and a mono roof lean towards sideB.
        const k=roof==='flat'?lit(0,0,1):lit(0,(roof==='gable' && a>0?1:-1)*Math.sin(pitch),Math.cos(pitch));
        face(plane,tone(roofHex,k),tone(roofHex,k*.7),1.1);
        for(let i=1;i<seams;i++) {
          const x=length*i/seams;
          line(p(x,a,top(a)),p(x,b,top(b)),'#fff',.7).setAttribute('opacity',cover==='membrane'?.08:.12);
        }
        return;
      }
      face(plane,a===0?finish['roof-shade']:finish['roof-lit'],'#acc0d1',1.1);
      for(let i=1;i<seams;i++) {
        const x=length*i/seams;
        line(p(x,a,top(a)),p(x,b,top(b)),cover==='membrane'?'#91a5b6':'#7e94a7',.9);
        const dx=Math.min(length/seams*.08,.85/scale);
        line(p(x+dx,a,top(a)),p(x+dx,b,top(b)),'#e2e9ee',.85);
      }
      for(const x of [0,length]) line(p(x,a,top(a)),p(x,b,top(b)),'#d6e0e9',1.6);
    });
    const eave=top(nearY);
    if(rendered) {
      line(p(0,nearY,eave),p(length,nearY,eave),tone(roofHex,.55),2.4);
      if(roof==='gable') line(p(0,width/2,top(width/2)),p(length,width/2,top(width/2)),tone(roofHex,.5),2.4);
    } else {
      line(p(0,nearY,eave),p(length,nearY,eave),'#354e67',3.6);
      line(p(0,nearY,eave),p(length,nearY,eave),'#b7c9d7',1.2);
      if(roof==='gable') line(p(0,width/2,top(width/2)),p(length,width/2,top(width/2)),'#dce6ef',2);
    }

  }
  let away;
  if(groundDims && rendered) handlesRoof=p(length/2,width/2,top(width/2));
  if(groundDims) {
    // Drawn before the near parts, so a wing in front still hides the witness lines behind it.
    const ink='#21395d',faint='#8fa2ba';
    const mark=(a,b,color,weight)=>line(a,b,color,weight).setAttribute('pointer-events','none');
    const measure=(a,b)=>{
      mark(a,b,ink,1.1);
      for(const q of [a,b]) element('circle',{cx:q[0],cy:q[1],r:2.4,fill:ink,'pointer-events':'none'});
    };
    for(const x of [0,length]) mark(p(x,nearY+sy*.4),p(x,dimY+sy*.5),faint,.8);
    for(const y of [0,width]) mark(p(nearX+sx*.4,y),p(dimX+sx*.5,y),faint,.8);
    for(const z of [0,height]) mark(p(nearX,farY,z),p(nearX,heightY-sy*.5,z),faint,.8);
    measure(p(0,dimY),p(length,dimY));measure(p(dimX,0),p(dimX,width));measure(p(nearX,heightY),p(nearX,heightY,height));
    const unit=(a,b)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]) || 1;return [(b[0]-a[0])/d,(b[1]-a[1])/d];};
    const side=Math.sign(p(nearX,heightY)[0]-p(nearX,width/2)[0]) || 1;
    away={length:unit(p(0,nearY),p(0,dimY)),width:unit(p(nearX,0),p(dimX,0)),height:[side,0]};
  }
  if(!plan) parts.filter(inFront).forEach(drawPart);
  if(person || vehicle) {
    const first=art.childNodes.length, kz=Math.sqrt(1-tilt*tilt), s=Math.sin(angle), c=Math.cos(angle);
    const depth=([x,y])=>x*s+y*c;
    const box=(x0,y0,z0,x1,y1,z1,color)=>{
      const X=s>=0?x1:x0,Y=c>=0?y1:y0,edge=tone(color,.55);
      face([p(x0,y0,z1),p(x1,y0,z1),p(x1,y1,z1),p(x0,y1,z1)],tone(color,lit(0,0,1)),edge,.6);
      face([p(X,y0,z0),p(X,y1,z0),p(X,y1,z1),p(X,y0,z1)],tone(color,lit(s>=0?1:-1,0,0)),edge,.6);
      face([p(x0,Y,z0),p(x1,Y,z0),p(x1,Y,z1),p(x0,Y,z1)],tone(color,lit(0,c>=0?1:-1,0)),edge,.6);
    };
    const drawVehicle=()=>{
      const prints=vehicle.boxes.flatMap(([x0,y0,,x1,y1])=>[[x0,y0,1],[x1,y0,1],[x1,y1,1],[x0,y1,1]]);
      groundShadow(prints,.16);
      vehicle.boxes.slice().sort((a,b)=>depth([(a[0]+a[3])/2,(a[1]+a[4])/2])-depth([(b[0]+b[3])/2,(b[1]+b[4])/2])).forEach(b=>box(...b));
      // Wheels show on the long side that faces the camera.
      const alongX=!vehicle.wall.startsWith('side');
      for(const [x,y] of vehicle.wheels) {
        const [cx,cy]=alongX?p(x,y+(c>=0?1:-1)*vehicle.half,.5):p(x+(s>=0?1:-1)*vehicle.half,y,.5);
        element('ellipse',{cx,cy,rx:.44*scale*Math.abs(alongX?c:s)+1.5,ry:.46*scale*kz,fill:'#1b2533'});
      }
    };
    const drawPerson=()=>{
      const [bx,by]=p(...person),h=1.8*scale*kz,w=h*.3,fill='#1f3354';
      element('ellipse',{cx:bx,cy:by,rx:w*.7,ry:w*.22,fill:'#1d3250',opacity:.25});
      element('circle',{cx:bx,cy:by-h*.9,r:h*.1,fill});
      element('rect',{x:bx-w/2,y:by-h*.78,width:w,height:h*.42,rx:w*.3,fill});
      element('rect',{x:bx-w*.32,y:by-h*.4,width:w*.64,height:h*.4,rx:1,fill});
    };
    const order=[...(vehicle?[[depth(vehicle.centre),drawVehicle]]:[]),...(person?[[depth(person),drawPerson]]:[])].sort((a,b)=>a[0]-b[0]);
    for(const [,draw] of order) draw();
    for(const node of [...art.childNodes].slice(first)) node.setAttribute('pointer-events','none');
  }
  if(dimensioned) drawingAnnotations();
  // In a sheet of several parts the caller draws one axis grid for all of them.
  if(steelView && model.axes!==false) axes(false);
  if(plan && model.showAxes) axes(true);
  let handles;
  if(interactive && studio) {
    const anchor=(a,b,dx,dy)=>{
      const mid=a.map((v,i)=>(v+b[i])/2);
      const at=[mid[0]+dx,mid[1]+dy];
      if(!dimensioned) {
        line([a[0]+dx,a[1]+dy],[b[0]+dx,b[1]+dy],'#8aa4b9',1);
        for(const end of [a,b]) line(end,[end[0]+dx,end[1]+dy],'#8aa4b9',.8);
      }
      return at;
    };
    const base=p(nearX,nearY), oppositeX=p(length-nearX,nearY),oppositeY=p(nearX,width-nearY);
    const end=oppositeX[0]>oppositeY[0]?[length-nearX,nearY]:[nearX,width-nearY];
    const middle=(a,b)=>a.map((v,i)=>(v+b[i])/2);
    // ends: each measurement line on the sheet, from its 0 end to its full length, so a pull can be read in metres.
    const shifted=(q,dx,dy)=>[q[0]+dx,q[1]+dy];
    const ends=groundDims?{length:[p(0,dimY),p(length,dimY)],width:[p(dimX,0),p(dimX,width)],height:[p(nearX,heightY),p(nearX,heightY,height)]}:
      {length:[shifted(p(0,nearY),0,24),shifted(p(length,nearY),0,24)],width:[shifted(p(nearX,0),0,24),shifted(p(nearX,width),0,24)],
        height:[shifted(p(...end),16,0),shifted(p(...end,height),16,0)]};
    handles=groundDims?{length:middle(...ends.length),width:middle(...ends.width),height:middle(...ends.height),...(handlesRoof?{roof:handlesRoof}:{}),ends}:
      {length:anchor(base,oppositeX,0,24),width:anchor(base,oppositeY,0,24),height:anchor(p(...end),p(...end,height),16,0),ends};
  }
  // The building's silhouette on the sheet, so overlaid chips can keep clear of it.
  const body=away?hull([...bodyCorners.map(([u,v])=>[ox+u*scale,oy+v*scale]),...tagCorners]):undefined;
  // Centre of each visible wall, for anchoring a popover to it.
  const wallCentre=w=>{const span=w.startsWith('side')?length:width;return wallPoint(w,span/2,ferroOpenings.wallTop(model,w,span/2)/2);};
  // Screen point (drawing units) to a position on a wall: {wall,t,z}. With a wall given, the point is projected
  // onto that wall without bounds (for dragging); otherwise only walls visible in this view are hit.
  const spanOf=w=>w.startsWith('side')?length:width;
  function onWall(w,sx,sy) {
    if(plan) {
      const x=(sx-ox)/scale,y=(sy-oy)/scale,side=w.startsWith('side');
      return {wall:w,t:side?x:y,z:0,d:Math.abs(side?y-(w==='sideA'?width:0):x-(w==='front'?0:length))*scale};
    }
    const o=wallPoint(w,0,0),a=wallPoint(w,1,0),b=wallPoint(w,0,1);
    const et=[a[0]-o[0],a[1]-o[1]],ez=[b[0]-o[0],b[1]-o[1]],det=et[0]*ez[1]-et[1]*ez[0];
    if(Math.abs(det)<1e-9) return null;
    const dx=sx-o[0],dy=sy-o[1];
    return {wall:w,t:(dx*ez[1]-dy*ez[0])/det,z:(et[0]*dy-et[1]*dx)/det};
  }
  const visibleWalls=plan?Object.keys(ferroOpenings.walls):elevation?[elevationWall]:
    studio && ['shell','drawing'].includes(layer)?[nearX===0?'front':'back',nearY===width?'sideA':'sideB']:[];
  function toWall(sx,sy,w) {
    if(w) return onWall(w,sx,sy);
    let best=null;
    for(const v of visibleWalls) {
      const r=onWall(v,sx,sy);
      if(!r || r.t<0 || r.t>spanOf(v)) continue;
      if(plan) {if(r.d<=Math.max(12,(model.hit || 0)/2) && (!best || r.d<best.d)) best=r;}
      else if(r.z>=0 && r.z<=ferroOpenings.wallTop(model,v,r.t)) return r;
    }
    return best;
  }
  if(!compose) drawing.replaceChildren(art);
  // Outline of a wall on the sheet: the wall face in 3D and the facade, the wall line in the plan.
  function wallShape(w) {
    const span=spanOf(w);
    if(plan) return [wallPoint(w,0),wallPoint(w,span)];
    return [wallPoint(w,0,0),wallPoint(w,span,0),...[span,span/2,0].map(t=>wallPoint(w,t,ferroOpenings.wallTop(model,w,t)))];
  }
  const centre=plan?p(length/2,width/2):p(length/2,width/2,top(width/2));
  const onRoof=(sx,sy)=>roofShapes.some(poly=>{
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>sy)!==(yj>sy) && sx<(xj-xi)*(sy-yi)/(yj-yi)+xi) hit=!hit;}
    return hit;
  });
  return {scale,left:ox,top:oy,handles,away,body,toWall,onRoof,wallCentre,walls:visibleWalls,art,wallShape,centre};
}
// The whole building on one sheet. model.bodies lists every part ({...its fields, rect, turn, existing, label}) and
// model.active is the part whose fields model carries: it alone takes clicks and shows its measurements.
// Each part is drawn by drawFerroBody in its own frame; the parts are fitted together and painted back to front.
// Without model.bodies this is drawFerroBody itself.
function drawFerroSketch(drawing, model, view, angle, interactive=false) {
  const list=model.bodies;
  if(!list) return drawFerroBody(drawing,model,view,angle,interactive);
  const plan=view==='plan', elevation=view==='facade', studio=view==='volume';
  const ink=model.ink===true, use=key=>{if(ink && model.legend) model.legend.add(key);};
  // bare: a printed sheet that sets its own dimensions, levels and names (js/sketch-pdf.js); only the parts are drawn here.
  const bare=ink && model.bare===true;
  // Printed sheets in dark ink; the level marks of all parts are collected and set out together further down.
  const marks=ink && studio && !bare?[]:null;
  const active=Math.min(model.active || 0,list.length-1), tilt=model.tilt, kz=Math.sqrt(1-tilt*tilt);
  const c=Math.cos(angle), s=Math.sin(angle);
  const rects=list.map(b=>b.rect), box=ferroBodies.bounds(rects), side=model.elevationWall;
  // In a facade: the distance from the left as the side is seen from outside.
  const along=(x,y)=>side==='sideA'?x:side==='sideB'?box.x1-x:side==='front'?y:box.y1-y;
  const NS='http://www.w3.org/2000/svg';
  const make=(tag,attrs,text)=>{
    const node=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if(text!==undefined) node.textContent=text;
    return node;
  };
  function shiftOf(b) {
    const [ox,oy]=ferroBodies.origin(b.rect,b.turn);
    if(plan) return [ox,oy];
    if(elevation) {
      const wall=ferroBodies.localWall(b.turn,side);
      const left={sideA:[0,b.width],sideB:[b.length,0],front:[0,0],back:[b.length,b.width]}[wall];
      return [along(...ferroBodies.toGlobal(b.rect,b.turn,left)),0];
    }
    return [ox*c-oy*s,(ox*s+oy*c)*tilt];
  }
  const single=list.length===1;
  // A facade of several parts with a base wall on any new part: its level marks go once, at the far left.
  const baseLevels=elevation && !single && list.some((b,i)=>ferroOpenings.hasBase(i===active?{...b,base:model.base}:b));
  // In a facade: how far each part stands back from the viewer, and its rank (0: nearest) for the line weight on a sheet.
  const depthOf=r=>side==='sideA'?r.y1:side==='sideB'?-r.y0:side==='front'?-r.x0:r.x1;
  const depths=elevation?[...new Set(rects.map(r=>r && Math.round(depthOf(r)*1000)))].sort((a,b)=>b-a):[];
  const parts=list.map((b,i)=>{
    const own=i===active;
    // How far the other parts reach past each of this part's walls, so its measurements go round them.
    const reach={};
    for(const sd of ferroBodies.sides) {
      const R=b.rect, beyond=rects.filter((q,k)=>k!==i && q).map(q=>sd==='sideA'?q.y1-R.y1:sd==='sideB'?R.y0-q.y0:sd==='front'?R.x0-q.x0:q.x1-R.x1);
      reach[ferroBodies.localWall(b.turn,sd)]=Math.max(0,...beyond);
    }
    const m=single?model:{...model,...b,...(own?{}:{selection:null,measurements:false,dragging:''}),marks,
      compose:true,reach,dims:own && !elevation,axes:false,depthRank:elevation?depths.indexOf(Math.round(depthOf(rects[i])*1000)):0,turn:b.turn,shift:shiftOf(b),idSuffix:'-b'+i,scaleFigures:model.scaleFigures && i===0,
      elevationWall:elevation?ferroBodies.localWall(b.turn,side):model.elevationWall};
    return {i,b,m,own,angle:studio?angle+b.turn*Math.PI/2:angle};
  });
  let frame, projections=[], order=parts.map(q=>q.i);
  if(single) {
    projections[0]=drawFerroBody(drawing,model.frameLock?{...model,frame:model.frameLock}:model,view,angle,interactive);
    frame={scale:projections[0].scale,ox:projections[0].left,oy:projections[0].top};
  } else {
    const points=parts.flatMap(q=>drawFerroBody(drawing,{...q.m,measure:true},view,q.angle,q.own && interactive));
    const dimensioned=studio && (model.layer==='drawing' || (model.layer==='shell' && model.measurements)) && model.annotate!==false;
    const inset=plan || elevation?0:Math.max(0,Math.min(240,model.rightInset || 0));
    // focus: the live editor frames the part being worked on; the other parts are drawn faded around it.
    const focused=Number.isInteger(model.focus) && parts[model.focus]?parts.filter(q=>q.i===model.focus).flatMap(q=>drawFerroBody(drawing,{...q.m,measure:true},view,q.angle,false)):points;
    const xs=focused.map(q=>q[0]), ys=focused.map(q=>q[1]);
    const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
    const scale=Math.min(((dimensioned?470:baseLevels?430:550)-inset*.6)/(right-left),(dimensioned?225:265)/(low-high));
    // frameLock: while a part is dragged the sheet keeps its scale, so the picture does not swim under the pointer.
    frame=model.frameLock || (model.area?ferroResize.frameIn({left,right,high,low},model.area,frameMargins(dimensioned,baseLevels)):
      {scale,ox:360-inset/2+(baseLevels?40:0)-(left+right)*scale/2,oy:215-(high+low)*scale/2});
    if(elevation) {
      const depth=r=>side==='sideA'?r.y1:side==='sideB'?-r.y0:side==='front'?-r.x0:r.x1;
      order.sort((a,b)=>depth(rects[a])-depth(rects[b]));
    } else if(plan) order=[...order.filter(i=>i!==active),active];
    else {
      // Square parts that touch: the one further from the camera along the axis that separates them is painted first.
      const before=(a,b)=>{
        const A=rects[a],B=rects[b];
        if(A.x1<=B.x0+1e-6) return s>=0;
        if(B.x1<=A.x0+1e-6) return s<0;
        if(A.y1<=B.y0+1e-6) return c>=0;
        if(B.y1<=A.y0+1e-6) return c<0;
        return false;
      };
      const rest=order.slice();order=[];
      while(rest.length) {const k=rest.findIndex(a=>!rest.some(b=>b!==a && before(b,a)));order.push(...rest.splice(Math.max(0,k),1));}
    }
    const defs=[], shadows=[], bodies=[];
    for(const i of order) {
      const q=parts[i], pr=drawFerroBody(drawing,{...q.m,frame},view,q.angle,q.own && interactive);
      projections[i]=pr;
      const faded=Number.isInteger(model.focus) && i!==model.focus;
      for(const node of [...(pr.art.childNodes || pr.art.children)]) {
        if(faded && node.setAttribute) node.setAttribute('opacity',.35);
        if(node.tagName?.toLowerCase?.()==='defs' || node.tag==='defs') defs.push(node);
        else if(node.dataset && 'shadow' in node.dataset) shadows.push(node);
        else bodies.push(node);
      }
    }
    const back=[];
    const scene=studio && ['shell','steel'].includes(model.layer) && model.scene===true;
    const id='ferro-all-'+(interactive?'live':'sheet');
    if(scene) {
      const d=make('defs',{});
      const sky=make('linearGradient',{id:id+'-sky',x1:0,y1:0,x2:0,y2:1});
      for(const [offset,color] of [[0,'#dfecf9'],[.6,'#f6f9fd'],[1,'#fff']]) sky.append(make('stop',{offset,'stop-color':color}));
      const ground=make('radialGradient',{id:id+'-ground'});
      for(const [offset,color,o] of [[0,'#d5dde6',1],[.72,'#e4e9ef',1],[1,'#e4e9ef',0]]) ground.append(make('stop',{offset,'stop-color':color,'stop-opacity':o}));
      d.append(sky,ground);back.push(d);
    }
    back.push(make('rect',{width:720,height:440,fill:scene?'url(#'+id+'-sky)':'#fff'}));
    if(scene) {
      const [cx,cy]=g((box.x0+box.x1)/2,(box.y0+box.y1)/2,0);
      back.push(make('ellipse',{cx,cy:cy+18,rx:352,ry:298*tilt,fill:'url(#'+id+'-ground)','pointer-events':'none'}));
    }
    drawing.replaceChildren(...back,...defs,...shadows,...bodies);
  }
  // Global ground coordinates (metres) to the sheet.
  function g(x,y,z=0) {
    if(plan) return [frame.ox+x*frame.scale,frame.oy+y*frame.scale];
    if(elevation) return [frame.ox+along(x,y)*frame.scale,frame.oy-z*frame.scale];
    return [frame.ox+(x*c-y*s)*frame.scale,frame.oy+((x*s+y*c)*tilt-z*kz)*frame.scale];
  }
  // The sheet to global coordinates on the level plane z metres up (the ground by default); null in a facade.
  function ground(sx,sy,z=0) {
    if(elevation) return null;
    const u=(sx-frame.ox)/frame.scale, v=(sy-frame.oy)/frame.scale;
    if(plan) return [u,v];
    const w=(v+z*kz)/tilt;
    return [u*c+w*s,-u*s+w*c];
  }
  const overlay=[];
  const label=(x,y,text,size=12,anchor='middle',fill='#20395d')=>{
    if(ink) fill=fill==='#3e4954' || fill==='#5b6571'?'#5b6571':'#20395d';
    const t=make('text',{x,y,fill,'font-family':'Helvetica Neue,Arial,sans-serif','font-size':size,'font-weight':700,'text-anchor':anchor,
      'paint-order':'stroke',stroke:'#fff','stroke-width':4,'stroke-linejoin':'round','pointer-events':'none'},text);
    overlay.push(t);return t;
  };
  const line=(a,b,stroke,width,dash)=>{
    const l=make('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke,'stroke-width':width,'pointer-events':'none'});
    if(dash) l.setAttribute('stroke-dasharray',dash);
    overlay.push(l);return l;
  };
  const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
  // A dimension line; its figure sits on the outer side (flip: left of a vertical line, under a horizontal one).
  const dimension=(a,b,value,vertical=false,flip=false)=>{
    use('dim');
    line(a,b,ink?'#20395d':'#93b2c1',ink?.85:1);
    for(const q of [a,b]) line([q[0]-4,q[1]+4],[q[0]+4,q[1]-4],ink?'#20395d':'#678097',ink?1.15:1);
    const x=(a[0]+b[0])/2, y=(a[1]+b[1])/2;
    if(vertical) label(x+(flip?-9:9),y+4,value,13,flip?'end':'start');
    else label(x,y+(flip?17:-8),value,13);
  };
  if(!single && plan && bare) {
    // New parts draw their own outer walls (sheet walls); only a building that stands there already gets the thin grey line.
    for(const e of ferroBodies.outline(rects)) if(list[e.body].existing) line(g(...e.from),g(...e.to),'#8d98a3',.9).setAttribute('stroke-linecap','square');
    for(const j of ferroBodies.junctions(rects)) {
      const a=ferroBodies.onSide(rects[j.a],j.side,j.lo), b=ferroBodies.onSide(rects[j.a],j.side,j.hi);
      line(g(...a),g(...b),'#20395d',.9,'8 3 2 3');use('junction');
    }
  } else if(!single && plan) {
    // The building's outer line drawn strong; where two parts meet, a thin dashed junction line.
    // Printed, the walls of a building that stands there already stay thin and grey.
    const onExisting=e=>{
      const m=[(e.from[0]+e.to[0])/2,(e.from[1]+e.to[1])/2], on=r=>m[0]>=r.x0-1e-6 && m[0]<=r.x1+1e-6 && m[1]>=r.y0-1e-6 && m[1]<=r.y1+1e-6;
      return list.some((b,i)=>b.existing && on(rects[i])) && !list.some((b,i)=>!b.existing && on(rects[i]));
    };
    for(const e of ferroBodies.outline(rects)) {
      const grey=ink && onExisting(e);
      line(g(...e.from),g(...e.to),grey?'#8d98a3':'#20395d',grey?.9:ink?1.6:2.4).setAttribute('stroke-linecap','square');
    }
    for(const j of ferroBodies.junctions(rects)) {
      const a=ferroBodies.onSide(rects[j.a],j.side,j.lo), b=ferroBodies.onSide(rects[j.a],j.side,j.hi);
      line(g(...a),g(...b),ink?'#20395d':'#b4472f',ink?.9:2,ink?'8 3 2 3':'6 4');use('junction');
    }
    // Each part's name in the top corner of its biggest free stretch of floor on this level, so it never covers a room.
    list.forEach((b,i)=>{
      const own=(i===active?model.rooms:b.rooms) || [], level=model.level || 'ground';
      const part={length:b.length,width:b.width,height:b.height,roof:b.roof,rooms:own};
      const steps=b.existing?[]:ferroStairs.place(part).filter(q=>!q.missing && q.from===level).map(q=>({...q,level}));
      const free=ferroRooms.largestFree(part,b.existing?[]:[...own,...steps],level) || {x:0,y:0,w:b.length,d:b.width};
      const corners=[[free.x,free.y],[free.x+free.w,free.y+free.d]].map(q=>ferroBodies.toGlobal(b.rect,b.turn,q));
      const [x,y]=g(Math.min(corners[0][0],corners[1][0]),Math.min(corners[0][1],corners[1][1]));
      const w=Math.abs(corners[1][0]-corners[0][0])*frame.scale, h=Math.abs(corners[1][1]-corners[0][1])*frame.scale;
      if(w>46 && h>20) label(x+6,y+15,b.label,12,'start',b.existing?'#5b6571':'#20395d');
    });
    const [x0,y0]=g(box.x0,box.y0),[x1,y1]=g(box.x1,box.y1);
    label((x0+x1)/2,y1+62,'Langside A',12,'middle','#445e75');
    label((x0+x1)/2,y0-5,'Langside B',12,'middle','#445e75');
    // The gables of the whole building by name, along them, and the level the plan shows.
    for(const [x,text,deg] of [[x0-8,ferroOpenings.walls.front,-90],[x1+8,ferroOpenings.walls.back,90]]) label(x,(y0+y1)/2,text,12,'middle','#445e75').setAttribute('transform','rotate('+deg+' '+x+' '+(y0+y1)/2+')');
    if(!ink) {
      const lv=model.level || 'ground', own=list.flatMap((b,i)=>b.existing?[]:((i===active?model.rooms:b.rooms) || []).filter(r=>r.level===lv).map(r=>ferroRooms.floorHeight({...b,rooms:i===active?model.rooms:b.rooms},lv,r)));
      const z=lv==='ground'?0:own.length?Math.min(...own):0;
      label(x0,y1+82,ferroRooms.titles[lv]+' '+(Math.abs(z)<5e-4?'±0,000':'+'+z.toFixed(3).replace('.',',')),12,'start','#20395d');
    }
    dimension([x0,y0-34],[x1,y0-34],fmt.format(box.x1-box.x0)+' m');
    dimension([x1+34,y0],[x1+34,y1],fmt.format(box.y1-box.y0)+' m',true);
    // Each further part: its length along the wall it stands on, on its outer edge.
    list.forEach((b,i)=>{
      if(!i) return;
      const r=b.rect, sd=b.attach.side, out=20;
      const ends={sideA:[[r.x0,r.y1],[r.x1,r.y1],[0,out]],sideB:[[r.x0,r.y0],[r.x1,r.y0],[0,-out]],front:[[r.x0,r.y0],[r.x0,r.y1],[-out,0]],back:[[r.x1,r.y0],[r.x1,r.y1],[out,0]]}[sd];
      const [a,bb,[dx,dy]]=ends, p0=g(...a), p1=g(...bb);
      const vertical=sd==='front' || sd==='back';
      // The whole building's own dimension already says it.
      if(Math.abs(ferroBodies.along(b,sd)-(vertical?box.y1-box.y0:box.x1-box.x0))<.01) return;
      dimension([p0[0]+dx,p0[1]+dy],[p1[0]+dx,p1[1]+dy],fmt.format(ferroBodies.along(b,sd))+' m',vertical,sd==='front' || sd==='sideA');
    });
  }
  if(elevation && !single && !bare) {
    // Along the foot of the facade: each part's stretch, and the whole width under it.
    const spans=rects.map(r=>side==='sideA' || side==='sideB'?[along(r.x0,0),along(r.x1,0)]:[along(0,r.y0),along(0,r.y1)]).map(q=>q.sort((a,b)=>a-b));
    const marks=[...new Set(spans.flat().map(v=>Math.round(v*100)/100))].sort((a,b)=>a-b);
    const foot=frame.oy, x=v=>frame.ox+v*frame.scale;
    const drop=baseLevels?ferroOpenings.base.below*frame.scale+10:0;
    for(let k=1;k<marks.length;k++) if((marks[k]-marks[k-1])*frame.scale>18) dimension([x(marks[k-1]),foot+24+drop],[x(marks[k]),foot+24+drop],fmt.format(marks[k]-marks[k-1])+' m');
    if(marks.length>2) dimension([x(marks[0]),foot+72+drop],[x(marks.at(-1)),foot+72+drop],fmt.format(marks.at(-1)-marks[0])+' m');
    if(baseLevels) {
      const left=x(marks[0])-40; // Clear of the wall height measured at that end.
      let next=Infinity;
      for(const [z,text] of [[-ferroOpenings.base.below,'UK brystning −0,300'],[ferroOpenings.base.top,'OK brystning +0,900']]) {
        const y=foot-z*frame.scale, textY=Math.min(y-3,next-13), start=left-28-text.length*(ink && model.inkPt?10*.7*.56/model.inkPt:5.8);next=textY;
        line([start,y],[left-6,y],'#20395d',1.1);
        overlay.push(make('polygon',{points:[[start+8,y],[start+13,y-5],[start+3,y-5]].map(v=>v.join(',')).join(' '),fill:'#20395d',stroke:'none','pointer-events':'none'}));
        if(textY<y-4) line([left-12,y],[left-12,textY+2],'#20395d',.8);
        label(left-14,textY,text,10,'end').setAttribute('stroke-width',0);
      }
      use('level');
    }
    // The wall height at each end of the facade, of the highest part that reaches that end.
    for(const [end,dir] of [[marks[0],-1],[marks.at(-1),1]]) {
      const h=Math.max(...list.filter((b,i)=>spans[i].some(v=>Math.abs(v-end)<.01)).map(b=>b.height));
      if(Number.isFinite(h)) dimension([x(end)+dir*14,foot],[x(end)+dir*14,foot-h*frame.scale],fmt.format(h)+' m',true,dir<0);
    }
  }
  if(!plan && !single) list.forEach((b,i)=>{
    if(!b.existing || elevation) return;
    const at=projections[i]?.centre;
    if(at) label(at[0],at[1]+(i===active?30:4),b.label,13,'middle','#3e4954');
  });
  if(elevation && !single && !bare) list.forEach((b,i)=>{
    if(!b.existing) return;
    const wall=ferroBodies.localWall(b.turn,side), r=b.rect, mid=[(r.x0+r.x1)/2,(r.y0+r.y1)/2];
    // Printed: above the wall head, where the new parts in front do not cover it.
    const at=g(...mid,ink?b.height:b.height*.5);
    label(at[0],at[1]-(ink?8:0),b.label,13,'middle','#3e4954');
    void wall;
  });
  // Where two parts of different height meet, or one stands there already: the junction line and both wall heights beside it.
  if(!bare && (!single && !plan && ['shell','drawing'].includes(model.layer) || !single && elevation)) for(const j of ferroBodies.junctions(rects)) {
    const A=list[j.a], B=list[j.b];
    if(Math.abs(A.height-B.height)<.01 && !A.existing && !B.existing) continue;
    const alongX=j.side==='sideA' || j.side==='sideB';
    // In a facade the junction shows as a line only when it runs straight away from the viewer.
    if(elevation && alongX===(side==='sideA' || side==='sideB')) continue;
    const out={sideA:[0,1],sideB:[0,-1],front:[-1,0],back:[1,0]}[j.side];
    // In 3D the junction is the corner where the end wall of the shorter part meets the other part: shown at the end whose end wall faces the camera.
    const axis=alongX?[1,0]:[0,1], toward=axis[0]*s+axis[1]*c;
    if(!elevation && Math.abs(toward)<.05) continue;
    // The shorter part's end wall makes the corner; it is hidden when the other part stands between it and the camera.
    const extent=k=>alongX?rects[k].x1-rects[k].x0:rects[k].y1-rects[k].y0, shared=j.hi-j.lo;
    const ends=[j.a,j.b].filter(k=>Math.abs(extent(k)-shared)<.01);
    if(!elevation && ends.length===1) {const n=ends[0]===j.b?out:[-out[0],-out[1]];if(n[0]*s+n[1]*c<=0) continue;}
    const at=ferroBodies.onSide(rects[j.a],j.side,elevation || toward>0?j.hi:j.lo);
    const foot=g(...at,0);
    const red=ink?'#20395d':'#b4472f';use('junction');
    line(foot,g(...at,Math.max(A.height,B.height)),red,ink?.9:2.2,ink?'8 3 2 3':'');
    // Which way on the sheet each part lies from the junction: part a is on the inner side of its own side.
    let da=Math.sign(g(at[0]-out[0],at[1]-out[1],0)[0]-foot[0]), db=Math.sign(g(at[0]+out[0],at[1]+out[1],0)[0]-foot[0]);
    if(!da || !db || da===db) [da,db]=[-1,1];
    for(const k of [j.a,j.b]) {
      const part=list[k], dir=k===j.a?da:db, y=g(...at,part.height)[1];
      line([foot[0],y],[foot[0]+dir*12,y],red,ink?1:2);
      label(foot[0]+dir*15,y+4,fmt.format(part.height)+' m',12,dir>0?'start':'end','#7a2f1d');
    }
  }
  // The steel frame of several parts: one axis grid, numbers along the near long side, letters along the near gable side,
  // each tag outside the part its line runs through. Tags that would touch are set out in two rows.
  if(!single && studio && model.layer==='steel') {
    const axisFrame=typeof ferroSteel!=='undefined'?{...ferroFrame,grid:ferroSteel.grid}:ferroFrame;
    const grid=ferroBodies.grid(list,rects,axisFrame), tagK=Math.max(1,Math.min(2,model.tagScale || 1)), r=8*tagK;
    const tags=(axes,numbers)=>{
      const placed=axes.map(a=>{
        const near=numbers?c>=0:s>=0, keys=a.bodies.map(k=>rects[k]);
        const edge=numbers?(near?Math.max(...keys.map(q=>q.y1)):Math.min(...keys.map(q=>q.y0))):(near?Math.max(...keys.map(q=>q.x1)):Math.min(...keys.map(q=>q.x0)));
        const dir=near?1:-1, base=numbers?g(a.at,edge):g(edge,a.at), further=numbers?g(a.at,edge+dir):g(edge+dir,a.at);
        const d=Math.hypot(further[0]-base[0],further[1]-base[1]) || 1;
        return {a,base,u:[(further[0]-base[0])/d,(further[1]-base[1])/d]};
      });
      const tight=placed.some((q,k)=>k && Math.hypot(q.base[0]-placed[k-1].base[0],q.base[1]-placed[k-1].base[1])<2*r+3);
      placed.forEach((q,k)=>{
        const reachOut=22*tagK+(tight && k%2?2*r+4:0), cx=q.base[0]+q.u[0]*reachOut, cy=q.base[1]+q.u[1]*reachOut;
        line(q.base,[cx,cy],'#7393aa',1,'4 2');
        overlay.push(make('circle',{cx,cy,r,fill:'#eaf2fa',stroke:'#65849b','stroke-width':1,'data-axis-tag':q.a.label,'pointer-events':'none'}));
        label(cx,cy+r*.46,q.a.label,Math.min(10*tagK,r*1.25),'middle','#20395d').setAttribute('stroke-width',0);
      });
    };
    tags(grid.numbers,true);tags(grid.letters,false);
  }
  // A selected part (its popover open): a dashed outline of its footprint.
  if(interactive && model.selection?.kind==='body' && !single) {
    const r=rects[active], pts=[[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]].map(([x,y])=>g(x,y,0));
    if(!elevation) for(const [color,weight] of [['#fff',5],['#20395d',2.4]]) {
      const ring=make('polygon',{points:pts.map(q=>q.join(',')).join(' '),fill:'none',stroke:color,'stroke-width':weight,'stroke-dasharray':weight>3?'':'7 4','pointer-events':'none'});
      ring.dataset.selection='';overlay.push(ring);
    }
  }
  // Choosing the wall for a new part: every free wall of every part is a target, by pointer and by keyboard.
  if(interactive && model.attaching) list.forEach((b,i)=>{
    const pr=projections[i];if(!pr) return;
    const covered=ferroBodies.covered(list,rects,i);
    for(const w of pr.walls) {
      const span=w.startsWith('side')?b.length:b.width, used=covered[w].reduce((n,[a,z])=>n+z-a,0);
      if(span-used<ferroBodies.TOUCH) continue;
      let shape=pr.wallShape(w);
      if(plan) {
        const [a,z]=shape, n=[{front:-1,back:1,sideA:0,sideB:0}[w],{front:0,back:0,sideA:1,sideB:-1}[w]];
        const [nx,ny]=[[n[0],n[1]],[-n[1],n[0]],[-n[0],-n[1]],[n[1],-n[0]]][b.turn];
        shape=[a,z,[z[0]+nx*14,z[1]+ny*14],[a[0]+nx*14,a[1]+ny*14]];
      }
      const name=ferroOpenings.walls[ferroBodies.globalSide(b.turn,w)];
      overlay.push(make('polygon',{points:shape.map(q=>q.join(',')).join(' '),class:'attach-target',tabindex:0,role:'button','pointer-events':'none',
        'aria-label':'Sett tilbygget mot '+name.toLowerCase()+(list.length>1?' på '+b.label:''),'data-key':'a:'+i+':'+w}));
    }
  });
  // The other parts are reached by keyboard too: Enter selects one.
  if(interactive && !single && !model.attaching) list.forEach((b,i)=>{
    if(i===active) return;
    const r=b.rect, h=elevation?b.height:0;
    const pts=elevation?[[r.x0,r.y0,0],[r.x1,r.y1,0],[r.x1,r.y1,h],[r.x0,r.y0,h]]:[[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]].map(([x,y])=>[x,y,0]);
    overlay.push(make('polygon',{points:pts.map(q=>g(...q).join(',')).join(' '),fill:'transparent',stroke:'none','pointer-events':'none',tabindex:0,role:'button',
      class:'hit-surface','aria-label':'Bygningsdel: '+b.label,'data-key':'b:'+i}));
  });
  if(marks?.length) {
    // One mark per level, rightmost point first; set out top to bottom at least 18 units apart, under the sheet's top edge.
    const ink='#20395d', x=636, seen=new Map();
    for(const q of marks) {const k=q.caption, was=seen.get(k);if(!was || q.point[0]>was.point[0]) seen.set(k,q);}
    const sorted=[...seen.values()].sort((a,b)=>a.baseline-b.baseline);
    let last=-Infinity;
    for(const q of sorted) {
      const baseline=Math.max(q.baseline,last+18);last=baseline;
      line(q.point,[x-12,baseline],ink,1,'4 3');
      overlay.push(make('polygon',{points:[[x-12,baseline],[x-5,baseline-6],[x-19,baseline-6]].map(v=>v.join(',')).join(' '),fill:ink,stroke:'none'}));
      line([x-19,baseline-6],[702,baseline-6],ink,1.4);
      label(700,baseline-11,q.caption,13,'end',ink).setAttribute('stroke-width',0);
    }
    label(698,411,'Koter i m · relativt til gulv',13,'end',ink).setAttribute('stroke-width',0);
  }
  drawing.append(...overlay);
  // What a tap hits, nearest part first: {body, kind:'roof'|'wall'|'floor', wall, t, z}.
  function pick(sx,sy,{walls=false}={}) {
    if(plan) {
      let best=null;
      for(const i of order) {
        const hit=projections[i].toWall(sx,sy);
        if(hit && (!best || hit.d<best.d)) best={body:i,kind:'wall',...hit};
      }
      if(best || walls) return best;
      const at=ground(sx,sy), i=rects.findIndex(r=>at[0]>=r.x0 && at[0]<=r.x1 && at[1]>=r.y0 && at[1]<=r.y1);
      return i<0?null:{body:i,kind:'floor'};
    }
    for(const i of order.slice().reverse()) {
      const pr=projections[i];
      if(!walls && studio && pr.onRoof(sx,sy)) return {body:i,kind:'roof'};
      const hit=pr.toWall(sx,sy);
      if(hit) return {body:i,kind:'wall',...hit};
    }
    // The open model and the steel frame have no roof or wall to hit: the part whose floor is under the point.
    if(walls || !studio) return null;
    const at=ground(sx,sy), i=order.slice().reverse().find(k=>at[0]>=rects[k].x0 && at[0]<=rects[k].x1 && at[1]>=rects[k].y0 && at[1]<=rects[k].y1);
    return i===undefined?null:{body:i,kind:'floor'};
  }
  const own=projections[active];
  // The sheet to the active part's own plan coordinates (metres).
  const local=(sx,sy,z=0)=>{const at=ground(sx,sy,z);return at && ferroBodies.toLocal(rects[active],list[active].turn,at);};
  const toSheet=(x,y,z=0)=>g(...ferroBodies.toGlobal(rects[active],list[active].turn,[x,y]),z);
  return {...own,scale:frame.scale,left:frame.ox,top:frame.oy,pick,ground,local,toSheet,global:g,parts:projections,order};
}
