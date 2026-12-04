// The steel frame of a building part, sized the way Ferro builds (calibrated on their own IFC models). Not loaded on the site yet: kept for the SVG Stålramme layer.
// square hollow columns, IPE roof beams with inner column lines so no span is over 6,5 m, T-section wind columns in the gables,
// no haunches, no bracing, no purlins. A truss over the whole width only when the part asks for a column-free span (openSpan).
// Members are plain data in the part's own frame (x along the length from Fremre gavl, y across from Langside B, z up), centre lines
// with the profile's depth and width, kept inside the building. mesh() turns members into triangles. Pure, deterministic, no DOM.
const ferroSteel=(()=>{
  const EPS=1e-6;
  const r3=n=>Math.round(n*1000)/1000;
  // Profiles: h and b in mm, kg/m. type: I = IPE/HEA/HEB, S = square hollow, T = T-section.
  const row=(type,h,b,kg)=>({type,h,b,kg});
  const PROFILES={
    IPE200:row('I',200,100,22.4),IPE240:row('I',240,120,30.7),IPE270:row('I',270,135,36.1),IPE300:row('I',300,150,42.2),
    IPE330:row('I',330,160,49.1),IPE360:row('I',360,170,57.1),IPE400:row('I',400,180,66.3),IPE450:row('I',450,190,77.6),
    IPE500:row('I',500,200,90.7),IPE550:row('I',550,210,106),IPE600:row('I',600,220,122),
    HEA140:row('I',133,140,24.7),HEA160:row('I',152,160,30.4),HEA180:row('I',171,180,35.5),HEA200:row('I',190,200,42.3),
    HEA220:row('I',210,220,50.5),HEA240:row('I',230,240,60.3),HEA260:row('I',250,260,68.2),HEA280:row('I',270,280,76.4),
    HEA300:row('I',290,300,88.3),HEB140:row('I',140,140,33.7),HEB160:row('I',160,160,42.6),HEB180:row('I',180,180,51.2),
    HEB200:row('I',200,200,61.3),HEB220:row('I',220,220,71.5),HEB240:row('I',240,240,83.2),HEB260:row('I',260,260,93),
    HEB300:row('I',300,300,117),
    SHS100x5:row('S',100,100,14.2),SHS120x5:row('S',120,120,17.8),SHS150x6:row('S',150,150,26.4),SHS150x8:row('S',150,150,34),
    SHS200x8:row('S',200,200,46.9),
    T120:row('T',120,120,15.5),T140:row('T',140,140,19.5)
  };
  // Every ratio in one place.
  const RULES={
    // Column by wall height: [max H, profile], the last one is a guess.
    columns:[[4.5,'SHS100x5'],[7.5,'SHS150x6'],[9,'SHS150x8'],[Infinity,'SHS200x8']],
    wind:[[6,'T120'],[Infinity,'T140']],
    maxSpan:6.5,          // longest roof beam span; inner column lines are added to keep it
    singleSpan:8,         // widths up to this are one span
    storeySingleSpan:7.5, // a storey building gets an inner line above this width
    smallSpacing:3,       // frame spacing of a small building
    smallWidth:8, smallHeight:4.5,
    // Roof beam by tributary area (span x frame spacing): [max m2, IPE].
    rafters:[[22,'IPE200'],[28,'IPE240'],[32,'IPE270'],[36,'IPE300'],[45,'IPE330'],[55,'IPE360'],[Infinity,'IPE400']],
    steps:['IPE200','IPE240','IPE270','IPE300','IPE330','IPE360','IPE400'],
    eave:'SHS100x5',
    trussDepth:12,        // truss depth = width / 12
    trussPanel:3,         // panel length along the truss
    trussChord:[[20,'SHS100x5'],[Infinity,'SHS150x6']], trussWeb:'SHS100x5',
    // Floor beams by span: [max span, profile].
    floor:[[3,'HEA140'],[4,'HEA160'],[5,'HEA180'],[6,'HEA200'],[Infinity,'HEB240']],
    secondaries:2.4, deckSpan:6, deckEdge:1.5, deckColumn:[[3.5,'SHS100x5'],[Infinity,'SHS150x6']], mainColumnNear:.3,
    steelBelowFloor:.1,   // top of floor steel under the floor surface
    storeyShare:.8        // a second storey over this share of the footprint makes it a storey building
  };
  const pick=(table,v)=>table.find(([max])=>v<=max+EPS)[1];
  // IPE for a secondary beam: at least span/22, at least IPE200.
  const secondary=span=>RULES.steps.find(p=>PROFILES[p].h/1000>=span/22-EPS) || 'IPE400';
  const lighter=p=>RULES.steps[Math.max(0,RULES.steps.indexOf(p)-1)];

  const live=m=>m && m.existing!==true && Number.isFinite(m.length) && Number.isFinite(m.width) && Number.isFinite(m.height) && m.length>0 && m.width>0 && m.height>0;
  const rooms=m=>{
    const list=m.rooms || [], stuck=ferroRooms.misfits({...m,rooms:list});
    return list.filter(r=>ferroRooms.allowed(m,r.level) && !stuck.has(r.id));
  };
  function system(model) {
    if(!live(model)) return null;
    const m={...model,rooms:model.rooms || []}, upper=rooms(m).filter(r=>r.level==='second' || r.level==='third');
    const area=upper.filter(r=>r.level==='second').reduce((a,r)=>a+r.w*r.d,0);
    if(area>=RULES.storeyShare*m.length*m.width-EPS) return 'storey';
    if(m.width<=RULES.singleSpan+EPS) return 'beam';
    return m.openSpan===true?'truss':'multispan';
  }
  const split=(v,n)=>Array.from({length:n+1},(_,i)=>v*i/n);
  // Column lines across the width.
  function across(m,sys) {
    if(sys==='truss') return [0,m.width];
    const single=sys==='storey'?RULES.storeySingleSpan:RULES.singleSpan;
    return m.width<=single+EPS?[0,m.width]:split(m.width,Math.max(2,Math.ceil(m.width/RULES.maxSpan-1e-9)));
  }
  // Frame lines along the length: the grid, tighter for a small building.
  function along(m) {
    const grid=ferroFrame.grid(m).frames;
    if(ferroFrame.custom(m) || m.width>RULES.smallWidth+EPS || m.height>RULES.smallHeight+EPS) return grid;
    const n=Math.max(1,Math.ceil(m.length/RULES.smallSpacing-1e-9));
    return split(m.length,n);
  }

  function members(model) {
    const sys=system(model);
    if(!sys) return [];
    const m={...model,rooms:model.rooms || [],parts:model.parts || {},openings:model.openings || []};
    const L=m.length, W=m.width, H=m.height, rise=ferroOpenings.rise(m);
    const out=[];
    const prof=name=>PROFILES[name];
    const add=(kind,profile,a,b,role,web)=>{
      const p=prof(profile), s={kind,profile,depth:p.h/1000,width:p.b/1000,a:a.map(r3),b:b.map(r3),role};
      if(web) s.web=web;
      out.push(s);
    };
    // Roof height above the wall top at y, and the slope.
    const roofAt=y=>m.roof==='gable'?H+rise*(1-Math.abs(2*y/W-1)):m.roof==='mono'?H+rise*y/W:H;
    const slope=m.roof==='gable'?Math.atan2(rise,W/2):m.roof==='mono'?Math.atan2(rise,W):0, cos=Math.cos(slope), sin=Math.sin(slope);
    const colName=pick(RULES.columns,H), colHalf=prof(colName).h/2000, windName=pick(RULES.wind,H);
    const lineX=along(m), maxBay=Math.max(...lineX.slice(1).map((x,i)=>x-lineX[i]));
    const ys=across(m,sys), maxSpan=Math.max(...ys.slice(1).map((y,i)=>y-ys[i]));
    // Roof beams: one profile for the inner frames, one step lighter in the gables.
    const innerRaft=pick(RULES.rafters,maxSpan*maxBay), gableRaft=lighter(innerRaft);
    const depthMax=prof(innerRaft).h/1000;
    const floorHalf=sys==='storey'?Math.max(...[maxSpan,maxBay].map(n=>prof(pick(RULES.floor,n)).b/2000)):0;
    const yIn=Math.max(colHalf,depthMax*sin/2+.005,floorHalf), xIn=Math.max(colHalf,prof(innerRaft).b/2000,prof(windName).h/2000,floorHalf);
    const yAt=v=>Math.min(W-yIn,Math.max(yIn,v));
    const xs=lineX.map((x,i,a)=>i===0?xIn:i===a.length-1?L-xIn:x);
    // Centre line of a beam of this depth that lies under the roof plane.
    const under=(y,depth)=>roofAt(y)-depth/(2*cos);
    const underside=(y,depth)=>roofAt(y)-depth/cos;
    const roofLines=sys==='truss'?[0,W]:ys;

    const rafters=(x,lines,name,role)=>{
      const d=prof(name).h/1000, pts=lines.map(yAt);
      for(let i=0;i<pts.length-1;i++) {
        let y0=pts[i], y1=pts[i+1];
        const stops=m.roof==='gable' && y0<W/2-EPS && y1>W/2+EPS?[y0,W/2,y1]:[y0,y1];
        for(let k=0;k<stops.length-1;k++) add('rafter',name,[x,stops[k],under(stops[k],d)],[x,stops[k+1],under(stops[k+1],d)],role);
      }
    };
    const column=(kind,name,x,y,topZ,role)=>add(kind,name,[x,y,0],[x,y,r3(topZ)],role);

    // Main frames.
    xs.forEach((x,i)=>{
      const gable=i===0 || i===xs.length-1, role=gable?'gable':'main';
      if(sys==='truss' && !gable) {
        const ch=pick(RULES.trussChord,W), c=prof(ch).h/1000, n=Math.max(2,2*Math.ceil(W/RULES.trussPanel/2-1e-9));
        const top=roofAt(m.roof==='mono'?W:W/2)-c/2, depth=W/RULES.trussDepth;
        const zb=Math.min(H-1.5*c,top-depth);
        const node=k=>yAt(W*k/n), zt=k=>roofAt(node(k))-c/2/cos;
        for(const y of [yAt(0),yAt(W)]) column('column',colName,x,y,zb-c/2,role);
        for(let k=0;k<n;k++) {
          add('chord',ch,[x,node(k),zt(k)],[x,node(k+1),zt(k+1)],'top');
          add('chord',ch,[x,node(k),zb],[x,node(k+1),zb],'bottom');
        }
        for(let k=1;k<n;k++) add('web',RULES.trussWeb,[x,node(k),zb],[x,node(k),zt(k)],'vertical');
        for(let k=0;k<n;k++) {
          const left=k<n/2;
          // Diagonals lean down towards the middle, so they are in compression.
          if(left) add('web',RULES.trussWeb,[x,node(k),zt(k)],[x,node(k+1),zb],'diagonal');
          else add('web',RULES.trussWeb,[x,node(k+1),zt(k+1)],[x,node(k),zb],'diagonal');
        }
        return;
      }
      const lines=gable && sys==='truss'?roofLines:ys, d=prof(gable?gableRaft:innerRaft).h/1000;
      for(const y of lines.map(yAt)) column('column',colName,x,y,underside(y,d),role);
      rafters(x,lines,gable?gableRaft:innerRaft,gable?'gable':'main');
    });

    // Gable wind columns on the frame grid, between the structural lines.
    const gableCols=sys==='truss'?[]:ys.map(yAt);
    const wind=ferroFrame.grid(m).columns.slice(1,-1).map(yAt).filter(y=>gableCols.every(c=>Math.abs(c-y)>=.8));
    const dg=prof(gableRaft).h/1000;
    for(const x of [xs[0],xs[xs.length-1]]) {
      for(const y of wind) column('gableColumn',windName,x,y,underside(y,dg),'wind');
    }
    if(sys==='truss') {
      // Under a truss the gable has no inner structural lines, so the wind columns carry the gable beam: rebuild it over them.
      const lines=[0,...ferroFrame.grid(m).columns.slice(1,-1),W];
      for(const x of [xs[0],xs[xs.length-1]]) rafters(x,lines,gableRaft,'gable');
    }

    // Eave beams between the frames, flush with the top of the wall.
    for(const y of [yIn,W-yIn]) {
      const half=prof(RULES.eave).h/2000;
      for(let i=0;i<xs.length-1;i++) add('eaveBeam',RULES.eave,[xs[i],y,roofAt(y)-half],[xs[i+1],y,roofAt(y)-half],'eave');
    }

    const floorSteel=zf=>zf-RULES.steelBelowFloor;
    // Floors of a storey building: beams along y on every frame, ties along x on every column line.
    if(sys==='storey') {
      const levels=['second','third'].filter(l=>rooms(m).some(r=>r.level===l));
      for(const level of levels) {
        const zf=floorSteel(ferroRooms.floorHeight(m,level));
        for(const x of xs) for(let i=0;i<ys.length-1;i++) {
          const name=pick(RULES.floor,ys[i+1]-ys[i]), d=prof(name).h/1000;
          add('beam',name,[x,yAt(ys[i]),zf-d/2],[x,yAt(ys[i+1]),zf-d/2],'floor');
        }
        for(const y of ys.map(yAt)) for(let i=0;i<xs.length-1;i++) {
          const name=pick(RULES.floor,xs[i+1]-xs[i]), d=prof(name).h/1000;
          add('beam',name,[xs[i],y,zf-d/2],[xs[i+1],y,zf-d/2],'tie');
        }
      }
    }

    // Mezzanine decks.
    const mainCols=[];
    for(const x of xs) for(const y of ys.map(yAt)) mainCols.push([x,y]);
    for(const r of rooms(m).filter(q=>q.level==='deck')) {
      const zf=floorSteel(ferroRooms.floorHeight(m,'deck',r));
      const lineSet=(lo,hi,inner)=>{
        const mid=inner.filter(v=>v-lo>=RULES.deckEdge-EPS && hi-v>=RULES.deckEdge-EPS), all=[lo,...mid,hi], out=[lo];
        for(let i=0;i<all.length-1;i++) {
          const len=all[i+1]-all[i], n=Math.max(1,Math.ceil(len/RULES.deckSpan-1e-9));
          for(let k=1;k<=n;k++) out.push(all[i]+len*k/n);
        }
        return out;
      };
      const gx=lineSet(r.x,r.x+r.w,xs.slice(1,-1)), gy=lineSet(r.y,r.y+r.d,ys.slice(1,-1));
      const dh=Math.max(...RULES.floor.map(f=>prof(f[1]).b/2000)), clampX=v=>Math.min(L-dh,Math.max(dh,v)), clampY=v=>Math.min(W-dh,Math.max(dh,v));
      const primDepth=Math.max(...gy.slice(1).map((v,i)=>prof(pick(RULES.floor,v-gy[i])).h/1000));
      const colTop=zf-primDepth;
      const colName2=pick(RULES.deckColumn,colTop);
      for(const x of gx) for(const y of gy) {
        const cx=clampX(x), cy=clampY(y);
        if(mainCols.some(([mx,my])=>Math.abs(mx-cx)<=RULES.mainColumnNear+EPS && Math.abs(my-cy)<=RULES.mainColumnNear+EPS)) continue;
        column('deckColumn',colName2,cx,cy,colTop,'deck');
      }
      // Primaries along y on each x line.
      for(const x of gx) for(let i=0;i<gy.length-1;i++) {
        const name=pick(RULES.floor,gy[i+1]-gy[i]), d=prof(name).h/1000;
        add('deckBeam',name,[clampX(x),clampY(gy[i]),zf-d/2],[clampX(x),clampY(gy[i+1]),zf-d/2],'primary');
      }
      // Secondaries along x between the primaries, at most 2,4 m apart across.
      const n=Math.max(1,Math.ceil(r.d/RULES.secondaries-1e-9));
      for(let k=0;k<=n;k++) {
        const y=clampY(r.y+r.d*k/n);
        for(let i=0;i<gx.length-1;i++) {
          const span=gx[i+1]-gx[i], name=secondary(span), d=prof(name).h/1000;
          add('deckBeam',name,[clampX(gx[i]),y,zf-d/2],[clampX(gx[i+1]),y,zf-d/2],'secondary');
        }
      }
    }
    return out;
  }

  // Triangles of a box with centre c and axes u, w, v (a right-handed set), half sizes h = [hu, hw, hv].
  function box(out,c,u,w,v,h) {
    const axes=[u,w,v], corner=(sa,sb,sc)=>[0,1,2].map(i=>c[i]+axes[0][i]*h[0]*sa+axes[1][i]*h[1]*sb+axes[2][i]*h[2]*sc);
    // Each face: outward axis k with sign s, and the other two axes in cyclic order so the quad runs counter-clockwise from outside.
    for(let k=0;k<3;k++) for(const s of [1,-1]) {
      const p=(k+1)%3, q=(k+2)%3;
      const at=(sp,sq)=>{const t=[0,0,0];t[k]=s;t[p]=sp;t[q]=sq;return corner(...t);};
      const quad=s>0?[at(-1,-1),at(1,-1),at(1,1),at(-1,1)]:[at(-1,-1),at(-1,1),at(1,1),at(1,-1)];
      for(const i of [0,1,2,0,2,3]) out.push(...quad[i]);
    }
  }
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
  // Positions of all triangles (x, y, z per vertex, three vertices per triangle, nothing shared) for a list of members.
  function mesh(list) {
    const out=[];
    for(const mem of list || []) {
      const p=PROFILES[mem.profile];
      if(!p) continue;
      const d=sub(mem.b,mem.a), len=Math.hypot(...d);
      if(len<EPS) continue;
      const u=d.map(v=>v/len), vertical=Math.abs(u[2])>.99;
      let w=mem.web || (vertical?[1,0,0]:[0,0,1]);
      w=sub(w,u.map(v=>v*dot(w,u)));
      if(Math.hypot(...w)<1e-6) w=vertical?[1,0,0]:[0,0,1], w=sub(w,u.map(v=>v*dot(w,u)));
      w=norm(w);
      const v=cross(u,w), c=mem.a.map((a,i)=>(a+mem.b[i])/2);
      const h=p.h/1000, b=p.b/1000, hu=len/2;
      const place=(off,hw,hv)=>box(out,c.map((x,i)=>x+w[i]*off),u,w,v,[hu,hw,hv]);
      if(p.type==='S') place(0,h/2,b/2);
      else if(p.type==='T') {
        const tf=h/10;
        place(-h/2+tf/2,tf/2,b/2);
        place(tf/2,(h-tf)/2,tf*.45);
      } else {
        const tf=h/20, tw=h/30;
        place(h/2-tf/2,tf/2,b/2);place(-(h/2-tf/2),tf/2,b/2);
        place(0,h/2-tf,tw/2);
      }
    }
    return out.map(r3);
  }
  const weight=list=>(list || []).reduce((a,m)=>a+Math.hypot(...sub(m.b,m.a))*(PROFILES[m.profile]?.kg || 0),0);
  return {PROFILES,RULES,system,members,mesh,weight};
})();
