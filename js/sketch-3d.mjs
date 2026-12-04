// The 3D model view: ferroGeometry.scene() solids drawn with three.js, orbit controls, drawn on demand. Loaded on click only.
// Geometry is z up in metres; the world group turns it into three.js's y up: (x, y, z) -> (x, z, y). That is the mirror image of
// the usual right-handed turn, on purpose: the sketch's own plan and 3D view have y running down the page, and so does this.
import * as T from './vendor/three-r180-view.min.mjs';

const EPS=1e-6, HALF_PI=Math.PI/2;
const SKY='#dfecf9', STEEL='#5b6f86', SLABS=new Set(['deck','loft','floor','partition']);
const ON={polygonOffsetFactor:1,polygonOffsetUnits:1}, OVER={polygonOffsetFactor:-1,polygonOffsetUnits:-1};

export function mount(container, scene, {roof=true}={}) {
  const materials=new Map(), geometries=[];
  const mat=(kind,color,extra={})=>{
    const key=kind+color+JSON.stringify(extra);
    if(!materials.has(key)) materials.set(key,kind==='line'?new T.LineBasicMaterial({color,transparent:true,opacity:.45,...extra})
      :kind==='basic'?new T.MeshBasicMaterial({color})
      // Faces are pushed back a little so the dark edges win where they lie on them; walls and roofs (ON) less than the slabs
      // and partitions that touch them, and the base wall is pulled forward (OVER) onto the wall it stands in.
      :new T.MeshLambertMaterial({color,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2,...extra}));
    return materials.get(key);
  };
  const geo=g=>{geometries.push(g);return g;};

  const root=new T.Group(), world=new T.Group();
  world.rotation.x=-HALF_PI;world.scale.y=-1;
  root.add(world);
  const roofParts=[], shellParts=[], slabParts=[], steelParts=[];

  function edges(parent,g,roofPart) {
    const lines=new T.LineSegments(geo(new T.EdgesGeometry(g,30)),mat('line','#4d5d6e'));
    parent.add(lines);
    if(roofPart) roofParts.push(lines);
  }

  // A wall: its outline with the holes cut out, extruded inward from the wall line, in a frame whose x runs along the wall.
  function wallFrame(solid,centre) {
    const [ax,ay]=solid.a, [bx,by]=solid.b, len=Math.hypot(bx-ax,by-ay)||1;
    const dx=(bx-ax)/len, dy=(by-ay)/len;
    // Right of the way a→b is (dy,-dx); the wall goes inward, to whichever side the building's middle is.
    const inward=((centre[0]-ax)*dy+(centre[1]-ay)*-dx)>0?-1:1;
    const frame=new T.Group();
    frame.position.set(ax,ay,0);
    frame.rotation.z=Math.atan2(dy,dx);
    return {frame,side:inward};
  }
  function shapeOf(solid) {
    const pts=solid.outline.map(p=>p.slice());
    const low=solid.holes.filter(h=>h.z0<=EPS).sort((p,q)=>p.t0-q.t0);
    const shape=new T.Shape();
    shape.moveTo(pts[0][0],pts[0][1]);
    for(const h of low) {
      shape.lineTo(h.t0,0);shape.lineTo(h.t0,h.z1);shape.lineTo(h.t1,h.z1);shape.lineTo(h.t1,0);
    }
    for(let i=1;i<pts.length;i++) shape.lineTo(pts[i][0],pts[i][1]);
    shape.closePath();
    for(const h of solid.holes.filter(h=>h.z0>EPS)) {
      const hole=new T.Path();
      hole.moveTo(h.t0,h.z0);hole.lineTo(h.t1,h.z0);hole.lineTo(h.t1,h.z1);hole.lineTo(h.t0,h.z1);hole.closePath();
      shape.holes.push(hole);
    }
    return shape;
  }
  function addWall(parent,solid,centre) {
    const {frame,side}=wallFrame(solid,centre);
    const g=geo(new T.ExtrudeGeometry(shapeOf(solid),{depth:solid.thickness,bevelEnabled:false,steps:1}));
    const mesh=new T.Mesh(g,mat('mesh',solid.color,ON));
    // Shape x,y stand up as t,z; the extrusion runs toward -y of the frame, so move it to the inward side.
    mesh.rotation.x=HALF_PI;
    mesh.position.y=side>0?solid.thickness:0;
    frame.add(mesh);
    edges(mesh,g,false);
    parent.add(frame);
    shellParts.push(frame);
    return {frame,side};
  }
  function addOpening(parent,solid,wallInfo,thickness) {
    const w=solid.t1-solid.t0, h=solid.z1-solid.z0, glass=solid.type==='window';
    const depth=glass?.03:Math.max(.05,thickness*.6);
    const m=new T.Mesh(geo(new T.BoxGeometry(w,depth,h)),glass
      ?mat('mesh',solid.color,{transparent:true,opacity:.5,depthWrite:false})
      :mat('mesh',solid.color));
    m.position.set(solid.t0+w/2,wallInfo.side*thickness/2,solid.z0+h/2);
    wallInfo.frame.add(m);
  }
  function addRoof(parent,solid) {
    const p=solid.points, g=geo(new T.BufferGeometry());
    g.setAttribute('position',new T.Float32BufferAttribute(p.flat(),3));
    g.setIndex([0,1,2,0,2,3]);
    g.computeVertexNormals();
    const mesh=new T.Mesh(g,mat('mesh',solid.color,{side:T.DoubleSide,...ON}));
    parent.add(mesh);roofParts.push(mesh);
    edges(parent,g,true);
  }
  function addBox(parent,s) {
    const [x0,y0,z0]=s.min, [x1,y1,z1]=s.max;
    const m=new T.Mesh(geo(new T.BoxGeometry(x1-x0,y1-y0,z1-z0)),mat('mesh',s.color,s.role==='base'?OVER:{}));
    m.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);
    parent.add(m);
    if(s.role==='base' || s.role==='wing') shellParts.push(m);
    else if(SLABS.has(s.role)) slabParts.push(m);
  }
  // A flight is a row of treads climbing from z0 to z1 in the direction up; every tread is a block one riser thick or more.
  function addFlight(parent,s) {
    const n=Math.max(1,s.steps|0), rise=(s.z1-s.z0)/n, along=s.up[0]==='x'?s.w:s.d, run=along/n, sign=s.up[1]==='+'?1:-1;
    const thick=Math.max(rise,.12);
    for(let i=0;i<n;i++) {
      const top=s.z0+rise*(i+1);
      const [bw,bd]=s.up[0]==='x'?[run,s.d]:[s.w,run];
      const m=new T.Mesh(geo(new T.BoxGeometry(bw,bd,thick)),mat('mesh','#a9bccf'));
      const from=sign>0?i*run:along-(i+1)*run;
      const cx=s.x+(s.up[0]==='x'?from+run/2:s.w/2), cy=s.y+(s.up[0]==='x'?s.d/2:from+run/2);
      m.position.set(cx,cy,top-thick/2);
      parent.add(m);
    }
  }

  for(const body of scene.bodies) {
    const group=new T.Group();
    group.position.set(body.origin[0],body.origin[1],0);
    group.rotation.z=(body.turn||0)*HALF_PI;
    world.add(group);
    const walls=body.solids.filter(s=>s.kind==='wall'), xs=walls.flatMap(w=>[w.a[0],w.b[0]]), ys=walls.flatMap(w=>[w.a[1],w.b[1]]);
    const centre=walls.length?[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2]:[0,0];
    const infos=new Map();
    for(const s of body.solids) {
      if(s.kind==='wall') infos.set(s.wall,addWall(group,s,centre));
      else if(s.kind==='roof') addRoof(group,s);
      else if(s.kind==='box') addBox(group,s);
      else if(s.kind==='flight') addFlight(group,s);
    }
    if(body.steel && body.steel.length) {
      const g=geo(new T.BufferGeometry());
      g.setAttribute('position',new T.Float32BufferAttribute(ferroSteel.mesh(body.steel),3));
      g.computeVertexNormals();
      const mesh=new T.Mesh(g,mat('mesh',STEEL,{polygonOffset:false}));
      mesh.visible=false;
      group.add(mesh);steelParts.push(mesh);
    }
    for(const s of body.solids) if(s.kind==='opening' && infos.has(s.wall)) addOpening(group,s,infos.get(s.wall),.1);
  }

  const b=scene.bounds, cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2, cz=b.z1/2;
  const diag=Math.max(5,Math.hypot(b.x1-b.x0,b.y1-b.y0,b.z1));

  // Ground around the building so it does not float in the sky.
  const field=new T.Mesh(geo(new T.PlaneGeometry(diag*10,diag*10)),mat('basic','#eaf1f8'));
  field.rotation.x=-HALF_PI;field.position.set(cx,-.12,cy);
  root.add(field);

  const three=new T.Scene();
  three.background=new T.Color(SKY);
  three.add(root);
  three.add(new T.HemisphereLight('#ffffff','#aab6c2',2.1));
  const sun=new T.DirectionalLight('#ffffff',1.7);
  sun.position.set(cx-diag*.7,diag*1.2,cy+diag*.8);
  sun.target.position.set(cx,0,cy);
  three.add(sun,sun.target);

  const camera=new T.PerspectiveCamera(40,1,diag/200,diag*40);
  const renderer=new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  const canvas=renderer.domElement;
  canvas.style.touchAction='none';canvas.style.display='block';
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','3D-modell av bygget. Dra for å snu den, klyp for å zoome.');
  container.appendChild(canvas);

  const controls=new T.OrbitControls(camera,canvas);
  controls.enableDamping=true;
  controls.dampingFactor=.08;
  controls.target.set(cx,cz,cy);
  controls.maxPolarAngle=Math.PI/2-.05;
  controls.minDistance=diag*.3;
  controls.maxDistance=diag*4;
  controls.screenSpacePanning=false;

  // Start from the near corner of the sketch's own 3D view, about 30 degrees up.
  let aspect=1;
  function place(width,height) {
    aspect=width/height;
    const fit=diag*1.5/Math.max(.6,Math.min(1,aspect));
    const el=Math.PI/6, hx=-.6, hy=.8;
    camera.position.set(cx+fit*Math.cos(el)*hx,cz+fit*Math.sin(el),cy+fit*Math.cos(el)*hy);
    controls.update();
  }

  let raf=0, dead=false;
  function render() {renderer.render(three,camera);}
  function schedule() {if(!raf && !dead) raf=requestAnimationFrame(frame);}
  function frame() {
    raf=0;
    if(dead) return;
    // update() fires «change» (and so schedules the next frame) only while the camera is still moving.
    controls.update();
    render();
  }
  controls.addEventListener('change',schedule);

  let sized=false;
  function resize() {
    const w=container.clientWidth, h=container.clientHeight;
    if(w<2 || h<2) return;
    renderer.setSize(w,h);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    if(!sized) {sized=true;place(w,h);}
    schedule();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(container);

  let notice=null;
  const lost=e=>{
    e.preventDefault();
    if(notice) return;
    notice=document.createElement('p');
    notice.className='model3d-msg';
    notice.textContent='3D-visningen stoppet. Gå tilbake til skissen og åpne den på nytt.';
    container.appendChild(notice);
  };
  canvas.addEventListener('webglcontextlost',lost);

  let roofWanted=roof;
  function setRoof(show) {
    roofWanted=!!show;
    for(const part of roofParts) part.visible=roofWanted && !steelOn;
    schedule();
  }
  // Steel view: the frame alone, walls, roof, openings and base hidden, slabs and partitions faint.
  let steelOn=false;
  const faint=new Map();
  function setSteel(show) {
    steelOn=!!show;
    for(const p of steelParts) p.visible=steelOn;
    for(const p of shellParts) p.visible=!steelOn;
    for(const p of slabParts) {
      if(!faint.has(p)) faint.set(p,p.material);
      p.material=steelOn?ghost(faint.get(p)):faint.get(p);
    }
    setRoof(roofWanted);
    schedule();
  }
  const ghosts=new Map();
  function ghost(base) {
    if(!ghosts.has(base)) {const g=base.clone();g.transparent=true;g.opacity=.35;g.depthWrite=false;ghosts.set(base,g);}
    return ghosts.get(base);
  }
  setRoof(roof);
  resize();
  schedule();

  function dispose() {
    if(dead) return;
    dead=true;
    if(raf) cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener('webglcontextlost',lost);
    controls.removeEventListener('change',schedule);
    controls.dispose();
    for(const g of geometries) g.dispose();
    for(const m of materials.values()) m.dispose();
    for(const m of ghosts.values()) m.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    notice?.remove();
  }
  return {setRoof,setSteel,dispose};
}
