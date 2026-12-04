// linked: a sketch from a link in an inquiry e-mail (js/sketch-link.js), or null.
ferroSketchLink.whenReady(linked => {
  const root = document.querySelector('#byggskisse');
  const drawing = root.querySelector('#sketch-drawing');
    const find = selector => root.querySelector(selector);
  const field = name => find('[name="'+name+'"]');
  const fmt = new Intl.NumberFormat('nb-NO', {maximumFractionDigits:2});
  const names = ferroRooms.uses;
  const scopeInputs=[...root.querySelectorAll('[name=scope]')];
  const roofNames={gable:'Saltak',mono:'Pulttak',flat:'Flatt tak'};
  const roomTypes=['Kontor','Møterom','Spiserom','Garderobe','WC','Teknisk rom','Bod','Lager','Verksted'];
  const dimensions = [['length','lengde'],['width','bredde'],['height','hoyde']];
  const state = {
    ...Object.fromEntries(dimensions.map(([prop,name])=>[prop,field(name).valueAsNumber])),
    parts:{},bays:null,roof:'gable',...ferroSketchState.envelope,cover:ferroSketchState.coverDefault,
    scope:[],comment:'',openings:[],rooms:[],
    // The concrete base wall (betongbrystning) at the foot of the outer walls: on unless the visitor takes it away.
    base:true
  };
  const key = 'ferro.sketch.v2';
  // A building is one or more parts (js/sketch-bodies.js). The part being edited, active, keeps its fields on state itself,
  // so every popover and drag works on it unchanged; the others wait in bodies until they are selected.
  // bodies[0] is the main building from step 1. Links and the summary read a canonical copy (exportState).
  const BODY_KEYS=['length','width','height','roof','ridgeRise','floor2','floor3','cover','wallColor','base','openings','rooms','parts','bays'];
  const bodies=[{id:1,turn:0,existing:false,attach:null}];
  let active=0;
  const choices = {roof:['gable','mono','flat']};
  // Optional CMS hook: an in-memory preview sketch replaces the visitor's own saved sketch.
  const preview = window.ferroSketchPreview;
  // Every visit and every reload starts from scratch: a sketch is kept only while the page is open.
  try { localStorage.removeItem(key); } catch {}
  const stored = () => null;
  try {
    // The same loader reads a CMS preview and a sketch from a link: unknown fields are ignored.
    // Older sketches may carry wall, roof and insulation choices and separate comments: see js/sketch-state.js.
    const raw = preview ? JSON.parse(JSON.stringify(preview.sketch)) : linked || stored();
    const saved = raw && ferroSketchState.migrate(raw);
    if (saved) {
      state.parts=ferroMassing.restore(saved.parts);
      if(Number.isFinite(saved.ridgeRise) && saved.ridgeRise>=.1 && saved.ridgeRise<=30) state.ridgeRise=saved.ridgeRise;
      for(const k of ['floor2','floor3']) if(floorOk(saved[k])) state[k]=saved[k];
      for (const [prop,name] of dimensions) {
        const input = field(name);
        input.value = saved[prop];
        if (input.validity.valid) state[prop] = input.valueAsNumber;
      }
      // Own bays along the length, kept only while they still add up.
      state.bays=ferroFrame.custom({length:state.length,bays:saved.bays});
      for (const [prop,options] of Object.entries(choices)) if (options.includes(saved[prop])) state[prop]=saved[prop];
      state.rooms=savedRooms(saved,state);
      // Older sketches marked automatic building-type suggestions with customOpenings:false; only manual openings are kept.
      state.openings=saved.customOpenings===false?[]:ferroOpenings.restore(saved,state);
      if(ferroColors.valid('wall',saved.wallColor)) state.wallColor=saved.wallColor;
      // Sketches from before the base wall have none saved: they get it, like a new sketch.
      state.base=saved.base!==false;
      state.cover=saved.cover;
      state.addition=saved.addition===true;
      for(const raw of ferroBodies.restore(saved.bodies,state)) bodies.push(restoreBody(raw));
      if (Array.isArray(saved.scope)) state.scope=scopeInputs.map(input=>input.value).filter(value=>saved.scope.includes(value));
      state.comment=saved.comment;
    }
  } catch { /* The editor also works without browser storage. */ }
  // A floor height of an upper storey set by the visitor (js/room-plan.js floorHeight): a number of metres, or nothing.
  function floorOk(v) {return Number.isFinite(v) && v>=1 && v<=30;}
  // Rooms of a part from a link: today's rectangles, or the zones of an older sketch as rooms where the old plan drew them.
  function savedRooms(raw,part) {
    if(Array.isArray(raw.rooms)) return ferroRooms.restore(raw.rooms,part);
    return ferroRooms.restore(ferroZones.toRooms({...raw,length:part.length,width:part.width,height:part.height,roof:part.roof}),part);
  }
  // A further part from a link or a migrated side wing: the same checks as the main building's fields.
  function restoreBody(raw) {
    const b={id:raw.id,turn:raw.turn,existing:raw.existing===true,attach:{...raw.attach},
      length:raw.length,width:raw.width,height:raw.height,roof:choices.roof.includes(raw.roof)?raw.roof:'flat',
      ridgeRise:Number.isFinite(raw.ridgeRise) && raw.ridgeRise>=.1 && raw.ridgeRise<=30?raw.ridgeRise:null,
      cover:ferroSketchState.cover(raw),wallColor:ferroColors.valid('wall',raw.wallColor)?raw.wallColor:state.wallColor,
      base:raw.base!==false,parts:ferroMassing.restore(raw.parts)};
    b.bays=raw.existing===true?null:ferroFrame.custom({length:b.length,bays:raw.bays});
    for(const k of ['floor2','floor3']) if(floorOk(raw[k])) b[k]=raw[k];
    b.rooms=b.existing?[]:savedRooms(raw,b);
    b.openings=ferroOpenings.restore({openings:Array.isArray(raw.openings)?raw.openings:[]},b);
    return b;
  }
  let layer='shell', level='ground', tilt=.49;
  function persist() {}
  let view='volume', angle=-.64, projection, drag=null;
  // pull: a measurement being pulled on the model (the chips Lengde, Bredde, Høyde). swallow: the click that ends a pull opens nothing.
  let pull=null, swallow=false;
  let section='all';
  for (const [prop,name] of dimensions) field(name).value=state[prop];
  field('ridgeRise').value=state.ridgeRise ?? '';
  for(const [v,label] of Object.entries(ferroOpenings.walls)) field('elevation').add(new Option(label,v));
  field('elevation').onchange=()=>render();
  let openingLayout, drawingModel, drawnInset=0, drawnWidth=0;
  for(const [v,label] of Object.entries(ferroOpenings.walls)) field('opWall').add(new Option(label,v));
  // What is selected on the model: null, {kind:'opening',group,copy}, {kind:'room',id} (a room of the active part) or
  // {kind:'stair',room,index} (a stair of the active part: the room it belongs to and its place in that room's list).
  let sel=null, placing=null;
  // stairGhost: where a dragged stair would go but does not fit. choosingStair: the + menu waits for a tap on the
  // platform that gets a new stair (the room ids that can take one).
  let stairGhost=null, choosingStair=null;
  // Where the visitor last worked with rooms: a new room goes in a free place near it.
  let lastWork={body:0,level:'ground',x:0,y:0};
  // The room that ran into a wall or another room on the last move, outlined in red while the drag goes on.
  let roomBlocked=null, roomGuides=null;
  // The lines a dragged room now lies on: edges of other rooms and the centre lines, not the outer walls.
  function snapGuides(r) {
    const out=[];
    for(const axis of ['x','y']) {
      const lo=axis==='x'?r.x:r.y, size=axis==='x'?r.w:r.d, span=axis==='x'?state.length:state.width;
      for(const t of ferroRooms.targets(state,state.rooms,r.id,axis)) {
        if(t.at<1e-6 || t.at>span-1e-6 || out.some(g=>g.axis===axis && Math.abs(g.at-t.at)<1e-6)) continue;
        if([lo,lo+size,...(t.centre?[lo+size/2]:[])].some(v=>Math.abs(v-t.at)<1e-6)) out.push({axis,at:t.at});
      }
    }
    return out;
  }
  const selectedText=name=>field(name).selectedOptions[0].text;
  // The roof height over a line across a gable roof, y metres from Langside B.
  const roofAt=(m,y)=>ferroRooms.ridgeRise(m)*(1-Math.abs(2*y/m.width-1));
  // withComment: false for the e-mail, which carries the comment in its own field.
  // A building of several parts is described part by part: the new parts with their own openings and rooms, the existing building last.
  function summary({withComment=true}={}) {
    const list=allBodies(), rects=ferroBodies.layout(list), several=list.length>1;
    const lines=['Byggtype: '+(state.purpose || 'Lager')];
    if(list.some(b=>b.existing)) lines.push('Tilbygg til eksisterende bygg');
    if(several) lines.push('Grunnflate, nye bygningsdeler: '+fmt.format(newArea())+' m²');
    list.forEach((b,i)=>{if(!b.existing) lines.push(...bodyLines(list,rects,i,several));});
    for(const [i,b] of list.entries()) if(b.existing) lines.push(bodyLabel(i)+' · '+fmt.format(b.length)+' × '+fmt.format(b.width)+' m · vegghøyde '+fmt.format(b.height)+' m · '+roofNames[b.roof]+' · '+standsAgainst(list,i));
    if(withComment && state.comment.trim()) lines.push('Kommentar: '+state.comment.trim());
    return lines.join('\n');
  }
  // Where a part stands: against which wall of which part, and how far from that wall's left corner.
  function standsAgainst(list,i) {
    const b=list[i], p=list.findIndex(q=>q.id===b.attach.to), r=ferroBodies.layout(list)[p], side=b.attach.side;
    const length=ferroBodies.along(b,side), span=ferroBodies.span(r,side);
    const left=side==='sideB' || side==='back'?span-length-b.attach.offset:b.attach.offset;
    return 'står mot '+lower(ferroOpenings.walls[side])+' av '+bodyIn(p)+', '+fmt.format(Math.round(left*100)/100)+' m fra venstre hjørne';
  }
  function bodyLines(list,rects,i,several) {
    const b=list[i], m={...state,...b};
    const layout=ferroOpenings.layout({...m,covered:ferroBodies.covered(list,rects,i)});
    const side=w=>ferroOpenings.walls[ferroBodies.globalSide(b.turn || 0,w)];
    const name=bodyLabel(i);
    const lines=several?[name+' · '+[b.length,b.width,b.height].map(n=>fmt.format(n)).join(' × ')+' m · '+roofNames[b.roof]+' · '+fmt.format(b.length*b.width)+' m²',
      ...(i?[name+' '+standsAgainst(list,i)]:[])]:
      [name+' · '+b.length+' × '+b.width+' m · '+fmt.format(b.length*b.width)+' m²','Vegghøyde '+fmt.format(b.height)+' m · '+roofNames[b.roof]];
    if(b.roof==='gable') lines.push('Fra raft til møne · '+fmt.format(ferroRooms.ridgeRise(m))+' m');
    if(!several || i===0) lines.push('Forespørsel: '+(state.scope.join(', ') || 'Avklares'));
    lines.push('Vegger · Sandwichpanel (SW)','Tak · '+ferroSketchState.covers[b.cover]);
    // A colour is mentioned only when the visitor picked one; the default is just how the sketch is painted.
    if(b.wallColor) lines.push('Farge vegg · '+ferroColors.name('wall',b.wallColor));
    lines.push('Sokkel · '+(b.base!==false?ferroOpenings.base.text:'Uten betongbrystning'));
    for(const g of b.openings) lines.push(ferroOpenings.types[g.type]+' · '+g.count+' stk. · '+fmt.format(g.width)+' × '+fmt.format(g.height)+' m · '+side(g.wall)+
      // Measured as the plan draws it: from the corner at the start of the wall, named by the wall that meets it there.
      (Number.isFinite(g.x)?' · '+fmt.format(Math.round(g.x*100)/100)+' m fra '+lower(side(g.wall.startsWith('side')?'front':'sideB')):'')+
      (Number.isFinite(g.sill)?(g.type==='window'?' · brystning ':' · terskel ')+fmt.format(g.sill)+' m':''));
    lines.push(...layout.issues);
    for(const part of ferroMassing.parts(m)){
      lines.push(ferroMassing.types[part.type]+' · '+side(part.side)+' · '+fmt.format(part.along)+' × '+fmt.format(part.depth)+' m · '+fmt.format(part.area)+' m² · start '+fmt.format(part.start)+' m'+
        (part.type==='wing'?' · flatt tak +'+fmt.format(part.height)+' m':part.type==='balcony'?' · gulv +'+fmt.format(part.floor)+' m':' · på terreng'));
    }
    if(!several) lines.push('Samlet lukket grunnflate: '+fmt.format(ferroMassing.enclosedArea(m))+' m²');
    lines.push(...roomLines(m,side));
    return lines;
  }
  // The rooms of a part, level by level, with their size and place measured from the part's own walls, and the stairs.
  function roomLines(m,side) {
    const rooms=(m.rooms || []).filter(r=>r.level!=='loft' || m.roof==='gable'), lines=[], shown=ferroRooms.names(m.rooms || []);
    const from=(r)=>fmt.format(r.x)+' m fra '+lower(side('front'))+' · '+fmt.format(r.y)+' m fra '+lower(side('sideB'));
    // Rooms that do not fit (the part got smaller) are listed, but left out of the areas.
    const stuck=ferroRooms.misfits(m), counted=rooms.filter(r=>!stuck.has(r.id));
    lines.push('Åpen hall · '+(state.purpose || 'Lager')+' · '+fmt.format(ferroRooms.hall(m,counted))+' m²');
    for(const lv of ferroRooms.levels(m,rooms)) {
      const items=rooms.filter(r=>r.level===lv);
      if(!items.length) continue;
      const total=items.filter(r=>!stuck.has(r.id)).reduce((n,r)=>n+(lv==='loft'?ferroRooms.loftArea(m,r):r.w*r.d),0);
      lines.push(ferroRooms.titles[lv]+(lv==='ground'?' · rom':'')+' · '+fmt.format(total)+' m²'+(lv==='second' || lv==='third'?' · gulv '+fmt.format(ferroRooms.floorHeight(m,lv))+' m over 1. etasje':''));
      for(const r of items) {
        let extra='';
        if(lv==='deck') extra=' · dekkehøyde '+fmt.format(ferroRooms.floorHeight(m,lv,r))+' m';
        else if(lv==='loft') extra=' · høyde til taklinjen '+fmt.format(roofAt(m,r.y))+' og '+fmt.format(roofAt(m,r.y+r.d))+' m ved kantene'+(r.y<m.width/2 && r.y+r.d>m.width/2?', '+fmt.format(ferroRooms.ridgeRise(m))+' m under mønet':'')+' · isolering: '+lower(r.insulation || 'Avklares');
        else if(Number.isFinite(r.height)) extra=' · romhøyde '+fmt.format(ferroRooms.roomHeight(m,r))+' m';
        else extra=' · romhøyde ca. '+fmt.format(ferroRooms.roomHeight(m,r))+' m netto';
        if(lv==='loft') extra+=' · '+fmt.format(ferroRooms.loftArea(m,r))+' m² med minst '+fmt.format(ferroRooms.LOFT_HEAD)+' m takhøyde';
        const use=r.name.trim() && lv!=='deck' && lv!=='loft'?' ('+(/^[A-ZÆØÅ]{2,}$/.test(r.use)?r.use:lower(r.use))+')':'';
        lines.push('  '+shown(r)+use+' · '+fmt.format(r.w)+' × '+fmt.format(r.d)+' m · '+fmt.format(r.w*r.d)+' m² · '+from(r)+extra+(stuck.has(r.id)?' · får ikke plass, ikke regnet med':''));
      }
    }
    const by=new Map();
    for(const r of counted) {const g=by.get(r.use) || {n:0,a:0};g.n++;g.a+=r.level==='loft'?ferroRooms.loftArea(m,r):r.w*r.d;by.set(r.use,g);}
    if(by.size) lines.push('Areal etter bruk: '+[...by].sort((a,b)=>b[1].a-a[1].a).map(([u,g])=>u+' ('+g.n+') '+fmt.format(Math.round(g.a*100)/100)+' m²').join(' · '));
    for(const s of ferroStairs.place(m)) lines.push(ferroStairs.describe(s,ferroStairs.target(m,s.to),k=>lower(side(k))));
    return lines;
  }
  function update() {
    // Own bays only count while they add up to the length: a resize resets them to even.
    if(state.bays && !ferroFrame.custom(state)) {state.bays=null;field('bays').value='';field('bays').setCustomValidity('');}
    render();persist();
  }
  // Puts the active part's fields back in its place in bodies.
  function stash() {const b=bodies[active];for(const k of BODY_KEYS) b[k]=state[k];}
  // Every part with its own fields, the active one included.
  function allBodies() {stash();return bodies;}
  // Makes part i the one being edited: its fields move onto state and the fields on the page follow.
  function activate(i) {
    if(i===active || !bodies[i]) return;
    stash();active=i;wholeBuilding=false;
    loadActive();
  }
  // The active part's fields onto state and the fields on the page.
  function loadActive() {
    for(const k of BODY_KEYS) state[k]=bodies[active][k];
    for(const [prop,name] of dimensions) field(name).value=state[prop];
    field('ridgeRise').value=state.ridgeRise ?? '';
    field('bays').value=state.bays?ferroFrame.format(state.bays):'';field('bays').setCustomValidity('');
    for(const input of root.querySelectorAll('[name=wallColor]')) input.checked=input.value===state.wallColor;
    field('baseWall').checked=state.base!==false;
    if(!shownFloors().includes(level)) level='ground';
    section='all';
  }
  // Every part's one name (js/sketch-bodies.js), and the same name inside a sentence: «av hovedbygget», «av tilbygg 1».
  const bodyLabel=i=>ferroBodies.names(bodies)[i];
  const bodyIn=i=>{const t=bodyLabel(i);return t==='Hovedbygg'?'hovedbygget':t.startsWith('Eksisterende')?'det eksisterende bygget':lower(t);};
  // «Langside A» in the middle of a sentence: only the first letter changes.
  const lower=t=>t.charAt(0).toLowerCase()+t.slice(1);
  // The sketch as it is saved and shared: the main building's fields at the top, as before, and the further parts in bodies.
  function exportState() {
    const list=allBodies(), main=list[0];
    const out={...state,sketchVersion:ferroSketchState.VERSION};
    for(const k of BODY_KEYS) out[k]=main[k];
    delete out.bodies;
    if(list.length>1) out.bodies=list.slice(1).map(b=>({...b,attach:{...b.attach}}));
    return out;
  }
  // The parts for the drawing: each with its rectangle, turn and what the drawing needs to place openings and rooms.
  function drawnBodies() {
    const list=allBodies(), rects=ferroBodies.layout(list);
    return list.map((b,i)=>{
      const covered=ferroBodies.covered(list,rects,i);
      // The active part's own fields already ride on the drawing model.
      if(i===active) return {id:b.id,turn:b.turn,existing:b.existing,attach:b.attach,length:b.length,width:b.width,height:b.height,roof:b.roof,rect:rects[i],covered,label:bodyLabel(i)};
      return {...b,rect:rects[i],covered,label:bodyLabel(i),placed:ferroOpenings.layout(b).placed};
    });
  }
  // The active part's walls by the side of the whole building they face, as the visitor knows them.
  const wallName=w=>ferroOpenings.walls[ferroBodies.globalSide(bodies[active].turn || 0,w)];
  const globalWall=w=>ferroBodies.globalSide(bodies[active].turn || 0,w);
  // The new floor area of the request: every part except an existing building.
  const newArea=()=>allBodies().reduce((n,b)=>n+(b.existing?0:b.length*b.width),0);
  // The active part with the stretches of its walls that other parts cover, for every opening rule.
  const cov=()=>({...state,covered:drawingModel?.covered || null});
  // attaching: the visitor is choosing the wall for a new part. bodyNotes: openings that went when a part covered their wall.
  let attaching=false, existingNext=false;
  const bodyNotes=[];
  // Keeps every part against its wall after a change, and reports what still does not fit.
  function settle() {return ferroBodies.settle(allBodies());}
  // Openings on a stretch of wall that another part now covers move aside, or go with a note in the checks.
  function clearCovered() {
    const list=allBodies(), rects=ferroBodies.layout(list);
    list.forEach((b,i)=>{
      const model={...b,covered:ferroBodies.covered(list,rects,i)};
      for(const g of ferroOpenings.clearCovered(model)) {
        bodyNotes.push(ferroOpenings.types[g.type]+' på '+lower(ferroOpenings.walls[ferroBodies.globalSide(b.turn,g.wall)])+
          (list.length>1?' av '+bodyIn(i):'')+' ble fjernet, fordi en annen bygningsdel nå står inntil veggen der.');
      }
    });
    if(bodyNotes.length>6) bodyNotes.splice(0,bodyNotes.length-6);
  }
  // Plain notes on how the parts meet, for the checks: heights, roofs running into walls or roofs, the existing building.
  function bodyHints() {
    const list=allBodies(), rects=ferroBodies.layout(list), out=[];
    // The main building is «tilbygget» when it is the new part next to an existing building.
    const name=i=>bodyIn(i);
    const Name=i=>{const t=name(i);return t.charAt(0).toUpperCase()+t.slice(1);};
    for(const j of ferroBodies.junctions(rects)) {
      const [lo,hi]=list[j.a].height<=list[j.b].height?[j.a,j.b]:[j.b,j.a];
      const L=list[lo], H=list[hi], child=list[j.b].attach?.to===list[j.a].id?j.b:j.a, parent=child===j.b?j.a:j.b;
      const id='junction-'+j.a+'-'+j.b, target={tab:'body',body:child};
      const peak=ferroOpenings.rise(L)+L.height;
      const existing=L.existing?lo:H.existing?hi:-1;
      if(existing>=0 && !(L.existing && H.existing)) {
        const fresh=existing===lo?hi:lo;
        out.push({id,level:'tips',target,text:Name(fresh)+' står inntil det eksisterende bygget ('+fmt.format(list[existing].height)+' m vegghøyde). Overgangen mot det avklares i tilbudsfasen.'});
      }
      if(Math.abs(L.height-H.height)<.01) {
        if(L.roof!=='flat' || H.roof!=='flat') out.push({id:id+'-roof',level:'tips',target,text:'Taket på '+name(child)+' møter taket på '+name(parent)+'. Takdalen mellom dem avklares i tilbudsfasen.'});
        continue;
      }
      if(hi===child && existing<0) out.push({id:id+'-high',level:'tips',target,
        text:Name(child)+' er høyere enn '+name(parent)+'. Overgangen i tak avklares i tilbudsfasen.'});
      else if(peak<=H.height+.01) out.push({id:id+'-wall',level:'tips',target,text:'Taket på '+name(lo)+' går inn mot veggen på '+name(hi)+'. Beslag og tetting i overgangen avklares i tilbudsfasen.'});
      else out.push({id:id+'-roofs',level:'tips',target,text:'Taket på '+name(lo)+' når opp i taket på '+name(hi)+'. Overgangen mellom takene avklares i tilbudsfasen.'});
    }
    for(const p of ferroBodies.problems(list,rects)) out.push({id:'body-'+p.kind+'-'+p.body,level:'viktig',target:{tab:'body',body:p.body},
      text:Name(p.body)+(p.kind==='overlap'?' går inn i '+name(p.other)+'. Flytt eller gjør den mindre.':' står ikke inntil veggen den hører til.')});
    bodyNotes.forEach((text,i)=>out.push({id:'body-note-'+i,level:'tips',target:{tab:'body',body:0},text}));
    return out;
  }
  // A change to the shape of the building is kept only when every part still stands against its wall without overlapping another.
  function reshape(change,message='Det er ikke plass til det: bygningsdelen ville gått inn i en annen del.') {
    const snapshot=allBodies().map(b=>({length:b.length,width:b.width,height:b.height,turn:b.turn,attach:b.attach && {...b.attach},openings:b.openings.map(g=>({...g})),rooms:b.rooms.map(r=>({...r}))}));
    const before=remember();
    change();
    stash();
    if(settle().some(p=>p.kind==='overlap')) {
      snapshot.forEach((o,i)=>Object.assign(bodies[i],o));
      for(const k of BODY_KEYS) state[k]=bodies[active][k];
      for(const [prop,name] of dimensions) field(name).value=state[prop];
      update();addFlag(message);return false;
    }
    fitRooms();clearCovered();update();offerAutomatic(before);return true;
  }
  // Where the active part stands: its parent's rectangle, the side, its length along the side and the range of offsets.
  function bodyFacts() {
    const list=allBodies(), rects=ferroBodies.layout(list), b=list[active], p=list.findIndex(q=>q.id===b.attach.to);
    const side=b.attach.side, parent=rects[p], length=ferroBodies.along(b,side), span=ferroBodies.span(parent,side);
    const [lo,hi]=ferroBodies.range(parent,side,length);
    // As seen from outside, Langside B and Bakre gavl run right to left, as in the facade drawing. The formula is its own inverse.
    const mirrored=side==='sideB' || side==='back';
    const fromLeft=o=>Math.round((mirrored?span-length-o:o)*1000)/1000;
    return {b,side,parent,length,span,lo,hi,fromLeft,parentIndex:p};
  }
  function fillBody(title) {
    const f=bodyFacts(), {b,side}=f;
    text(title,bodyLabel(active)+' · mot '+lower(ferroOpenings.walls[side])+' av '+bodyIn(f.parentIndex));
    setValue(field('bodyAlong'),fmt2(f.length));setValue(field('bodyOut'),fmt2(ferroBodies.out(b,side)));setValue(field('bodyHeight'),fmt2(state.height));
    const left=f.fromLeft(b.attach.offset), range=[f.fromLeft(f.lo),f.fromLeft(f.hi)].sort((x,y)=>x-y);
    put(field('bodyOffset'),'min',fmt2(range[0]));put(field('bodyOffset'),'max',fmt2(range[1]));setValue(field('bodyOffset'),fmt2(left));
    root.querySelectorAll('[data-body-nudge]').forEach(x=>x.disabled=x.dataset.bodyNudge<0?left<=range[0]+1e-6:left>=range[1]-1e-6);
    text(find('[data-body-note]'),'Målt fra venstre hjørne av veggen, sett utenfra. Veggen er '+fmt.format(f.span)+' m.');
    field('bodyExisting').checked=b.existing;
    const way=ferroBodies.wayOf({...b,roof:state.roof}), labels=state.roof==='mono'?{a:['toward','Høy side mot bygget'],b:['away','Lav side mot bygget']}:{a:['along','Møne langs veggen'],b:['out','Møne ut fra veggen']};
    for(const button of root.querySelectorAll('[data-way]')) {
      const [value,label]=labels[button.dataset.way];
      text(button,label);button.dataset.value=value;button.setAttribute('aria-pressed',way===value);
    }
  }
  // Sets the active part's size along the wall it stands on and out from it, whichever way its own axes run.
  function setExtent(along,out) {
    const b=bodies[active], alongX=b.attach.side==='sideA' || b.attach.side==='sideB';
    const [gx,gy]=alongX?[along,out]:[out,along];
    [state.length,state.width]=b.turn%2?[gy,gx]:[gx,gy];
  }
  // Moves the active part along its wall to left metres from the left corner (as seen from outside).
  function moveBody(left) {
    const f=bodyFacts(), offset=Math.round(Math.max(f.lo,Math.min(f.hi,f.fromLeft(left)))*1000)/1000;
    if(Math.abs(offset-f.b.attach.offset)<1e-9) {render();return;}
    reshape(()=>{f.b.attach.offset=offset;});
  }
  // Turns the active part a quarter or half turn on its footprint: openings stay where they are on the ground.
  function turnBody(turn) {
    const b=bodies[active], old=b.turn;
    if(turn===old) return;
    reshape(()=>{
      const r=ferroBodies.layout(allBodies())[active], L=state.length, W=state.width;
      const point=(wall,t)=>wall==='sideA'?[t,W]:wall==='sideB'?[t,0]:wall==='front'?[0,t]:[L,t];
      for(const g of state.openings) {
        const wall=ferroBodies.localWall(turn,ferroBodies.globalSide(old,g.wall));
        if(Number.isFinite(g.x)) {
          const ts=[g.x,g.x+g.width].map(t=>ferroBodies.toLocal(r,turn,ferroBodies.toGlobal(r,old,point(g.wall,t)))).map(([u,v])=>wall==='sideA' || wall==='sideB'?u:v);
          g.x=Math.round(Math.min(...ts)*1000)/1000;
        }
        g.wall=wall;
      }
      if((old+turn)%2) [state.length,state.width]=[state.width,state.length];
      b.turn=turn;
    });
  }
  // A new part against wall of part i, centred where the wall was tapped (t metres along it).
  // It gets the same height and roof, half the wall's length and 6 m out; it is selected with its popover open.
  function attachAt(i,wall,t) {
    const list=allBodies(), rects=ferroBodies.layout(list), parent=list[i], r=rects[i];
    const side=ferroBodies.globalSide(parent.turn,wall), L=parent.length, W=parent.width;
    const point=wall==='sideA'?[t,W]:wall==='sideB'?[t,0]:wall==='front'?[0,t]:[L,t];
    const [gx,gy]=ferroBodies.toGlobal(r,parent.turn,point);
    const span=ferroBodies.span(r,side), at=(side==='sideA' || side==='sideB'?gx:gy)-ferroBodies.start(r,side);
    const existing=existingNext;existingNext=false;
    const along=existing?Math.round(Math.max(span*2,span+10)):span<3?span:Math.max(3,Math.round(span/2)), out=existing?Math.max(10,Math.round(W)):6;
    const roof=existing?'gable':parent.roof;
    const turn=ferroBodies.turnFor(roof==='flat'?'gable':roof,side,roof==='mono'?'toward':roof==='flat' || existing?'along':'out');
    const [ex,ey]=side==='sideA' || side==='sideB'?[along,out]:[out,along];
    const [length,width]=turn%2?[ey,ex]:[ex,ey];
    const body={id:Math.max(...list.map(b=>b.id))+1,turn,existing,attach:{to:parent.id,side,offset:0},length,width,height:parent.height,roof,ridgeRise:null,
      cover:parent.cover,wallColor:parent.wallColor,base:!existing,openings:[],rooms:[],parts:{},bays:null};
    const [lo,hi]=ferroBodies.range(r,side,along);
    const tries=[ferroBodies.snap(r,side,along,at-along/2),lo,hi,(lo+hi)/2];
    const offset=tries.find(o=>ferroBodies.valid([...list,{...body,attach:{...body.attach,offset:o}}]));
    attaching=false;
    if(offset===undefined) {render();addFlag('Det er ikke plass til et tilbygg her. Velg en annen vegg.');return;}
    body.attach.offset=Math.round(offset*1000)/1000;
    bodies.push(body);activate(bodies.length-1);clearCovered();
    if(!existing) lastWork={body:bodies.length-1,level:'ground',x:0,y:0};
    popReturn=addToggle;openPop('body');
  }
  function startAttaching(existing=false) {
    showAddMenu(false);
    if(bodies.length>=ferroBodies.MAX) {addFlag('Skissen har allerede fire bygningsdeler. Flere får ikke plass i denne skissen.');return;}
    if(!validDimensions()) return;
    closePop(false);placing=null;steel=false;attaching=true;existingNext=existing;
    if(view==='facade') view='volume';
    render();
    requestAnimationFrame(()=>drawing.querySelector('[data-key^="a:"]')?.focus({preventScroll:true}));
  }
  function stopAttaching(focus=true) {attaching=false;existingNext=false;render();if(focus) addToggle.focus({preventScroll:true});}
  // Selecting a part: the main building opens its roof, any other part its own popover.
  // The part the visitor last pointed at or opened: «+ Rom» puts the new room there.
  function workIn(i) {if(bodies[i] && !bodies[i].existing && lastWork.body!==i) lastWork={body:i,level:'ground',x:0,y:0};}
  function selectBody(i) {
    activate(i);
    if(!bodies[i].existing) lastWork={body:i,level:'ground',x:0,y:0};
    if(i) openPop('body'); else openPop('roof');
  }
  scopeInputs.forEach(input=>{
    input.checked=state.scope.includes(input.value);
    input.onchange=()=>{
      state.scope=scopeInputs.filter(b=>b.checked).map(b=>b.value);
      update();
    };
  });
  field('contactComment').value=state.comment;
  field('contactComment').oninput=e=>{state.comment=e.target.value.slice(0,ferroSketchState.LIMIT);};
  for(const [key,label] of Object.entries(ferroOpenings.walls)) field('partSide').add(new Option(label,key));
  field('partSide').value='sideA';
  function loadPart() {
    const s=state.parts[field('partSide').value];
    field('partType').value=s?.type || '';
    if(s) {
      field('partShare').value=Math.round(s.share*100);field('partPosition').value=Math.round(s.position*100);
      field('partDepth').value=s.depth;field('partHeight').value=s.height;
    }
  }
  loadPart();
  field('partSide').onchange=()=>{if(pop?.kind==='part') pop.side=field('partSide').value;loadPart();render();};
  function setPart(side,type) {
    if(!type) delete state.parts[side];
    else {
      const previous=state.parts[side];
      state.parts[side]={share:.5,position:0,depth:Math.max(1,Math.round(state.width*.4)),...previous,type,
        height:Math.max(.5,Math.round(state.height*(type==='wing'?.75:.5)*10)/10)};
    }
  }
  field('partType').onchange=e=>{
    const side=field('partSide').value;
    setPart(side,e.target.value);
    if(pop?.kind==='part') pop.side=side;
    loadPart();update();
  };
  for(const [name,key] of [['partShare','share'],['partPosition','position'],['partDepth','depth'],['partHeight','height']]) {
    field(name).oninput=e=>{
      if(e.target.validity.valid) {state.parts[field('partSide').value][key]=e.target.valueAsNumber/(e.target.type==='range'?100:1);update();}
    };
  }
  let measurements=false; const showAxes=false;
  // A person and a vehicle on the 3D scene give the size; phones leave the vehicle out to keep the picture calm.
  const scaleFigures=true; const narrow=matchMedia('(max-width:600px)');

  find('[data-measurements]').onclick=()=>{measurements=!measurements;render();};

  // The read-only 3D model (js/sketch-3d.mjs): fetched and built only when it is opened, and torn down when it is closed.
  const model3d={button:find('[data-model3d]'),view:find('[data-model3d-view]'),roofButton:find('[data-model3d-roof]'),steelButton:find('[data-model3d-steel]'),msg:find('.model3d-msg'),canvas:find('.model3d-canvas'),handle:null,opening:false};
  function model3dClose(back=true) {
    model3d.handle?.dispose();model3d.handle=null;
    model3d.view.hidden=true;model3d.msg.hidden=true;
    document.removeEventListener('keydown',model3dKey,true);
    model3d.button.setAttribute('aria-pressed','false');
    if(back) model3d.button.focus();
  }
  function model3dKey(e) {if(e.key==='Escape') {e.preventDefault();e.stopPropagation();model3dClose();}}
  function model3dNote(text) {model3d.msg.textContent=text;model3d.msg.hidden=false;}
  function webglThere() {
    try {const c=document.createElement('canvas');return !!(c.getContext('webgl2') || c.getContext('webgl'));} catch {return false;}
  }
  async function model3dOpen() {
    if(model3d.opening) return;
    if(!model3d.view.hidden) {model3dClose();return;}
    model3d.opening=true;
    model3d.view.hidden=false;model3d.msg.hidden=true;
    model3d.button.setAttribute('aria-pressed','true');
    model3d.roofButton.textContent='Skjul tak';model3d.roofButton.setAttribute('aria-pressed','true');
    model3d.steelButton.setAttribute('aria-pressed','false');
    document.addEventListener('keydown',model3dKey,true);
    model3d.view.querySelector('[data-model3d-close]').focus();
    try {
      if(!webglThere()) {model3dNote('3D-visning støttes ikke på denne enheten.');return;}
      const {mount}=await import('./sketch-3d.mjs');
      if(model3d.view.hidden) return;
      model3d.handle=mount(model3d.canvas,ferroGeometry.scene(allBodies()),{roof:true});
    } catch(error) {
      console.error(error);
      model3dNote('Kunne ikke vise 3D-modellen. Prøv igjen senere.');
    } finally {model3d.opening=false;}
  }
  model3d.button.onclick=model3dOpen;
  find('[data-model3d-close]').onclick=()=>model3dClose();
  model3d.steelButton.onclick=()=>{
    const show=model3d.steelButton.getAttribute('aria-pressed')!=='true';
    model3d.steelButton.setAttribute('aria-pressed',show);
    model3d.handle?.setSteel(show);
  };
  model3d.roofButton.onclick=()=>{
    const show=model3d.roofButton.getAttribute('aria-pressed')!=='true';
    model3d.roofButton.setAttribute('aria-pressed',show);
    model3d.roofButton.textContent=show?'Skjul tak':'Vis tak';
    model3d.handle?.setRoof(show);
  };
  // Any other tool on the toolbar goes back to the sketch.
  find('.sketch-toolbar').addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(b && b!==model3d.button && !model3d.view.hidden) model3dClose(false);
  });
  narrow.addEventListener('change',()=>render());
  for(const input of root.querySelectorAll('[name=wallColor]')) {
    input.nextElementSibling.style.setProperty('--swatch',ferroColors.hex('wall',input.value));
    input.checked=input.value===state.wallColor;
    input.onchange=()=>{state.wallColor=input.value;update();};
  }
  // The base wall of the part being edited, switched in the wall popover.
  field('baseWall').checked=state.base!==false;
  field('baseWall').onchange=e=>{state.base=e.target.checked;update();};
  // The roof build-up: TRP with roofing or a sandwich roof.
  root.querySelectorAll('[data-cover]').forEach(b=>b.onclick=()=>{state.cover=b.dataset.cover;update();});
  // Levels that have rooms in any new part, in building order from the ground up; 1. etasje is always there.
  function shownFloors() {
    const list=allBodies();
    return ferroRooms.order.filter(l=>l==='ground' || list.some(b=>!b.existing && ferroRooms.levels(b,b.rooms).includes(l)));
  }
  // "Vis til og med": the open 3D model shows floors up to and including this level, chosen with the buttons on the model.
  function setSection(value) {
    section=shownFloors().includes(value)?value:'all';
    const floors=ferroRooms.order, r=selectedRoom();
    if(r && section!=='all' && floors.indexOf(r.level)>floors.indexOf(section)) clearSelection(false);
    render();
  }
  const levelBar=find('[data-model-levels]'), shortTitles={all:'Alle',ground:'1.',deck:'Mes.',second:'2.',third:'3.',loft:'Loft'};
  function renderLevelBar() {
    const floors=shownFloors();
    levelBar.hidden=!openModel() || floors.length<2;
    if(levelBar.hidden) return;
    const values=['all',...floors.reverse()];
    if(levelBar.dataset.levels!==values.join()) {
      levelBar.dataset.levels=values.join();
      levelBar.replaceChildren(...values.map(value=>{
        const b=document.createElement('button'), full=value==='all'?'Alle nivåer':ferroRooms.titles[value];
        b.type='button';b.dataset.showLevel=value;b.title='Vis til og med '+full.toLowerCase();b.setAttribute('aria-label',value==='all'?'Vis alle nivåer':b.title);
        b.innerHTML='<span class="level-long"></span><span class="level-short" aria-hidden="true"></span>';
        b.firstChild.textContent=value==='all'?'Alle':full;b.lastChild.textContent=shortTitles[value];
        b.onclick=()=>setSection(value);
        return b;
      }));
    }
    for(const b of levelBar.children) b.setAttribute('aria-pressed',b.dataset.showLevel===section);
    // A short sheet (phones) gets two columns when one column would run past the drawing.
    levelBar.classList.remove('two-columns');
    if(drawing.clientHeight && levelBar.offsetHeight>drawing.clientHeight-16) levelBar.classList.add('two-columns');
  }
  // Sheet units the drawing keeps free on the right so the level buttons never cover the building.
  function levelInset() {
    if(levelBar.hidden || !drawing.clientWidth || !levelBar.offsetWidth) return 0;
    return (levelBar.offsetWidth+16)*720/drawing.clientWidth;
  }
  const suggestions=document.createElement('datalist');suggestions.id='ferro-room-types';
  roomTypes.forEach(name=>suggestions.append(new Option(name)));root.append(suggestions);
  // Adds a room, a mezzanine or a loft from the + menu: a sensible size in a free place near where the visitor last worked
  // (a corner at first), on the level shown, selected with its popover open. It goes in the part last worked in, or the first new one.
  function addInside(kind) {
    showAddMenu(false);
    const list=allBodies(), i=list[lastWork.body] && !list[lastWork.body].existing?lastWork.body:list.findIndex(b=>!b.existing);
    if(i<0) return;
    if(i!==active) {closePop(false,true);activate(i);}
    if(kind==='loft' && state.roof!=='gable') {addFlag('Loft passer under saltak. Velg saltak på taket først.');render();return;}
    if(kind==='loft' && !ferroRooms.loftUseful(state)) {addFlag('Loft passer når det blir minst '+fmt.format(ferroRooms.LOFT_HEAD)+' m under taket. Gi taket en høyere møne først.');render();return;}
    if(state.rooms.length>=ferroRooms.MAX) {addFlag('Denne bygningsdelen har allerede '+ferroRooms.MAX+' rom.');render();return;}
    const lv=kind==='room'?(['second','third'].includes(level) && view==='plan' && ferroRooms.allowed(state,level)?level:'ground'):kind;
    const L=state.length, W=state.width, near=lastWork.body===i?[lastWork.x,lastWork.y]:[0,0];
    const want=kind==='room'?[4,3]:kind==='deck'?[Math.min(6,L),Math.min(4,W/2)]:[L,Math.round(W/2*10)/10];
    let spot=null;
    // A loft lies centred under the ridge, as before.
    if(kind==='loft') {
      const band=ferroRooms.loftBand(state), d=band?Math.max(2,Math.round((band[1]-band[0])*10)/10):want[1];
      const q={id:-1,level:'loft',w:want[0],d,x:0,y:Math.round((W-d)/2*1000)/1000};
      if(ferroRooms.fits(state,state.rooms,q)) spot=q;
    }
    spot ||= ferroRooms.freeSpot(state,state.rooms,lv,...want,near);
    if(!spot) {addFlag('Det er ikke plass til mer på '+ferroRooms.titles[lv].toLowerCase()+'. Gjør et annet rom mindre først.');render();return;}
    const room={id:ferroRooms.nextId(state.rooms),level:lv,x:spot.x,y:spot.y,w:spot.w,d:spot.d,name:'',use:kind==='room'?'Kontor':'Lager'};
    if(kind==='deck') room.height=ferroRooms.deckDefault(state);
    if(kind==='loft') room.insulation='Avklares';
    state.rooms.push(room);
    popReturn=addToggle;
    selectRoom(room.id,true);
  }
  find('[data-add-loft]').onclick=()=>addInside('loft');
  // The selected room: popover fields, keys, drags, duplicate and delete all work on it.
  const openModel=()=>view==='volume' && layer==='open';
  function selectedRoom() {return sel?.kind==='room'?state.rooms.find(r=>r.id===sel.id) || null:null;}
  function selectRoom(id,focus) {
    const r=state.rooms.find(q=>q.id===id);
    if(!r) return;
    if(sel?.kind!=='room') popReturn=document.activeElement;
    sel={kind:'room',id};pop=null;placing=null;level=r.level;
    lastWork={body:active,level:r.level,x:r.x+r.w/2,y:r.y+r.d/2};
    // The 3D model opens by itself to show the room; a floor cut away by "Vis til og med" brings all floors back.
    const floors=ferroRooms.order;
    if(section!=='all' && floors.indexOf(r.level)>floors.indexOf(section)) section='all';
    if(view==='facade') view='plan';
    steel=false;interior=true;
    render();showInspector(focus);
  }
  // Spoken after a move or a new size: where the room is and how big.
  function sayRoom(r) {
    liveValue.textContent=ferroRooms.label(r)+': '+fmt.format(r.x)+' m fra '+lower(wallName('front'))+', '+fmt.format(r.y)+' m fra '+lower(wallName('sideB'))+', '+fmt.format(r.w)+' × '+fmt.format(r.d)+' m.';
  }
  // Sets the room's place or size to typed or stepped values: kept inside the part and stopped where it meets another room.
  // Returns false when it had to stop short.
  function setRoom(r,change) {
    let full=true;
    // A typed size: where the room stands it may run into a wall or a room, so a free place for the whole size is found first.
    const grow=['w','d'].filter(k=>Number.isFinite(change[k]) && change[k]>r[k]+1e-9);
    if(grow.length && !['x','y'].some(k=>Number.isFinite(change[k]))) {
      const w=Math.min(Number.isFinite(change.w)?change.w:r.w,state.length), d=Math.min(Number.isFinite(change.d)?change.d:r.d,state.width);
      const want={...r,w:round2(w),d:round2(d)};
      if(!ferroRooms.fits(state,state.rooms,want)) {
        const spot=ferroRooms.freeSpot(state,state.rooms.filter(q=>q.id!==r.id),r.level,want.w,want.d,[r.x,r.y],false);
        if(spot && ferroRooms.fits(state,state.rooms,{...r,...spot})) {
          Object.assign(r,spot);lastWork={body:active,level:r.level,x:r.x+r.w/2,y:r.y+r.d/2};
          addFlag('Rommet er flyttet dit det får plass i full størrelse.');
          return true;
        }
      }
    }
    for(const k of ['w','d','x','y']) {
      if(!Number.isFinite(change[k])) continue;
      const max=k==='w'?state.length-r.x:k==='d'?state.width-r.y:k==='x'?state.length-r.w:state.width-r.d;
      const want=Math.round(Math.max(k==='w' || k==='d'?Math.min(ferroRooms.MIN,r[k]):0,Math.min(max,change[k]))*1000)/1000;
      const got=ferroRooms.reach(r[k],want,v=>ferroRooms.fits(state,state.rooms,{...r,[k]:v}));
      if(Math.abs(got-change[k])>1e-6) full=false;
      r[k]=got;
    }
    lastWork={body:active,level:r.level,x:r.x+r.w/2,y:r.y+r.d/2};
    return full;
  }
  field('roomName').oninput=e=>{
    const r=selectedRoom();if(!r) return;
    r.name=e.target.value.slice(0,40);
    // A name that says what the room is («WC», «Kontor 2», «Toalett») chooses its use too.
    const use=ferroRooms.useFor(r.name);
    if(use && r.level!=='deck' && r.level!=='loft') r.use=use;
    update();
  };
  field('roomUse').onchange=e=>{const r=selectedRoom();if(!r || ![...e.target.options].some(o=>o.value===e.target.value)) return;r.use=e.target.value;update();};
  field('loftInsulation').onchange=e=>{const r=selectedRoom();if(!r || !ferroRooms.insulations.includes(e.target.value)) return;r.insulation=e.target.value;update();};
  // Any typed number is taken, rounded to the centimetre; a value outside the limits is brought inside them, with a note
  // that names the limit.
  const round2=n=>Math.round(n*100)/100;
  const roomNumber=e=>e.target.value!=='' && Number.isFinite(e.target.valueAsNumber)?round2(e.target.valueAsNumber):NaN;
  for(const [name,k] of [['roomW','w'],['roomD','d'],['roomX','x'],['roomY','y']]) field(name).onchange=e=>{
    const r=selectedRoom(), v=roomNumber(e);
    if(!r || !Number.isFinite(v)) {render();return;}
    const max=k==='w'?state.length:k==='d'?state.width:k==='x'?state.length-r.w:state.width-r.d, min=k==='w' || k==='d'?ferroRooms.MIN:0;
    if(!setRoom(r,{[k]:v})) addFlag(v>max+1e-9?'Maks '+fmt.format(round2(max))+' m: rommet når veggen.':v<min-1e-9?'Minst '+fmt.format(min)+' m.':
      'Rommet stopper ved '+fmt.format(r[k])+' m: der står en vegg, et annet rom eller et gulv over eller under.');
    e.target.value=fmt2(r[k]);sayRoom(r);update();
  };
  root.querySelectorAll('[data-room-nudge]').forEach(b=>b.onclick=()=>{
    const r=selectedRoom();if(!r) return;
    const k=b.dataset.roomNudge;setRoom(r,{[k]:r[k]+Number(b.dataset.by)});sayRoom(r);update();
  });
  // One path for the height field and the deck chips: clamp to the range, and keep the old height on a clash.
  function setDeckHeight(r,v) {
    const [lo,hi]=heightRange(r), h=round2(Math.max(lo,Math.min(hi,v))), before=r.height;
    r.height=h;
    // A mezzanine may not come within 2,2 m of a room on an upper storey that lies over or under it.
    if(r.level==='deck' && !ferroRooms.fits(state,state.rooms,r)) {
      r.height=before;field('roomH').value=fmt2(ferroRooms.floorHeight(state,'deck',r));
      addFlag('Mesaninen må ligge minst '+fmt.format(ferroRooms.CLEAR)+' m over eller under gulvet i etasjen ved siden av.');
    } else if(Math.abs(h-v)>1e-9) addFlag((v>hi?'Maks ':'Minst ')+fmt.format(v>hi?hi:lo)+' m'+(v>hi && r.level!=='deck'?': gulvet over eller veggen setter grensen.':'.'));
  }
  root.querySelectorAll('[data-deck-height]').forEach(b=>b.onclick=()=>{
    const r=selectedRoom();if(!r || r.level!=='deck' || b.disabled) return;
    setDeckHeight(r,b.dataset.deckHeight==='half'?ferroRooms.deckDefault(state):Number(b.dataset.deckHeight));
    update();
  });
  // Romhøyde of a room, the deck height of a mezzanine. Empty: the room reaches the next storey or the wall top.
  field('roomH').onchange=e=>{
    const r=selectedRoom();if(!r || r.level==='loft') return;
    const v=roomNumber(e), [lo,hi]=heightRange(r);
    if(e.target.value==='' && r.level!=='deck') delete r.height;
    else if(Number.isFinite(v)) {
      setDeckHeight(r,v);
    }
    update();
  };
  // The floor of the selected room's storey: the whole storey moves. Empty: the storeys share the wall height evenly again.
  // A floor that would bring a mezzanine within 2,2 m of the storey is not taken.
  field('storeyFloor').onchange=e=>{
    const r=selectedRoom();if(!r || (r.level!=='second' && r.level!=='third')) return;
    const key=r.level==='second'?'floor2':'floor3', before=state[key], v=roomNumber(e), {lo,hi}=ferroRooms.floorRange(state,r.level);
    if(e.target.value==='') delete state[key];
    else if(Number.isFinite(v)) {
      state[key]=round2(Math.max(lo,Math.min(hi,v)));
      if(Math.abs(state[key]-v)>1e-9) addFlag((v>hi?'Maks ':'Minst ')+fmt.format(v>hi?hi:lo)+' m: hver etasje trenger minst '+fmt.format(ferroRooms.STOREY)+' m.');
    }
    if(!ferroRooms.storeyFloorOk({...state,[key]:before},key,state[key])) {
      if(before===undefined) delete state[key]; else state[key]=before;
      addFlag('Etasjen må ligge minst '+fmt.format(ferroRooms.CLEAR)+' m over eller under mesaninen.');
    }
    update();
  };
  // Romhøyde: from 2 m up to the floor over the room less its build-up, or the wall top. A mezzanine deck: 0,5 m to 0,5 m under the wall top.
  function heightRange(r) {
    if(r.level==='deck') return ferroRooms.deckRange(state);
    return [2,Math.max(2,ferroRooms.heightLimit(state,r))];
  }
  // «Etasje»: the room moves to that storey, where it stands now when that place is free, else in the nearest free place.
  field('roomLevel').onchange=e=>{
    const r=selectedRoom(), lv=e.target.value;
    if(!r || lv===r.level || !ferroRooms.storeys.includes(lv) || !ferroRooms.storeys.includes(r.level)) return;
    if(!ferroRooms.allowed(state,lv)) {
      e.target.value=r.level;
      addFlag(ferroRooms.titles[lv]+' trenger minst '+fmt.format(ferroRooms.storeyNeed(lv))+' m vegghøyde. Veggene er '+fmt.format(state.height)+' m.');
      return;
    }
    let to={...r,level:lv};
    if(!ferroRooms.fits(state,state.rooms,to)) {
      const spot=ferroRooms.freeSpot(state,state.rooms.filter(q=>q.id!==r.id),lv,r.w,r.d,[r.x,r.y]);
      if(!spot) {e.target.value=r.level;addFlag('Det er ikke plass til rommet i '+ferroRooms.titles[lv].toLowerCase()+'.');return;}
      to={...to,...spot};
    }
    const snap=remember();
    Object.assign(r,to);delete r.height;level=lv;
    liveValue.textContent=ferroRooms.label(r)+' er flyttet til '+ferroRooms.titles[lv].toLowerCase()+'.';
    lastWork={body:active,level:lv,x:r.x+r.w/2,y:r.y+r.d/2};
    update();offerUndo(ferroRooms.label(r)+' er flyttet til '+ferroRooms.titles[lv].toLowerCase()+'.',snap);
  };
  // A copy of the room beside it, in the nearest free place.
  function duplicateRoom() {
    const r=selectedRoom();if(!r) return;
    if(state.rooms.length>=ferroRooms.MAX) {addFlag('Denne bygningsdelen har allerede '+ferroRooms.MAX+' rom.');return;}
    const spot=ferroRooms.freeSpot(state,state.rooms,r.level,r.w,r.d,[r.x+r.w,r.y],false);
    if(!spot) {addFlag('Det er ikke plass til en kopi av rommet i samme størrelse.');return;}
    const copy={...r,...spot,id:ferroRooms.nextId(state.rooms)};
    // The copy gets its own stair, placed by the sketch.
    delete copy.stairs;
    state.rooms.push(copy);selectRoom(copy.id,false);
  }
  find('[data-room-duplicate]').onclick=duplicateRoom;
  // Extra doors: «Legg til dør» puts one at the best free place in a wall, «Fjern siste dør» takes the last one away.
  find('[data-room-door-add]').onclick=()=>{
    const r=selectedRoom();if(!r) return;
    const d=ferroRooms.doorsOf(state,state.rooms,r).length>=ferroRooms.MAX_DOORS?null:ferroRooms.addDoor(state,state.rooms,r);
    if(!d) {addFlag('Det er ikke plass til flere dører i dette rommet.');return;}
    const snap=remember();
    r.doors=[...(r.doors||[]),d];
    liveValue.textContent='Ny dør i '+ferroRooms.names(state.rooms)(r)+'.';
    update();offerUndo('Ny dør i '+ferroRooms.names(state.rooms)(r)+'.',snap);
  };
  find('[data-room-door-remove]').onclick=()=>{
    const r=selectedRoom();if(!r?.doors?.length) return;
    const snap=remember();
    r.doors=r.doors.slice(0,-1);if(!r.doors.length) delete r.doors;
    liveValue.textContent='Siste dør er fjernet fra '+ferroRooms.names(state.rooms)(r)+'.';
    update();offerUndo('Siste dør er fjernet.',snap);
  };
  function deleteRoom() {
    const r=selectedRoom();if(!r) return;
    const snap=remember(), name=ferroRooms.names(state.rooms)(r);
    state.rooms.splice(state.rooms.indexOf(r),1);
    liveValue.textContent=name+' er slettet.';
    if(!shownFloors().includes(level)) level='ground';
    deleted();offerUndo(name+' er slettet.',snap);
  }
  find('[data-room-delete]').onclick=deleteRoom;
  // Stairs (js/sketch-stairs.js). A stair is selected like a room; moving it, turning it, a new width or «Fjern trapp»
  // keeps it on its platform as placed by hand. «Plasser automatisk» gives it back to the sketch.
  function selectedStair() {return sel?.kind==='stair'?ferroStairs.find(state,sel.room,sel.index):null;}
  function selectStair(room,index,focus) {
    const s=ferroStairs.find(state,room,index);
    if(!s) return;
    if(sel?.kind!=='stair') popReturn=document.activeElement;
    sel={kind:'stair',room,index};pop=null;placing=null;
    if(view==='plan' && level!==s.from && level!==s.level) level=s.from;
    if(view==='facade') view='plan';
    const floors=ferroRooms.order;
    if(section!=='all' && floors.indexOf(s.level)>floors.indexOf(section)) section='all';
    steel=false;interior=true;
    const r=state.rooms.find(q=>q.id===room);
    if(r) lastWork={body:active,level:r.level,x:r.x+r.w/2,y:r.y+r.d/2};
    render();showInspector(focus);
  }
  // The stairs kept on room id, made a list first when the platform had its stair by itself.
  function stairList(id) {
    const r=state.rooms.find(q=>q.id===id);
    if(!r) return null;
    if(!Array.isArray(r.stairs)) r.stairs=[{auto:true}];
    return r.stairs;
  }
  // A platform whose only stair is the automatic one again is saved as before: without a list.
  function tidyStairs(id) {
    const r=state.rooms.find(q=>q.id===id);
    if(r && Array.isArray(r.stairs) && r.stairs.length===1 && r.stairs[0].auto && !r.stairs[0].pitch && ferroStairs.widthOf(r.stairs[0])===ferroStairs.WIDTH) delete r.stairs;
  }
  // Puts the selected stair where spec says, as placed by hand.
  function setStair(spec) {
    if(sel?.kind!=='stair' || !spec) return;
    const list=stairList(sel.room);
    if(!list) return;
    list[sel.index]={edge:spec.edge,inside:!!spec.inside,up:spec.up,offset:spec.offset,width:ferroStairs.widthOf(spec),...ferroStairs.form(spec)};
  }
  const stairName=s=>ferroStairs.target(state,s.to);
  const stairWall=k=>lower(wallName(k));
  function sayStair(s) {
    if(!s || s.missing) return;
    liveValue.textContent=ferroStairs.describe(s,stairName(s),stairWall)+'.';
  }
  // The selected stair's spec as it stands now (an automatic one as if placed by hand there).
  const stairSpec=()=>{const s=selectedStair();return s && !s.missing?ferroStairs.specOf(state,s):null;};
  function stairEdgeName(edge,inside,r) {
    if(edge==='ridge') return 'Under mønet';
    if(inside) return r?.level==='deck'?'Inne i dekket':'Gjennom gulvet';
    return 'Mot '+stairWall(ferroStairs.walls[edge]);
  }
  function stairTo(edge,inside) {
    const s=selectedStair(), r=state.rooms.find(q=>q.id===sel?.room);if(!s || !r) return;
    const from=s.missing?[r.x+r.w/2,r.y+r.d/2]:[s.x+s.w/2,s.y+s.d/2], found=ferroStairs.nearest(state,sel.room,sel.index,from,{only:inside && edge!=='ridge'?{inside:true}:{edge,inside}});
    if(!found.ok) {addFlag('Det er ikke plass til trappen der.');return;}
    setStair(found.ok.spec);update();sayStair(selectedStair());
  }
  // «Trappetype»: straight, straight with a top landing, L or round a lift. Changing the form puts the stair by hand at the nearest place where the new
  // form fits (round a lift: inside the platform); when there is none the stair keeps its form.
  function stairType(type) {
    const s=selectedStair(), r=state.rooms.find(q=>q.id===sel?.room);if(!s || !r || type===(s.type || 'straight')) return;
    const from=s.missing?[r.x+r.w/2,r.y+r.d/2]:[s.x+s.w/2,s.y+s.d/2];
    const found=ferroStairs.nearest(state,sel.room,sel.index,from,{type,turn:s.turn,core:s.core,only:type==='wrap'?{inside:true}:null});
    if(!found.ok) {addFlag(type==='wrap'?'Det er ikke plass til en trapp rundt heis her.':type==='top'?'Det er ikke plass til en trapp med topprepos her.':type==='U'?'Det er ikke plass til en U-trapp her.':type==='L'?'Det er ikke plass til en L-trapp her.':'Det er ikke plass til en rett trapp her.');render();return;}
    setStair(found.ok.spec);update();sayStair(selectedStair());
  }
  // «Utførelse»: an ordinary stair, a steep service stair or a ladder (a deck or loft; a ladder only to a deck). A stair with a form
  // that has no pitch (L, U, round a lift) first becomes a straight one. An automatic stair stays automatic.
  function stairPitch(pitch) {
    const s=selectedStair(), r=state.rooms.find(q=>q.id===sel?.room);if(!s || !r || pitch===(s.pitch || 'normal')) return;
    const list=stairList(sel.room);
    if(s.auto) {
      const before=list[sel.index];
      list[sel.index]={auto:true,...(pitch==='normal'?{}:{pitch})};
      const now=ferroStairs.find(state,sel.room,sel.index);
      if(!now || now.missing) {list[sel.index]=before;addFlag(pitch==='ladder'?'Det er ikke plass til en leider her.':'Det er ikke plass til en driftstrapp her.');render();return;}
      tidyStairs(sel.room);update();sayStair(selectedStair());return;
    }
    const from=s.missing?[r.x+r.w/2,r.y+r.d/2]:[s.x+s.w/2,s.y+s.d/2], bent=s.type==='L' || s.type==='U' || s.type==='wrap';
    const found=ferroStairs.nearest(state,sel.room,sel.index,from,{pitch,type:bent && pitch!=='normal'?'straight':null});
    if(!found.ok) {addFlag(pitch==='ladder'?'Det er ikke plass til en leider her.':pitch==='steep'?'Det er ikke plass til en driftstrapp her.':'Det er ikke plass til en vanlig trapp her.');render();return;}
    setStair(found.ok.spec);update();sayStair(selectedStair());
  }
  function stairTurn(turn) {
    const spec=stairSpec();if(!spec || !spec.type || spec.turn===turn) return;
    // The last flight of an L stair beside the platform may lead away from it with the other turn.
    if(!ferroStairs.test(state,sel.room,sel.index,{...spec,turn})) {addFlag('Trappen får ikke plass med den svingen.');render();return;}
    setStair({...spec,turn});update();sayStair(selectedStair());
  }
  // «Midten» of a stair round a lift: the lift platform or an open stairwell.
  function stairCore(core) {
    const spec=stairSpec();if(!spec || spec.type!=='wrap' || spec.core===core) return;
    setStair({...spec,core});update();sayStair(selectedStair());
  }
  function nudgeStair(by) {
    if(sel?.kind!=='stair') return false;
    const spec=ferroStairs.step(state,sel.room,sel.index,by);
    if(!spec) {liveValue.textContent='Trappen kan ikke gå lenger den veien.';return false;}
    setStair(spec);update();sayStair(selectedStair());
    return true;
  }
  root.querySelectorAll('[data-stair-nudge]').forEach(b=>b.onclick=()=>nudgeStair(Number(b.dataset.stairNudge)));
  field('stairOffset').onchange=e=>{
    const spec=stairSpec(), v=roomNumber(e);
    if(!spec || !Number.isFinite(v)) {render();return;}
    const want={...spec,offset:round2(v)}, range=ferroStairs.range(state,sel.room,sel.index);
    if(range) want.offset=Math.max(range.lo,Math.min(range.hi,want.offset));
    if(ferroStairs.test(state,sel.room,sel.index,want)) setStair(want);
    else {
      const got=ferroStairs.step(state,sel.room,sel.index,want.offset-spec.offset);
      if(got) setStair(got);
      addFlag('Trappen stopper ved '+fmt.format((got || spec).offset)+' m: der står et rom, en dør eller en annen trapp.');
    }
    update();sayStair(selectedStair());
  };
  function stairWidth(v) {
    const s=selectedStair();if(!s || !Number.isFinite(v)) {render();return;}
    const range=ferroStairs.widthRange(s.pitch), w=Math.round(Math.max(range.min,Math.min(range.max,v))*100)/100;
    if(Math.abs(w-v)>1e-9) addFlag(v<w?'Minst '+fmt.format(w)+' m.':'Maks '+fmt.format(w)+' m.');
    const list=stairList(sel.room);
    if(s.auto) {list[sel.index]={auto:true,...(s.pitch?{pitch:s.pitch}:{}),width:w};tidyStairs(sel.room);update();return;}
    const spec={...ferroStairs.specOf(state,s),width:w};
    if(ferroStairs.test(state,sel.room,sel.index,spec)) setStair(spec);
    else {
      const found=ferroStairs.nearest(state,sel.room,sel.index,[s.x+s.w/2,s.y+s.d/2],{width:w});
      if(found.ok) {setStair(found.ok.spec);addFlag('Trappen er flyttet litt, så den får plass i full bredde.');}
      else addFlag('Det er ikke plass til en så bred trapp her.');
    }
    update();
  }
  field('stairWidth').onchange=e=>stairWidth(roomNumber(e));
  root.querySelectorAll('[data-stair-width]').forEach(b=>b.onclick=()=>{const s=selectedStair();if(s) stairWidth(Math.round((s.width+Number(b.dataset.stairWidth))*100)/100);});
  find('[data-stair-auto]').onclick=()=>{
    const s=selectedStair();if(!s || s.auto) return;
    const snap=remember(), list=stairList(sel.room), w=ferroStairs.widthOf(list[sel.index]);
    list[sel.index]={auto:true,...(s.pitch?{pitch:s.pitch}:{}),...(w===ferroStairs.widthRange(s.pitch).width?{}:{width:w})};
    const room=sel.room, index=sel.index;tidyStairs(room);
    if(!ferroStairs.find(state,room,index)) {deleted();return;}
    update();offerUndo('Trappen er plassert automatisk.',snap);
    liveValue.textContent='Trappen er plassert automatisk.';
  };
  function deleteStair() {
    const s=selectedStair();if(!s) return;
    const snap=remember(), list=stairList(sel.room);
    list.splice(sel.index,1);
    liveValue.textContent='Trappen er fjernet.';
    deleted();offerUndo('Trappen er fjernet.',snap);
  }
  find('[data-stair-delete]').onclick=deleteStair;
  // «+ → Trapp»: the platforms of the part that can take another stair (two at most). One: the stair goes there at once;
  // several: the visitor taps the one it goes to.
  function stairPlatforms(model) {
    const open=new Set(ferroStairs.open(model));
    return ferroStairs.groups(model).filter(g=>open.has(g.lead.id)).flatMap(g=>g.rooms.map(r=>r.id));
  }
  function stairCandidates() {
    const list=allBodies(), order=[active,...list.map((b,i)=>i).filter(i=>i!==active)];
    for(const i of order) {
      const b=list[i];
      if(b.existing) continue;
      const ids=stairPlatforms(i===active?state:{...state,...b});
      if(ids.length) return {body:i,ids};
    }
    return null;
  }
  function addStair() {
    showAddMenu(false);
    const found=stairCandidates();
    if(!found) {addFlag('Mesanin, 2. etasje og loft har allerede to trapper hver, eller det finnes ingen.');render();return;}
    if(found.body!==active) {closePop(false,true);activate(found.body);}
    const groups=ferroStairs.groups(state).filter(g=>g.rooms.some(r=>found.ids.includes(r.id)));
    if(groups.length===1) {addStairTo(groups[0].lead.id);return;}
    closePop(false,true);
    choosingStair=found.ids;
    if(!openModel()) {view='volume';interior=true;steel=false;section='all';}
    render();
  }
  find('[data-add-stair]').onclick=addStair;
  function stopChoosingStair(focus=true) {choosingStair=null;render();if(focus) addToggle.focus({preventScroll:true});}
  function addStairTo(id) {
    choosingStair=null;
    const g=ferroStairs.groups(state).find(q=>q.rooms.some(r=>r.id===id));
    if(!g) {render();return;}
    const carrier=g.rooms.find(r=>Array.isArray(r.stairs)) || g.lead;
    const spec=ferroStairs.fresh(state,carrier.id);
    if(!spec) {addFlag('Det er ikke plass til en trapp til '+ferroStairs.target(state,carrier.id)+'.');render();return;}
    const list=stairList(carrier.id);
    list.push({edge:spec.edge,inside:!!spec.inside,up:spec.up,offset:spec.offset,width:spec.width});
    popReturn=addToggle;
    selectStair(carrier.id,list.length-1,true);
    liveValue.textContent='Ny trapp til '+ferroStairs.target(state,carrier.id)+'.';
  }
  root.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{
    if(sel?.kind==='room' || sel?.kind==='stair') clearSelection(false);
    level=b.dataset.level;view='plan';placing=null;render();
  });
  // Set when the visitor switches the steel frame on; only that one render animates it.
  // interior: the 3D model shows the inside of the building (Innvendig). It stays on until the visitor switches it off,
  // and switches on by itself when a room, a mezzanine or a loft is added or selected. Stålramme and Innvendig exclude each other.
  let assemble=false, steel=false, interior=false;
  find('[data-steel]').onclick=()=>{
    steel=!steel;assemble=steel;
    if(steel) {view='volume';interior=false;closePop(false);}
    render();
  };
  find('[data-interior]').onclick=()=>{
    interior=!(view==='volume' && interior);
    if(interior) {steel=false;view='volume';}
    else if(sel?.kind==='room' || sel?.kind==='stair') clearSelection(false);
    render();
  };
  // After the size of a part changes every room stays inside it; rooms that find no place go, with a note in the checks.
  function fitRooms() {
    allBodies().forEach((b,i)=>{
      ferroRooms.fitInside(b,b.rooms);
    });
    if(bodyNotes.length>6) bodyNotes.splice(0,bodyNotes.length-6);
  }
  // The part of the sheet the drawing may use, in sheet units: on wider screens the popover stands at the right edge of
  // the sheet (or where the visitor put it) and the level buttons on the right; the drawing is fitted beside them.
  // Phones show the popover as a sheet under the drawing: null, the whole sheet.
  const dockWidth=()=>panelBox.offsetWidth || Math.min(340,paper.clientWidth-8);
  function freeArea() {
    if(phone.matches || !drawing.clientWidth) return null;
    const k=720/drawing.clientWidth, area={x0:0,x1:720,y0:0,y1:440};
    if(view==='volume' && !levelBar.hidden && levelBar.offsetWidth) area.x1-=(levelBar.offsetWidth+16)*k;
    if(popKind() && step===2 && !drag?.fresh) {
      if(popMoved) {
        const l=popMoved.x*k, r=(popMoved.x+dockWidth())*k;
        if((l+r)/2>360) area.x1=Math.min(area.x1,l-8); else area.x0=Math.max(area.x0,r+8);
      } else area.x1=Math.min(area.x1,720-(dockWidth()+12)*k);
    }
    return area;
  }
  // Zoom: with several parts, the plan and the open model frame the part being worked on (a room in it is selected,
  // or its own popover is open), the others faded. «Vis hele bygget» shows them all again until the next selection.
  let wholeBuilding=false;
  const zoomChip=find('[data-zoom]');
  function zoomable() {
    return bodies.length>1 && (view==='plan' || openModel()) && (sel?.kind==='room' || sel?.kind==='stair' || pop?.kind==='body' || (active>0 && !!popKind()));
  }
  function focusPart() {return zoomable() && !wholeBuilding?active:null;}
  function renderZoomChip() {
    zoomChip.hidden=!zoomable();
    if(!zoomChip.hidden) text(zoomChip,wholeBuilding?'Vis denne delen':'Vis hele bygget');
  }
  zoomChip.onclick=()=>{wholeBuilding=!wholeBuilding;render();};
  function render() {
    const part=ferroMassing.parts(state).find(s=>s.side===field('partSide').value);
    find('[data-part-controls]').hidden=!part;
    if(part) {
      find('[data-part-z]').hidden=part.type==='terrace';
      text(find('[data-part-height-label]'),part.type==='wing'?'Takhøyde over gulv':'Balkonggulv over hovedgulv');
      text(find('[data-part-length]'),fmt.format(part.along)+' m');
      text(find('[data-part-offset]'),fmt.format(part.start)+' m');
      field('partPosition').disabled=part.share===1;
    }
    const measurable=view==='volume' && !steel;
    find('[data-measurements]').disabled=!measurable;
    find('[data-measurements]').setAttribute('aria-pressed',measurable && measurements);
    find('[data-steel]').setAttribute('aria-pressed',view==='volume' && steel);
    find('[data-interior]').setAttribute('aria-pressed',view==='volume' && interior);
    find('[data-total]').textContent=fmt.format(newArea())+' m²';
    openingLayout=ferroOpenings.layout(state);
    const status=find('[data-opening-status]');
    status.hidden=!openingLayout.issues.length;
    status.textContent=openingLayout.issues.join(' ')+(status.hidden?'':' Målene følger forespørselen. Juster antall, mål eller fasade for å vise dem.');
    if(sel?.kind==='opening' && !state.openings[sel.group]) sel=null;
    if(sel?.kind==='room' && !selectedRoom()) sel=null;
    if(sel?.kind==='stair' && !selectedStair()) sel=null;
    if(pop?.kind==='part' && !state.parts[pop.side]) pop=null;
    if(pop?.kind==='body' && !active) pop=null;
    // One switch for the steel frame; the shell opens by itself while a room inside is selected.
    layer=steel?'steel':interior?'open':'shell';
    find('[data-elevation]').hidden=view!=='facade';
    for(const n of root.querySelectorAll('[data-bays],[data-bays-actions]')) n.hidden=!!bodies[active].existing;
    field('bays').placeholder=ferroFrame.format(ferroFrame.spacing(state))+' (jevnt)';
    find('[data-rise]').hidden=state.roof!=='gable';field('ridgeRise').placeholder=fmt.format(ferroRooms.ridgeRise(state))+' (skisse)';
    root.querySelectorAll('[data-roof]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.roof===state.roof));
    root.querySelectorAll('[data-cover]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.cover===state.cover));
    renderLevelBar();
    if(!shownFloors().includes(level)) level='ground';
    const showRoofSection=view==='plan' && state.roof==='gable' && !bodies[active].existing;
    find('[data-roof-section]').hidden=!showRoofSection;
    if(showRoofSection) {
      // The cross-section of the gable roof, with the selected loft (or the first) as a floor under it.
      const rise=ferroRooms.ridgeRise(state), scale=Math.min(98/state.width,46/(state.height+rise));
      const left=52-state.width*scale/2, right=104-left, eave=50-state.height*scale, ridge=eave-rise*scale;
      find('[data-roof-walls]').setAttribute('d',`M${left} ${eave}V50H${right}V${eave}Z`);
      find('[data-roof-space]').setAttribute('d',`M${left} ${eave}L52 ${ridge}L${right} ${eave}Z`);
      const lofts=state.rooms.filter(r=>r.level==='loft'), loft=lofts.find(r=>r.id===sel?.id) || lofts[0];
      if(loft) {
        const y0=loft.y, y1=loft.y+loft.d, x=y=>left+y*scale, h=y=>eave-roofAt(state,y)*scale;
        const crest=y0<state.width/2 && y1>state.width/2?`L52 ${ridge}`:'';
        find('[data-loft-floor]').setAttribute('d',`M${x(y0)} ${eave}V${h(y0)}${crest}L${x(y1)} ${h(y1)}V${eave}Z`);
      } else find('[data-loft-floor]').setAttribute('d','');
      find('[data-roof-description]').textContent=loft
        ? ferroRooms.label(loft)+' · '+fmt.format(loft.d)+' m bredde · høyde til taklinjen '+fmt.format(roofAt(state,loft.y))+' og '+fmt.format(roofAt(state,loft.y+loft.d))+' m ved kantene'+(loft.y<state.width/2 && loft.y+loft.d>state.width/2?', '+fmt.format(rise)+' m under mønet':'')
        : (state.purpose || 'Lager')+' · '+fmt.format(rise)+' m fra raft til møne';
      find('[data-add-loft]').hidden=!!loft || !ferroRooms.loftUseful(state);
      find('[data-add-loft]').setAttribute('aria-label','Legg til loft');
    }
    const floors=shownFloors();
    root.querySelectorAll('[data-level]').forEach(b=>{
      const value=b.dataset.level;b.setAttribute('aria-pressed',value===level);
      b.hidden=!floors.includes(value);
    });
    // The level row shows in the plan when there is more than one level to choose between.
    find('[data-plan-tools]').hidden=view!=='plan' || root.querySelectorAll('[data-level]:not([hidden])').length<2;
    root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
    find('[data-sheet-title]').textContent={volume:{shell:'Utvendig',open:'Innvendig',steel:'Stålramme'}[layer],plan:ferroRooms.titles[level],facade:selectedText('elevation')}[view];
    find('[data-measure]').textContent=[state.length,state.width,state.height].map(n=>fmt.format(n)).join(' × ')+' m';
    const keys=phone.matches || matchMedia('(pointer:coarse)').matches?'':' Piltastene roterer når tegningen er valgt.';
    find('[data-gesture]').textContent=attaching?'Trykk på veggen der tilbygget skal stå.'+(keys?' Tab og piltastene velger vegg, Enter setter tilbygget der.':'')+' Esc avbryter.':
      pop?.kind==='body' && view!=='facade'?'Dra tilbygget langs veggen, eller endre målene i ruten.'+(keys?' Piltastene flytter 0,1 m, med Shift 0,5 m.':''):
      placing?'Trykk på en vegg for å plassere '+ferroOpenings.types[placing].toLowerCase()+'en. Esc avbryter.':
      sel?.kind==='opening' && view!=='plan'?'Dra åpningen langs veggen, eller opp og ned.'+(phone.matches?'':' Piltastene flytter 0,1 m, med Shift 0,5 m. Esc lukker.'):
      choosingStair?'Trykk på mesaninen eller etasjen trappen skal gå til. Esc avbryter.':
      sel?.kind==='stair'?'Dra trappen langs kanten, til en annen kant eller inn i dekket.'+(keys?' Piltastene flytter 0,1 m, med Shift 0,5 m.':''):
      sel?.kind==='room'?'Dra rommet dit det skal stå. Dra i kantene for å endre størrelsen.'+(keys?' Piltastene flytter 0,1 m, med Shift 0,5 m. Alt og piltastene endrer størrelsen.':''):
      {volume:layer==='steel'?'Prinsippskisse av bæresystemet. Dra for å rotere.'+keys:'Dra i målene for å endre størrelsen, eller trykk for å skrive inn. Dra ellers for å rotere.'+(keys?' Trykk på taket eller en vegg for å endre den.'+keys:''),
        plan:'Trykk på et rom for å endre det, eller dra det dit det skal stå. Nye rom legger du til med +.',
        facade:'Trykk på veggen eller en åpning for å endre den, eller dra åpningen langs veggen og opp og ned.'}[view];

    const focusKey=drawing.contains(document.activeElement)?document.activeElement.dataset.key:'';
    drawingModel={...state,measurements:measurements && view==='volume' && layer==='shell',showAxes,section,layer,level,tilt,placed:openingLayout.placed,elevationWall:field('elevation').value,blocked:roomBlocked,
      guides:['roomMove','roomSize'].includes(drag?.kind) && drag.moved?roomGuides:null,
      stairGhost:drag?.kind==='stair' && drag.moved?stairGhost:null,stairTargets:choosingStair,
      bodies:drawnBodies(),active,existing:bodies[active].existing,covered:null,attaching,area:newArea(),
      caption:bodies.length>1?(bodies.some(b=>b.existing)?'Tilbygg til eksisterende bygg':bodies.length+' bygningsdeler')+' · grunnflate '+fmt.format(newArea())+' m²':'',frameLock:['body','roomMove','roomSize','roomDoor','stair'].includes(drag?.kind) && drag.moved?drag.frame:pull?.moving?pull.frame:null};
    drawingModel.covered=drawingModel.bodies[active].covered;
    drawnInset=levelInset();drawnWidth=drawing.clientWidth;
    drawingModel.area=freeArea();drawingModel.focus=focusPart();renderZoomChip();
    projection=drawFerroSketch(drawing,{...drawingModel,assemble,scene:true,scaleFigures,tagScale:520/(drawing.clientWidth || 720),labelScale:Math.max(1,Math.min(2.2,640/(drawing.clientWidth || 720))),scaleVehicle:scaleFigures && !narrow.matches,rightInset:drawnInset,selection:sel || pop,hit:hitSize(),dragging:drag?.kind==='opening' && drag.moved?drag.wall:''},view,angle,true);
    assemble=false;
    drawing.classList.toggle('placing',!!placing || attaching || !!choosingStair);
    if(focusKey) drawing.querySelector('[data-key="'+focusKey+'"]')?.focus({preventScroll:true});
    // An open popover keeps its fields while a measurement is pulled; they show the new value when it is let go.
    if(!pull?.moving) fillInspector();
    renderOverview();
    placeHandles();placeTools();placePop();holdSheet();
    drawing.setAttribute('aria-label',find('[data-sheet-title]').textContent+'. '+summary());
  }
  // Live summary and checks. Rebuilt only when their text changes, so focus survives re-renders.
  const overviewBox=find('[data-overview]'), reviewBox=find('[data-review-overview]');
  let hints=[], overviewKey='', step=1;
  function tableRows(rows) {
    const table=document.createElement('table');table.className='summary-table';
    const body=table.createTBody();
    for(const r of rows) {
      const tr=body.insertRow();tr.className='depth-'+r.depth;
      const th=document.createElement('th');th.scope='row';th.textContent=r.label;
      const td=document.createElement('td');td.textContent=r.value;
      tr.append(th,td);
    }
    return table;
  }
  function overviewParts(rows,list) {
    const summaryPart=document.createElement('section');summaryPart.className='overview-summary';
    const h=document.createElement('h3');h.textContent='Oppsummering';
    summaryPart.append(h,tableRows(rows));
    const checkPart=document.createElement('section');checkPart.className='overview-checks';
    const head=document.createElement('h3');head.textContent='Kontroll ';
    const badge=document.createElement('span');badge.className='check-count';badge.textContent=list.length;
    badge.setAttribute('aria-label',list.length===1?'1 merknad':list.length+' merknader');
    head.append(badge);checkPart.append(head);
    if(!list.length) {
      const p=document.createElement('p');p.className='check-empty';p.textContent='Ingen merknader';checkPart.append(p);
    } else {
      const ul=document.createElement('ul');ul.className='check-list';
      list.forEach((hint,i)=>{
        const li=document.createElement('li'),button=document.createElement('button');
        button.type='button';button.dataset.hint=i;button.className='check-'+hint.level;
        const tag=document.createElement('em');tag.textContent=ferroChecks.levels[hint.level];
        const text=document.createElement('span');text.textContent=hint.text;
        button.append(tag,text);li.append(button);ul.append(li);
      });
      checkPart.append(ul);
    }
    return [summaryPart,checkPart];
  }
  // The summary table and the checks; with several parts, part by part, with the openings counted for each.
  let summaryRows=[];
  function overviewOf() {
    const list=allBodies();
    if(list.length<2) {const model={...state}, o=ferroChecks.overview(model);return {rows:ferroChecks.rows(o),checks:ferroChecks.run(model,o)};}
    const rects=ferroBodies.layout(list), m2=n=>fmt.format(n)+' m²', rows=[{label:'Grunnflate',value:m2(newArea()),depth:0}], checks=[];
    if(list.some(b=>b.existing)) rows.push({label:'Tilbygg til eksisterende bygg',value:'Ja',depth:0});
    list.forEach((b,i)=>{
      const size=[b.length,b.width,b.height].map(n=>fmt.format(n)).join(' × ')+' m';
      if(b.existing) {rows.push({label:bodyLabel(i)+' · '+size,value:roofNames[b.roof],depth:0});return;}
      const name=bodyLabel(i);
      const model={...state,...b,covered:ferroBodies.covered(list,rects,i)};
      const o=ferroChecks.overview(model);
      rows.push({label:name+' · '+size,value:roofNames[b.roof],depth:0});
      for(const r of ferroChecks.rows(o).slice(1)) rows.push({...r,depth:r.depth+1});
      for(const h of ferroChecks.run(model,o)) if(h.id!=='no-door') checks.push({...h,id:i+'-'+h.id,text:name+': '+h.text,target:{...h.target,body:i}});
    });
    if(!list.some(b=>!b.existing && b.openings.some(g=>g.type==='door'))) checks.push({id:'no-door',level:'tips',text:'Bygget har ingen dør. Legg til en dør for inngang og rømning.',target:{tab:'openings',add:'door'}});
    return {rows,checks};
  }
  function renderOverview() {
    const {rows,checks}=overviewOf();
    hints=[...checks,...bodyHints()].sort((a,b)=>(a.level==='viktig'?0:1)-(b.level==='viktig'?0:1));
    summaryRows=rows;
    const key=JSON.stringify([rows,hints]);
    const sendStep=find('[data-step="3"]');
    sendStep.dataset.count=hints.length || '';
    // The count is drawn by CSS only, so give screen readers the same number.
    if(hints.length) sendStep.setAttribute('aria-label','Send til Ferro, '+hints.length+(hints.length===1?' merknad':' merknader'));
    else sendStep.removeAttribute('aria-label');
    if(key===overviewKey) return;
    overviewKey=key;
    overviewBox.replaceChildren(...overviewParts(rows,hints));
    reviewBox.replaceChildren(...overviewParts(rows,hints));
  }
  const smooth=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  function openHint(hint) {
    const t=hint.target;
    if(step!==2) showStep(2,false);
    // A check on another part: that part becomes the active one first.
    if(t.body!==undefined && t.tab!=='body' && t.body!==active) {closePop(false);activate(t.body);render();}
    let focus;
    if(t.tab==='body') {if(view==='facade') view='volume';selectBody(t.body);drawing.scrollIntoView({block:'center',behavior:smooth()});return;}
    if(t.tab==='openings') {
      if(t.add) {startPlacing(t.add);drawing.scrollIntoView({block:'center',behavior:smooth()});return;}
      if(t.wall) {field('elevation').value=globalWall(t.wall);view='facade';}
      selectOpening(t.group,0);
      focus=field({width:'opWidth',height:'opHeight',sill:'opSill',left:'opLeft'}[t.prop || 'width']);
    } else if(t.tab==='roof') {if(view==='facade') view='volume';openPop(active?'body':'roof');return;}
    else if(t.tab==='stair') {selectStair(t.room,t.index,false);focus=find('[data-stair-edges] button[aria-pressed=true]') || field('stairOffset');}
    else {selectRoom(t.room,false);focus=field('roomW');}
    if(phone.matches) drawing.scrollIntoView({block:'start',behavior:smooth()});
    if(focus && !focus.closest('[hidden]')) {
      if(!phone.matches) focus.scrollIntoView({block:'center',behavior:smooth()});
      focus.focus({preventScroll:true});focus.select?.();
    }
  }
  for(const box of [overviewBox,reviewBox]) box.addEventListener('click',e=>{
    const button=e.target.closest('[data-hint]');
    if(button && hints[button.dataset.hint]) openHint(hints[button.dataset.hint]);
  });
  // A new size keeps rooms (they are relative) and openings; only openings that no longer fit are narrowed.
  const dims=()=>({length:state.length,width:state.width,height:state.height});
  function fitOpenings(before) {
    const round=n=>Math.max(.01,Math.floor(n*100)/100);
    const oldLimit=ferroOpenings.limits({...state,...before});
    for(const g of state.openings) {
      const span=g.wall.startsWith('side')?'length':'width';
      const room=state[span]-2*ferroChecks.corner;
      if(g.count*g.width<=before[span]-2*ferroChecks.corner+1e-8 && g.count*g.width>room+1e-8) g.width=round(Math.max(room,state[span]*.5)/g.count);
      // Hand-placed openings that now stick out past the end of the wall slide back onto it.
      if(Number.isFinite(g.x) && g.x+g.width>state[span]-ferroChecks.corner+1e-8) g.x=ferroOpenings.snap(state,g.wall,g.x,g.width);
    }
    // Heights follow the roof profile, so a gate under the gable slope keeps its height while it still fits there.
    const newLimit=ferroOpenings.limits(state);
    state.openings.forEach((g,i)=>{
      if(g.height<=oldLimit[i]+1e-8 && g.height>newLimit[i]+1e-8) g.height=round(g.type==='window'?Math.min(state.height*.6,newLimit[i]):newLimit[i]);
    });
  }
  // One popover at a time, anchored to what was tapped: the roof, a wall, a wing or terrace, an opening or a room.
  // On phones it is a low bottom sheet, so the model stays in view above it.
  const phone=matchMedia('(max-width:760px)');
  const panelBox=find('#sketch-tools');
  let pop=null, popReturn=null, placedFor='';
  const popKind=()=>sel?.kind || pop?.kind || '';
  function openPop(kind,extra={},focus=true) {
    const from=document.activeElement;
    if(!popKind()) popReturn=from;
    sel=null;closeRename(false);placing=null;choosingStair=null;showAddMenu(false);
    pop={kind,...extra};
    if(kind==='roof' || kind==='body' || kind==='wall') workIn(active);
    if(kind==='part') {field('partSide').value=extra.side;loadPart();}
    if(kind==='roof' || kind==='wall' || kind==='part') steel=false;
    if(view==='plan' && kind!=='part' && kind!=='body') view='volume';
    render();showInspector(focus);
  }
  // Closes the popover and clears the selection. focus: give focus back to what opened it.
  // keep: the active part stays active (its measurements are being edited); otherwise the main building is active again.
  function closePop(focus=true,keep=false) {
    const had=popKind();
    sel=null;pop=null;closeRename(false);
    if(!keep && active) activate(0);
    panelBox.hidden=true;placedFor='';panelBox.style.minHeight='';
    if(had && focus) {
      // A target on the drawing is redrawn on every change: find it again by its key.
      const key=popReturn?.dataset?.key, again=key && !popReturn.isConnected?drawing.querySelector('[data-key="'+key+'"]'):null;
      const target=again || popReturn;
      const back=target && target.isConnected && !target.closest('[hidden]')?target:drawing;
      back.focus({preventScroll:true});
    }
    popReturn=null;
  }
  function toggleTools(open) {panelBox.hidden=!open;}
  // A tilbygg or an existing building whose wall, or whose only room, has the popover open: «Slett» takes the whole part.
  function partDeletable(kind=popKind()) {return !!active && kind==='wall';}
  // After anything is deleted: the popover closes, the drawing, summary and checks are redrawn and the drawing has focus.
  function deleted() {
    closePop(false);update();drawing.focus({preventScroll:true});
  }
  // Undo, one step: the sketch as it was before a delete, a move to another level or a change the sketch made by itself.
  // A small note with «Angre» shows for 8 seconds; Ctrl+Z (Cmd+Z) does the same while it shows.
  const undoBox=find('[data-undo]');
  let undoSnap=null, undoTimer=0;
  function remember() {return {bodies:ferroSketchState.snapshot(allBodies()),active};}
  // Rooms and openings of every part, to tell whether a change of size or place moved them as well.
  const contents=list=>list.map(b=>[b.rooms,b.openings]);
  function offerUndo(message,snap) {
    if(!snap) return;
    undoSnap=snap;undoBox.querySelector('[data-undo-text]').textContent=message;undoBox.hidden=false;
    clearTimeout(undoTimer);undoTimer=setTimeout(()=>{undoBox.hidden=true;undoSnap=null;},8000);
  }
  function offerAutomatic(snap) {
    if(!ferroSketchState.same(contents(snap.bodies),contents(allBodies()))) offerUndo('Rom eller åpninger ble flyttet eller endret.',snap);
  }
  function putBack(snap) {
    ferroSketchState.restore(bodies,snap.bodies);
    active=Math.min(snap.active,bodies.length-1);loadActive();
  }
  function undo() {
    if(!undoSnap) return false;
    const snap=undoSnap;undoSnap=null;undoBox.hidden=true;clearTimeout(undoTimer);
    closePop(false);putBack(snap);bodyNotes.length=0;fitRooms();update();
    liveValue.textContent='Endringen er angret.';drawing.focus({preventScroll:true});
    return true;
  }
  undoBox.querySelector('[data-undo-button]').onclick=undo;
  find('[data-close-tools]').onclick=()=>{closePop();render();};
  // Shows the popover; on phones the drawing scrolls so the selection stays visible above the sheet.
  function showInspector(focus) {
    if(drag) return;
    toggleTools(true);placePop();
    if(focus!==false) requestAnimationFrame(()=>find('[data-inspector-title]').focus({preventScroll:true}));
    pinAbove();
  }
  // Phones: the drawing stays in view above the bottom sheet, after every change of view or selection.
  function pinAbove() {
    if(!phone.matches || panelBox.hidden) return;
    requestAnimationFrame(()=>{
      const r=paper.getBoundingClientRect(), top=panelBox.getBoundingClientRect().top;
      if(r.bottom>top || r.top<0) window.scrollBy({top:Math.max(r.top-6,r.bottom-top+8),behavior:'instant'});
    });
  }
  function clearSelection(rerender=true) {
    closePop(false);
    if(rerender) render();
  }
  // Always inside the sheet and the window.
  // Placed once for each thing it opens for (placedFor). Changing a value inside it, or dragging an opening, leaves it where it is.
  const popTarget=()=>[popKind(),active,sel?keyOf(sel):pop?.wall || pop?.side || '',view,phone.matches].join('|');
  function placePop(force=false) {
    if(panelBox.hidden) {placedFor='';return;}
    const target=popTarget();
    if(!force && (target===placedFor || (drag?.kind==='opening' && drag.moved))) return;
    placedFor=target;panelBox.style.minHeight='';
    panelBox.classList.toggle('as-sheet',phone.matches);
    if(phone.matches) {panelBox.style.left=panelBox.style.top=panelBox.style.maxHeight='';return;}
    const box=paper.getBoundingClientRect();
    const viewTop=Math.max(box.top,0)+4, viewBottom=Math.min(box.bottom,innerHeight)-4;
    // No taller than the part of the sheet in view, so its bottom edge with «Slett» is on screen; the content scrolls inside it.
    panelBox.style.maxHeight=Math.max(220,Math.min(box.height-8,innerHeight-16,viewBottom-viewTop))+'px';
    const w=panelBox.offsetWidth, h=panelBox.offsetHeight;
    if(popMoved) {setPop(popMoved.x,popMoved.y);return;}
    // Docked at the right edge of the sheet, from the top of the part of the sheet in view; the drawing is fitted
    // into the rest of the sheet (freeArea), so what is being edited is never under it.
    const y=Math.max(box.top+4,Math.min(box.bottom-h-4,viewTop));
    panelBox.style.left=(box.width-w-4)+'px';panelBox.style.top=(y-box.top)+'px';
  }
  // The visitor can drag the box by its heading; it then stays where it was put, also for the next thing it opens for.
  let popMoved=null;
  function setPop(x,y) {
    const box=paper.getBoundingClientRect();
    x=Math.max(4,Math.min(box.width-panelBox.offsetWidth-4,x));y=Math.max(4,Math.min(box.height-panelBox.offsetHeight-4,y));
    panelBox.style.left=x+'px';panelBox.style.top=y+'px';
    return {x,y};
  }
  const popHead=panelBox.querySelector('.tools-heading');
  popHead.addEventListener('pointerdown',e=>{
    if(phone.matches || e.button || e.target.closest('button')) return;
    const from={x:e.clientX-panelBox.offsetLeft,y:e.clientY-panelBox.offsetTop};
    popHead.setPointerCapture(e.pointerId);panelBox.classList.add('is-moving');e.preventDefault();
    const move=m=>{popMoved=setPop(m.clientX-from.x,m.clientY-from.y);};
    // Once put down, the drawing is fitted again beside the box.
    const end=()=>{popHead.removeEventListener('pointermove',move);panelBox.classList.remove('is-moving');render();};
    popHead.addEventListener('pointermove',move);
    popHead.addEventListener('pointerup',end,{once:true});popHead.addEventListener('pointercancel',end,{once:true});
  });
  // On phones the sheet stands on the bottom edge: while it shows the same thing it never gets lower,
  // so a field that hides (the ridge height under a flat roof) does not make its top edge jump.
  function holdSheet() {
    if(panelBox.hidden || !phone.matches) return;
    const h=panelBox.offsetHeight;
    if(h>(parseFloat(panelBox.style.minHeight) || 0)) panelBox.style.minHeight=h+'px';
  }
  addEventListener('resize',()=>placePop(true));
  // On scroll the box keeps its place but its height follows the window, so its bottom edge with «Slett» stays on screen.
  let scrollPlaced=0;
  addEventListener('scroll',()=>{
    if(scrollPlaced || panelBox.hidden || phone.matches) return;
    scrollPlaced=requestAnimationFrame(()=>{
      scrollPlaced=0;
      const box=paper.getBoundingClientRect(), top=panelBox.getBoundingClientRect().top;
      panelBox.style.maxHeight=Math.max(220,Math.min(box.bottom,innerHeight)-Math.max(top,0)-8)+'px';
    });
  },{passive:true});
  phone.addEventListener('change',()=>placePop(true));
  // Outside the popover, its opener and the drawing, a press closes it.
  // The path is read, not the target: a press on the drawing redraws it first, so the pressed shape is gone from the page by now.
  document.addEventListener('pointerdown',e=>{
    if(panelBox.hidden || step!==2) return;
    const path=e.composedPath();
    // The view switch keeps the selection: a room stays selected from the plan to the open model and back.
    if([panelBox,drawing,find('[data-add-tools]'),handleBar,dimBox,renameBox,levelBar,find('[data-interior]'),...root.querySelectorAll('[data-view]')].some(el=>path.includes(el))) return;
    closePop(false);render();
  });
  function selectOpening(group,copy) {
    if(sel?.kind!=='opening') popReturn=document.activeElement;
    sel={kind:'opening',group,copy};pop=null;placing=null;steel=false;
    render();showInspector(false);
  }
  function selectKey(key) {
    const [kind,a,b,c]=key.split(':');
    if(kind==='o') selectOpening(Number(a),Number(b));
    else if(kind==='w') openPop('wall',{wall:a});
    else if(kind==='p') openPop('part',{side:a});
    else if(kind==='b') selectBody(Number(a));
    else if(kind==='a') {const part=allBodies()[Number(a)];attachAt(Number(a),b,(b.startsWith('side')?part.length:part.width)/2);}
    else if(kind==='r') selectRoom(Number(a));
    else if(kind==='s') selectStair(Number(a),Number(b));
  }
  const keyOf=s=>!s?'':s.kind==='opening'?'o:'+s.group+':'+s.copy:s.kind==='stair'?'s:'+s.room+':'+s.index:'r:'+s.id;
  function hitSize() {
    const w=drawing.clientWidth || 720;
    return (matchMedia('(pointer:coarse)').matches || phone.matches?44:26)*720/w;
  }
  // Popover fields follow the model; a field the visitor is typing in is left alone.
  const fmt2=n=>String(Math.round(n*100)/100);
  // Writes a property of a control only when it changes, so a slider being dragged is never reset under the pointer.
  const put=(input,prop,value)=>{if(input[prop]!==String(value)) input[prop]=value;};
  // filledFor: the opening or room the fields were last filled for. A new one refills them all, even the focused field.
  let filledFor='';
  const setValue=(input,value)=>{if((document.activeElement!==input || filledFor!==keyOf(sel)) && input.value!==String(value)) input.value=value;};
  // Text in the popover is only touched when it changes.
  const text=(el,value)=>{if(el.textContent!==value) el.textContent=value;};
  for(const name of names) field('roomUse').add(new Option(name,name));
  const currentOpening=()=>sel?.kind==='opening'?state.openings[sel.group]:null;
  const placedOf=s=>openingLayout?.placed.find(p=>p.group===s.group && p.copy===s.copy);
  function fillInspector() {
    const kind=popKind(), title=find('[data-inspector-title]');
    root.querySelectorAll('[data-inspect]').forEach(p=>{const off=p.dataset.inspect!==kind && p.dataset.also!==kind;if(p.hidden!==off) p.hidden=off;});
    if(!kind || drag?.fresh) {panelBox.hidden=true;filledFor='';placedFor='';return;}
    // A further part is reached through its wall: that popover takes it away whole.
    const wholePart=partDeletable(kind);
    find('[data-body-delete]').parentElement.hidden=kind!=='body' && !wholePart;
    // The roof direction is a part's own choice; the main building's ridge runs along its length.
    find('[data-body-way]').hidden=kind!=='body' || state.roof==='flat';
    if(kind==='opening') {
      for(const option of field('opWall').options) text(option,wallName(option.value));
      const g=state.openings[sel.group], op=placedOf(sel), span=ferroOpenings.spanOf(state,g.wall), pinned=ferroOpenings.pinned(state,g.wall);
      text(title,ferroOpenings.types[g.type]+' '+(sel.group+1)+(g.count>1?' · '+(sel.copy+1)+' av '+g.count:''));
      setValue(field('opType'),g.type);setValue(field('opWall'),g.wall);
      setValue(field('opWidth'),fmt2(g.width));setValue(field('opHeight'),fmt2(g.height));
      const size=ferroOpenings.sizeLimits(cov(),sel.group), lift=ferroOpenings.sill(state,g), top=ferroOpenings.sillMax(state,sel.group);
      field('opWidth').max=fmt2(size.width);field('opHeight').max=fmt2(size.height);
      text(find('[data-op-sill-label]'),(g.type==='window'?'Brystning':'Terskel')+' over gulv (m)');
      field('opSill').max=fmt2(Math.max(lift,top));setValue(field('opSill'),fmt2(lift));
      field('opLeft').disabled=!op;field('opLeft').max=fmt2(Math.max(0,span-g.width));
      const left=op?ferroOpenings.fromLeft(state,g.wall,op.start,g.width):0;
      setValue(field('opLeft'),op?fmt2(left):'');
      // The step buttons stop where the opening meets a corner, another opening or the roof line.
      const free=Number.isFinite(g.x)?ferroOpenings.room(cov(),sel.group):{lo:ferroOpenings.corner,hi:span-ferroOpenings.corner};
      const [leftMin,leftMax]=[ferroOpenings.fromLeft(state,g.wall,free.lo,g.width),ferroOpenings.fromLeft(state,g.wall,free.hi-g.width,g.width)].sort((a,b)=>a-b);
      root.querySelectorAll('[data-nudge=left]').forEach(b=>b.disabled=!op || (b.dataset.by<0?left<=leftMin+1e-6:left>=leftMax-1e-6));
      root.querySelectorAll('[data-nudge=sill]').forEach(b=>b.disabled=b.dataset.by<0?lift<=1e-6:lift>=top-1e-6);
      find('[data-op-count]').hidden=pinned;setValue(field('opCount'),g.count);
      text(find('[data-op-note]'),!op?'Åpningene får ikke plass på denne veggen slik de er nå. Gjør dem mindre eller færre, eller velg en annen fasade.':
        g.count>1?'De '+g.count+' like åpningene fordeles jevnt langs veggen. Flytt én av dem for å plassere dem hver for seg.':
        'Avstanden måles fra venstre hjørne slik fasaden er tegnet. Veggen er '+fmt.format(span)+' m.');
    } else if(kind==='room') {
      const r=selectedRoom(), upper=ferroRooms.storeys.includes(r.level);
      text(title,ferroRooms.names(state.rooms)(r)+(bodies.length>1?' · '+bodyLabel(active):''));
      setValue(field('roomName'),r.name);field('roomName').placeholder=r.level==='deck'?'Mesanin':r.level==='loft'?'Loft':r.use;
      // A use from an older sketch that is no longer offered stays in the list for that room.
      if(![...field('roomUse').options].some(o=>o.value===r.use)) field('roomUse').add(new Option(r.use,r.use));
      setValue(field('roomUse'),r.use);
      // Etasje: the storeys a room can stand on (3. etasje only where the walls are that high), or the platform's own level.
      const options=upper?ferroRooms.storeys.filter(l=>l!=='third' || r.level==='third' || ferroRooms.allowed(state,'third')):[r.level];
      const select=field('roomLevel');
      if(select.dataset.options!==options.join()) {select.dataset.options=options.join();select.replaceChildren(...options.map(l=>new Option(ferroRooms.titles[l],l)));}
      select.disabled=!upper;setValue(select,r.level);
      setValue(field('roomW'),fmt2(r.w));setValue(field('roomD'),fmt2(r.d));
      setValue(field('roomX'),fmt2(r.x));setValue(field('roomY'),fmt2(r.y));
      put(field('roomW'),'max',fmt2(state.length));put(field('roomD'),'max',fmt2(state.width));
      put(field('roomX'),'max',fmt2(Math.max(0,state.length-r.w)));put(field('roomY'),'max',fmt2(Math.max(0,state.width-r.d)));
      const free=k=>{const step=Number(k.by);const q={...r,[k.axis]:Math.round((r[k.axis]+step)*1000)/1000};return ferroRooms.fits(state,state.rooms,q);};
      root.querySelectorAll('[data-room-nudge]').forEach(b=>b.disabled=!free({axis:b.dataset.roomNudge,by:b.dataset.by}));
      const heightBox=find('[data-room-height]');
      heightBox.hidden=r.level==='loft';
      if(!heightBox.hidden) {
        const [lo,hi]=heightRange(r), input=field('roomH');
        text(find('[data-room-height-label]'),r.level==='deck'?'Dekkehøyde (m)':'Romhøyde (m)');
        put(input,'min',fmt2(lo));put(input,'max',fmt2(hi));input.required=r.level==='deck';
        input.placeholder=r.level==='deck'?'':'ca. '+fmt.format(ferroRooms.roomHeight(state,r))+' netto (automatisk)';
        setValue(input,Number.isFinite(r.height)?fmt2(r.height):r.level==='deck'?fmt2(ferroRooms.floorHeight(state,'deck',r)):'');
      }
      // Mezzanine: quick heights and what they leave under and over the deck.
      const deck=r.level==='deck';
      find('[data-deck-heights]').hidden=!deck;find('[data-deck-note]').hidden=!deck;
      if(deck) {
        const chips=ferroRooms.deckChips(state,r);
        root.querySelectorAll('[data-deck-height]').forEach(b=>{const c=chips.find(q=>q.value===b.dataset.deckHeight);b.setAttribute('aria-pressed',c.on);b.disabled=c.off && !c.on;b.title=c.off && !c.on?'Passer ikke her.':'';});
        const h=ferroRooms.floorHeight(state,'deck',r);
        text(find('[data-deck-note]'),'Fri høyde under dekket ca. '+fmt.format(round2(h-ferroRooms.BUILDUP))+' m · '+fmt.format(round2(state.height-h))+' m opp til veggtopp.');
      }
      // Gulvet i 2. (3.) etasje: how high over 1. etasje the floor of the room's storey lies, for the whole storey.
      const storeyBox=find('[data-storey-floor]');
      storeyBox.hidden=r.level!=='second' && r.level!=='third';
      if(!storeyBox.hidden) {
        const input=field('storeyFloor'), {lo,hi}=ferroRooms.floorRange(state,r.level), key=r.level==='second'?'floor2':'floor3';
        text(find('[data-storey-floor-label]'),'Gulvet i '+ferroRooms.titles[r.level]+' (m)');
        put(input,'min',fmt2(lo));put(input,'max',fmt2(hi));
        input.placeholder=fmt.format(Math.round(ferroRooms.floorHeight(state,r.level)*100)/100)+' (fordelt jevnt)';
        input.title='Høyden fra gulvet i 1. etasje til gulvet i '+ferroRooms.titles[r.level]+'. Gjelder hele etasjen.';
        setValue(input,Number.isFinite(state[key])?fmt2(ferroRooms.floorHeight(state,r.level)):'');
      }
      find('[data-loft-insulation]').hidden=r.level!=='loft';
      if(r.level==='loft') setValue(field('loftInsulation'),r.insulation || 'Avklares');
      // The place is measured from the part's own Fremre gavl and Langside B, named as the visitor sees them on the whole building.
      const fromX=lower(wallName('front')), fromY=lower(wallName('sideB'));
      text(find('[data-room-x-label]'),'Fra '+fromX+' (m)');text(find('[data-room-y-label]'),'Fra '+fromY+' (m)');
      for(const b of root.querySelectorAll('[data-room-nudge]')) {
        const toward=b.dataset.by<0, wall=b.dataset.roomNudge==='x'?fromX:fromY;
        b.setAttribute('aria-label',(toward?'Flytt 0,1 m mot ':'Flytt 0,1 m bort fra ')+wall);
      }
      text(find('[data-room-note]'),'Areal '+fmt.format(Math.round(r.w*r.d*10)/10)+' m².');
      const doorable=ferroRooms.doorsOf(state,state.rooms,r).length>0, addDoor=find('[data-room-door-add]');
      addDoor.hidden=!doorable;addDoor.disabled=ferroRooms.doorsOf(state,state.rooms,r).length>=ferroRooms.MAX_DOORS || !ferroRooms.addDoor(state,state.rooms,r);
      find('[data-room-door-remove]').hidden=!r.doors?.length;
      text(find('[data-room-delete]'),{deck:'Slett mesaninen',loft:'Slett loftet'}[r.level] || 'Slett rommet');
    } else if(kind==='stair') fillStair(title);
    else if(kind==='roof') text(title,'Tak');
    else if(kind==='wall') {
      text(title,(bodies.length>1?bodyLabel(active)+' · ':'')+'Vegg · '+wallName(pop.wall));
      // A building that stands there already gets no base wall from us.
      find('[data-base-wall]').hidden=bodies[active].existing;
      field('baseWall').checked=state.base!==false;
    }
    else if(kind==='body') fillBody(title);
    else if(kind==='part') {
      const part=state.parts[pop.side];
      text(title,part?ferroMassing.types[part.type]+' · '+ferroOpenings.walls[pop.side]:'Tilbygg');
      const del=find('[data-part-delete]');del.disabled=!part;text(del,part?'Slett '+ferroMassing.types[part.type].toLowerCase():'Slett');
    }
    if(panelBox.hidden) panelBox.hidden=false;
    filledFor=keyOf(sel);
  }
  // The stair popover: its edge, its place along the edge, the way it climbs, its width.
  // Buttons are rebuilt only when what they say changes, so a focused one keeps its focus.
  function buttons(box,list) {
    const key=JSON.stringify(list.map(b=>[b.label,b.value]));
    if(box.dataset.list!==key) {
      box.dataset.list=key;
      box.replaceChildren(...list.map(b=>Object.assign(document.createElement('button'),{type:'button',textContent:b.label,value:b.value})));
    }
    [...box.children].forEach((el,i)=>{const b=list[i];el.setAttribute('aria-pressed',b.on);el.disabled=!!b.off && !b.on;el.title=b.off && !b.on?'Trappen får ikke plass der.':'';});
  }
  function fillStair(title) {
    const s=selectedStair(), r=state.rooms.find(q=>q.id===sel.room);
    text(title,'Trapp · til '+stairName(s)+(bodies.length>1?' · '+bodyLabel(active):''));
    const spec=s.missing?null:ferroStairs.specOf(state,s);
    const places=ferroStairs.places(state,sel.room,sel.index), list=[];
    for(const q of places) {
      if(q.inside && q.edge!=='ridge') {
        const has=list.find(b=>b.value==='inside');
        if(has) {has.off=has.off && !q.fits;continue;}
        list.push({label:stairEdgeName(q.edge,true,r),value:'inside',on:!!spec?.inside,off:!q.fits});
      } else list.push({label:stairEdgeName(q.edge,q.inside,r),value:q.edge,on:!!spec && spec.edge===q.edge && !!spec.inside===q.inside,off:!q.fits});
    }
    list.sort((a,b)=>(a.value==='inside' || a.value==='ridge'?1:0)-(b.value==='inside' || b.value==='ridge'?1:0));
    buttons(find('[data-stair-edges]'),list);
    const isL=s.type==='L', isWrap=s.type==='wrap', isTop=s.type==='top', isU=s.type==='U', bent=isL || isWrap || isU;
    // Round a lift needs a platform with an opening in its floor (not a loft) and a rise that gives the three flights treads.
    const wrapOff=r.level==='loft' || !ferroStairs.size({type:'wrap',turn:'left',width:s.width},s.rise);
    // An L stair needs a tread on each flight: not at a rise of about 0,5 m or less.
    const lOff=!ferroStairs.size({type:'L',turn:'left',width:s.width},s.rise), uOff=!ferroStairs.size({type:'U',turn:'left',width:s.width},s.rise);
    // A top landing stands outside the platform along an edge: not on a loft.
    buttons(find('[data-stair-types]'),[{label:'Rett',value:'straight',on:!bent && !isTop},{label:'Med topprepos',value:'top',on:isTop,off:r.level==='loft'},{label:'L-trapp',value:'L',on:isL,off:lOff},{label:'U-trapp',value:'U',on:isU,off:r.level==='loft' || uOff},{label:'Rundt heis',value:'wrap',on:isWrap,off:wrapOff}]);
    find('[data-stair-turn]').hidden=!bent;
    buttons(find('[data-stair-turns]'),[{label:'Venstre',value:'left',on:bent && s.turn==='left'},{label:'Høyre',value:'right',on:bent && s.turn==='right'}]);
    find('[data-stair-core]').hidden=!isWrap;
    buttons(find('[data-stair-cores]'),[{label:'Løfteplattform',value:'lift',on:isWrap && s.core!=='open'},{label:'Åpen',value:'open',on:isWrap && s.core==='open'}]);
    const ways=ferroStairs.ways(state,sel.room,sel.index);
    find('[data-stair-way]').hidden=ways.length<2;
    buttons(find('[data-stair-ups]'),ways.map(w=>({label:'Opp mot '+stairWall(ferroStairs.toward[w.up]),value:w.up,on:spec?.up===w.up,off:!w.fits})));
    // «Utførelse»: only for a stair to a deck or a loft; a ladder only to a deck and up to 6 m.
    find('[data-stair-pitch]').hidden=r.level!=='deck' && r.level!=='loft';
    buttons(find('[data-stair-pitches]'),[{label:'Vanlig trapp',value:'normal',on:!s.pitch},{label:'Driftstrapp (bratt)',value:'steep',on:s.pitch==='steep'},{label:'Leider',value:'ladder',on:s.pitch==='ladder',off:r.level!=='deck' || s.rise>ferroStairs.LADDER_MAX+1e-9}]);
    const range=ferroStairs.range(state,sel.room,sel.index), offset=field('stairOffset');
    find('[data-stair-along]').hidden=!spec;
    if(spec) {
      setValue(offset,fmt2(spec.offset));
      if(range) {put(offset,'min',fmt2(range.lo));put(offset,'max',fmt2(range.hi));}
      const start=spec.edge==='ridge' || spec.edge[0]==='y'?'front':'sideB';
      text(find('[data-stair-along] label'),'Langs kanten (m)');
      offset.title='Målt fra hjørnet mot '+stairWall(start)+'.';
      root.querySelectorAll('[data-stair-nudge]').forEach(b=>{
        const by=Number(b.dataset.stairNudge);
        b.disabled=!range || (by<0?spec.offset<=range.lo+1e-6:spec.offset>=range.hi-1e-6);
        b.setAttribute('aria-label',(by<0?'Flytt trappen 0,1 m mot ':'Flytt trappen 0,1 m bort fra ')+stairWall(start));
      });
    }
    setValue(field('stairWidth'),fmt2(s.width));
    const wide=ferroStairs.widthRange(s.pitch), wfield=field('stairWidth');
    put(wfield,'min',wide.min);put(wfield,'max',wide.max);wfield.disabled=wide.min===wide.max;
    root.querySelectorAll('[data-stair-width]').forEach(b=>b.disabled=Number(b.dataset.stairWidth)<0?s.width<=wide.min+1e-6:s.width>=wide.max-1e-6);
    const steps=ferroStairs.risers(s.rise,s.pitch), size=fmt.format(Math.round(s.rise/steps*1000)/10)+' cm';
    text(find('[data-stair-note]'),s.missing?'Det er ikke plass til trappen ved kanten. Plasseringen avklares i tilbudsfasen.':
      s.invalid?'Trappen får ikke plass der den står. Flytt den, eller velg Plasser automatisk.':
      steps+(s.pitch==='ladder'?' trinn på '+size+' · Leider'+(s.rise>3?' med ryggbøyle':'')+' · '+fmt.format(s.w)+' × '+fmt.format(s.d)+' m':' trinn på '+size+' · '+(s.pitch==='steep'?'Driftstrapp · ':'')+(isWrap?(s.core==='open'?'Trapp rundt åpent trapperom':'Trapp rundt heis')+' · '+fmt.format(s.w)+' × '+fmt.format(s.d)+' m · to hjørnepodester':isTop?'Rett trapp med repos øverst · '+fmt.format(Math.max(s.w,s.d))+' m lang':isU?'U-trapp '+fmt.format(s.w)+' × '+fmt.format(s.d)+' m · mellomrepos':isL?'L-trapp '+fmt.format(s.w)+' × '+fmt.format(s.d)+' m · hjørnepodest':fmt.format(Math.max(s.w,s.d))+' m lang'+(ferroStairs.landed(s.rise,s.pitch)?' · med repos':'')))+'.'+(s.auto?' Plassert automatisk.':''));
    find('[data-stair-auto]').disabled=!!s.auto;
    const deckLine=find('[data-stair-deck]');deckLine.hidden=r.level!=='deck';
    if(!deckLine.hidden) text(find('[data-stair-deck-value]'),ferroRooms.floorHeight(state,'deck',r).toFixed(1).replace('.',','));
  }
  find('[data-stair-deck-height]').onclick=()=>{if(sel?.kind==='stair') selectRoom(sel.room,true);};
  find('[data-stair-edges]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || b.getAttribute('aria-pressed')==='true') return;
    if(b.value==='inside') stairTo('',true); else stairTo(b.value,b.value==='ridge');
  };
  find('[data-stair-types]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || sel?.kind!=='stair') return;
    stairType(b.value);
  };
  find('[data-stair-pitches]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || sel?.kind!=='stair') return;
    stairPitch(b.value);
  };
  find('[data-stair-turns]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || sel?.kind!=='stair') return;
    stairTurn(b.value);
  };
  find('[data-stair-cores]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || sel?.kind!=='stair') return;
    stairCore(b.value);
  };
  find('[data-stair-ups]').onclick=e=>{
    const b=e.target.closest('button');if(!b || b.disabled || sel?.kind!=='stair') return;
    const way=ferroStairs.ways(state,sel.room,sel.index).find(w=>w.up===b.value);
    if(!way?.fits) return;
    setStair(way.spec);update();sayStair(selectedStair());
  };
  // Opening fields.
  function ensurePinned() {
    const g=currentOpening();
    if(!ferroOpenings.pinned(state,g.wall)) {const map=ferroOpenings.pin(state,g.wall);sel={kind:'opening',group:map(sel.group,sel.copy),copy:0};if(placedFor) placedFor=popTarget();if(filledFor) filledFor=keyOf(sel);}
    return currentOpening();
  }
  const keepOnWall=g=>{if(Number.isFinite(g.x)) g.x=Math.round(Math.max(0,Math.min(g.x,ferroOpenings.spanOf(state,g.wall)-g.width))*1000)/1000;};
  // Typed values are kept inside the wall, clear of other openings and under the roof line (see js/openings.js).
  // While typing the field keeps what was typed; when it is left it shows the value the sketch uses.
  const number=e=>e.target.value!=='' && Number.isFinite(e.target.valueAsNumber)?Math.round(e.target.valueAsNumber*100)/100:NaN;
  field('opWidth').oninput=e=>{const g=currentOpening(), v=number(e);if(!g || !(v>0)) return;ferroOpenings.resize(cov(),sel.group,{width:v});update();};
  field('opHeight').oninput=e=>{const g=currentOpening(), v=number(e);if(!g || !(v>0)) return;ferroOpenings.resize(cov(),sel.group,{height:v});update();};
  field('opSill').oninput=e=>{const g=currentOpening(), v=number(e);if(!g || !Number.isFinite(v)) return;g.sill=ferroOpenings.lift(state,sel.group,v);update();};
  field('opCount').oninput=e=>{
    const g=currentOpening(), v=number(e);if(!g || !Number.isInteger(v) || v<1) return;
    g.count=v;sel.copy=Math.min(sel.copy,g.count-1);keepOnWall(g);update();
  };
  // Moves the selected opening so its left edge, as the facade is drawn, is at left metres from the left corner.
  function moveOpening(left) {
    if(!currentOpening()) return;
    const g=ensurePinned();
    g.x=ferroOpenings.moveTo(cov(),sel.group,ferroOpenings.fromLeft(state,g.wall,left,g.width));
    update();
  }
  field('opLeft').oninput=e=>{const v=number(e);if(Number.isFinite(v)) moveOpening(v);};
  for(const name of ['opWidth','opHeight','opSill','opLeft','opCount']) field(name).onchange=()=>fillInspectorField(name);
  // Puts the value the sketch uses back into a field the visitor just left or confirmed.
  function fillInspectorField(name) {
    const input=field(name), g=currentOpening(), op=g && placedOf(sel);
    if(!g) return;
    const value={opWidth:g.width,opHeight:g.height,opSill:ferroOpenings.sill(state,g),opCount:g.count,opLeft:op?ferroOpenings.fromLeft(state,g.wall,op.start,g.width):''}[name];
    input.value=value===''?'':fmt2(value);
  }
  // The − and + beside the position and the sill move the opening 0.1 m.
  function nudgeOpening(what,by) {
    const g=currentOpening();if(!g) return;
    if(what==='sill') {g.sill=ferroOpenings.lift(state,sel.group,ferroOpenings.sill(state,g)+by);update();return;}
    const op=placedOf(sel);if(!op) return;
    moveOpening(ferroOpenings.fromLeft(state,g.wall,op.start,g.width)+by);
  }
  root.querySelectorAll('[data-nudge]').forEach(b=>b.onclick=()=>nudgeOpening(b.dataset.nudge,Number(b.dataset.by)));
  field('opType').onchange=e=>{
    const g=currentOpening();if(!g) return;
    // A new type starts from its own height above the floor: a window mid-wall, a door or gate on the floor.
    g.type=e.target.value;delete g.sill;update();
  };
  field('opWall').onchange=e=>{
    const g=currentOpening();if(!g) return;
    const wall=e.target.value, span=ferroOpenings.spanOf(state,wall);
    if(ferroOpenings.pinned(state,wall)) {
      // Joining a hand-placed wall: the copies are spread over it as single openings.
      const copies=Array.from({length:g.count},(_,k)=>({...g,wall,count:1,x:ferroOpenings.snap(state,wall,span*(k+.5)/g.count-g.width/2,g.width)}));
      state.openings.splice(sel.group,1,...copies);
    } else {g.wall=wall;delete g.x;}
    sel.copy=0;
    if(view==='facade') field('elevation').value=globalWall(wall);
    update();
  };
  function duplicateOpening() {
    const g=currentOpening();if(!g) return;
    if(ferroOpenings.pinned(state,g.wall)) sel={kind:'opening',group:ferroOpenings.duplicate(cov(),sel.group),copy:0};
    else {g.count++;sel.copy=g.count-1;}
    update();
  }
  function deleteOpening() {
    const g=currentOpening();if(!g) return;
    const snap=remember();
    if(g.count>1) g.count--;else state.openings.splice(sel.group,1);
    deleted();offerUndo(ferroOpenings.types[g.type]+' er slettet.',snap);
  }
  find('[data-op-duplicate]').onclick=duplicateOpening;
  find('[data-op-delete]').onclick=deleteOpening;
  // The + on the model is the one place to add things: openings (choose, then tap a wall), rooms, a mezzanine or loft, and parts.
  const addMenu=find('[data-add-menu]'), addToggle=find('[data-add-toggle]'), placingNote=find('[data-placing-note]');
  function showAddMenu(open) {
    addMenu.hidden=!open;addToggle.setAttribute('aria-expanded',open);
    if(open) {
      find('[data-add-inside=loft]').hidden=state.roof!=='gable' || !ferroRooms.loftUseful(state);
      find('[data-add-stair]').hidden=!stairCandidates();
      const full=bodies.length>=ferroBodies.MAX, more=find('[data-add-body]');
      more.setAttribute('aria-disabled',full);more.title=full?'Skissen har allerede fire bygningsdeler.':'';
      addMenu.querySelector('button').focus();
    }
  }
  addToggle.onclick=()=>{if(addMenu.hidden && popKind()) {closePop(false);render();}showAddMenu(addMenu.hidden);};
  addMenu.addEventListener('keydown',e=>{
    if(e.key==='Escape') {e.preventDefault();e.stopPropagation();showAddMenu(false);addToggle.focus();}
  });
  root.querySelectorAll('[data-place-type]').forEach(b=>b.onclick=()=>startPlacing(b.dataset.placeType));
  root.querySelectorAll('[data-add-inside]').forEach(b=>b.onclick=()=>addInside(b.dataset.addInside));
  // A wing, terrace or balcony goes on the first long wall that has none, then a gable.
  root.querySelectorAll('[data-add-part]').forEach(b=>b.onclick=()=>{
    showAddMenu(false);
    const side=['sideA','sideB','front','back'].find(w=>!state.parts[w]);
    if(!side) {addFlag('Alle fire sider har allerede en bygningsdel. Trykk på den for å endre den.');return;}
    setPart(side,b.dataset.addPart);
    if(view==='facade') view='volume';
    openPop('part',{side});
  });
  // A short message in the note on the model, for an addition that is not possible.
  let flagging=false;
  function addFlag(text) {
    placingNote.replaceChildren(text);placingNote.hidden=false;
    placingNote.classList.remove('is-flagged');void placingNote.offsetWidth;placingNote.classList.add('is-flagged');
    flagging=true;clearTimeout(addFlag.timer);addFlag.timer=setTimeout(()=>{flagging=false;if(!placing) placingNote.hidden=true;},4000);
  }
  function startPlacing(type) {
    if(!validDimensions()) return;
    closePop(false);placing=type;choosingStair=null;showAddMenu(false);steel=false;
    if(view==='plan' && !['ground','second','third'].includes(level)) level='ground';
    render();
  }
  function stopPlacing() {placing=null;render();addToggle.focus({preventScroll:true});}
  function placeOn(hit) {
    const type=placing, i=ferroOpenings.placeAt(cov(),type,hit.wall,hit.t);
    // Placed on the plan of an upper storey: on that floor, a window 0,9 m above it.
    if(view==='plan' && (level==='second' || level==='third')) {
      const g=state.openings[i], z=ferroRooms.floorHeight(state,level)+(type==='window'?ferroOpenings.SILL:0);
      g.sill=ferroOpenings.lift(cov(),i,z);
    }
    placing=null;popReturn=addToggle;sel={kind:'opening',group:i,copy:0};pop=null;
    update();showInspector();
  }
  // «Legg til her» in the wall popover: the opening goes in the middle of that wall and opens its own fields.
  root.querySelectorAll('[data-wall-add]').forEach(b=>b.onclick=()=>{
    if(pop?.kind!=='wall' || !validDimensions()) return;
    const wall=pop.wall, i=ferroOpenings.placeAt(cov(),b.dataset.wallAdd,wall,ferroOpenings.spanOf(state,wall)/2);
    sel={kind:'opening',group:i,copy:0};pop=null;update();showInspector();
  });
  root.querySelectorAll('[data-roof]').forEach(b=>b.onclick=()=>{
    const before=state.roof;state.roof=b.dataset.roof;
    // A part's ridge goes out from the wall it stands on, and a mono roof leans its high side against it, until the visitor turns them.
    if(active && before!==state.roof && state.roof!=='flat') turnBody(ferroBodies.turnFor(state.roof,bodies[active].attach.side,state.roof==='mono'?'toward':'out'));
    update();
  });
  // A part's own fields. Sizes and the place are applied when the field is left or confirmed, so half-typed numbers never move walls.
  const bodyNumber=e=>e.target.validity.valid && e.target.value!==''?e.target.valueAsNumber:NaN;
  for(const name of ['bodyAlong','bodyOut']) field(name).onchange=e=>{
    const v=bodyNumber(e);
    if(!active || !(v>0)) {render();return;}
    const f=bodyFacts(), before=dims();
    const along=name==='bodyAlong'?v:f.length, out=name==='bodyOut'?v:ferroBodies.out(f.b,f.side);
    reshape(()=>{setExtent(along,out);fitOpenings(before);});
  };
  field('bodyHeight').onchange=e=>{
    const v=bodyNumber(e);
    if(!active || !(v>0)) {render();return;}
    const before=dims();state.height=v;field('hoyde').value=v;fitOpenings(before);update();
  };
  field('bodyOffset').onchange=e=>{const v=bodyNumber(e);if(active && Number.isFinite(v)) moveBody(v); else render();};
  root.querySelectorAll('[data-body-nudge]').forEach(b=>b.onclick=()=>{
    if(!active) return;
    const f=bodyFacts();moveBody(f.fromLeft(f.b.attach.offset)+Number(b.dataset.bodyNudge));
  });
  root.querySelectorAll('[data-body-snap]').forEach(b=>b.onclick=()=>{
    if(!active) return;
    const f=bodyFacts(), room=f.span-f.length;
    moveBody({left:0,middle:room/2,right:room}[b.dataset.bodySnap]);
  });
  field('bodyExisting').onchange=e=>{if(active) {bodies[active].existing=e.target.checked;update();}};
  root.querySelectorAll('[data-way]').forEach(b=>b.onclick=()=>{
    if(active && b.dataset.value) turnBody(ferroBodies.turnFor(state.roof,bodies[active].attach.side,b.dataset.value));
  });
  function deleteBody() {
    if(!active) return;
    const id=bodies[active].id;
    if(bodies.some(b=>b.attach?.to===id)) {addFlag('Slett først bygningsdelen som står inntil denne.');return;}
    const snap=remember(), name=bodyLabel(active);
    const i=active;activate(0);bodies.splice(i,1);deleted();offerUndo(name+' er slettet.',snap);
  }
  find('[data-body-delete]').onclick=deleteBody;
  // A terrace or balcony goes with its popover's «Slett», as with «Ingen» in its list.
  function deletePart() {
    if(pop?.kind!=='part' || !state.parts[pop.side]) return;
    const snap=remember(), name=ferroMassing.types[state.parts[pop.side].type];
    setPart(pop.side,'');loadPart();deleted();offerUndo(name+' er slettet.',snap);
  }
  find('[data-part-delete]').onclick=deletePart;
  find('[data-add-body]').onclick=()=>startAttaching();
  function placingUI() {
    addToggle.classList.toggle('is-active',!!placing || attaching || !!choosingStair);
    if(choosingStair) {
      placingNote.hidden=false;
      placingNote.replaceChildren('Trykk på mesaninen eller etasjen trappen skal gå til.',Object.assign(document.createElement('button'),{type:'button',textContent:'Avbryt',onclick:()=>stopChoosingStair()}));
    } else if(attaching) {
      placingNote.hidden=false;
      placingNote.replaceChildren(existingNext?'Trykk på veggen der det eksisterende bygget står.':'Trykk på veggen der tilbygget skal stå.',
        Object.assign(document.createElement('button'),{type:'button',textContent:'Avbryt',onclick:()=>stopAttaching()}));
    } else if(placing) {
      placingNote.hidden=false;
      const name=ferroOpenings.types[placing].toLowerCase();
      placingNote.replaceChildren('Trykk på en vegg for å sette inn '+name+'.',Object.assign(document.createElement('button'),{type:'button',textContent:'Avbryt',onclick:stopPlacing}));
    } else if(!flagging) placingNote.hidden=true;
  }
  const paper=find('.model-paper');
  function placeTools() {placingUI();}
  // Inline rename of the selected room, over the room itself.
  const renameBox=find('[data-room-rename]');
  let renaming=null;
  function startRename() {
    const r=selectedRoom();if(!r) return;
    const el=drawing.querySelector('[data-key="'+keyOf(sel)+'"]');if(!el) return;
    renaming={...sel};
    const box=paper.getBoundingClientRect(),q=el.getBoundingClientRect();
    renameBox.hidden=false;renameBox.value=r.name;renameBox.placeholder=ferroRooms.label({...r,name:''});
    const w=Math.max(140,Math.min(220,q.width));
    renameBox.style.width=w+'px';
    renameBox.style.left=Math.max(4,Math.min(box.width-w-4,(q.left+q.right)/2-box.left-w/2))+'px';
    renameBox.style.top=Math.max(4,Math.min(box.height-48,(q.top+q.bottom)/2-box.top-22))+'px';
    renameBox.focus();renameBox.select();
  }
  function closeRename(save) {
    if(!renaming) return;
    const target=renaming;renaming=null;renameBox.hidden=true;
    if(save && keyOf(sel)===keyOf(target)) {
      const r=selectedRoom();
      if(r) {r.name=renameBox.value.trim().slice(0,40);update();}
    } else render();
    drawing.querySelector('[data-key="'+keyOf(target)+'"]')?.focus({preventScroll:true});
  }
  renameBox.onkeydown=e=>{
    if(e.key==='Enter') {e.preventDefault();closeRename(true);}
    if(e.key==='Escape') {e.preventDefault();e.stopPropagation();closeRename(false);}
  };
  renameBox.onblur=()=>closeRename(true);
  drawing.ondblclick=e=>{
    const room=(view==='plan' || openModel()) && e.target.closest('[data-key^="r:"]');
    if(room) {selectKey(room.dataset.key);startRename();}
  };
  // Keyboard: Tab reaches openings and rooms, Enter selects, Esc deselects, Delete removes, arrows move an opening.
  const typing=t=>t instanceof Element && !!t.closest('input,textarea,select,[contenteditable=""],[contenteditable=true]');
  drawing.addEventListener('keydown',e=>{
    const key=e.target.dataset?.key;
    if(key && (e.key==='Enter' || e.key===' ')) {e.preventDefault();selectKey(key);}
  });
  // Listens on the document: after a tap on the drawing, focus is often on the page body.
  document.addEventListener('keydown',e=>{
    if(step!==2 || root.hidden || !root.closest('.screen')?.classList.contains('is-active') || (e.target instanceof Element && e.target!==document.body && !root.contains(e.target))) return;
    if(e.key==='Escape') {
      if(renaming || editingDimension) return;
      if(placing) {e.preventDefault();stopPlacing();return;}
      if(attaching) {e.preventDefault();stopAttaching();return;}
      if(choosingStair) {e.preventDefault();stopChoosingStair();return;}
      if(!addMenu.hidden) {showAddMenu(false);addToggle.focus();return;}
      if(popKind()) {e.preventDefault();closePop();render();return;}
      return;
    }
    if(typing(e.target)) return;
    if((e.key==='Delete' || e.key==='Backspace') && popKind()) {
      const kind=popKind();
      if(kind==='opening') deleteOpening();
      else if(partDeletable(kind)) deleteBody();
      else if(kind==='room') deleteRoom();
      else if(kind==='stair') deleteStair();
      else if(kind==='part') deletePart();
      else if(kind==='body') deleteBody();
      else return;
      e.preventDefault();
      return;
    }
    // Choosing a wall for a new part: the arrows go from one free wall to the next.
    if(attaching && e.key.startsWith('Arrow')) {
      const targets=[...drawing.querySelectorAll('[data-key^="a:"]')];
      if(targets.length) {
        e.preventDefault();
        const at=targets.indexOf(e.target), step=e.key==='ArrowRight' || e.key==='ArrowDown'?1:-1;
        targets[(at<0?0:at+step+targets.length)%targets.length].focus({preventScroll:true});
      }
      return;
    }
    // The selected part: the arrows move it along its wall, 0.1 m, with Shift 0.5 m.
    if(pop?.kind==='body' && active && e.key.startsWith('Arrow') && (e.target===document.body || drawing.contains(e.target))) {
      e.preventDefault();
      const f=bodyFacts();
      moveBody(f.fromLeft(f.b.attach.offset)+(e.shiftKey?.5:.1)*(e.key==='ArrowRight' || e.key==='ArrowUp'?1:-1));
      return;
    }
    // A selected room: Tab goes to the next room, the arrows move it 0.1 m (Shift 0.5 m) the way they point on the sheet,
    // and with Alt they change its size: right and down make it bigger, left and up smaller.
    const room=selectedRoom(), onSheet=e.target===document.body || drawing.contains(e.target);
    // A selected stair: the arrows move it along the edge it stands at, 0.1 m (Shift 0.5 m), the way they point on the sheet.
    const stairNow=selectedStair();
    if(stairNow && !stairNow.missing && e.key.startsWith('Arrow') && (onSheet || panelBox.contains(e.target)) && projection?.toSheet) {
      e.preventDefault();
      const spec=ferroStairs.specOf(state,stairNow), axis=spec.edge==='ridge' || spec.edge[0]==='y'?'x':'y';
      const z=view==='plan'?0:ferroRooms.floorHeight(state,stairNow.from), o=projection.toSheet(0,0,z), a=projection.toSheet(axis==='x'?1:0,axis==='y'?1:0,z);
      const k={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key], v=[a[0]-o[0],a[1]-o[1]], dot=(v[0]*k[0]+v[1]*k[1])/(Math.hypot(...v) || 1);
      const sign=Math.abs(dot)>.3?Math.sign(dot):e.key==='ArrowRight' || e.key==='ArrowDown'?1:-1;
      nudgeStair(sign*(e.shiftKey?.5:.1));
      if(drawing.contains(e.target)) drawing.querySelector('[data-key="'+keyOf(sel)+'"]')?.focus({preventScroll:true});
      return;
    }
    if(room && e.key==='Tab' && onSheet && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const shown=new Set(view==='plan'?[level]:ferroRooms.order.slice(0,section==='all'?99:ferroRooms.order.indexOf(section)+1));
      const list=state.rooms.filter(r=>shown.has(r.level)).sort((a,b)=>ferroRooms.order.indexOf(a.level)-ferroRooms.order.indexOf(b.level) || a.y-b.y || a.x-b.x);
      if(list.length>1) {
        e.preventDefault();
        const next=list[(list.indexOf(room)+(e.shiftKey?-1:1)+list.length)%list.length];
        selectRoom(next.id,false);
        drawing.querySelector('[data-key="r:'+next.id+'"]')?.focus({preventScroll:true});
        liveValue.textContent=ferroRooms.label(next)+', '+ferroRooms.titles[next.level].toLowerCase()+', '+fmt.format(next.w*next.d)+' m².';
      }
      return;
    }
    if(room && e.key.startsWith('Arrow') && (onSheet || panelBox.contains(e.target)) && projection?.toSheet) {
      e.preventDefault();
      const z=ferroRooms.floorHeight(state,room.level,room), o=projection.toSheet(0,0,z), ex=projection.toSheet(1,0,z), ey=projection.toSheet(0,1,z);
      const key={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
      const along=v=>{const n=Math.hypot(v[0],v[1]) || 1;return (v[0]*key[0]+v[1]*key[1])/n;};
      const ax=along([ex[0]-o[0],ex[1]-o[1]]), ay=along([ey[0]-o[0],ey[1]-o[1]]);
      const [k,sign]=Math.abs(ax)>=Math.abs(ay)?['x',Math.sign(ax) || 1]:['y',Math.sign(ay) || 1], by=e.shiftKey?.5:.1;
      const full=e.altKey?setRoom(room,{[k==='x'?'w':'d']:room[k==='x'?'w':'d']+by*(e.key==='ArrowRight' || e.key==='ArrowDown'?1:-1)}):setRoom(room,{[k]:room[k]+sign*by});
      if(!full) liveValue.textContent=ferroRooms.label(room)+' kan ikke gå lenger den veien.';
      else sayRoom(room);
      update();
      if(drawing.contains(e.target)) drawing.querySelector('[data-key="r:'+room.id+'"]')?.focus({preventScroll:true});
      return;
    }
    // Arrow keys on the drawing itself turn the 3D model (left, right) and tilt it (up, down).
    if(e.target===drawing && view==='volume' && e.key.startsWith('Arrow') && sel?.kind!=='opening') {
      e.preventDefault();
      if(e.key==='ArrowLeft' || e.key==='ArrowRight') angle+=(e.key==='ArrowRight'?1:-1)*Math.PI/12;
      else tilt=Math.max(.12,Math.min(.91,tilt+(e.key==='ArrowDown'?.08:-.08)));
      render();return;
    }
    // A selected opening: left and right move it along the wall, up and down raise or lower it; 0.1 m, with Shift 0.5 m.
    const onModel=e.target===document.body || drawing.contains(e.target) || panelBox.contains(e.target);
    if(sel?.kind==='opening' && e.key.startsWith('Arrow') && onModel) {
      e.preventDefault();
      const by=(e.shiftKey?.5:.1)*(e.key==='ArrowRight' || e.key==='ArrowUp'?1:-1), focused=drawing.contains(e.target);
      nudgeOpening(e.key==='ArrowLeft' || e.key==='ArrowRight'?'left':'sill',by);
      if(focused) drawing.querySelector('[data-key="'+keyOf(sel)+'"]')?.focus({preventScroll:true});
    }
  });
  const handleBar=find('[data-model-handles]'),dimBox=find('[data-dimension-editor]');
  let editingDimension=null;
  function closeDimension(focus=false) {
    if(!editingDimension) return;
    const [prop,name]=editingDimension;
    field(name).value=state[prop];editingDimension=null;dimBox.hidden=true;
    if(focus) find('[data-model-dimension='+prop+']').focus();
  }
  function startDimension(prop) {
    closeDimension();
    // The number editor stands where the undo note would: the note goes, Ctrl+Z still works while it would have shown.
    undoBox.hidden=true;editingDimension=dimensions.find(([id])=>id===prop);
    const [,name]=editingDimension;
    for(const [,key] of dimensions) field(key).closest('label').hidden=key!==name;
    dimBox.hidden=false;field(name).focus();field(name).select();
  }
  const dimensionChips=[...handleBar.querySelectorAll('[data-model-dimension]')], roofChip=find('[data-roof-chip]');
  const grips=Object.fromEntries([...handleBar.querySelectorAll('[data-model-grip]')].map(el=>[el.dataset.modelGrip,el]));
  const readout=find('[data-model-readout]'), liveValue=find('[data-model-live]');
  const fieldOf=key=>dimensions.find(([id])=>id===key)[1];
  for(const button of dimensionChips) button.onclick=()=>{
    if(swallow) {swallow=false;return;}
    closePop(false,true);render();startDimension(button.dataset.modelDimension);
  };
  roofChip.onclick=()=>{
    if(pop?.kind==='roof' || pop?.kind==='body') {closePop();render();return;}
    closeDimension();openPop(active?'body':'roof');popReturn=roofChip;
  };
  function applyDimension(){
    if(!editingDimension) return;
    const [prop,name]=editingDimension,input=field(name);
    if(!input.reportValidity()) return;
    const before=dims(), value=input.valueAsNumber;
    reshape(()=>{state[prop]=value;fitOpenings(before);});closeDimension(true);
  }
  find('[data-apply-dimension]').onclick=applyDimension;
  find('[data-cancel-dimension]').onclick=()=>closeDimension(true);
  dimBox.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();applyDimension();}
    if(e.key==='Escape'){e.stopPropagation();closeDimension(true);}
  };
  document.addEventListener('pointerdown',e=>{
    if(editingDimension && !dimBox.contains(e.target) && !handleBar.contains(e.target)) closeDimension();
  });
  // The chip's name: a further part is measured along the wall it stands on and out from it.
  function measureName(key) {
    if(!active) return {length:'Lengde',width:'Bredde',height:'Høyde'}[key];
    if(key==='height') return 'Vegghøyde';
    const b=bodies[active], alongX=b.attach.side==='sideA' || b.attach.side==='sideB';
    return (key==='length')===(alongX===((b.turn || 0)%2===0))?'Langs veggen':'Ut fra veggen';
  }
  // Each measurement line of the active part on the sheet, {key: [end at 0 m, end at the full value]}.
  // The 3D model has its drawn dimension lines; the plan and the facade measure along the part's own walls, just outside them.
  function measureLines() {
    if(!projection) return null;
    if(view==='volume') return projection.handles?.ends || null;
    if(!projection.toSheet) return null;
    const at=projection.toSheet, L=state.length, W=state.width, b=bodies[active];
    const centre=at(L/2,W/2);
    const outside=(a,z,d)=>{
      const m=[(a[0]+z[0])/2,(a[1]+z[1])/2], n=Math.hypot(m[0]-centre[0],m[1]-centre[1]) || 1, k=[(m[0]-centre[0])*d/n,(m[1]-centre[1])*d/n];
      return [[a[0]+k[0],a[1]+k[1]],[z[0]+k[0],z[1]+k[1]]];
    };
    if(view==='plan') {
      // The lines go on the walls that do not stand against the part this one is attached to.
      const against=active?ferroBodies.localWall(b.turn || 0,{sideA:'sideB',sideB:'sideA',front:'back',back:'front'}[b.attach.side]):'';
      // The main building measures along the walls with fewer other parts against them.
      const covered=drawingModel?.covered || {}, used=w=>(covered[w] || []).reduce((n,[u,v])=>n+v-u,0);
      const y=against==='sideB' || (!active && used('sideB')>used('sideA'))?W:0, x=against==='back' || (!active && used('back')>used('front'))?0:L;
      // A building of one part has its own dimension lines just there: the chips sit on them.
      const [dl,dw]=bodies.length>1?[24,24]:[10+14*Math.max(1,Math.min(2.2,640/(drawing.clientWidth || 720))),34];
      return {length:outside(at(0,y),at(L,y),dl),width:outside(at(x,0),at(x,W),dw)};
    }
    const wall=ferroBodies.localWall(b.turn || 0,field('elevation').value), key=wall.startsWith('side')?'length':'width', span=state[key];
    const point=t=>wall==='sideA'?[t,W]:wall==='sideB'?[t,0]:wall==='front'?[0,t]:[L,t];
    const a=at(...point(0)), z=at(...point(span)), right=point(a[0]>z[0]?0:span), foot=at(...right), top=at(...right,state.height);
    // The drawing puts the line below the base wall's dashed foot when there is one.
    const drop=24+(ferroOpenings.hasBase({...state,existing:b.existing})?ferroOpenings.base.below*projection.scale+10:0);
    return {[key]:[[a[0],a[1]+drop],[z[0],z[1]+drop]],height:[[foot[0]+14,foot[1]],[top[0]+14,top[1]]]};
  }
  function placeHandles() {
    const lines=measureLines();
    // In the plan and the facade a chip covers the number on the drawn dimension line: above a level line, right of an upright one.
    const onNumber=([a,z])=>{const m=[(a[0]+z[0])/2,(a[1]+z[1])/2];return Math.abs(z[0]-a[0])>=Math.abs(z[1]-a[1])?[m[0],m[1]-12]:[m[0]+31,m[1]];};
    const positions=view==='volume'?projection?.handles:lines && Object.fromEntries(Object.entries(lines).map(([k,ends])=>[k,onNumber(ends)]));
    handleBar.hidden=!positions;
    if(!positions){closeDimension();return;}
    const w=handleBar.clientWidth,h=handleBar.clientHeight;
    if(!w || !h) return;
    const used=[], away=projection.away;
    // On the outside view the chips sit on the dimension lines; one that would cover the building moves outward.
    const body=away?projection.body.map(([u,v])=>[u*w/720,v*h/440]):[];
    const inside=(x,y)=>{
      let hit=false;
      for(let i=0,j=body.length-1;i<body.length;j=i++){
        const [xi,yi]=body[i],[xj,yj]=body[j];
        if((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) hit=!hit;
      }
      return hit;
    };
    const covers=(x,y,bw,bh)=>[-.5,0,.5].some(i=>[-.5,0,.5].some(j=>inside(x+i*bw,y+j*bh))) || body.some(([px,py])=>Math.abs(px-x)<bw/2 && Math.abs(py-y)<bh/2);
    // The roof chip sits on the middle of the roof in the outside view.
    roofChip.hidden=!positions.roof;
    if(positions.roof) {
      roofChip.setAttribute('aria-expanded',pop?.kind==='roof');
      roofChip.style.left=Math.max(roofChip.offsetWidth/2+3,Math.min(w-roofChip.offsetWidth/2-3,positions.roof[0]*w/720))+'px';
      roofChip.style.top=Math.max(roofChip.offsetHeight/2+3,positions.roof[1]*h/440)+'px';
    }
    for(const button of dimensionChips){
      const key=button.dataset.modelDimension,value=fmt.format(state[key])+' m',grip=grips[key];
      button.hidden=grip.hidden=!positions[key];
      if(!positions[key]) continue;
      button.querySelector('small').textContent=measureName(key);
      button.querySelector('b').textContent=value;
      button.setAttribute('aria-label','Endre '+measureName(key).toLowerCase()+', '+value+'. Piltastene endrer målet.');
      // The round grip sits on the end of the line that moves when the part grows; both point the cursor along the line.
      const ends=lines?.[key];
      // While a wall is being chosen for something new, a tap near a corner goes to the wall, not to a grip.
      grip.hidden=!ends || attaching || !!placing;
      if(ends) {
        const sign=pull?.key===key && pull.moving?pull.sign:ferroResize.grows(allBodies(),active,key), end=sign>0?ends[1]:ends[0];
        grip.style.left=Math.max(6,Math.min(w-6,end[0]*w/720))+'px';grip.style.top=Math.max(6,Math.min(h-6,end[1]*h/440))+'px';
        const cursor=Math.abs(ends[1][0]-ends[0][0])*w/720>=Math.abs(ends[1][1]-ends[0][1])*h/440?'ew-resize':'ns-resize';
        grip.style.cursor=button.style.cursor=cursor;
      }
      const [u,v]=positions[key],bw=button.offsetWidth,bh=button.offsetHeight;
      const bound=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
      const right=w-bw/2-3-(levelBar.hidden?0:levelBar.offsetWidth+12);
      const free=(x,y)=>used.every(box=>Math.abs(box.x-x)>(box.w+bw)/2+2 || Math.abs(box.y-y)>=bh+2);
      let x=bound(u*w/720,bw/2+3,right), y=bound(v*h/440,bh/2+3,h-bh/2-3);
      if(away) {
        // The height chip stands beside its vertical line instead of on it.
        const [dx,dy]=away[key], start=key==='height'?bw/2+8:0;
        for(let step=0;step<80;step++){
          x=bound(u*w/720+dx*(start+step*3),bw/2+3,right);y=bound(v*h/440+dy*(start+step*3),bh/2+3,h-bh/2-3);
          if(!covers(x,y,bw+6,bh+6) && free(x,y)) break;
        }
      } else {
        // Plan and facade: the chip stands just outside its dimension line, over the line's figure, so the wall names
        // between the walls and the lines stay readable.
        const [a,z]=lines[key], mid=[(a[0]+z[0])/2,(a[1]+z[1])/2], c=projection.toSheet(state.length/2,state.width/2,0);
        if(Math.abs(z[0]-a[0])>=Math.abs(z[1]-a[1])) y=bound(mid[1]*h/440+Math.sign(mid[1]-c[1] || -1)*(bh/2+3),bh/2+3,h-bh/2-3);
        else x=bound(mid[0]*w/720+Math.sign(mid[0]-c[0] || 1)*(bw/2+3),bw/2+3,right);
        for(const offset of [0,-1,1,-2,2,-3,3]){
          const test=bound(y+offset*(bh+4),bh/2+3,h-bh/2-3);
          if(free(x,test)){y=test;break;}
        }
      }
      used.push({x,y,w:bw});button.style.left=x+'px';button.style.top=y+'px';
    }
  }
  // Pulling a measurement: press the chip or the round grip and pull along the line. The building follows live,
  // with the sheet held still, and the same rules as a typed size; less than 4 px is a tap and opens the number editor.
  const limitsOf=key=>{const input=field(fieldOf(key));return [Number(input.min),Number(input.max)];};
  const sizeText=key=>measureName(key)+' '+fmt.format(state[key])+' m';
  function snapshotBodies() {return allBodies().map(b=>({length:b.length,width:b.width,height:b.height,attach:b.attach && {...b.attach},openings:b.openings.map(g=>({...g})),rooms:b.rooms.map(r=>({...r}))}));}
  function restoreBodies(snapshot) {
    snapshot.forEach((o,i)=>Object.assign(bodies[i],{...o,attach:o.attach && {...o.attach},openings:o.openings.map(g=>({...g})),rooms:o.rooms.map(r=>({...r}))}));
    for(const k of BODY_KEYS) state[k]=bodies[active][k];
    for(const [prop,name] of dimensions) field(name).value=state[prop];
  }
  function pullDown(e,key,el) {
    swallow=false;
    if(e.button!==0 || pull || drag || step!==2) return;
    e.preventDefault();el.setPointerCapture(e.pointerId);
    pull={id:e.pointerId,key,el,x:e.clientX,y:e.clientY,start:sheetPoint(e),touch:e.pointerType==='touch',moving:false};
  }
  function beginPull() {
    const key=pull.key, ends=measureLines()?.[key];
    if(!ends) return false;
    const sign=ferroResize.grows(allBodies(),active,key);
    Object.assign(pull,{sign,axis:ferroResize.axis(ends[0],ends[1],state[key],sign),frame:{scale:projection.scale,ox:projection.left,oy:projection.top},
      snapshot:snapshotBodies(),undo:remember(),before:dims(),from:state[key],value:state[key],limits:limitsOf(key),moving:true});
    closeDimension();
    for(const el of [grips[key],find('[data-model-dimension='+key+']')]) el.classList.add('is-pulled');
    return true;
  }
  function showReadout(e) {
    const box=handleBar.getBoundingClientRect();
    readout.textContent=sizeText(pull.key);readout.hidden=false;
    // Above the pointer, well clear of a finger; beside it when there is no room above.
    const w=readout.offsetWidth, h=readout.offsetHeight, lift=pull.touch?64:24;
    let x=e.clientX-box.left, y=e.clientY-box.top-lift;
    if(y-h<4) {y=e.clientY-box.top+h/2;x+=(x+w+(pull.touch?48:24)>box.width?-1:1)*(w/2+(pull.touch?48:24));}
    readout.style.left=Math.max(w/2+4,Math.min(box.width-w/2-4,x))+'px';readout.style.top=Math.max(h+4,y)+'px';
  }
  function endPull(p) {
    try {p.el.releasePointerCapture(p.id);} catch {}
    readout.hidden=true;
    for(const el of handleBar.querySelectorAll('.is-pulled')) el.classList.remove('is-pulled');
  }
  function onPullMove(e) {
    if(!pull || pull.id!==e.pointerId) return;
    if(!pull.moving && (Math.hypot(e.clientX-pull.x,e.clientY-pull.y)<4 || !beginPull())) return;
    const pt=sheetPoint(e), key=pull.key, size=ferroResize.step(key,e.shiftKey), [min,max]=pull.limits;
    const want=ferroResize.pull({from:pull.from,axis:pull.axis,delta:[pt.x-pull.start.x,pt.y-pull.start.y],step:size,min,max});
    // Every move starts again from the building as it was, so openings narrowed on the way come back when it grows again.
    restoreBodies(pull.snapshot);
    pull.value=ferroResize.reach(pull.value,want,size,v=>ferroResize.fits(allBodies(),active,key,v));
    state[key]=pull.value;field(fieldOf(key)).value=pull.value;fitOpenings(pull.before);stash();settle();
    // Rooms follow the building: those that would stick out move in; the ones without a place are named when the pull ends.
    pull.gone=ferroRooms.fitInside(state,state.rooms);
    render();showReadout(e);
  }
  function onPullUp(e) {
    if(!pull || pull.id!==e.pointerId) return;
    const p=pull;pull=null;endPull(p);
    if(!p.moving) {
      // A tap on the grip opens the number editor, as a tap on the chip does.
      if(p.el.dataset.modelGrip) {closePop(false,true);render();startDimension(p.key);}
      return;
    }
    swallow=true;
    clearCovered();update();offerAutomatic(p.undo);
    liveValue.textContent=sizeText(p.key);
  }
  function cancelPull() {
    const p=pull;pull=null;endPull(p);
    if(!p.moving) return;
    swallow=true;restoreBodies(p.snapshot);stash();update();
    liveValue.textContent=sizeText(p.key);
  }
  for(const el of [...dimensionChips,...Object.values(grips)]) {
    const key=el.dataset.modelDimension || el.dataset.modelGrip;
    el.addEventListener('pointerdown',e=>pullDown(e,key,el));
    el.addEventListener('pointermove',onPullMove);
    el.addEventListener('pointerup',onPullUp);
    el.addEventListener('pointercancel',e=>{if(pull?.id===e.pointerId) cancelPull();});
  }
  // Esc during a pull puts the measurement back as it was before the pull.
  // Esc during a drag on the drawing puts back what was dragged, and the view, as it was when the drag began.
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape') return;
    if(pull) {e.preventDefault();e.stopImmediatePropagation();cancelPull();return;}
    if(drag && ['roomMove','roomSize','roomDoor','stair','opening','body','orbit'].includes(drag.kind)) {e.preventDefault();e.stopImmediatePropagation();cancelDrag();}
  },true);
  function cancelDrag() {
    const d=drag;drag=null;clearTimeout(d.timer);roomBlocked=null;stairGhost=null;
    drawing.classList.remove('dragging');
    try {drawing.releasePointerCapture(d.id);} catch {}
    if(d.kind==='orbit') {angle=d.angle;tilt=d.tilt;}
    else if(d.snap) {putBack(d.snap);if('sel' in d) sel=d.sel;}
    update();if(popKind()) showInspector(false);
    liveValue.textContent='Flyttingen er avbrutt.';
  }
  // Ctrl+Z (Cmd+Z) takes the last delete or automatic change back while its note shows.
  document.addEventListener('keydown',e=>{
    if(step!==2 || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=='z' || e.shiftKey || !undoSnap || typing(e.target)) return;
    e.preventDefault();undo();
  });
  // A focused chip: the arrows change the measurement by one step (Shift: 0.1 m), Enter opens the number editor.
  for(const button of dimensionChips) button.addEventListener('keydown',e=>{
    swallow=false;
    if(!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key) || pull) return;
    e.preventDefault();e.stopPropagation();
    const key=button.dataset.modelDimension, [min,max]=limitsOf(key);
    const value=ferroResize.nudge(state[key],e.key==='ArrowUp' || e.key==='ArrowRight'?1:-1,ferroResize.step(key,e.shiftKey),min,max);
    if(Math.abs(value-state[key])>1e-9) {
      closeDimension();
      const before=dims();
      reshape(()=>{state[key]=value;field(fieldOf(key)).value=value;fitOpenings(before);});
    }
    liveValue.textContent=sizeText(key);
  });
  // The level buttons keep the same pixel width while the sheet scales, so the free strip is refitted on resize.
  new ResizeObserver(()=>{
    if(drawingModel && (Math.abs(levelInset()-drawnInset)>4 || Math.abs(drawing.clientWidth-drawnWidth)>40)) render(); else {placeHandles();placePop(true);}
  }).observe(drawing);
  function validDimensions() {
    // Only the fields that shape the building count. Hidden inspector fields (an unselected opening or room) are empty on purpose.
    const part=state.parts[field('partSide').value];
    const shaping=[...dimensions.map(([,name])=>field(name)),...(part?[field('partDepth')]:[]),...(part && part.type!=='terrace'?[field('partHeight')]:[]),...(state.roof==='gable'?[field('ridgeRise')]:[])];
    if(step!==2 && shaping.some(el=>!el.validity.valid)) showStep(2,false);
    for (const [,name] of dimensions) {
      if (!field(name).validity.valid) {view='volume';steel=false;closePop(false);render();startDimension(dimensions.find(d=>d[1]===name)[0]);field(name).reportValidity();return false;}
    }
    const extra=[...(part?[field('partDepth')]:[]),...(part && part.type!=='terrace'?[field('partHeight')]:[])].find(el=>!el.validity.valid);
    if(extra){openPop('part',{side:field('partSide').value},false);extra.reportValidity();return false;}
    if(state.roof==='gable' && !field('ridgeRise').validity.valid) {view='volume';openPop('roof',{},false);field('ridgeRise').reportValidity();return false;}
    return true;
  }
  root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
    view=b.dataset.view;
    if((sel?.kind==='room' || sel?.kind==='stair') && view==='volume') {interior=true;steel=false;}
    if((sel?.kind==='room' || sel?.kind==='stair') && view!=='plan' && !openModel()) clearSelection(false);
    if(sel?.kind==='stair' && view==='plan') {const st=selectedStair();if(st && level!==st.from && level!==st.level) level=st.from;}
    if(sel?.kind==='opening' && view==='facade') field('elevation').value=globalWall(state.openings[sel.group].wall);
    render();pinAbove();
  });
  // Bay lengths along the length: parsed on change, kept only when they fit the length. Empty = even.
  field('bays').onchange=e=>{
    const list=ferroFrame.parse(e.target.value);
    const bad=list===null?'Skriv akseavstander i meter, for eksempel 5,4 + 6 + 6 + 5,4.':list.length?ferroFrame.problem(list,state.length):'';
    e.target.setCustomValidity(bad);
    if(bad) {e.target.reportValidity();return;}
    state.bays=list.length?list:null;update();
  };
  find('[data-bays-reset]').onclick=()=>{state.bays=null;field('bays').value='';field('bays').setCustomValidity('');update();};
  field('ridgeRise').oninput=e=>{if(e.target.validity.valid){state.ridgeRise=e.target.value?e.target.valueAsNumber:null;update();}};
  // What a tap on the drawing means when it hits no opening or room: a wing or terrace, the roof, or a wall.
  // With several parts, the nearest part under the tap: a tap on another part makes it the active one.
  function surfaceAt(e,pt) {
    const part=e.target.closest?.('[data-part-side]');
    if(part && drawing.contains(part)) return ['part',{side:part.dataset.partSide}];
    const hit=projection?.pick?.(pt.x,pt.y);
    if(!hit) return null;
    const other=hit.body!==active;
    if(view==='plan' || (view==='volume' && layer!=='shell')) return other?['body',{body:hit.body}]:null;
    if(hit.kind==='roof') return [hit.body?'body':'roof',{body:hit.body}];
    if(hit.kind==='wall') return ['wall',{wall:hit.wall,body:hit.body,t:hit.t,z:hit.z}];
    return other?['body',{body:hit.body}]:null;
  }
  // Opens what a tap hit on the active part: an opening on the wall when it was tapped, else the wall, the roof or the part.
  function openSurface(kind,extra) {
    if(kind==='wall') {
      const op=openingLayout?.placed.find(o=>o.wall===extra.wall && extra.t>=o.start && extra.t<=o.end && extra.z>=o.bottom && extra.z<=o.top);
      if(op) {popReturn=drawing;selectOpening(op.group,op.copy);return;}
    }
    if(kind==='roof' || kind==='body') kind=active?'body':'roof';
    openPop(kind,extra,false);popReturn=drawing;
  }
  // A room of another part under a point of the sheet, found by geometry: those rooms are drawn without hit areas.
  // In the plan the level shown; in the open model the highest shown level first.
  function otherRoomAt(pt) {
    if(!projection?.ground || !(view==='plan' || openModel())) return null;
    const list=allBodies(), rects=ferroBodies.layout(list), floors=ferroRooms.order;
    const shown=view==='plan'?[level]:floors.slice(0,section==='all'?floors.length:floors.indexOf(section)+1).reverse();
    for(const lv of shown) for(let i=0;i<list.length;i++) {
      const b=list[i];
      if(i===active || b.existing) continue;
      for(const r of b.rooms.filter(q=>q.level===lv && (lv!=='loft' || b.roof==='gable'))) {
        const at=projection.ground(pt.x,pt.y,view==='plan'?0:ferroRooms.floorHeight(b,lv,r));
        if(!at) continue;
        const [x,y]=ferroBodies.toLocal(rects[i],b.turn || 0,at);
        if(x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.d) return {body:i,id:r.id};
      }
    }
    return null;
  }
  function sheetPoint(e) {return new DOMPoint(e.clientX,e.clientY).matrixTransform(drawing.getScreenCTM().inverse());}
  drawing.onpointerdown=e=>{
    if (e.button!==0 || drag) return;
    // The drawing takes the keys from here on: arrows move what is selected, Tab goes to the next room.
    if(!drawing.contains(document.activeElement)) drawing.focus({preventScroll:true});
    const start=sheetPoint(e);
    const missed=()=>{placingNote.classList.remove('is-flagged');void placingNote.offsetWidth;placingNote.classList.add('is-flagged');};
    // The new part is made when the finger lifts: its popover then appears under a finger that has already left the screen.
    if(attaching) {
      e.preventDefault();
      const hit=projection.pick(start.x,start.y,{walls:true});
      if(!hit) {missed();return;}
      drag={id:e.pointerId,kind:'attach',hit,x:e.clientX,y:e.clientY};drawing.setPointerCapture(e.pointerId);
      return;
    }
    if(placing) {
      const hit=projection.pick(start.x,start.y,{walls:true});
      e.preventDefault();
      if(!hit) {missed();return;}
      if(hit.body!==active) {activate(hit.body);render();}
      if(ferroOpenings.onCovered(cov(),hit.wall,hit.t-.05,hit.t+.05)) {addFlag('Her står en annen bygningsdel inntil veggen. Velg en fri del av veggen.');return;}
      placeOn(hit);
      return;
    }
    // Choosing the platform for a new stair: a tap on one that can take it.
    if(choosingStair) {
      e.preventDefault();
      const el=e.target.closest?.('[data-key^="r:"]'), id=el && Number(el.dataset.key.slice(2));
      if(el && choosingStair.includes(id)) {swallowUntil=performance.now()+450;addStairTo(id);} else missed();
      return;
    }
    // The selected part is dragged along the wall it stands on; a tap on it closes its popover.
    if(pop?.kind==='body' && view!=='facade') {
      const hit=projection.pick(start.x,start.y);
      if(hit?.body===active) {
        drag={id:e.pointerId,kind:'body',x:e.clientX,y:e.clientY,from:projection.ground(start.x,start.y),offset:bodies[active].attach.offset,moved:false,snap:remember(),
          frame:{scale:projection.scale,ox:projection.left,oy:projection.top},room:e.target.closest?.('[data-key^="r:"]')?.dataset.key || ''};
        e.preventDefault();drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
        return;
      }
    }
    const opening=e.target.closest('[data-key^="o:"]');
    if(opening) {
      const [,group,copy]=opening.dataset.key.split(':').map(Number), g=state.openings[group];
      if(sel?.kind!=='opening' && !pop) popReturn=drawing;
      sel={kind:'opening',group,copy};pop=null;
      const op=placedOf(sel), hit=projection.toWall(start.x,start.y,g.wall);
      // grab: where along the opening it was taken; lift: how far above its bottom edge (3D and facade only).
      drag={id:e.pointerId,kind:'opening',wall:g.wall,grab:hit && op?hit.t-op.start:g.width/2,lift:hit && op && view!=='plan'?hit.z-op.bottom:null,
        z:hit?.z,x:e.clientX,y:e.clientY,moved:false,raised:false,snap:remember(),sel:{...sel}};
      e.preventDefault();drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
      render();return;
    }
    if(view==='facade') {drag={id:e.pointerId,kind:'tap',x:e.clientX,y:e.clientY,surface:surfaceAt(e,start)};drawing.setPointerCapture(e.pointerId);return;}
    // A room of the active part: in the plan a press on it drags it, in the open model a press on the selected room does.
    // A press on a grip of the selected room pulls that edge or corner. Both work on the floor plane of the room's level.
    // A room's door: pressed and dragged along the room's walls; the room is selected.
    // A stair of the active part: in the plan a press on it drags it, in the open model a press on the selected stair does.
    // It slides along the edge it stands at, or to another edge of its platform, and always goes where it fits.
    const stairEl=(view==='plan' || openModel()) && e.target.closest?.('[data-key^="s:"]');
    if(stairEl) {
      const [,room,index]=stairEl.dataset.key.split(':').map(Number), s=ferroStairs.find(state,room,index);
      if(s && !s.missing && (view==='plan' || (sel?.kind==='stair' && sel.room===room && sel.index===index))) {
        const z=view==='plan'?0:ferroRooms.floorHeight(state,s.from)+s.rise/2, at=projection.local(start.x,start.y,z);
        drag={id:e.pointerId,kind:'stair',room,index,z,at,centre:[s.x+s.w/2,s.y+s.d/2],snap:remember(),sel:sel && {...sel},
          x:e.clientX,y:e.clientY,moved:false,frame:{scale:projection.scale,ox:projection.left,oy:projection.top}};
        e.preventDefault();drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
        return;
      }
    }
    const doorEl=view==='plan' && e.target.closest?.('[data-room-door]');
    if(doorEl) {
      const r=state.rooms.find(q=>q.id===Number(doorEl.dataset.roomDoor));
      if(r) {
        if(sel?.kind!=='room' || sel.id!==r.id) {if(sel?.kind!=='room') popReturn=drawing;sel={kind:'room',id:r.id};pop=null;}
        drag={id:e.pointerId,kind:'roomDoor',room:r.id,index:Number(doorEl.dataset.doorIndex)||0,x:e.clientX,y:e.clientY,moved:false,snap:remember(),sel:{...sel},frame:{scale:projection.scale,ox:projection.left,oy:projection.top}};
        e.preventDefault();drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
        return;
      }
    }
    const grip=e.target.closest?.('[data-room-handle]'), roomEl=e.target.closest?.('[data-key^="r:"]');
    const roomId=roomEl?Number(roomEl.dataset.key.slice(2)):null;
    if((view==='plan' || openModel()) && ((grip && selectedRoom()) || (roomEl && (view==='plan' || roomId===sel?.id)))) {
      const r=grip?selectedRoom():state.rooms.find(q=>q.id===roomId);
      if(r) {
        const z=ferroRooms.floorHeight(state,r.level,r), at=projection.local(start.x,start.y,z);
        drag={id:e.pointerId,kind:grip?'roomSize':'roomMove',edge:grip?.dataset.roomHandle,room:r.id,z,at,from:{x:r.x,y:r.y,w:r.w,d:r.d},snap:remember(),sel:sel && {...sel},
          x:e.clientX,y:e.clientY,moved:false,frame:{scale:projection.scale,ox:projection.left,oy:projection.top}};
        // Tap and hold renames the room.
        if(!grip) drag.timer=setTimeout(()=>{
          const d=drag;
          if(!d || d.kind!=='roomMove' || d.moved) return;
          drag=null;try {drawing.releasePointerCapture(d.id);} catch {}
          drawing.classList.remove('dragging');selectRoom(d.room);startRename();
        },550);
        e.preventDefault();drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
        return;
      }
    }
    const tapBody=projection?.pick?.(start.x,start.y)?.body, otherRoom=otherRoomAt(start);
    if(view==='plan') {
      drag={id:e.pointerId,kind:'tap',x:e.clientX,y:e.clientY,surface:surfaceAt(e,start),tapBody,otherRoom};
    } else {
      drag={id:e.pointerId,kind:'orbit',x:e.clientX,y:e.clientY,angle,tilt,surface:surfaceAt(e,start),tapBody,otherRoom};
      // A floor in the open model: a tap selects the room, a hold renames it, a drag still rotates.
      const room=openModel() && e.target.closest('[data-key^="r:"],[data-key^="s:"]');
      if(room) {
        drag.room=room.dataset.key;
        drag.timer=setTimeout(()=>{
          const d=drag;
          if(!d || d.room!==room.dataset.key || d.far) return;
          drag=null;drawing.releasePointerCapture(d.id);
          selectKey(d.room);startRename();
        },550);
      }
    }
    e.preventDefault();
    drawing.setPointerCapture(e.pointerId);drawing.classList.add('dragging');
  };
  drawing.onpointermove=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    if(drag.kind==='attach') return;
    if(drag.kind==='body') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      drag.moved=true;
      const pt=sheetPoint(e), now=projection.ground(pt.x,pt.y), f=bodyFacts(), alongX=f.side==='sideA' || f.side==='sideB';
      if(!now || !drag.from) return;
      const offset=ferroBodies.snap(f.parent,f.side,f.length,drag.offset+(alongX?now[0]-drag.from[0]:now[1]-drag.from[1]));
      if(offset===f.b.attach.offset) return;
      const old=f.b.attach.offset;f.b.attach.offset=offset;
      if(ferroBodies.problems(allBodies()).some(p=>p.kind==='overlap')) f.b.attach.offset=old; else render();
      return;
    }
    if(drag.kind==='opening') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      if(!drag.moved) {
        drag.moved=true;
        if(!ferroOpenings.pinned(state,drag.wall)) {
          const map=ferroOpenings.pin(state,drag.wall);sel={kind:'opening',group:map(sel.group,sel.copy),copy:0};
          // Same opening under a new number: the popover stays where it is.
          if(placedFor) placedFor=popTarget();
          if(filledFor) filledFor=keyOf(sel);
        }
      }
      const pt=sheetPoint(e), hit=projection.toWall(pt.x,pt.y,drag.wall), g=currentOpening();
      if(hit && g) {
        g.x=ferroOpenings.moveTo(cov(),sel.group,hit.t-drag.grab);
        // Up and down only after a clear vertical pull, so a drag along the wall leaves a door on the floor.
        if(drag.lift!==null && (drag.raised || Math.abs(hit.z-drag.z)>=.3)) {drag.raised=true;g.sill=ferroOpenings.lift(state,sel.group,hit.z-drag.lift);}
        render();
      }
      return;
    }
    if(drag.kind==='stair') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      drag.moved=true;
      const pt=sheetPoint(e), now=projection.local(pt.x,pt.y,drag.z);
      if(!now || !drag.at) return;
      const want=[drag.centre[0]+now[0]-drag.at[0],drag.centre[1]+now[1]-drag.at[1]];
      const got=ferroStairs.drag(state,drag.room,drag.index,want);
      // The stair being dragged is the selected one; its popover opens when the finger lifts.
      if(sel?.kind!=='stair' || sel.room!==drag.room || sel.index!==drag.index) {if(!popKind()) popReturn=drawing;sel={kind:'stair',room:drag.room,index:drag.index};pop=null;drag.fresh=true;}
      if(got.spec) setStair(got.spec);
      stairGhost=got.ghost?{...got.ghost}:null;
      render();
      return;
    }
    if(drag.kind==='roomDoor') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      drag.moved=true;
      const r=state.rooms.find(q=>q.id===drag.room), pt=sheetPoint(e), at=projection.local(pt.x,pt.y,0);
      if(!r || !at) return;
      const d=ferroRooms.dragDoor(state,state.rooms,r,at[0],at[1]);
      const was=drag.index>0?r.doors?.[drag.index-1]:r.door;
      if(d && was?.side!==d.side || d && was?.t!==d.t) {if(drag.index>0 && r.doors?.[drag.index-1]) r.doors[drag.index-1]=d;else if(drag.index===0) r.door=d;render();}
      return;
    }
    if(drag.kind==='roomMove' || drag.kind==='roomSize') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4) return;
      drag.moved=true;clearTimeout(drag.timer);
      const r=state.rooms.find(q=>q.id===drag.room), pt=sheetPoint(e), now=projection.local(pt.x,pt.y,drag.z);
      if(!r || !now || !drag.at) return;
      const dx=now[0]-drag.at[0], dy=now[1]-drag.at[1], f=drag.from;
      let result;
      if(drag.kind==='roomMove') result=ferroRooms.move(state,state.rooms,r.id,{x:f.x+dx,y:f.y+dy});
      else {
        const edge=drag.edge, want={};
        if(edge.includes('x0')) want.x0=f.x+dx;
        if(edge.includes('x1')) want.x1=f.x+f.w+dx;
        if(edge.includes('y0')) want.y0=f.y+dy;
        if(edge.includes('y1')) want.y1=f.y+f.d+dy;
        result=ferroRooms.resize(state,state.rooms,r.id,want);
      }
      if(!result) return;
      Object.assign(r,{x:result.x,y:result.y,...(result.w?{w:result.w,d:result.d}:{})});
      roomBlocked=result.blocked?r.id:null;
      roomGuides=snapGuides(r);
      // The room being dragged is the selected one; its popover opens when the finger lifts.
      // A room that was not selected yet: the popover waits until the room is let go, and opens beside it there.
      if(sel?.kind!=='room' || sel.id!==r.id) {if(sel?.kind!=='room') popReturn=drawing;sel={kind:'room',id:r.id};pop=null;level=r.level;drag.fresh=true;}
      render();
      return;
    }
    if(drag.kind==='tap') {if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5) drag.moved=true;return;}
    if(drag.kind==='orbit' && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4) drag.moved=true;
    if(drag.kind==='orbit' && drag.room && !drag.far) {
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=6) return;
      drag.far=true;clearTimeout(drag.timer);
    }
    if (drag.kind==='orbit') {angle=drag.angle+(e.clientX-drag.x)*.012;tilt=Math.max(.12,Math.min(.91,drag.tilt+(e.clientY-drag.y)*.004));}
    render();
  };
  drawing.onpointerup=e=>{
    if(!drag || drag.id!==e.pointerId) return;
    if(drag.kind==='attach') {
      const {hit}=drag;drag=null;
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      // On a phone the sheet and the measurement chips move under the finger: the click that follows the tap must not land on them.
      swallowUntil=performance.now()+450;
      attachAt(hit.body,hit.wall,hit.t);return;
    }
    if(drag.kind==='body') {
      const was=drag;drag=null;drawing.classList.remove('dragging');
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      if(was.moved) {clearCovered();update();showInspector(false);return;}
      if(was.room) {selectKey(was.room);return;}
      closePop(false);render();return;
    }
    if(drag.kind==='orbit' && drag.room && !drag.far) {
      const key=drag.room;clearTimeout(drag.timer);
      drag=null;drawing.releasePointerCapture(e.pointerId);drawing.classList.remove('dragging');
      selectKey(key);return;
    }
    if((drag.kind==='tap' || drag.kind==='orbit') && !drag.moved) {
      const surface=drag.surface, other=drag.otherRoom;
      if(drag.tapBody!==undefined) workIn(drag.tapBody);
      drag=null;drawing.releasePointerCapture(e.pointerId);drawing.classList.remove('dragging');
      // A room in another part: that part becomes the active one and the room is selected, in one tap.
      if(other) {closePop(false,true);activate(other.body);selectRoom(other.id,false);return;}
      if(surface) {
        const [kind,extra]=surface;
        if(extra.body!==undefined && extra.body!==active) {
          activate(extra.body);
          if(kind!=='body') {openSurface(kind,extra);return;}
          // In the plan and the open model a tap on another part goes on to the room under it.
          render();
          const room=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key^="r:"]');
          if(room && drawing.contains(room)) {selectKey(room.dataset.key);return;}
          if(active) openSurface('body',extra); else {closePop(false);render();}
          return;
        }
        // A second tap on the same thing closes it again.
        if(pop?.kind===(kind==='roof' || kind==='body'?(active?'body':'roof'):kind) && (kind==='roof' || kind==='body' || pop.wall===extra.wall && pop.side===extra.side)) {closePop(false);render();}
        else openSurface(kind,extra);
      } else if(popKind()) {closePop(false);render();}
      return;
    }
    if(drag.kind==='opening') {
      const was=drag;drag=null;drawing.classList.remove('dragging');
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      if(was.moved) render();
      showInspector(false);return;
    }
    if(drag.kind==='stair') {
      const was=drag;drag=null;stairGhost=null;drawing.classList.remove('dragging');
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      const s=ferroStairs.find(state,was.room,was.index);
      if(!s) {render();return;}
      if(was.moved) sayStair(s);
      if(sel?.kind==='stair' && sel.room===was.room && sel.index===was.index && !panelBox.hidden) {update();showInspector(false);}
      else selectStair(was.room,was.index,false);
      return;
    }
    if(drag.kind==='roomDoor') {
      const was=drag;drag=null;drawing.classList.remove('dragging');
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      const r=state.rooms.find(q=>q.id===was.room);
      if(r) {liveValue.textContent=was.moved?'Døren er flyttet: '+ferroRooms.names(state.rooms)(r)+'.':'';selectRoom(r.id,false);}
      return;
    }
    if(drag.kind==='roomMove' || drag.kind==='roomSize') {
      const was=drag;drag=null;clearTimeout(was.timer);drawing.classList.remove('dragging');roomBlocked=null;
      try {drawing.releasePointerCapture(e.pointerId);} catch {}
      const r=state.rooms.find(q=>q.id===was.room);
      if(!r) {render();return;}
      if(was.moved) {lastWork={body:active,level:r.level,x:r.x+r.w/2,y:r.y+r.d/2};sayRoom(r);}
      // The sheet is fitted again once, now that the drag is over; the popover opens or stays where it is.
      if(sel?.kind==='room' && sel.id===r.id && !panelBox.hidden) {update();showInspector(false);}
      else selectRoom(r.id,false);
    }
  };
  let swallowUntil=0;
  document.addEventListener('click',e=>{if(performance.now()<swallowUntil && !drawing.contains(e.target)) {e.preventDefault();e.stopPropagation();}},true);
  drawing.onlostpointercapture=()=>{
    const was=drag;drag=null;drawing.classList.remove('dragging');persist();
    if(was?.timer) clearTimeout(was.timer);
    if(was?.kind==='roomMove' || was?.kind==='roomSize') {roomBlocked=null;if(was.moved) update();}
    if(was?.kind==='stair') {stairGhost=null;if(was.moved) update();}
    if(was?.kind==='opening') {if(was.moved) render();showInspector();}
    if(was?.kind==='body' && was.moved) {clearCovered();update();}
  };
  const downloadButton=find('[data-download]');
  const downloadStatus=find('[data-pdf-status]');
  // The complete sketch PDF, for download and as the attachment of the inquiry.
  async function sketchPdf() {
    const model=structuredClone(drawingModel);
    // The free area and the zoom belong to the screen; the sheets frame the whole building as before.
    delete model.area;delete model.focus;
    const brief=summary(), files=inquiryDrawings.selected(), rotation=angle;
    const blob=await ferroSketchPdf(model,rotation,brief,files,find('.sketch-brand'),{rows:summaryRows,hints:hints.map(h=>ferroChecks.levels[h.level]+': '+h.text)});
    return {blob,name:'Ferro-byggskisse-'+model.length+'x'+model.width+'.pdf'};
  }
  downloadButton.onclick=async()=>{
    if(downloadButton.disabled || !validDimensions()) return;
    downloadButton.disabled=true;
    downloadStatus.textContent='Lager PDF …';
    try {
      const {blob,name}=await sketchPdf();
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=name;
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      downloadStatus.textContent='';
    } catch {
      downloadStatus.textContent='Kunne ikke lage PDF-en. Prøv igjen.';
    } finally { downloadButton.disabled=false; }
  };
  // Step 3 sends the sketch straight to Ferro (js/inquiry-send.js). If the relay fails,
  // an e-mail draft with the same text appears, and nothing the visitor typed is lost.
  const sendForm=find('[data-send-form]'), sendButton=find('[data-send]'), sendStatus=find('[data-send-status]');
  const sendDraft=find('[data-send-draft]'), sentBox=find('[data-sent]'), sendFields=find('[data-send-fields]');
  const emailPattern=/^[^\s@<>"]+@[^\s@<>".]+(\.[^\s@<>".]+)*\.[a-z]{2,}$/i;
  function sendError(name,message) {
    const input=sendForm.elements[name], box=sendForm.querySelector('[data-error-for="'+name+'"]');
    box.textContent=message;box.hidden=!message;
    if(message) input.setAttribute('aria-invalid','true'); else input.removeAttribute('aria-invalid');
    return !message;
  }
  function checkContact() {
    const f=sendForm.elements, email=f.contactEmail.value.trim();
    const okName=sendError('contactName',f.contactName.value.trim()?'':'Skriv navnet ditt.');
    const okEmail=sendError('contactEmail',!email?'Skriv e-postadressen din, så vi kan svare deg.':emailPattern.test(email)?'':'E-postadressen ser ikke riktig ut. Eksempel: navn@firma.no');
    if(!okName) f.contactName.focus(); else if(!okEmail) f.contactEmail.focus();
    return okName && okEmail;
  }
  for(const name of ['contactName','contactEmail']) sendForm.elements[name].addEventListener('input',()=>{
    if(sendForm.elements[name].hasAttribute('aria-invalid')) sendError(name,'');
  });
  function sketchMessage(extra={}) {
    const f=sendForm.elements;
    return ferroInquiry.buildMessage({name:f.contactName.value,email:f.contactEmail.value,phone:f.contactPhone.value,company:f.contactCompany.value,
      place:f.contactPlace.value,comment:state.comment,buildingType:state.purpose,size:bodies.length>1?fmt.format(newArea())+' m²'+(bodies.some(b=>b.existing)?' · tilbygg til eksisterende bygg':' · '+bodies.length+' bygningsdeler'):fmt.format(state.length)+'×'+fmt.format(state.width)+' m',
      summary:summary({withComment:false}),hints:hints.map(h=>ferroChecks.levels[h.level]+': '+h.text),files:inquiryDrawings.names(),test:window.ferroInquiryTest===true,...extra});
  }
  // A link to this sketch for the e-mail; '' when it does not fit or cannot be made.
  async function sketchLink() {
    try {return await ferroSketchLink.url(exportState(),location.origin+location.pathname);} catch {return '';}
  }
  function showSendDraft(message,reason) {
    const recipient=ferroInquiry.recipient();
    sendDraft.querySelector('textarea').value=message.text;
    sendDraft.querySelector('[data-send-compose]').href=ferroInquiry.mailtoHref(recipient,message);
    sendDraft.querySelector('[data-draft-text]').textContent=({network:'Vi fikk ikke kontakt med tjenesten som sender skjemaet. ',timeout:'Tjenesten som sender skjemaet, svarte ikke i tide. Skissen kan likevel ha kommet fram. '}[reason] || 'Tjenesten som sender skjemaet, svarte ikke som den skulle. ')+
      'Vi har tatt vare på det du skrev. Åpne e-postutkastet og send det til '+recipient+', eller kopier teksten. Last gjerne ned PDF-en og legg den ved.';
    sendDraft.hidden=false;sendDraft.querySelector('h3').focus();
  }
  sendDraft.querySelector('[data-send-copy]').onclick=async e=>{
    const area=sendDraft.querySelector('textarea');
    try {await navigator.clipboard.writeText(area.value);e.currentTarget.textContent='Kopiert';}
    catch {area.select();document.execCommand?.('copy');}
  };
  // Errors from Ferro's sender (422): name and e-mail under their fields, the rest in the status line.
  function showEndpointErrors(errors) {
    const okName=sendError('contactName',errors.name||''), okEmail=sendError('contactEmail',errors.email||'');
    if(!okName) sendForm.elements.contactName.focus(); else if(!okEmail) sendForm.elements.contactEmail.focus();
    const rest=Object.entries(errors).filter(([k])=>k!=='name'&&k!=='email').map(([,v])=>v).join(' ');
    sendStatus.textContent=rest||(okName&&okEmail?'Noe i skjemaet stemmer ikke. Se over og prøv igjen.':'');
  }
  // First Ferro's own sender with the PDF (seconds). If it is not set up or does not answer:
  // the sketch PDF as a real attachment through FormSubmit (multipart post in a hidden iframe),
  // then, if that fails or is not possible, the text alone over AJAX, then the e-mail draft.
  sendForm.onsubmit=async e=>{
    e.preventDefault();
    if(sendButton.disabled || !validDimensions() || !checkContact()) return;
    const recipient=ferroInquiry.recipient(), sentNote=sentBox.querySelector('[data-sent-note]');
    sendDraft.hidden=true;
    const showSent=(message,attached)=>{
      sentBox.querySelector('[data-sent-email]').textContent=message.replyTo;
      sentNote.textContent=attached?'':'Skissen ble sendt uten PDF-vedlegg. Last gjerne ned PDF-en og send den til '+recipient+'. Ferro kan også åpne skissen fra lenken i e-posten.';
      sentNote.hidden=attached;
      sendFields.hidden=true;sendButton.hidden=true;sendStatus.textContent='';
      sentBox.hidden=false;sentBox.querySelector('h3').focus();
    };
    // Bots fill the hidden field; they get the thank-you without anything being sent.
    if(sendForm.elements._honey.value) {showSent(sketchMessage(),true);return;}
    const slowText=ferroInquiry.canAttach()?'Sender skissen med PDF til Ferro. Det kan ta et par minutter …':'Sender skissen til Ferro. Det kan ta opptil ett minutt …';
    const endpoint=ferroInquiry.endpoint(), restore=()=>{sendButton.disabled=false;sendButton.innerHTML='Send til Ferro <span aria-hidden="true">→</span>';};
    sendButton.disabled=true;sendButton.textContent='Sender …';sendStatus.textContent=endpoint?'Sender skissen til Ferro …':slowText;
    const link=await sketchLink();
    let pdf=null;
    if(endpoint || ferroInquiry.canAttach()) {try {pdf=await sketchPdf();} catch {}}
    if(endpoint) {
      const message=sketchMessage({link,attached:!!pdf});
      const result=await ferroInquiry.sendViaEndpoint(endpoint,message,pdf?[pdf]:[]);
      if(result.ok) {restore();showSent(message,!!pdf);return;}
      if(!result.fallback) {
        restore();
        if(result.reason==='rate-limited') sendStatus.textContent=ferroInquiry.RATE_LIMITED_TEXT;
        else showEndpointErrors(result.errors||{});
        return;
      }
      sendStatus.textContent=slowText;
    }
    if(ferroInquiry.canAttach()) {
      if(pdf && pdf.blob.size<=ferroInquiry.FILE_LIMIT) {
        const message=sketchMessage({link,attached:true});
        const result=await ferroInquiry.sendWithFiles(recipient,message,[pdf],{url:location.href});
        if(result.ok) {sendButton.disabled=false;sendButton.innerHTML='Send til Ferro <span aria-hidden="true">→</span>';showSent(message,true);return;}
        sendStatus.textContent='Fikk ikke sendt PDF-en. Sender skissen uten vedlegg …';
      }
    }
    const message=sketchMessage({link});
    const result=await ferroInquiry.send(recipient,message,{url:location.href});
    sendButton.disabled=false;sendButton.innerHTML='Send til Ferro <span aria-hidden="true">→</span>';
    if(result.ok) showSent(message,false);
    else {sendStatus.textContent='';showSendDraft(message,result.reason);}
  };
  toggleTools(false);
  // Older deep links: ?panel=tegning shows the measurements, romplan/detaljer the plan, bygningsdeler the + menu.
  const panel=new URLSearchParams(location.search).get('panel');
  if(panel==='tegning') measurements=true;
  if(panel==='romplan' || panel==='detaljer') view='plan';
  // Three steps: 1 the start form, 2 the workspace, 3 review and send. The step lives only in memory.
  const start=find('.sketch-start'), bench=find('.sketch-workbench'), review=find('[data-review]'), steps=find('.sketch-steps');
  const saved=linked || stored();
  state.purpose=[...start.elements.purpose.options].some(o=>o.value===saved?.purpose)?saved.purpose:'Lager';
  // «Planløsning»: ready-made rooms and stairs for the measures entered (js/sketch-presets.js). They replace the rooms only
  // when the visitor picked another layout than the one applied last.
  let presetApplied='none';
  const presetBox=start.querySelector('[data-presets]');
  // elements.length is the number of controls, so the measures are read by name.
  const presetMeasures=()=>({length:start.elements.namedItem('length').valueAsNumber,width:start.elements.namedItem('width').valueAsNumber,height:start.elements.namedItem('height').valueAsNumber,roof:start.elements.roof.value,openings:state.openings});
  const presetChoice=()=>start.querySelector('input[name=preset]:checked')?.value || 'none';
  function refreshPresets() {
    if(!presetBox || typeof ferroPresets==='undefined') return;
    const m=presetMeasures();
    for(const input of presetBox.querySelectorAll('input[name=preset]')) {
      const why=ferroPresets.why(input.value,m);
      input.disabled=!!why;input.parentElement.title=why;input.parentElement.classList.toggle('is-disabled',!!why);
    }
    if(start.querySelector('input[name=preset]:checked')?.disabled) start.querySelector('input[name=preset][value=none]').checked=true;
  }
  if(presetBox && typeof ferroPresets!=='undefined') {
    for(const p of ferroPresets.list) {
      const label=document.createElement('label'), input=document.createElement('input'), name=document.createElement('b'), text=document.createElement('small');
      label.className='preset-card';input.type='radio';input.name='preset';input.value=p.id;input.checked=p.id==='none';
      name.textContent=p.name;text.textContent=p.text;label.append(input,name,text);presetBox.append(label);
    }
    start.addEventListener('input',refreshPresets);
  } else if(presetBox) presetBox.closest('fieldset').hidden=true;
  function applyPreset() {
    const id=presetChoice();
    if(typeof ferroPresets==='undefined' || id===presetApplied) return;
    if(id==='none') {presetApplied=id;return;}
    const built=ferroPresets.build(id,{length:state.length,width:state.width,height:state.height,roof:state.roof,openings:state.openings});
    if(!built) return;
    if(state.rooms.length && !confirm('Erstatte rommene du har tegnet med planløsningen?')) return;
    state.rooms=built.rooms;
    if(Number.isFinite(built.floor2)) state.floor2=built.floor2; else delete state.floor2;
    presetApplied=id;
  }
  function fillStart() {
    refreshPresets();
    start.elements.purpose.value=state.purpose;
    start.elements.roof.value=state.roof;
    start.elements.addition.checked=state.addition===true;
    for(const [prop] of dimensions) start.elements.namedItem(prop).value=state[prop];
  }
  function applyStart() {
    activate(0);
    const before=dims();
    for(const [prop,name] of dimensions){
      state[prop]=start.elements.namedItem(prop).valueAsNumber;
      field(name).value=state[prop];
    }
    state.purpose=start.elements.purpose.value;
    state.addition=start.elements.addition.checked;
    if(start.elements.roof.value!==state.roof) state.roof=start.elements.roof.value;
    applyPreset();
    fitOpenings(before);stash();settle();fitRooms();clearCovered();update();
  }
  function showStep(n,focus=true) {
    step=n;
    if(n!==2) {attaching=false;closePop(false);}
    start.hidden=n!==1;bench.hidden=n!==2;review.hidden=n!==3;
    root.querySelectorAll('[data-step]').forEach(b=>Number(b.dataset.step)===n?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'));
    if(n===1) fillStart();
    else render();
    if(n===2) placeHandles();
    else closePop(false);
    if(n===3) drawFerroSketch(find('[data-review-model]'),{...drawingModel,layer:'shell',measurements:false,area:null,focus:null},'volume',angle);
    if(!focus) return;
    if(steps.getBoundingClientRect().top<0) steps.scrollIntoView({block:'start'});
    ({1:start.elements.purpose,2:find('[data-view=volume]'),3:review.querySelector('h2')})[n].focus({preventScroll:true});
  }
  function goStep(n) {
    if(n===step) return;
    if(step===1 && n>1) {if(!start.reportValidity()) return;applyStart();}
    else if(step===2 && n===3 && !validDimensions()) return;
    showStep(n);
    // «Tilbygg til eksisterende bygg»: the building from step 1 is the new part, and the existing one is placed next to it.
    if(n===2 && state.addition && !bodies.some(b=>b.existing) && bodies.length<ferroBodies.MAX) {existingNext=true;attachAt(0,'sideB',state.length/2);}
  }
  root.querySelectorAll('[data-step],[data-step-go]').forEach(b=>b.onclick=()=>goStep(Number(b.dataset.step || b.dataset.stepGo)));
  start.onsubmit=e=>{e.preventDefault();goStep(2);};
  find('[data-reset-sketch]').onclick=()=>{
    if(!confirm('Slette denne skissen og starte på nytt?')) return;
    try {localStorage.removeItem(key);} catch {}
    location.reload();
  };
  if(linked && !preview) {
    // A sketch opened from an inquiry: say so, with what the client entered.
    const note=document.createElement('p');note.className='sketch-linked-note';note.setAttribute('role','status');
    note.textContent='Skisse fra forespørsel · '+state.purpose+' · '+fmt.format(state.length)+' × '+fmt.format(state.width)+' m · vegghøyde '+fmt.format(state.height)+' m';
    bench.before(note);
  }
  showStep(preview || saved?2:1,false);
  render();root.hidden=false;
  if(panel==='bygningsdeler' && step===2) {
    const side=Object.keys(state.parts)[0];
    if(side) openPop('part',{side},false); else showAddMenu(true);
  }
});
