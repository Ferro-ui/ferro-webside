// Section A–A of one building part: a cut across the width at x along the length, looking towards Bakre gavl (+x).
// Plain primitives in the part's own metres, points [y, z] (y across from Langside B, z up from OK ferdig gulv); the sheet
// turns them so Langside A (y = width) is on the left, as seen when looking towards Bakre gavl. Each primitive:
// {type: 'line' | 'poly' | 'polyline', points, pen: 'cut' | 'visible' | 'thin' | 'hidden', fill?, hatch?, key?}
// fill: 'white' (a cut part covers what lies behind it); hatch: 'concrete' | 'insulation' (with axis and thick, the strip it
// zigzags along) | 'earth' (tufts under a terrain line). Hatching is drawn by the printed sheet in paper units.
// Pure, deterministic, no DOM. Needs ferroOpenings, ferroRooms and ferroSteel.
const ferroSection=(()=>{
  const EPS=1e-6;
  const WALL=.15, ROOF=.25, SLAB=.15, BASE=.3, TERRAIN=3, DECK=.15, INNER=.1;
  const levelText=z=>Math.abs(z)<5e-4?'±0,000':(z>0?'+':'−')+Math.abs(z).toFixed(3).replace('.',',');
  const roofAt=(m,y)=>{
    const H=m.height, rise=ferroOpenings.rise(m), W=m.width;
    return m.roof==='gable'?H+rise*(1-Math.abs(2*y/W-1)):m.roof==='mono'?H+rise*y/W:H;
  };
  // The roof line from y0 to y1 (straight past the walls), with the ridge between when there is one.
  const roofLine=(m,y0,y1)=>(m.roof==='gable'?[y0,m.width/2,y1]:[y0,y1]).map(y=>[y,roofAt(m,y)]);
  // The frame seen from the cut: the first frame line at or past x, towards Bakre gavl.
  function frameAt(members,x) {
    const xs=[...new Set(members.filter(s=>s.kind==='column' || s.kind==='chord' || s.kind==='rafter').map(s=>s.a[0]))].sort((a,b)=>a-b);
    if(!xs.length) return null;
    return xs.find(v=>v>=x-EPS) ?? xs.at(-1);
  }
  // A member's band in the section plane: its centre line from a to b, depth d across it.
  function band(a,b,d) {
    const dy=b[1]-a[1], dz=b[2]-a[2], len=Math.hypot(dy,dz) || 1, ny=-dz/len*d/2, nz=dy/len*d/2;
    return [[a[1]+ny,a[2]+nz],[b[1]+ny,b[2]+nz],[b[1]-ny,b[2]-nz],[a[1]-ny,a[2]-nz]];
  }
  function section(model,x) {
    const m={...model,rooms:model.rooms || [],openings:model.openings || [],parts:model.parts || {}};
    const W=m.width, H=m.height, out=[], base=ferroOpenings.hasBase(m), bTop=ferroOpenings.base.top, bBelow=ferroOpenings.base.below;
    if(!Number.isFinite(x)) x=m.length/2;
    const at=y=>roofAt(m,y);
    // Terrain on both sides, 3 m out.
    out.push({type:'line',points:[[-WALL-TERRAIN,0],[-WALL,0]],pen:'visible',hatch:'earth',key:'terrain'});
    out.push({type:'line',points:[[W+WALL,0],[W+WALL+TERRAIN,0]],pen:'visible',hatch:'earth',key:'terrain'});
    // The floor slab, between the base walls when there are any.
    const s0=base?BASE-WALL:-WALL, s1=base?W-(BASE-WALL):W+WALL;
    out.push({type:'poly',points:[[s0,0],[s1,0],[s1,-SLAB],[s0,-SLAB]],pen:'cut',fill:'white',hatch:'concrete',key:'slab'});
    // Concrete base walls (brystning), outer face flush with the sandwich wall.
    const foot=base?bTop:0;
    if(base) for(const [o,i] of [[-WALL,BASE-WALL],[W+WALL,W-(BASE-WALL)]]) {
      const a=Math.min(o,i), b=Math.max(o,i);
      out.push({type:'poly',points:[[a,-bBelow],[b,-bBelow],[b,bTop],[a,bTop]],pen:'cut',fill:'white',hatch:'concrete',key:'base'});
    }
    // Sandwich walls outside the steel line, from the base (or the floor) up under the roof.
    for(const [o,i] of [[-WALL,0],[W+WALL,W]]) {
      const pts=[[i,foot],[i,at(i)],[o,at(o)],[o,foot]];
      const mid=(o+i)/2;
      out.push({type:'poly',points:pts,pen:'cut',fill:'white',hatch:'insulation',axis:[[mid,foot],[mid,Math.min(at(o),at(i))]],thick:WALL,key:'wall'});
    }
    // The roof build-up above the roof line, past the wall faces.
    const line=roofLine(m,-WALL,W+WALL);
    const top=line.map(([y,z])=>[y,z+ROOF/Math.cos(Math.atan(Math.abs(slopeAt(m,y))))]);
    const outerRoof=[...line,...top.slice().reverse()];
    for(let k=0;k<line.length-1;k++) {
      // One strip per roof plane, so its zigzag follows the slope.
      const a=line[k], b=line[k+1], ta=top[k], tb=top[k+1];
      const ma=[(a[0]+ta[0])/2,(a[1]+ta[1])/2], mb=[(b[0]+tb[0])/2,(b[1]+tb[1])/2];
      out.push({type:'poly',points:[a,b,tb,ta],pen:'thin',fill:'white',hatch:'insulation',axis:[ma,mb],thick:ROOF,key:'roof'});
    }
    out.push({type:'poly',points:outerRoof,pen:'cut',key:'roofOutline'});

    // Floors of rooms cut by the section: upper storeys and mezzanines as a slab band, inner walls as thin double lines.
    const allowed=m.rooms.filter(r=>ferroRooms.allowed(m,r.level) && r.x<=x+EPS && r.x+r.w>=x-EPS);
    const edge=y=>y>.3 && y<W-.3;
    for(const r of allowed) {
      const y0=Math.max(0,r.y), y1=Math.min(W,r.y+r.d);
      if(r.level==='deck' || r.level==='second' || r.level==='third') {
        const zf=ferroRooms.floorHeight(m,r.level,r);
        if(Number.isFinite(zf)) out.push({type:'poly',points:[[y0,zf],[y1,zf],[y1,zf-DECK],[y0,zf-DECK]],pen:'cut',fill:'white',hatch:'concrete',key:r.level==='deck'?'deck':'floor'});
      }
      if(r.level==='ground' || r.level==='second' || r.level==='third') {
        const z0=ferroRooms.floorHeight(m,r.level,r), h=ferroRooms.roomHeight(m,r);
        if(!Number.isFinite(z0) || !Number.isFinite(h)) continue;
        for(const y of [r.y,r.y+r.d]) if(edge(y)) {
          const z1=Math.min(z0+h,at(y)-.3);
          out.push({type:'poly',points:[[y-INNER/2,z0],[y+INNER/2,z0],[y+INNER/2,z1],[y-INNER/2,z1]],pen:'thin',fill:'white',key:'innerWall'});
        }
      }
    }

    // The steel of the frame seen from the cut.
    const members=typeof ferroSteel!=='undefined'?ferroSteel.members(m):[];
    const fx=frameAt(members,x);
    const near=v=>fx!==null && Math.abs(v-fx)<.01;
    for(const s of members) {
      if(!near(s.a[0]) || !near(s.b[0])) continue;
      if(s.kind==='column' || s.kind==='gableColumn' || s.kind==='deckColumn') {
        const y=s.a[1], h=s.depth/2, z0=Math.min(s.a[2],s.b[2]), z1=Math.max(s.a[2],s.b[2]);
        out.push({type:'line',points:[[y-h,z0],[y-h,z1]],pen:'visible',key:'column'});
        out.push({type:'line',points:[[y+h,z0],[y+h,z1]],pen:'visible',key:'column'});
        out.push({type:'line',points:[[y-h,z1],[y+h,z1]],pen:'visible',key:'column'});
      } else if(s.kind==='web') {
        out.push({type:'line',points:[[s.a[1],s.a[2]],[s.b[1],s.b[2]]],pen:'visible',key:s.role==='diagonal'?'diagonal':'vertical'});
      } else if(s.kind==='chord' || s.kind==='rafter' || s.kind==='beam' || s.kind==='deckBeam') {
        if(Math.abs(s.a[1]-s.b[1])<EPS && Math.abs(s.a[2]-s.b[2])<EPS) continue;
        out.push({type:'poly',points:band(s.a,s.b,s.depth),pen:'visible',key:s.kind==='chord'?'chord':s.kind==='rafter'?'beam':'floorBeam'});
      }
    }
    return out;
  }
  function slopeAt(m,y) {
    const rise=ferroOpenings.rise(m), W=m.width;
    return m.roof==='gable'?(y<W/2?2*rise/W:-2*rise/W):m.roof==='mono'?rise/W:0;
  }
  // The roof steel's lowest underside over the floor: the clear height under the trusses or beams (metres), or null.
  function clearHeight(model) {
    const list=typeof ferroSteel!=='undefined'?ferroSteel.members({...model,rooms:model.rooms || []}):[];
    const main=list.filter(s=>s.kind==='chord' || (s.kind==='rafter' && s.role==='main'));
    const roof=main.length?main:list.filter(s=>s.kind==='rafter');
    if(!roof.length) return null;
    return Math.min(...roof.flatMap(s=>[s.a[2],s.b[2]].map(z=>z-s.depth/2)));
  }
  // Level marks for the section: [{z, caption}] from the bottom up.
  function levels(model) {
    const rise=ferroOpenings.rise(model), H=model.height, out=[];
    if(ferroOpenings.hasBase(model)) out.push({z:-ferroOpenings.base.below,caption:'UK brystning '+levelText(-ferroOpenings.base.below)});
    out.push({z:0,caption:'OK ferdig gulv '+levelText(0)});
    if(ferroOpenings.hasBase(model)) out.push({z:ferroOpenings.base.top,caption:'OK brystning '+levelText(ferroOpenings.base.top)});
    if(model.roof==='gable') out.push({z:H,caption:'Gesims '+levelText(H)},{z:H+rise,caption:'Møne '+levelText(H+rise)});
    else if(model.roof==='mono') out.push({z:H,caption:'Lav gesims '+levelText(H)},{z:H+rise,caption:'Høy gesims '+levelText(H+rise)});
    else out.push({z:H,caption:'Gesims '+levelText(H)});
    return out;
  }
  return {section,levels,clearHeight,frameAt,levelText,roofAt,WALL,ROOF,SLAB};
})();
