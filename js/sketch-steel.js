// The steel frame of a building part, sized the way Ferro builds (calibrated on their own IFC models, rules v2).
// One building has two kinds of frame lines. The intermediate frames carry the roof over the whole width: one heavy IPE
// beam up to 12 m, a truss above that (raised bottom chord on a steep gable, a Warren truss without verticals otherwise),
// or IPE rafters on inner column lines where the use wants columns (shop, office) or the visitor asked for them.
// The gable lines always stand on square hollow columns no more than 6 m apart (they are the wind columns too) under IPE
// rafters. A storey building has floor beams on every frame. No haunches, no bracing, no purlins.
// Members are plain data in the part's own frame (x along the length from Fremre gavl, y across from Langside B, z up), centre
// lines with the profile's depth and width, kept inside the building. lines() gives the frame and column lines the axes follow.
// mesh() turns members into triangles. Pure, deterministic, no DOM.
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
    SHS80x5:row('S',80,80,11),SHS100x5:row('S',100,100,14.2),SHS120x5:row('S',120,120,17.8),SHS150x6:row('S',150,150,26.4),
    SHS150x8:row('S',150,150,34),SHS180x8:row('S',180,180,41.9),SHS200x8:row('S',200,200,46.9),SHS200x10:row('S',200,200,57),
    SHS250x10:row('S',250,250,72.7),
    T120:row('T',120,120,15.5),T140:row('T',140,140,19.5)
  };
  // Every ratio in one place.
  const RULES={
    // Column by wall height: [max H, profile], the last one is a guess.
    columns:[[4.5,'SHS100x5'],[7.5,'SHS150x6'],[9,'SHS150x8'],[Infinity,'SHS200x8']],
    wind:[[6,'T120'],[Infinity,'T140']],
    windSpan:6.5,         // a gable span over this between column lines gets T wind columns
    clearBeam:12,         // up to this width one IPE beam spans wall to wall, above it a truss
    beamRatio:22,         // that beam is at least span/22 deep
    beams:['IPE200','IPE240','IPE270','IPE300','IPE330','IPE360','IPE400','IPE450','IPE500','IPE550','IPE600'],
    multiSpan:7.5,        // span between inner column lines when columns are wanted
    shopSpan:9,           // the same for a shop or an office
    shops:['Butikk','Kontor'],
    maxSpan:6.5,          // storey buildings only: longest floor span, inner lines are added to keep it
    storeySingleSpan:7.5, // a storey building gets an inner line above this width
    smallSpacing:3,       // frame spacing of a small building
    smallWidth:8, smallHeight:4.5,
    // Roof beam on columns by tributary area (span x frame spacing): [max m2, IPE].
    rafters:[[22,'IPE200'],[28,'IPE240'],[32,'IPE270'],[36,'IPE300'],[45,'IPE330'],[55,'IPE360'],[Infinity,'IPE400']],
    steps:['IPE200','IPE240','IPE270','IPE300','IPE330','IPE360','IPE400'],
    eave:'SHS100x5',
    // Trusses (Strømstadveien: raised bottom chord, 1:11; Ulefoss: Warren without verticals, 1:14).
    trussPanel:2.2,       // panel length along the top chord, an even number of panels
    raisedPitch:10,       // a gable at least this steep gets a raised bottom chord (degrees)
    raisedDepth:11,       // depth at the ridge = width / 11
    warrenDepth:14,       // mean depth = width / 14
    heelDepth:18,         // depth at the low heel at least width / 18
    trussShare:.45,       // a truss never takes more than this share of the wall height
    truss:[[20,{top:'HEA160',bottom:'HEA140',web:'SHS100x5'}],[30,{top:'SHS200x8',bottom:'SHS200x8',web:'SHS120x5'}],
      [Infinity,{top:'SHS250x10',bottom:'SHS200x10',web:'SHS150x6'}]],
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
  // The clear-span beam: span/22 deep, IPE600 at most.
  const clearBeam=span=>RULES.beams.find(p=>PROFILES[p].h/1000>=span/RULES.beamRatio-EPS) || 'IPE600';

  const live=m=>m && m.existing!==true && Number.isFinite(m.length) && Number.isFinite(m.width) && Number.isFinite(m.height) && m.length>0 && m.width>0 && m.height>0;
  const rooms=m=>{
    const list=m.rooms || [], stuck=ferroRooms.misfits({...m,rooms:list});
    return list.filter(r=>ferroRooms.allowed(m,r.level) && !stuck.has(r.id));
  };
  // storey: a second floor over most of the footprint. beam: one IPE over the width. truss: a truss over the width.
  // multispan: IPE rafters on inner column lines (a shop or an office, or the visitor wants columns: openSpan false).
  function system(model) {
    if(!live(model)) return null;
    const m={...model,rooms:model.rooms || []}, upper=rooms(m).filter(r=>r.level==='second' || r.level==='third');
    const area=upper.filter(r=>r.level==='second').reduce((a,r)=>a+r.w*r.d,0);
    if(area>=RULES.storeyShare*m.length*m.width-EPS) return 'storey';
    if(m.width<=RULES.clearBeam+EPS) return 'beam';
    if(m.openSpan===true) return 'truss';
    if(m.openSpan===false || RULES.shops.includes(m.purpose)) return 'multispan';
    return 'truss';
  }
  const split=(v,n)=>Array.from({length:n+1},(_,i)=>v*i/n);
  // Column lines across the width of the intermediate frames.
  function across(m,sys) {
    if(sys==='beam' || sys==='truss') return [0,m.width];
    if(sys==='multispan') return split(m.width,Math.max(2,Math.ceil(m.width/(RULES.shops.includes(m.purpose)?RULES.shopSpan:RULES.multiSpan)-1e-9)));
    return m.width<=RULES.storeySingleSpan+EPS?[0,m.width]:split(m.width,Math.max(2,Math.ceil(m.width/RULES.maxSpan-1e-9)));
  }
  // Column lines across the gables: the frame grid (no more than 6 m apart) under a beam or a truss, else the inner lines.
  const gableLines=(m,sys)=>sys==='beam' || sys==='truss'?ferroFrame.grid(m).columns:across(m,sys);
  // Frame lines along the length: the grid, tighter for a small building.
  function along(m) {
    const grid=ferroFrame.grid(m).frames;
    if(ferroFrame.custom(m) || m.width>RULES.smallWidth+EPS || m.height>RULES.smallHeight+EPS) return grid;
    const n=Math.max(1,Math.ceil(m.length/RULES.smallSpacing-1e-9));
    return split(m.length,n);
  }
  // The structural lines the axes follow: frames along the length (numbers) and the column lines across (letters).
  // A truss or beam hall has its columns across only in the gables, so those are its letter lines.
  function lines(model) {
    const sys=system(model);
    if(!sys) return null;
    const m={...model,rooms:model.rooms || []};
    return {frames:along(m),columnLines:gableLines(m,sys).slice(),system:sys};
  }
  // ferroFrame.grid with its lines taken from the steel: the same shape, so the axis code can use either.
  function grid(model) {
    const l=lines(model);
    if(!l) return ferroFrame.grid(model);
    const {frames,columnLines:columns}=l;
    return {frames,columns,numbers:frames.map((at,i)=>({at,label:String(i+1)})),
      letters:columns.map((_,i)=>({at:columns[columns.length-1-i],label:ferroFrame.letter(i)}))};
  }
  // An even number of truss panels, each as near 2,2 m as it gets.
  function panels(W) {
    let best=2;
    for(let n=2;n<=200;n+=2) if(Math.abs(W/n-RULES.trussPanel)<Math.abs(W/best-RULES.trussPanel)-EPS) best=n;
    return best;
  }
  const trussProfiles=W=>pick(RULES.truss,W);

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
    const gys=gableLines(m,sys), gableSpan=Math.max(...gys.slice(1).map((y,i)=>y-gys[i]));
    // Roof beams: the intermediate frames by their span, the gables (half the load) one step lighter by the gable column spacing.
    const innerRaft=sys==='beam'?clearBeam(W):pick(RULES.rafters,maxSpan*maxBay), gableRaft=lighter(pick(RULES.rafters,gableSpan*maxBay));
    const tp=trussProfiles(W);
    const depthMax=Math.max(prof(innerRaft).h,prof(gableRaft).h,sys==='truss'?prof(tp.top).h:0)/1000;
    const floorHalf=sys==='storey'?Math.max(...[maxSpan,maxBay].map(n=>prof(pick(RULES.floor,n)).b/2000)):0;
    const trussHalf=sys==='truss'?Math.max(...[tp.top,tp.bottom,tp.web].map(n=>prof(n).b/2000)):0;
    // A truss web leans across the width: its box reaches half its depth past its end node.
    const webHalf=sys==='truss'?prof(tp.web).h/2000+.005:0;
    const yIn=Math.max(colHalf,depthMax*sin/2+.005,floorHalf,webHalf);
    const xIn=Math.max(colHalf,prof(innerRaft).b/2000,prof(gableRaft).b/2000,prof(windName).h/2000,floorHalf,trussHalf);
    const yAt=v=>Math.min(W-yIn,Math.max(yIn,v));
    const xs=lineX.map((x,i,a)=>i===0?xIn:i===a.length-1?L-xIn:x);
    // Centre line of a beam of this depth that lies under the roof plane.
    const under=(y,depth)=>roofAt(y)-depth/(2*cos);
    const underside=(y,depth)=>roofAt(y)-depth/cos;

    const rafters=(x,lines,name,role)=>{
      const d=prof(name).h/1000, pts=lines.map(yAt);
      for(let i=0;i<pts.length-1;i++) {
        let y0=pts[i], y1=pts[i+1];
        const stops=m.roof==='gable' && y0<W/2-EPS && y1>W/2+EPS?[y0,W/2,y1]:[y0,y1];
        for(let k=0;k<stops.length-1;k++) add('rafter',name,[x,stops[k],under(stops[k],d)],[x,stops[k+1],under(stops[k+1],d)],role);
      }
    };
    const feet=[];
    const column=(kind,name,x,y,topZ,role)=>{add(kind,name,[x,y,0],[x,y,r3(topZ)],role);if(kind==='column') feet.push([x,y]);};

    // A truss over the whole width on the frame at x, its edge columns stopping under the heel.
    const truss=x=>{
      const ct=prof(tp.top).h/1000, cb=prof(tp.bottom).h/1000, n=panels(W);
      const node=k=>yAt(W*k/n), zt=y=>roofAt(y)-ct/2/cos;
      const T=k=>[x,node(k),zt(node(k))];
      const cap=H*RULES.trussShare;
      if(m.roof==='gable' && slope>=RULES.raisedPitch*Math.PI/180-EPS) {
        // Raised bottom chord: flat at heel level near each wall, then up to W/11 under the ridge.
        const heel=(ct+cb)/2, zHeel=zt(yIn)-heel, half=n/2;
        const depth=Math.min(W/RULES.raisedDepth,cap), a=depth/Math.tan(slope);
        const ka=Math.max(1,Math.min(half-1,Math.round(a/(W/n))));
        const zRidge=Math.max(zHeel,zt(W/2)-depth);
        const zb=k=>{
          const d=Math.min(k,n-k);
          return d<=ka?zHeel:zHeel+(zRidge-zHeel)*(d-ka)/(half-ka);
        };
        const B=k=>[x,node(k),zb(k)];
        for(const y of [yAt(0),yAt(W)]) column('column',colName,x,y,zHeel-cb/2,'main');
        for(let k=0;k<n;k++) {add('chord',tp.top,T(k),T(k+1),'top');add('chord',tp.bottom,B(k),B(k+1),'bottom');}
        for(const k of [0,n]) add('web',tp.web,B(k),T(k),'vertical');
        for(let k=1;k<n;k++) if(zt(node(k))-zb(k)>.3) add('web',tp.web,B(k),T(k),'vertical');
        // Diagonals fall from the top chord towards the ridge.
        for(let k=0;k<half;k++) {
          if(zt(node(k))-zb(k+1)>.3) add('web',tp.web,T(k),B(k+1),'diagonal');
          if(zt(node(n-k))-zb(n-k-1)>.3) add('web',tp.web,T(n-k),B(n-k-1),'diagonal');
        }
        return;
      }
      // Warren without verticals: a flat bottom chord, the top chord on the roof; the heel sits on the columns.
      const low=Math.min(zt(yIn),zt(W-yIn)), extra=m.roof==='flat'?0:rise;
      const heelD=Math.min(cap,Math.max(W/RULES.heelDepth,W/RULES.warrenDepth-extra/2));
      const zb=low-heelD, B=k=>[x,yAt(W*(k+.5)/n),zb];
      for(const y of [yAt(0),yAt(W)]) column('column',colName,x,y,zt(y)-ct/2,'main');
      for(let k=0;k<n;k++) add('chord',tp.top,T(k),T(k+1),'top');
      add('chord',tp.bottom,B(0),B(n-1),'bottom');
      for(let k=0;k<n;k++) {add('web',tp.web,T(k),B(k),'diagonal');add('web',tp.web,B(k),T(k+1),'diagonal');}
    };

    // Main frames.
    xs.forEach((x,i)=>{
      const gable=i===0 || i===xs.length-1;
      if(gable) {
        const d=prof(gableRaft).h/1000;
        for(const y of gys.map(yAt)) column('column',colName,x,y,underside(y,d),'gable');
        rafters(x,gys,gableRaft,'gable');
        return;
      }
      if(sys==='truss') {truss(x);return;}
      const d=prof(innerRaft).h/1000;
      for(const y of ys.map(yAt)) column('column',colName,x,y,underside(y,d),'main');
      rafters(x,ys,innerRaft,'main');
    });

    // T wind columns in the gables: a span between column lines over 6,5 m (Bamble has 6,25 without) is split evenly.
    if(sys==='multispan' || sys==='storey') {
      const dg=prof(gableRaft).h/1000, wind=[];
      gys.slice(1).forEach((y1,i)=>{
        const y0=gys[i], n=Math.ceil((y1-y0)/RULES.windSpan-1e-9);
        for(let k=1;k<n;k++) wind.push(yAt(y0+(y1-y0)*k/n));
      });
      for(const x of [xs[0],xs[xs.length-1]]) for(const y of wind) column('gableColumn',windName,x,y,underside(y,dg),'wind');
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
    const mainCols=feet;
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
  return {PROFILES,RULES,system,lines,grid,members,mesh,weight};
})();
