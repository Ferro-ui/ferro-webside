// Project the same concept geometry into an axonometric view, a plan or a gable elevation.
function drawFerroSketch(drawing, model, view, angle, interactive=false) {
  const {length, width, height, roof, elevationWall, placed, zones} = model;
  const studio=view==='volume';
  const {layer,level,wall,cover,tilt}=model;
  // The outside of the 3D model is shaded like a rendering; facades and the drawing sheet stay line drawings.
  const rendered=studio && layer==='shell', steelView=studio && layer==='steel';
  const scene=(rendered || steelView) && model.scene===true;
  const outlineView=view==='facade' || (studio && layer==='drawing');
  const dimensioned=studio && (layer==='drawing' || (layer==='shell' && model.measurements));
  const moduleWidth=1.1; // Sketch spacing of the sandwich panel seams.
  const prefix=interactive?'ferro-live':'ferro-sheet-'+model.level;
  const finish={gable:'#e6edf6',side:'#f7f9fc',glass:'#d6ebf8',shutter:'#e4e8eb','roof-lit':'#fafbfd','roof-shade':'#e9eef4',seam:'#93a7ba'};
  const wallHex=ferroColors.hex('wall',model.wallColor), roofHex=ferroColors.hex('roof',model.roofColor);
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
  function line(a, b, stroke = '#b0c2cb', weight = 1, dash = '') {
    if(outlineView) {
      stroke=weight>=1.5?'#20395d':'#8996a6';
      weight=weight>=1.5?weight*.73:weight*.62;
    }
    return element('line', {x1:a[0], y1:a[1], x2:b[0], y2:b[1], stroke, 'stroke-width':weight, 'stroke-dasharray':dash});
  }
  function face(points, fill, stroke = '#b9cbd1', weight = 1) {
    if(outlineView && stroke!=='none') stroke='#354457';
    return element('polygon', {points:points.map(p => p.join(',')).join(' '), fill, stroke, 'stroke-width':weight, 'stroke-linejoin':'round'});
  }
  function label(x, y, value, size = 15, anchor = 'middle', fill = '#20395d') {
    return element('text', {x,y, fill, 'font-family':'Helvetica Neue,Arial,sans-serif', 'font-size':size, 'font-weight':600, 'text-anchor':anchor}, value);
  }
  function project(x, y, z) {
    if (plan) return [x, y];
    if (elevation) return [isSide ? (elevationWall==='sideA'?x:length-x) : (gableX===0?y:width-y), -z];
    return [x*Math.cos(angle)-y*Math.sin(angle), (x*Math.sin(angle)+y*Math.cos(angle))*tilt-z*Math.sqrt(1-tilt*tilt)];
  }
  const parts=ferroMassing.parts(model), frameGrid=ferroFrame.grid(model);
  const stations=frameGrid.frames, bays=stations.length-1, columns=frameGrid.columns;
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
  const reach=side=>Math.max(0,...parts.filter(b=>b.side===side).map(b=>side.startsWith('side')?b.d:b.w));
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
    const all=[...corners,...dimEnds()], xs=all.map(q=>q[0]), ys=all.map(q=>q[1]);
    const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
    return {left,right,high,low,scale:Math.min(((dimensioned?470:550)-inset*.6)/(right-left),(dimensioned?225:265)/(low-high))};
  }
  // The frame's axis tags sit 22 to 30 sheet units outside the walls; the dimension lines go beyond them.
  // Tags closer than a tag's width to their neighbour are set out in two rows, so they never overlap.
  const tagRow={numbers:0,letters:0}, tagK=Math.max(1,Math.min(2,model.tagScale || 1)), TAG=19*tagK, ROW=20*tagK;
  if(steelView && groundDims) for(let i=0;i<3;i++) {
    const s=fit().scale, o=project(0,0,0), unit=q=>Math.hypot(q[0]-o[0],q[1]-o[1])*s;
    const alongX=unit(project(1,0,0)), alongY=unit(project(0,1,0));
    tagRow.numbers=length/bays*alongX<TAG?ROW:0;
    tagRow.letters=width/(columns.length-1)*alongY<TAG?ROW:0;
    dimY=nearY+sy*Math.max(offset(nearY?'sideA':'sideB'),reach(nearY?'sideA':'sideB')+(40*tagK+tagRow.numbers)/alongY);
    dimX=nearX+sx*Math.max(offset(nearX?'back':'front'),reach(nearX?'back':'front')+(40*tagK+tagRow.letters)/alongX);
  }
  const {left,right,high,low,scale}=fit();
  const ox = 360-inset/2-(left+right)*scale/2, oy = 215-(high+low)*scale/2;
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
  element('rect',{width:720,height:440,fill:scene?'url(#'+prefix+'-sky)':'#fff'});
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
    const shade=face(hull(points),'#1d3250','none',0);
    shade.setAttribute('opacity',opacity);shade.setAttribute('filter','url(#'+prefix+'-blur)');shade.setAttribute('pointer-events','none');
  }
  if(scene) {
    const [cx,cy]=p(length/2,width/2);
    element('ellipse',{cx,cy:cy+18,rx:352,ry:298*tilt,fill:'url(#'+prefix+'-ground)','pointer-events':'none'});
  }
  if(scene && rendered) {
    const points=[];
    for(const x of [0,length]) for(const y of folds) points.push([x,y,top(y)],[x,y,0]);
    for(const b of parts) if(b.type==='wing') for(const x of [b.x,b.x+b.w]) for(const y of [b.y,b.y+b.d]) points.push([x,y,b.top]);
    groundShadow(points,.2);
  }
  const {boxes,dividers}=model.zoneGeometry;
  function wallPoint(wall,t,z=0,out=0) {
    if(wall==='front' || wall==='back') return p(wall==='front'?-out:length+out,t,z);
    return p(t,wall==='sideA'?width+out:-out,z);
  }
  function facadeBase(wall) {
    const span=wall.startsWith('side')?length:width;
    if(wall.startsWith('side') && (roof==='gable' || (roof==='mono' && wall==='sideB'))) {
      const t=Math.min(.25,span*.035), radius=Math.min(.06,span*.007);
      if(placed.some(op=>op.wall===wall && op.start<t+radius && op.end>t-radius)) return;
      const out=Math.min(.14,height*.04);
      for(const [offset,color,weight] of [[0,'#5e7487',2.5],[radius*.45,'#bdcdd8',1]]) {
        const pipe=(x,z)=>wallPoint(wall,x+offset,z,out);
        line(pipe(t,height),pipe(t,height*.12),color,weight);
        line(pipe(t,height*.12),pipe(t+radius*1.8,height*.065),color,weight);
      }
    }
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
    for(const op of placed.filter(o=>o.wall===wall)) {
      const {start:a,end:b,bottom,top,type}=op;
      const q=(t,z)=>wallPoint(wall,t,z);
      const edge={window:'#477799',door:'#516e56',gate:'#94662c'}[type];
      const key=interactive && op.group!==undefined?'o:'+op.group+':'+op.copy:'';
      const chosen=key && selection?.kind==='opening' && selection.group===op.group && selection.copy===op.copy;
      const name=ferroOpenings.types[type]+' '+(op.group+1)+' på '+ferroOpenings.walls[wall];
      if(plan) {
        line(q(a,0),q(b,0),edge,4);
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
      face([q(a,bottom),q(l,sill),q(l,head),q(a,top)],rendered?tone('#8095aa',k):'#8095aa','none');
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
    line(a,b,'#93b2c1');
    for (const q of [a,b]) line([q[0]-4,q[1]+4],[q[0]+4,q[1]-4],'#678097');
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
      span(p(length-nearX,nearY),length);
      span(p(nearX,width-nearY),width);
    }
    const levelText=z=>z===0?'±0,000':'+'+z.toFixed(3).replace('.',',');
    const roofName={gable:'Møne',mono:'Høy raft',flat:'Tak'}[roof];
    const yTop=roof==='gable'?width/2:roof==='mono'?width:nearY;
    const rightmost=points=>points.reduce((a,b)=>a[0]>b[0]?a:b);
    const peak=rightmost([p(0,yTop,top(yTop)),p(length,yTop,top(yTop))]);
    const foot=rightmost([p(0,0),p(0,width),p(length,0),p(length,width)]);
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
    if(wall==='other') return;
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
    for(let i=1;i*increment<limit-1e-7;i++){
      const t=i*increment;
      const point=(u,offset)=>horizontal?q(u,t+offset):q(t+offset,u);
      const lo=0,hi=horizontal?span:head(t);
      const joint=rendered?face([point(lo,-bevel),point(hi,-bevel),point(hi,0),point(lo,0)],tone(wallHex,k*.8),tone(wallHex,k*.86),.65):
        face([point(lo,-bevel),point(hi,-bevel),point(hi,0),point(lo,0)],'#8497a6',finish.seam,.65);
      joint.dataset.station=String(Math.round(t*1000));
      joints.append(joint);
    }
    // Lying panels on a long wall meet at the frame lines, from the plinth up to the eave.
    if(rendered && horizontal && !end) for(const t of stations.slice(1,-1)) line(q(t,plinth),q(t,head(t)),tone(wallHex,k*.78),1.1);
  }
  // A grey plinth band at the foot of a wall; painted before the openings so gates and doors cut through it.
  function plinthBand(side) {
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
  function gable(x) {
    const side=x===0?'front':'back',k=wallLight[side];
    const outline=[p(x,0),p(x,width),...folds.slice().reverse().map(y=>p(x,y,top(y)))];
    if(rendered) face(outline,tone(wallHex,k),tone(wallHex,k*.7),.9); else face(outline,finish.gable);
    drawCladding(side);if(rendered) plinthBand(side);facadeBase(side);wallTarget(side,outline);openings(side);
  }
  const formatArea=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:1});
  let roomOutline=null, roofShapes=[], handlesRoof=null;
  // In the open 3D model every floor is a room hit area. Floors are painted bottom up, so the topmost visible floor wins.
  const roomPick=interactive && studio && layer==='open';
  function drawFloor(zone,i,floor,interior,edges) {
    if(!ferroRooms.levels(zone,model).includes(floor)) return;
    const band=height/model.stories;
    const z={ground:0,deck:band*.5,second:band,third:band*2,loft:height}[floor];
    const {x:x0,y:y0,w:span,h:depth}=ferroRooms.surface(model,i,floor);
    const upperColors={deck:'#d3b789',second:'#9bb9be',third:'#b6acbe',loft:'#b6ced9'};
    function tag(node,path) {node.dataset.zone=i;node.dataset.room=path;}
    const cells=ferroRooms.cells(zone.layouts[floor]);
    for(const [j,cell] of cells.entries()) {
      const a=x0+cell.x*span, b=a+span*cell.w, lo=y0+cell.y*depth, hi=lo+cell.h*depth;
      const corners=[p(a,lo,z),p(b,lo,z),p(b,hi,z),p(a,hi,z)];
      const chosen=interactive && (plan || roomPick) && selection?.kind==='room' && selection.zone===i && selection.level===floor && selection.path===cell.path;
      const fill=upperColors[floor] || zone.color;
      if(chosen) roomOutline=corners;
      if(interior && floor!=='ground') {
        const lip=Math.min(3/scale,band*.045), xx=nearX===0?a:b, yy=nearY===0?lo:hi;
        face([p(xx,lo,z),p(xx,hi,z),p(xx,hi,z-lip),p(xx,lo,z-lip)],'#61788d','none');
        face([p(a,yy,z),p(b,yy,z),p(b,yy,z-lip),p(a,yy,z-lip)],'#899fb2','none');
      }
      const slab=face(corners,fill,'#374f59',1.8);
      slab.dataset.floor=floor;
      if(plan) tag(slab,cell.path);
      if(interactive && (plan || roomPick)) {
        const name=cell.node.name.trim() || zone.name;
        for(const [k,v] of Object.entries({tabindex:0,role:'button','aria-label':'Rom '+name+', '+ferroRooms.titles[floor],'data-key':'r:'+i+':'+floor+':'+cell.path})) slab.setAttribute(k,v);
      }
      if(interior) {
        edges.push({axis:'x',at:lo,start:a,end:b,zone:i},{axis:'x',at:hi,start:a,end:b,zone:i},
          {axis:'y',at:a,start:lo,end:hi,zone:i},{axis:'y',at:b,start:lo,end:hi,zone:i});
      } else {
        const w=(b-a)*scale,h=(hi-lo)*scale;
        if(w<16 || h<13) continue;
        const [cx,cy]=p((a+b)/2,(lo+hi)/2);
        const name=cell.node.name.trim() || zone.name, max=Math.floor(w/8);
        const roomLabel=name.length<=max?name:(max>=5?name.slice(0,max-1)+'…':String(j+1));
        const showArea=h>=40 && w>52;
        tag(label(cx,cy+(showArea?-3:4),roomLabel,13,'middle','#17303e'),cell.path);
        if(showArea) tag(label(cx,cy+14,formatArea.format((hi-lo)*(b-a))+' m²',11,'middle','#364f5a'),cell.path);
      }
    }
  }
  // Room polygons share edges, including partial edges at T-junctions.
  // Paint each continuous wall once so adjacent rooms do not double its opacity.
  function transparentWalls(edges,z,ceiling) {
    const runs=new Map(), epsilon=1e-7;
    for(const edge of edges) {
      const key=edge.axis+edge.at.toFixed(7);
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
    walls.sort((a,b)=>depth(a)-depth(b));
    for(const w of walls) {
      const alongX=w.axis==='x', far=alongX?nearY!==w.at:nearX!==w.at;
      const outside=Math.abs(w.at)<epsilon || Math.abs(w.at-(alongX?width:length))<epsilon;
      const point=(t,h)=>alongX?p(t,w.at,h):p(w.at,t,h);
      const roofCut=typeof ceiling==='function';
      const knots=[w.start];
      if(roofCut && !alongX && w.start<width/2 && w.end>width/2) knots.push(width/2);
      knots.push(w.end);
      const cap=knots.map(t=>point(t,roofCut?ceiling(alongX?w.at:t):ceiling));
      const pane=face([point(w.end,z),point(w.start,z),...cap],alongX?'#c3e3f1':'#9fc9e1','#627e95',outside?1.1:.8);
      pane.setAttribute('fill-opacity',outside?(far?.21:.10):.17);
      pane.setAttribute('stroke-opacity',outside?.68:.49);
      for(let i=1;i<cap.length;i++) line(cap[i-1],cap[i],outside?'#7c96aa':'#8da6b8',outside?1.3:.85);
    }
  }
  function aboveMezzanine(edge) {
    const zone=zones[edge.zone];
    if(!zone.mezzanine) return [edge];
    const bounds=boxes[edge.zone], f=ferroRooms.footprint(zone,'deck');
    const x=bounds.x+bounds.w*f.x, y=bounds.y+bounds.h*f.y;
    const right=x+bounds.w*f.w, bottom=y+bounds.h*f.h;
    const alongX=edge.axis==='x', lo=alongX?x:y, hi=alongX?right:bottom;
    if(edge.at<(alongX?y:x)-1e-7 || edge.at>(alongX?bottom:right)+1e-7) return [edge];
    return [{...edge,end:Math.min(edge.end,lo)},{...edge,start:Math.max(edge.start,hi)}].filter(e=>e.end-e.start>1e-7);
  }
  function longWall(y) {
    const sideWall=y===width?'sideA':'sideB',k=wallLight[sideWall];
    const outline=[p(0,y),p(length,y),p(length,y,top(y)),p(0,y,top(y))];
    if(rendered) face(outline,tone(wallHex,k),tone(wallHex,k*.7),.9); else face(outline,finish.side);
    drawCladding(sideWall);if(rendered) plinthBand(sideWall);
    facadeBase(sideWall);wallTarget(sideWall,outline);openings(sideWall);
  }
  function drawFigures(floor,z) {
    const items=ferroFigures.entries(model,floor);
    const draft=interactive && plan && model.figureDraft;
    if(draft) items.push({box:draft.box,shape:{points:draft.points,name:''},draft:true});
    for(const item of items) {
      const {box,shape}=item;
      const projectPoint=([u,v])=>p(box.x+box.w*u,box.y+box.h*v,z);
      const points=shape.points.map(projectPoint);
      const active=interactive && plan && shape.id && model.activeFigure===shape.id;
      function pick(node) {
        if(interactive && plan && shape.id) node.dataset.figureId=shape.id;
      }
      if(points.length>=2) {
        const attrs={points:points.map(pt=>pt.join(',')).join(' '),fill:'#f7d393','fill-opacity':item.draft?.20:.68,
          stroke:'#814617','stroke-width':active?2.8:1.7,'stroke-linejoin':'round'};
        if(item.draft) attrs['stroke-dasharray']='5 3';
        const outline=element(item.draft?'polyline':'polygon',attrs);pick(outline);
        if(shape.name) {
          const [cx,cy]=projectPoint(ferroFigures.anchor(shape.points));
          const caption=label(cx,cy+4,shape.name,13,'middle','#432b19');
          caption.setAttribute('stroke','#fff1d4');caption.setAttribute('stroke-width','3');
          caption.setAttribute('paint-order','stroke');pick(caption);
        }
      }
      if(active || item.draft) points.forEach(([cx,cy],i)=>{
        const grip=element('circle',{cx,cy,r:4.8,fill:'#fff5df',stroke:'#874619','stroke-width':1.6});
        if(active){
          const target=element('circle',{cx,cy,r:9,fill:'transparent'});pick(target);target.dataset.vertex=i;
          pick(grip);grip.dataset.vertex=i;
        }
      });
    }
  }
  // The main volume separates attachments on its far faces from those on its near faces.
  const vx=elevation?(isSide?0:elevationWall==='front'?-1:1):Math.sin(angle);
  const vy=elevation?(isSide?(elevationWall==='sideA'?1:-1):0):Math.cos(angle);
  const partDepth=b=>(b.x+b.w/2)*vx+(b.y+b.d/2)*vy;
  parts.sort((a,b)=>partDepth(a)-partDepth(b));
  const inFront=b=>({front:-vx,back:vx,sideA:vy,sideB:-vy})[b.side]>0;
  const zLevel={ground:0,deck:height/(model.stories*2),second:height/model.stories,third:2*height/model.stories,loft:height};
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
      if(level!=='ground' && !(wing && zLevel[level]<b.height && !['deck','loft'].includes(level)) &&
        !(balcony && ['second','third'].includes(level) && Math.abs(zLevel[level]-b.floor)<height/model.stories*.5)) return;
      const outline=face(floor,wing?'#c1ced7':palette.wood,palette.edge,1.8);
      outline.dataset.part=b.type;partTarget(outline,b);
      if(balcony && level==='ground') outline.setAttribute('stroke-dasharray','5 3');
      const mid=p(b.x+b.w/2,b.y+b.d/2);
      if(Math.min(b.w,b.d)*scale>19 && b.w*scale>name.length*6)
        label(mid[0],mid[1]+4,name,11,'middle','#253c51');
      return;
    }
    const open=studio && layer==='open', steelView=studio && layer==='steel';
    if(open && model.section!=='all' && balcony && b.floor>zLevel[model.section]+.01) return;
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
  function drawStairs(floor) {
    zones.forEach((zone,i)=>{
      const stair=zone.stair;
      if(!stair?.type) return;
      const to=ferroStairs.destination(zone,model);
      if(plan ? floor!=='ground' && floor!==to : !to || floor!==to) return;
      const landing=ferroStairs.landing(model,i,to);
      if(!landing) return;
      const {w:span,h:depth}=landing;
      const run=Math.min(span*.72,depth*.68,4.3), treadWidth=run*.22;
      const front=stair.corner.startsWith('Fremre'), sideA=stair.corner.endsWith(' A');
      const originX=landing.x+(front?span*.06:span*.94);
      const originY=landing.y+(sideA?depth*.94:depth*.06);
      const band=height/model.stories,z={deck:band/2,second:band,third:2*band,loft:height}[to] || 0;
      const point=(x,y,h)=>p(originX+(front?x:-x),originY+(sideA?-y:y),plan?0:h*z);
      const edge='#36586a',fill=stair.material==='Tre'?'#efd1a6':stair.material==='Betong'?'#d7dbda':'#d9edf4';
      function surface(corners,color) {
        const node=face(corners.map(c=>point(...c)),color,edge,.85);
        node.dataset.stair=stair.type;node.setAttribute('pointer-events','none');
      }
      function flight(x0,x1,y,h0,h1) {
        const count=6;
        for(let j=0;j<count;j++){
          const x=x0+(x1-x0)*j/count,next=x0+(x1-x0)*(j+1)/count;
          const h=h0+(h1-h0)*j/count,high=h0+(h1-h0)*(j+1)/count;
          if(!plan) surface([[x,y,h],[x,y+treadWidth,h],[x,y+treadWidth,high],[x,y,high]],'#8ea5af');
          surface([[x,y,high],[next,y,high],[next,y+treadWidth,high],[x,y+treadWidth,high]],fill);
        }
        if(plan){
          const mid=y+treadWidth/2, sign=Math.sign(x1-x0);
          line(point(x0,mid,0),point(x1,mid,0),'#204760',1.6);
          surface([[x1,mid,0],[x1-sign*treadWidth*.4,mid-treadWidth*.23,0],[x1-sign*treadWidth*.4,mid+treadWidth*.23,0]],'#204760');
        }
      }
      if(stair.type==='Rett trapp') flight(run,0,0,0,1);
      else {
        flight(0,run-treadWidth,0,0,.5);
        surface([[run-treadWidth,0,.5],[run,0,.5],[run,treadWidth*2,.5],[run-treadWidth,treadWidth*2,.5]],fill);
        flight(run-treadWidth,0,treadWidth,.5,1);
      }
    });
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
  if(!plan) parts.filter(b=>!inFront(b)).forEach(drawPart);
  if (plan) {
    if(level==='deck' || level==='loft') face([p(0,0),p(length,0),p(length,width),p(0,width)],'#f2f5f8','#879bad');
    zones.forEach((zone,i)=>drawFloor(zone,i,level,false));
    if(roomOutline) outline(roomOutline);
    const current=zones[model.selected];
    if(interactive && ferroRooms.levels(current,model).includes(level)) {
      const {x,y,w,h}=ferroRooms.surface(model,model.selected,level);
      face([p(x,y),p(x+w,y),p(x+w,y+h),p(x,y+h)],'none','#977136',2.5).setAttribute('pointer-events','none');
      if(interactive) {
        const grip=(center,action,axis,symbol)=>{
          const [cx,cy]=center;
          const group=element('g',{'data-grip':action,'data-axis':axis,'aria-hidden':'true'});
          group.append(element('circle',{cx,cy,r:12,fill:'transparent'}));
          group.append(element('rect',{x:cx-9,y:cy-8,width:18,height:16,rx:4,fill:'#173b4a',stroke:'#e4eff0'}));
          group.append(label(cx,cy+4,symbol,12,'middle','#fff'));
          return group;
        };
        const boundaries=[];
        ferroRooms.cells(current.layouts[level],boundaries);
        for(const {node,path,x:bx,y:by,w:bw,h:bh} of boundaries) {
          const vertical=node.axis==='x';
          const start=p(x+w*(bx+(vertical?bw*node.ratio:0)),y+h*(by+(vertical?0:bh*node.ratio)));
          const stop=[start[0]+(vertical?0:bw*w*scale),start[1]+(vertical?bh*h*scale:0)];
          const attrs={'data-grip':'wall','data-axis':node.axis,'data-wall-path':path,'data-span':vertical?bw*w:bh*h};
          element('line',{x1:start[0],y1:start[1],x2:stop[0],y2:stop[1],stroke:'transparent','stroke-width':12,...attrs});
          if(Math.hypot(stop[0]-start[0],stop[1]-start[1])>31) {
            const mid=start.map((v,j)=>(v+stop[j])/2);
            const handle=grip(mid,'wall',node.axis,vertical?'↔':'↕');
            for(const [key,val] of Object.entries(attrs)) handle.setAttribute(key,val);
          }
        }
        if(level==='loft') {
          grip(p(x+w*.72,y+h),'loftWidth','y','↕');
          grip(p(x+w,y+h*.32),'loftLength','x','↔');
        }
        if(level==='deck') {
          for(const [edge,dx,dy,axis] of [['left',0,.5,'x'],['right',1,.5,'x'],['top',.5,0,'y'],['bottom',.5,1,'y']])
            grip(p(x+w*dx,y+h*dy),edge,axis,axis==='x'?'↔':'↕');
          grip(p(x+w*.25,y+h*.25),'move','both','✥');
        }
      }
    }
    const upper=['ground','second','third'][model.stories-1];
    if(roof==='gable' && (level===upper || level==='loft')) {
      const a=p(0,width/2), b=p(length,width/2);
      line(a,b,'#314c63',1.5,'7 5');art.lastChild.setAttribute('pointer-events','none');
      const note=label(a[0]-6,a[1]-6,'Møne',12,'end','#445e75');note.setAttribute('pointer-events','none');
    }
    if(level==='ground') Object.keys(ferroOpenings.walls).forEach(openings);
    for (const [index,d] of (interactive && !['deck','loft'].includes(level)?dividers:[]).entries()) {
      const vertical=d.axis==='x';
      const [cx,cy]=p(d.x+d.w*(vertical?d.ratio:.77),d.y+d.h*(vertical?.77:d.ratio));
      const dot=element('circle',{cx,cy,r:12,fill:'#193746',stroke:'#d6e6ec'});
      const arrow=label(cx,cy+4,vertical?'↔':'↕',12,'middle','#fff');
      for(const node of [dot,arrow]) {node.dataset.divider=index;node.dataset.axis=d.axis;}
    }
    parts.forEach(drawPart);
    drawFigures(level,0);
    drawStairs(level);
    const minX=Math.min(0,...parts.map(b=>b.x)),maxX=Math.max(length,...parts.map(b=>b.x+b.w));
    const minY=Math.min(0,...parts.map(b=>b.y)),maxY=Math.max(width,...parts.map(b=>b.y+b.d));
    const [x,y]=p(minX,minY),[ex,ey]=p(maxX,maxY);
    label((x+ex)/2,ey+(model.showAxes?44:20),'Langside A',12,'middle','#445e75');
    label((x+ex)/2,y-45,'Langside B',12,'middle','#445e75');
    dimension([x,y-14],[ex,y-14],formatArea.format(maxX-minX)+' m');
    dimension([ex+12,y],[ex+12,ey],formatArea.format(maxY-minY)+' m',true);
  } else if (elevation) {
    if(isSide) longWall(elevationWall==='sideA'?width:0);
    else gable(gableX);
    const span=isSide?length:width;
    const first=wallPoint(elevationWall,0), last=wallPoint(elevationWall,span);
    dimension([first[0],first[1]+24],[last[0],last[1]+24],span+' m');
    const base=first[0]<last[0]?last:first;
    dimension([base[0]+14,base[1]],[base[0]+14,base[1]-height*scale],height+' m',true);
    const op=selection?.kind==='opening' && placed.find(o=>o.wall===elevationWall && o.group===selection.group && o.copy===selection.copy);
    if(op) {
      // Distances of the selected opening to both corners, read left to right as drawn.
      const xs=[0,op.start,op.end,span].map(t=>wallPoint(elevationWall,t)[0]).sort((a,b)=>a-b), y=first[1]+50;
      const values=[xs[1]-xs[0],xs[2]-xs[1],xs[3]-xs[2]].map(v=>v/scale);
      for(let k=0;k<3;k++) if(xs[k+1]-xs[k]>2) dimension([xs[k],y],[xs[k+1],y],formatArea.format(Math.round(values[k]*100)/100)+' m');
    }
  } else if(layer==='steel') {
    // A principle sketch of the load-bearing frame: portal frames with trusses, gable frames with wind posts,
    // eave beams, one X-brace per long wall and a patch of roof deck. Painted back to front.
    const steel='#2a4366', web='#3f5d86', s=Math.sin(angle);
    const member=(a,b,color,weight)=>line(a,b,color,weight).setAttribute('stroke-linecap','round');
    const g=.4;
    face([p(-g,-g),p(length+g,-g),p(length+g,width+g),p(-g,width+g)],'#e3e8ee','#aab7c6',1);
    const plate=(x,y)=>{const [bx,by]=p(x,y);element('rect',{x:bx-5,y:by-2.2,width:10,height:4.4,fill:'#7f8fa3'});};
    const eave=y=>top(y)-.2, chord=y=>top(y)-.14;
    // Wall bracing on both long walls and roof bracing in the same bays: an end bay per started 30 m.
    const braced=ferroFrame.braced(model).map(i=>[stations[i],stations[i+1]]);
    const brace=y=>{
      for(const [a,b] of braced) {member(p(a,y,0),p(b,y,eave(y)),web,2.2);member(p(b,y,0),p(a,y,eave(y)),web,2.2);}
    };
    const roofBrace=()=>{
      for(const [a,b] of braced) for(let i=1;i<folds.length;i++) {
        const y0=folds[i-1],y1=folds[i];
        member(p(a,y0,chord(y0)),p(b,y1,chord(y1)),web,1.5);member(p(b,y0,chord(y0)),p(a,y1,chord(y1)),web,1.5);
      }
    };
    const panels=8, depthOf=Math.max(.9,width/16), bottom=height-Math.min(.9,height*.15);
    function truss(x) {
      const T=y=>p(x,y,chord(y));
      const B=y=>p(x,y,roof==='gable'?bottom:chord(y)-depthOf);
      member(B(0),B(width),steel,2.6);
      for(let i=0;i<panels;i++) {
        const y0=width*i/panels,y1=width*(i+1)/panels;
        member(T(y0),T(y1),steel,2.6);
        if(i>0) member(B(y0),T(y0),web,1.4);
        // Gable trusses mirror their diagonals about the ridge; parallel-chord trusses alternate them.
        const rising=roof==='gable'?i<panels/2:i%2===0;
        if(rising) member(B(y0),T(y1),web,1.4); else member(T(y0),B(y1),web,1.4);
      }
    }
    function gableFrame(x) {
      for(let i=1;i<folds.length;i++) member(p(x,folds[i-1],chord(folds[i-1])),p(x,folds[i],chord(folds[i])),steel,2.6);
      // Wind columns on the inner column lines (B, C … between the corner columns).
      for(const y of columns.slice(1,-1)) {plate(x,y);member(p(x,y),p(x,y,chord(y)),steel,2.6);}
    }
    // The deck spans frame to frame over the two bays furthest from the camera, on the far roof plane.
    const far=s>=0?[stations[0],stations[Math.min(2,bays)]]:[stations[Math.max(0,bays-2)],stations[bays]];
    const deckY=nearY?[0,width/2]:[width/2,width];
    function deck() {
      const [x0,x1]=far,[y0,y1]=deckY;
      const patch=face([p(x0,y0,top(y0)),p(x1,y0,top(y0)),p(x1,y1,top(y1)),p(x0,y1,top(y1))],'#c9d2dc','none');
      patch.setAttribute('opacity',.55);
      const ribs=Math.max(1,Math.round((x1-x0)/.9));
      for(let i=1;i<ribs;i++) {const x=x0+(x1-x0)*i/ribs;line(p(x,y0,top(y0)),p(x,y1,top(y1)),web,.8).setAttribute('opacity',.5);}
    }
    brace(farY);
    const order=stations.map((x,i)=>({x,i})).sort((a,b)=>a.x*s-b.x*s);
    const deckAfter=s>=0?Math.min(2,bays):Math.max(0,bays-2);
    for(const {x,i} of order) {
      const start=art.childNodes.length;
      for(const y of [0,width]) {plate(x,y);member(p(x,y),p(x,y,chord(y)),steel,3.6);}
      if(i===0 || i===bays) gableFrame(x); else truss(x);
      // On entering the layer the frames rise one after another, from the front gable backwards.
      if(model.assemble) {const nodes=[...art.childNodes].slice(start);element('g',{'data-frame':'',style:'--i:'+i}).append(...nodes);}
      // The deck lies on the far frames, so the frames in front of it are painted over it.
      if(i===deckAfter) deck();
    }
    for(const y of [0,width]) member(p(0,y,eave(y)),p(length,y,eave(y)),steel,2);
    roofBrace();
    brace(nearY);
    const ghost={'stroke-dasharray':'3 5',opacity:.7};
    for(const x of [0,length]) for(let i=1;i<folds.length;i++) {
      const node=line(p(x,folds[i-1],top(folds[i-1])),p(x,folds[i],top(folds[i])),'#8fa2ba',1);
      for(const [k,v] of Object.entries(ghost)) node.setAttribute(k,v);
    }
  } else if(layer==='open') {
    const openStart=art.childNodes.length;
    face([p(0,0),p(length,0),p(length,width),p(0,width)],'#e6ebf0');
    const indices=zones.map((_,i)=>i);
    indices.sort((a,b)=>{
      const depth=box=>(box.x+box.w/2)*Math.sin(angle)+(box.y+box.h/2)*Math.cos(angle);
      return depth(boxes[a])-depth(boxes[b]);
    });
    const band=height/model.stories;
    const hasDeck=zones.some(zone=>zone.mezzanine);
    let groundEdges=[];
    for(const floor of Object.keys(ferroRooms.titles)) {
      const edges=[];
      for(const i of indices) drawFloor(zones[i],i,floor,true,edges);
      if(edges.length) drawFigures(floor,{ground:0,deck:band*.5,second:band,third:band*2,loft:height}[floor]);
      if(floor==='ground') {
        transparentWalls(edges,0,hasDeck?band/2:band);
        groundEdges=edges;
      } else if(floor==='deck' && hasDeck) {
        transparentWalls([...groundEdges.flatMap(aboveMezzanine),...edges],band/2,band);
      } else if(floor==='loft' && edges.length) {
        transparentWalls(edges,height,top);
      } else if(edges.length) {
        const z=floor==='second'?band:2*band;
        transparentWalls(edges,z,z+band);
      }
      drawStairs(floor);
      if(floor===model.section) break;
    }
    // Only floors take clicks: walls, stairs and figures let them through, the rest of the picture rotates the model.
    if(roomPick) for(const node of [...art.childNodes].slice(openStart)) if(!node.dataset?.key) node.setAttribute('pointer-events','none');
    if(roomOutline) {
      const tint=face(roomOutline,navy,'none');
      tint.setAttribute('fill-opacity',.16);tint.setAttribute('pointer-events','none');tint.dataset.selection='';
      outline(roomOutline);
    }
    if(roof==='gable' && ['all','loft'].includes(model.section)) {
      for(const x of [0,length]) {
        const peak=p(x,width/2,height+rise);
        face([p(x,0,height),peak,p(x,width,height)],'#b4d9ed','none').setAttribute('fill-opacity',.13);
        for(const y of [0,width]) line(p(x,y,height),peak,'#849bad',1.25);
      }
      line(p(0,width/2,height+rise),p(length,width/2,height+rise),'#688299',1.35,'7 3');
    }
  } else {
    gable(nearX);
    longWall(nearY);
    // The folded verge sits just outside the gable, casting a thin shadow over the cladding.
    const trim=Math.min(height*.045,width*.018,length*.012);
    const outerX=nearX===0?-trim:length+trim;
    for(let i=1;i<folds.length;i++) {
      const a=folds[i-1], b=folds[i];
      face([p(outerX,a,top(a)),p(outerX,b,top(b)),p(outerX,b,top(b)-trim),p(outerX,a,top(a)-trim)],rendered?tone(roofHex,.6):'#5a7591','#8fa7bb',.65);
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
  if(steelView) axes(false);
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
    handles=groundDims?{length:middle(p(0,dimY),p(length,dimY)),width:middle(p(dimX,0),p(dimX,width)),height:middle(p(nearX,heightY),p(nearX,heightY,height)),...(handlesRoof?{roof:handlesRoof}:{})}:
      {length:anchor(base,oppositeX,0,24),width:anchor(base,oppositeY,0,24),height:anchor(p(...end),p(...end,height),16,0)};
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
  drawing.replaceChildren(art);
  const onRoof=(sx,sy)=>roofShapes.some(poly=>{
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>sy)!==(yj>sy) && sx<(xj-xi)*(sy-yi)/(yj-yi)+xi) hit=!hit;}
    return hit;
  });
  return {scale,left:ox,top:oy,handles,away,body,toWall,onRoof,wallCentre,walls:visibleWalls};
}
