// linked: a sketch from a link in an inquiry e-mail (js/sketch-link.js), or null.
ferroSketchLink.whenReady(linked => {
  const root = document.querySelector('#byggskisse');
  const drawing = root.querySelector('#sketch-drawing');
    const find = selector => root.querySelector(selector);
  const field = name => find('[name="'+name+'"]');
  const fmt = new Intl.NumberFormat('nb-NO', {maximumFractionDigits:2});
  const names = ['Verksted','Lager','Kontor','Produksjon','Butikk','Annet'];
  const colors = ['#7ab0cb','#afc6ac','#dfbd8c','#c4add1','#d8a6a0'];
  const scopeInputs=[...root.querySelectorAll('[name=scope]')];
  const roofNames={gable:'Saltak',mono:'Pulttak',flat:'Flatt tak'};
  const roomTypes=['Kontor','Møterom','Garderobe','WC','Teknisk rom','Lager','Pauseplass','Verksted'];
  function normalizeZone(z) {
    const layouts={};
    for(const floor of Object.keys(ferroRooms.titles)) {
      layouts[floor]=z.layouts?.[floor]?ferroRooms.read(z.layouts[floor]):ferroRooms.fromLegacy(z[floor]);
    }
    const percent=(value,min,max,fallback)=>Number.isInteger(value)?Math.max(min,Math.min(max,value)):fallback;
    const deckLength=percent(z.deckLength,10,100,100), depth=percent(z.depth,10,100,50);
    return {name:z.name,share:z.share,stair:ferroStairs.stair(null),layouts,figures:ferroFigures.restore(z.figures),deckLength,depth,deckX:percent(z.deckX,0,100-deckLength,0),deckY:percent(z.deckY,0,100-depth,0),
      loftWidth:percent(z.loftWidth,10,95,50),loftLength:percent(z.loftLength,10,100,100),
      loft:z.loft===true,loftInsulation:['Isolert','Uisolert'].includes(z.loftInsulation)?z.loftInsulation:'Avklares',mezzanine:z.mezzanine===true};
  }
  const zoneList = find('[data-zones]');
  const dimensions = [['length','lengde'],['width','bredde'],['height','hoyde']];
  const state = {
    ...Object.fromEntries(dimensions.map(([prop,name])=>[prop,field(name).valueAsNumber])),
    parts:{},figures:[],stories:1,roof:'gable',...ferroSketchState.envelope,cover:ferroSketchState.coverDefault,
    scope:[],comment:'',openings:[],
    zones:[{name:'Lager',share:100}]
  };
  const key = 'ferro.sketch.v2';
  // A building is one or more parts (js/sketch-bodies.js). The part being edited, active, keeps its fields on state itself,
  // so every popover and drag works on it unchanged; the others wait in bodies until they are selected.
  // bodies[0] is the main building from step 1. Links and the summary read a canonical copy (exportState).
  const BODY_KEYS=['length','width','height','roof','ridgeRise','cover','wallColor','openings','zones','zoneTree','figures','stories','parts'];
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
      state.zoneTree=saved.zoneTree;
      state.parts=ferroMassing.restore(saved.parts);
      state.figures=ferroFigures.restore(saved.figures);
      if(Number.isFinite(saved.ridgeRise) && saved.ridgeRise>=.1 && saved.ridgeRise<=30) state.ridgeRise=saved.ridgeRise;
      if([1,2,3].includes(saved.stories)) state.stories=saved.stories;
      for (const [prop,name] of dimensions) {
        const input = field(name);
        input.value = saved[prop];
        if (input.validity.valid) state[prop] = input.valueAsNumber;
      }
      for (const [prop,options] of Object.entries(choices)) if (options.includes(saved[prop])) state[prop]=saved[prop];
      // Older sketches marked automatic building-type suggestions with customOpenings:false; only manual openings are kept.
      state.openings=saved.customOpenings===false?[]:ferroOpenings.restore(saved,state);
      if(ferroColors.valid('wall',saved.wallColor)) state.wallColor=saved.wallColor;
      state.cover=saved.cover;
      state.addition=saved.addition===true;
      for(const raw of ferroBodies.restore(saved.bodies,state)) bodies.push(restoreBody(raw));
      if (Array.isArray(saved.scope)) state.scope=scopeInputs.map(input=>input.value).filter(value=>saved.scope.includes(value));
      state.comment=saved.comment;
      if (Array.isArray(saved.zones) && saved.zones.length>=1 && saved.zones.length<=5 &&
          saved.zones.every(z=>z && names.includes(z.name) && Number.isInteger(z.share) && z.share>=5) &&
          saved.zones.reduce((total,z)=>total+z.share,0)===100) state.zones=saved.zones;
    }
  } catch { /* The editor also works without browser storage. */ }
  state.zones=state.zones.map(normalizeZone);
  state.zoneTree=ferroZones.restore(state.zoneTree,state.zones.length);
  // A further part from a link or a migrated side wing: the same checks as the main building's fields.
  function restoreBody(raw) {
    const zones=Array.isArray(raw.zones) && raw.zones.length>=1 && raw.zones.length<=5 && raw.zones.every(z=>z && names.includes(z.name) && Number.isInteger(z.share) && z.share>=5) &&
      raw.zones.reduce((n,z)=>n+z.share,0)===100?raw.zones:[{name:state.zones[0]?.name || 'Lager',share:100}];
    const b={id:raw.id,turn:raw.turn,existing:raw.existing===true,attach:{...raw.attach},
      length:raw.length,width:raw.width,height:raw.height,roof:choices.roof.includes(raw.roof)?raw.roof:'flat',
      ridgeRise:Number.isFinite(raw.ridgeRise) && raw.ridgeRise>=.1 && raw.ridgeRise<=30?raw.ridgeRise:null,
      cover:ferroSketchState.cover(raw),wallColor:ferroColors.valid('wall',raw.wallColor)?raw.wallColor:state.wallColor,
      stories:[1,2,3].includes(raw.stories)?raw.stories:1,parts:ferroMassing.restore(raw.parts),figures:ferroFigures.restore(raw.figures),
      zones:zones.map(normalizeZone)};
    b.zoneTree=ferroZones.restore(raw.zoneTree,b.zones.length);
    b.openings=ferroOpenings.restore({openings:Array.isArray(raw.openings)?raw.openings:[]},b);
    return b;
  }
  let zoneGeometry,figureDraft=null,activeFigure='',figureMessage='';
  let layer='shell', level='ground', selected=0, tilt=.49;
  function persist() {}
  let view='volume', angle=-.64, projection, drag=null;
  // pull: a measurement being pulled on the model (the chips Lengde, Bredde, Høyde). swallow: the click that ends a pull opens nothing.
  let pull=null, swallow=false;
  let roomPath='', section='all';
  field('stories').value=state.stories;
  for (const [prop,name] of dimensions) field(name).value=state[prop];
  field('ridgeRise').value=state.ridgeRise ?? '';
  for(const [v,label] of Object.entries(ferroOpenings.walls)) field('elevation').add(new Option(label,v));
  field('elevation').onchange=()=>render();
  let openingLayout, drawingModel, drawnInset=0, drawnWidth=0;
  for(const [v,label] of Object.entries(ferroOpenings.walls)) field('opWall').add(new Option(label,v));
  // What is selected on the model: null, {kind:'opening',group,copy} or {kind:'room',zone,level,path}.
  let sel=null, placing=null;
  function zoneLabel(z) {return z.layouts[level].name?.trim() || z.name;}
  function place(source,target,side) {
    if(source===target || !state.zones[target]) return;
    state.zoneTree=ferroZones.place(state.zoneTree,source,target,side);
    selected=source;roomPath='';editPlan();
  }
  function zoneArea(z) {return fmt.format(state.length*state.width*z.share/100)+' m²';}
  const selectedText=name=>field(name).selectedOptions[0].text;
  function heightDescription(zone){
    const peak=ferroRooms.ridgeRise(state);
    return 'Høyde til taklinjen: '+fmt.format(peak*(1-zone.loftWidth/100))+' m ved sideveggene, '+fmt.format(peak)+' m ved mønet';
  }
  // withComment: false for the e-mail, which carries the comment in its own field.
  // A building of several parts is described part by part: the new parts with their own openings and rooms, the existing building last.
  function summary({withComment=true}={}) {
    const list=allBodies(), rects=ferroBodies.layout(list), several=list.length>1;
    const lines=['Byggtype: '+(state.purpose || 'Lager')];
    if(list.some(b=>b.existing)) lines.push('Tilbygg til eksisterende bygg');
    if(several) lines.push('Grunnflate, nye bygningsdeler: '+fmt.format(newArea())+' m²');
    list.forEach((b,i)=>{if(!b.existing) lines.push(...bodyLines(list,rects,i,several));});
    for(const [i,b] of list.entries()) if(b.existing) lines.push('Eksisterende bygg · '+fmt.format(b.length)+' × '+fmt.format(b.width)+' m · vegghøyde '+fmt.format(b.height)+' m · '+roofNames[b.roof]+' · '+standsAgainst(list,i));
    if(withComment && state.comment.trim()) lines.push('Kommentar: '+state.comment.trim());
    return lines.join('\n');
  }
  // Where a part stands: against which wall of which part, and how far from that wall's left corner.
  function standsAgainst(list,i) {
    const b=list[i], p=list.findIndex(q=>q.id===b.attach.to), r=ferroBodies.layout(list)[p], side=b.attach.side;
    const length=ferroBodies.along(b,side), span=ferroBodies.span(r,side);
    const left=side==='sideB' || side==='back'?span-length-b.attach.offset:b.attach.offset;
    return 'står mot '+lower(ferroOpenings.walls[side])+' av '+(p===0?(list.some(q=>q.existing)?'tilbygget':'hovedbygget'):lower(bodyLabel(p)))+', '+fmt.format(Math.round(left*100)/100)+' m fra venstre hjørne';
  }
  function bodyLines(list,rects,i,several) {
    const b=list[i], m={...state,...b};
    const geometry=ferroZones.layout(b.zoneTree,b.zones,b.length,b.width), full={...m,zoneGeometry:geometry};
    geometry.loftRuns=ferroRooms.loftRuns(full);
    const layout=ferroOpenings.layout({...m,covered:ferroBodies.covered(list,rects,i)});
    const side=w=>ferroOpenings.walls[ferroBodies.globalSide(b.turn || 0,w)];
    const name=i===0?(list.some(q=>q.existing)?'Tilbygg':'Hovedbygg'):bodyLabel(i);
    const lines=several?[name+' · '+[b.length,b.width,b.height].map(n=>fmt.format(n)).join(' × ')+' m · '+roofNames[b.roof]+' · '+fmt.format(b.length*b.width)+' m²',
      ...(i?[name+' '+standsAgainst(list,i)]:[])]:
      ['Hovedbygg · '+b.length+' × '+b.width+' m · '+fmt.format(b.length*b.width)+' m²','Vegghøyde '+fmt.format(b.height)+' m · '+roofNames[b.roof]];
    if(b.roof==='gable') lines.push('Fra raft til møne · '+fmt.format(ferroRooms.ridgeRise(m))+' m');
    if(!several || i===0) lines.push('Forespørsel: '+(state.scope.join(', ') || 'Avklares'));
    lines.push('Vegger · Sandwichpanel (SW)','Tak · '+ferroSketchState.covers[b.cover]);
    // A colour is mentioned only when the visitor picked one; the default is just how the sketch is painted.
    if(b.wallColor) lines.push('Farge vegg · '+ferroColors.name('wall',b.wallColor));
    for(const g of b.openings) lines.push(ferroOpenings.types[g.type]+' · '+g.count+' stk. · '+fmt.format(g.width)+' × '+fmt.format(g.height)+' m · '+side(g.wall)+
      (Number.isFinite(g.x)?' · '+fmt.format(Math.round(ferroOpenings.fromLeft(m,g.wall,g.x,g.width)*100)/100)+' m fra venstre hjørne':'')+
      (Number.isFinite(g.sill)?(g.type==='window'?' · brystning ':' · terskel ')+fmt.format(g.sill)+' m':''));
    lines.push(...layout.issues);
    for(const part of ferroMassing.parts(m)){
      lines.push(ferroMassing.types[part.type]+' · '+side(part.side)+' · '+fmt.format(part.along)+' × '+fmt.format(part.depth)+' m · '+fmt.format(part.area)+' m² · start '+fmt.format(part.start)+' m'+
        (part.type==='wing'?' · flatt tak +'+fmt.format(part.height)+' m':part.type==='balcony'?' · gulv +'+fmt.format(part.floor)+' m':' · på terreng'));
    }
    if(!several) lines.push('Samlet lukket grunnflate: '+fmt.format(ferroMassing.enclosedArea(m))+' m²');
    const peak=ferroRooms.ridgeRise(m);
    for(const [k,z] of b.zones.entries()) {
      const box=geometry.boxes[k];
      lines.push((k+1)+'. '+(z.layouts.ground.name || z.name)+' · '+fmt.format(b.length*b.width*z.share/100)+' m² ('+z.share+' %)',
        'Soneplassering · '+fmt.format(box.x)+' m fra fremre gavl · '+fmt.format(box.y)+' m fra langside B');
      for(const floor of ferroRooms.levels(z,m)) {
        const surface=ferroRooms.surface(full,k,floor), area=surface.w*surface.h;
        if(floor==='deck') lines.push('Mesaninplassering · '+fmt.format(surface.x-box.x)+' m fra sonestart · '+fmt.format(surface.y)+' m fra langside B');
        lines.push(ferroRooms.titles[floor]+' · '+fmt.format(area)+' m²'+(floor==='loft'?' gulvflate under skråtak · Isolering: '+z.loftInsulation:''));
        if(floor==='loft') lines.push('Loft under mønet · '+fmt.format(surface.w)+' × '+fmt.format(surface.h)+' m · Høyde til taklinjen: '+fmt.format(peak*(1-z.loftWidth/100))+' m ved sideveggene, '+fmt.format(peak)+' m ved mønet');
        for(const cell of ferroRooms.cells(z.layouts[floor])) {
          const w=surface.w*cell.w, h=surface.h*cell.h;
          lines.push('  '+(cell.node.name || z.name)+' · '+fmt.format(w)+' × '+fmt.format(h)+' m · '+fmt.format(area*cell.w*cell.h)+' m²');
        }
      }
    }
    for(const floor of Object.keys(ferroRooms.titles)) {
      for(const {shape,box} of ferroFigures.entries(full,floor)) {
        lines.push('Figur · '+ferroRooms.titles[floor]+' · '+shape.name+' · '+fmt.format(ferroFigures.area(shape.points)*box.w*box.h)+' m²');
      }
    }
    return lines;
  }
  function update() {render();persist();}
  // Puts the active part's fields back in its place in bodies.
  function stash() {const b=bodies[active];for(const k of BODY_KEYS) b[k]=state[k];}
  // Every part with its own fields, the active one included.
  function allBodies() {stash();return bodies;}
  // Makes part i the one being edited: its fields move onto state and the fields on the page follow.
  function activate(i) {
    if(i===active || !bodies[i]) return;
    stash();active=i;
    for(const k of BODY_KEYS) state[k]=bodies[i][k];
    for(const [prop,name] of dimensions) field(name).value=state[prop];
    field('ridgeRise').value=state.ridgeRise ?? '';
    field('stories').value=state.stories;
    for(const input of root.querySelectorAll('[name=wallColor]')) input.checked=input.value===state.wallColor;
    selected=0;level='ground';roomPath='';figureDraft=null;activeFigure='';figureMessage='';section='all';
    buildRoomEditor();
  }
  const bodyLabel=i=>bodies[i].existing?'Eksisterende bygg':'Del '+(i+1);
  // «Langside A» in the middle of a sentence: only the first letter changes.
  const lower=t=>t.charAt(0).toLowerCase()+t.slice(1);
  // The sketch as it is saved and shared: the main building's fields at the top, as before, and the further parts in bodies.
  function exportState() {
    const list=allBodies(), main=list[0];
    const out={...state};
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
      const geometry=ferroZones.layout(b.zoneTree,b.zones,b.length,b.width);
      const full={...b,zoneGeometry:geometry};
      geometry.loftRuns=ferroRooms.loftRuns(full);
      return {...full,rect:rects[i],covered,label:bodyLabel(i),placed:ferroOpenings.layout(full).placed,zones:b.zones.map((z,k)=>({...z,color:colors[k]}))};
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
          (list.length>1?' av '+lower(bodyLabel(i)):'')+' ble fjernet, fordi en annen bygningsdel nå står inntil veggen der.');
      }
    });
    if(bodyNotes.length>6) bodyNotes.splice(0,bodyNotes.length-6);
  }
  // Plain notes on how the parts meet, for the checks: heights, roofs running into walls or roofs, the existing building.
  function bodyHints() {
    const list=allBodies(), rects=ferroBodies.layout(list), out=[];
    // The main building is «tilbygget» when it is the new part next to an existing building.
    const name=i=>i===0 && list.length>1?(list.some(b=>b.existing)?'tilbygget':'hovedbygget'):lower(bodyLabel(i));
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
        text:(parent===0?'Tilbygget':Name(child))+' er høyere enn '+name(parent)+'. Overgangen i tak avklares i tilbudsfasen.'});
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
    const snapshot=allBodies().map(b=>({length:b.length,width:b.width,height:b.height,turn:b.turn,attach:b.attach && {...b.attach},openings:b.openings.map(g=>({...g}))}));
    change();
    stash();
    if(settle().some(p=>p.kind==='overlap')) {
      snapshot.forEach((o,i)=>Object.assign(bodies[i],o));
      for(const k of BODY_KEYS) state[k]=bodies[active][k];
      for(const [prop,name] of dimensions) field(name).value=state[prop];
      update();addFlag(message);return false;
    }
    clearCovered();update();return true;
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
    text(title,bodyLabel(active)+' · mot '+lower(ferroOpenings.walls[side])+(f.parentIndex?' av '+lower(bodyLabel(f.parentIndex)):''));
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
    const zone=normalizeZone({name:parent.zones[0]?.name || 'Lager',share:100});
    const body={id:Math.max(...list.map(b=>b.id))+1,turn,existing,attach:{to:parent.id,side,offset:0},length,width,height:parent.height,roof,ridgeRise:null,
      cover:parent.cover,wallColor:parent.wallColor,openings:[],zones:[zone],zoneTree:ferroZones.restore(undefined,1),figures:[],stories:1,parts:{}};
    const [lo,hi]=ferroBodies.range(r,side,along);
    const tries=[ferroBodies.snap(r,side,along,at-along/2),lo,hi,(lo+hi)/2];
    const offset=tries.find(o=>ferroBodies.valid([...list,{...body,attach:{...body.attach,offset:o}}]));
    attaching=false;
    if(offset===undefined) {render();addFlag('Det er ikke plass til et tilbygg her. Velg en annen vegg.');return;}
    body.attach.offset=Math.round(offset*1000)/1000;
    bodies.push(body);activate(bodies.length-1);clearCovered();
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
  function selectBody(i) {
    activate(i);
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
  narrow.addEventListener('change',()=>render());
  for(const input of root.querySelectorAll('[name=wallColor]')) {
    input.nextElementSibling.style.setProperty('--swatch',ferroColors.hex('wall',input.value));
    input.checked=input.value===state.wallColor;
    input.onchange=()=>{state.wallColor=input.value;update();};
  }
  // The roof build-up: TRP with roofing or a sandwich roof.
  root.querySelectorAll('[data-cover]').forEach(b=>b.onclick=()=>{state.cover=b.dataset.cover;update();});
  // Keeps the selected zone, level and room valid, and the room tools' limits up to date.
  function buildRoomEditor() {
    const z=state.zones[selected];
    if(!ferroRooms.levels(z,state).includes(level)) level='ground';
    const cells=ferroRooms.cells(z.layouts[level]);
    if(!cells.some(c=>c.path===roomPath)) roomPath=cells[0].path;
    const floors=shownFloors();
    if(section!=='all' && !floors.includes(section)) section='all';
    find('[data-row]').disabled=cells.length+Number(field('rowCount').value)>48;
    root.querySelectorAll('[data-split]').forEach(b=>b.disabled=cells.length>=48);
  }
  // Levels that exist in the sketch, in building order from the ground up.
  function shownFloors() {return Object.keys(ferroRooms.titles).filter(f=>state.zones.some(zone=>ferroRooms.levels(zone,state).includes(f)));}
  // "Vis til og med": the open 3D model shows floors up to and including this level, chosen with the buttons on the model.
  function setSection(value) {
    section=shownFloors().includes(value)?value:'all';
    const floors=Object.keys(ferroRooms.titles);
    if(sel?.kind==='room' && section!=='all' && floors.indexOf(sel.level)>floors.indexOf(section)) clearSelection(false);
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
  function editPlan() {buildRoomEditor();view='plan';update();}
  function activeCell() {return ferroRooms.cells(state.zones[selected].layouts[level]).find(c=>c.path===roomPath);}
  // Changing the number of storeys keeps the selected room when its level still exists, else its zone on the ground floor.
  field('stories').onchange=e=>{
    state.stories=Number(e.target.value);
    if(sel?.kind==='room' && !selectedRoom()) {sel={...sel,level:'ground',path:''};level='ground';roomPath='';}
    buildRoomEditor();update();
  };
  // Adds something inside the building from the + menu and selects it, so its own fields open on the model.
  function addInside(kind) {
    showAddMenu(false);
    if(kind==='zone') {
      if(state.zones.length>=5) {addFlag('Bygget har allerede fem soner. Del et rom i stedet.');return;}
      addZone();selectRoom(state.zones.length-1,'ground','',true);return;
    }
    const zone=sel?.kind==='room'?sel.zone:selected, z=state.zones[zone];
    if(kind==='loft') {
      if(state.roof!=='gable') {addFlag('Loftrom passer under saltak. Velg saltak på taket først.');return;}
      z.loft=true;
    } else z.mezzanine=true;
    selectRoom(zone,kind,'',true);
  }
  find('[data-add-loft]').onclick=()=>addInside('loft');
  for(const key of ['loftWidth','loftLength']){
    field(key).oninput=e=>{state.zones[selected][key]=e.target.valueAsNumber;update();};
  }
  field('loftInsulation').onchange=e=>{state.zones[selected].loftInsulation=e.target.value;update();};
  for(const [input,prop] of [['deckDepth','depth'],['deckLength','deckLength'],['deckX','deckX'],['deckY','deckY']]) {
    field(input).oninput=e=>{
      const z=state.zones[selected];z[prop]=e.target.valueAsNumber;
      z.deckX=Math.min(z.deckX,100-z.deckLength);z.deckY=Math.min(z.deckY,100-z.depth);
      update();
    };
  }
  // The share of the building taken by the selected zone, traded with its neighbour in the list.
  field('zoneShare').oninput=e=>{
    const i=selected, j=i<state.zones.length-1?i+1:i-1;
    if(j<0) return;
    const total=state.zones[i].share+state.zones[j].share;
    state.zones[i].share=Math.max(5,Math.min(total-5,e.target.valueAsNumber));state.zones[j].share=total-state.zones[i].share;update();
  };
  // The selected room: popover fields, split, delete, rename and the row tool all work on it.
  const openModel=()=>view==='volume' && layer==='open';
  function selectedRoom() {
    if(sel?.kind!=='room') return null;
    const zone=state.zones[sel.zone];
    if(!zone || !ferroRooms.levels(zone,state).includes(sel.level)) return null;
    const cell=ferroRooms.cells(zone.layouts[sel.level]).find(c=>c.path===sel.path);
    return cell?{zone,cell,tree:zone.layouts[sel.level],surface:ferroRooms.surface({...state,zoneGeometry},sel.zone,sel.level)}:null;
  }
  function selectRoom(zone,lvl,path,focus) {
    if(sel?.kind!=='room') popReturn=document.activeElement;
    sel={kind:'room',zone,level:lvl,path};pop=null;selected=zone;level=lvl;roomPath=path;placing=null;
    // The 3D model opens by itself to show the room; a floor cut away by "Vis til og med" brings all floors back.
    const floors=Object.keys(ferroRooms.titles);
    if(section!=='all' && floors.indexOf(lvl)>floors.indexOf(section)) section='all';
    if(view==='facade') view='plan';
    steel=false;
    buildRoomEditor();render();showInspector(focus);
  }
  field('roomName').oninput=e=>{
    const r=selectedRoom();if(!r) return;
    r.cell.node.name=e.target.value;update();
  };
  field('roomUse').onchange=e=>{
    const r=selectedRoom();if(!r || !names.includes(e.target.value)) return;
    r.zone.name=e.target.value;update();
  };
  for(const [name,axis] of [['roomW','x'],['roomD','y']]) field(name).onchange=e=>{
    const r=selectedRoom();if(!r || !e.target.validity.valid) return;
    const now=axis==='x'?r.surface.w*r.cell.w:r.surface.h*r.cell.h;
    if(!ferroRooms.resize(r.tree,sel.path,axis,e.target.valueAsNumber/now)) e.target.value=fmt2(now);
    update();
  };
  function splitRoom(axis) {
    const r=selectedRoom();if(!r) return;
    ferroRooms.replace(r.zone,sel.level,sel.path,ferroRooms.split(axis,.5,r.cell.node,ferroRooms.leaf('Nytt rom')));
    selectRoom(sel.zone,sel.level,sel.path+'1');persist();
  }
  root.querySelectorAll('[data-split]').forEach(b=>b.onclick=()=>splitRoom(b.dataset.split));
  // A room inside a zone merges into its neighbour; a whole mezzanine or loft is taken away; a whole zone is removed when there are others.
  const canDelete=()=>!!sel && sel.kind==='room' && (!!sel.path || ['deck','loft'].includes(sel.level) || (state.zones.length>1 && sel.level==='ground'));
  function deleteRoom() {
    const r=selectedRoom();if(!r || !canDelete()) return;
    const zone=sel.zone;
    if(sel.path) ferroRooms.merge(r.zone,sel.level,sel.path);
    else if(sel.level==='deck') r.zone.mezzanine=false;
    else if(sel.level==='loft') r.zone.loft=false;
    else removeZone(zone);
    selected=Math.min(selected,state.zones.length-1);level='ground';roomPath='';buildRoomEditor();
    deleted();
  }
  find('[data-room-delete]').onclick=deleteRoom;
  field('rowCount').onchange=buildRoomEditor;
  find('[data-row]').onclick=()=>{
    const r=selectedRoom();if(!r) return;
    const side=field('rowWall').value, count=Number(field('rowCount').value);
    ferroRooms.replace(r.zone,sel.level,sel.path,ferroRooms.wallRow(side,count,r.cell.node.name));
    selectRoom(sel.zone,sel.level,sel.path+(side==='front' || side==='sideB'?'0':'1')+'0');persist();
  };
  function changeLevel(value) {
    if(!ferroRooms.levels(state.zones[selected],state).includes(value)) selected=state.zones.findIndex(z=>ferroRooms.levels(z,state).includes(value));
    if(selected<0) {selected=0;value='ground';}
    level=value;roomPath='';view='plan';placing=null;buildRoomEditor();render();
  }
  root.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{if(sel?.kind==='room') clearSelection(false);changeLevel(b.dataset.level);});
  // Set when the visitor switches the steel frame on; only that one render animates it.
  let assemble=false, steel=false;
  find('[data-steel]').onclick=()=>{
    steel=!steel;assemble=steel;
    if(steel) {view='volume';closePop(false);}
    render();
  };
  function removeZone(i) {
    const zones=state.zones,z=zones[i];
    zones[i===0?1:i-1].share+=z.share; state.zoneTree=ferroZones.remove(state.zoneTree,i,true);zones.splice(i,1);selected=Math.max(0,selected-(i<=selected?1:0));
    roomPath='';buildRoomEditor();update();
  }
  // A new zone takes half of the largest one.
  function addZone() {
    const zones=state.zones;
    const largest=zones.reduce((a,b)=>a.share>=b.share?a:b);
    const share=Math.floor(largest.share/2);
    state.zoneTree=ferroZones.replace(state.zoneTree,zones.indexOf(largest),ferroZones.pair('x',zones.indexOf(largest),zones.length));
    largest.share-=share;zones.push(normalizeZone({name:names.find(name=>!zones.some(z=>z.name===name)),share}));selected=zones.length-1;
  }
  const figureTools=find('[data-figure-tools]');
  const figureModel=()=>({...state,zoneGeometry});
  const figureEntries=()=>ferroFigures.entries(figureModel(),level);
  const currentFigure=()=>figureEntries().find(entry=>entry.shape.id===activeFigure);
  function draftPoints() {
    return figureDraft.mode==='rectangle'?ferroFigures.rectangle(figureDraft.points):figureDraft.points;
  }
  function figureUI() {
    figureTools.hidden=view!=='plan';
    const surfaces=ferroFigures.surfaces(figureModel(),level);
    const surface=surfaces.find(s=>s.index===undefined || s.index===selected);
    if(figureDraft && (view!=='plan' || figureDraft.list!==surface?.list || figureDraft.level!==level)) {
      figureDraft=null;figureMessage='';
    }
    const entries=figureEntries(),entry=entries.find(e=>e.shape.id===activeFigure);
    if(!entry) activeFigure='';
    const saved=!!entry && !figureDraft;
    find('[data-figure-chooser]').hidden=!entries.length || !!figureDraft;
    const pick=field('figurePick');
    pick.replaceChildren(new Option('Velg figur',''),...entries.map(e=>new Option(e.shape.name,e.shape.id)));
    pick.value=activeFigure;
    find('[data-figure-naming]').hidden=!saved && !figureDraft;
    if(field('figureName')!==document.activeElement) field('figureName').value=figureDraft?.name ?? entry?.shape.name ?? '';
    find('[data-figure-draft]').hidden=!figureDraft;
    find('[data-figure-delete]').hidden=!saved;
    root.querySelectorAll('[data-figure-start]').forEach(b=>b.hidden=!!figureDraft);
    find('[data-figure-undo]').disabled=!figureDraft?.points.length;
    find('[data-figure-save]').disabled=!figureDraft || draftPoints().length<3;
    drawing.classList.toggle('figure-drawing',!!figureDraft);
    drawing.classList.toggle('figure-editing',view==='plan' && (!!figureDraft || saved));
    find('[data-figure-message]').textContent=figureMessage || (figureDraft?
      (figureDraft.mode==='rectangle'?'Trykk på to motsatte hjørner.':'Trykk rundt omrisset og velg Lagre figur.')+
      (surface?.index===undefined?'':' Tegn innenfor valgt sone.')+' Punkt: '+figureDraft.points.length
      :saved?'Dra figuren for å flytte den, eller dra et hjørne for å endre formen.':'');
    return figureDraft?{box:surface.box,points:draftPoints()}:null;
  }
  root.querySelectorAll('[data-figure-start]').forEach(b=>b.onclick=()=>{
    const surface=ferroFigures.surfaces(figureModel(),level).find(s=>s.index===undefined || s.index===selected);
    if(!surface) return;
    figureDraft={list:surface.list,level,mode:b.dataset.figureStart,points:[],name:''};
    figureMessage='';activeFigure='';render();
  });
  field('figureName').oninput=e=>{
    if(figureDraft){figureDraft.name=e.target.value;return;}
    const entry=currentFigure();
    if(entry && e.target.value.trim()){entry.shape.name=e.target.value.trim();update();}
  };
  field('figureName').onblur=()=>{if(!figureDraft && currentFigure()) field('figureName').value=currentFigure().shape.name;};
  field('figurePick').onchange=e=>{activeFigure=e.target.value;figureMessage='';render();};
  find('[data-figure-undo]').onclick=()=>{figureDraft.points.pop();figureMessage='';render();};
  find('[data-figure-cancel]').onclick=()=>{figureDraft=null;figureMessage='';render();};
  find('[data-figure-save]').onclick=()=>{
    const points=draftPoints();
    if(!ferroFigures.valid(points)){figureMessage='Konturen må omslutte et areal uten kryssende kanter.';render();return;}
    if(!figureDraft.name.trim()){figureMessage='Gi figuren et navn.';render();field('figureName').focus();return;}
    activeFigure=crypto.randomUUID();
    figureDraft.list.push({id:activeFigure,name:figureDraft.name.trim(),level,points});
    figureDraft=null;figureMessage='';update();
  };
  find('[data-figure-delete]').onclick=()=>{
    const entry=currentFigure();if(!entry)return;
    entry.list.splice(entry.list.indexOf(entry.shape),1);activeFigure='';figureMessage='';update();
  };
  figureTools.ontoggle=()=>{
    if(!figureTools.open && (figureDraft || activeFigure)){figureDraft=null;activeFigure='';figureMessage='';render();}
  };
  // A point on the sheet in the active part's own plan, in metres.
  function localPoint(pt) {
    return projection.local?.(pt.x,pt.y) || [(pt.x-projection.left)/projection.scale,(pt.y-projection.top)/projection.scale];
  }
  function figurePoint(e,box) {
    const [x,y]=localPoint(sheetPoint(e));
    return [(x-box.x)/box.w,(y-box.y)/box.h];
  }
  function render() {
    const zones=state.zones;
    zoneGeometry=ferroZones.layout(state.zoneTree,zones,state.length,state.width);
    zoneGeometry.loftRuns=ferroRooms.loftRuns(state);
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
    find('[data-total]').textContent=fmt.format(newArea())+' m²';
    openingLayout=ferroOpenings.layout(state);
    const status=find('[data-opening-status]');
    status.hidden=!openingLayout.issues.length;
    status.textContent=openingLayout.issues.join(' ')+(status.hidden?'':' Målene følger forespørselen. Juster antall, mål eller fasade for å vise dem.');
    if(sel?.kind==='opening' && !state.openings[sel.group]) sel=null;
    if(sel?.kind==='room' && !selectedRoom()) sel=null;
    if(pop?.kind==='part' && !state.parts[pop.side]) pop=null;
    if(pop?.kind==='body' && !active) pop=null;
    // One switch for the steel frame; the shell opens by itself while a room inside is selected.
    layer=steel?'steel':sel?.kind==='room'?'open':'shell';
    find('[data-elevation]').hidden=view!=='facade';
    const z=zones[selected], box=zoneGeometry.boxes[selected];
    text(find('[data-depth] output'),fmt.format(box.h*z.depth/100)+' m ('+z.depth+' %)');
    const zoneWidth=box.w;
    put(field('deckDepth'),'value',z.depth);put(field('deckLength'),'value',z.deckLength);
    for(const [name,max] of [['deckX',100-z.deckLength],['deckY',100-z.depth]]) {
      put(field(name),'max',max);put(field(name),'value',z[name]);field(name).disabled=max===0;
    }
    text(find('[data-deck-length]'),fmt.format(zoneWidth*z.deckLength/100)+' m');
    text(find('[data-deck-x]'),fmt.format(zoneWidth*z.deckX/100)+' m');
    text(find('[data-deck-y]'),fmt.format(box.h*z.deckY/100)+' m');
    const loft=z.loft && state.roof==='gable'?ferroRooms.surface({...state,zoneGeometry},selected,'loft'):null;
    if(loft){
      setValue(field('loftWidth'),z.loftWidth);setValue(field('loftLength'),z.loftLength);field('loftInsulation').value=z.loftInsulation;
      text(find('[data-loft-width]'),fmt.format(loft.h)+' m');
      text(find('[data-loft-length]'),fmt.format(loft.w)+' m');
    }
    find('[data-rise]').hidden=state.roof!=='gable';field('ridgeRise').placeholder=fmt.format(ferroRooms.ridgeRise(state))+' (skisse)';
    root.querySelectorAll('[data-roof]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.roof===state.roof));
    root.querySelectorAll('[data-cover]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.cover===state.cover));
    renderLevelBar();
    find('[data-plan-tools]').hidden=view!=='plan';
    const showRoofSection=view==='plan' && state.roof==='gable';
    find('[data-roof-section]').hidden=!showRoofSection;
    if(showRoofSection) {
      const rise=ferroRooms.ridgeRise(state), scale=Math.min(98/state.width,46/(state.height+rise));
      const left=52-state.width*scale/2, right=104-left, eave=50-state.height*scale, ridge=eave-rise*scale;
      find('[data-roof-walls]').setAttribute('d',`M${left} ${eave}V50H${right}V${eave}Z`);
      find('[data-roof-space]').setAttribute('d',`M${left} ${eave}L52 ${ridge}L${right} ${eave}Z`);
      if(loft){
        const side=left+loft.y*scale, cap=eave-rise*(1-z.loftWidth/100)*scale;
        find('[data-loft-floor]').setAttribute('d',`M${side} ${eave}V${cap}L52 ${ridge}L${104-side} ${cap}V${eave}Z`);
      } else find('[data-loft-floor]').setAttribute('d','');
      find('[data-roof-description]').textContent=z.loft
        ? 'Loft · '+fmt.format(loft.h)+' m bredde · '+heightDescription(z)
        : zoneLabel(z)+' · '+fmt.format(rise)+' m fra raft til møne';
      find('[data-add-loft]').hidden=z.loft;
      find('[data-add-loft]').setAttribute('aria-label','Legg til loftrom i '+zoneLabel(z));
    }
    root.querySelectorAll('[data-level]').forEach(b=>{
      const value=b.dataset.level;b.setAttribute('aria-pressed',value===level);
      b.hidden=!zones.some(zone=>ferroRooms.levels(zone,state).includes(value));
    });
    root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
    find('[data-sheet-title]').textContent={volume:{shell:'Utvendig',open:'Innvendig',steel:'Stålramme'}[layer],plan:ferroRooms.titles[level],facade:selectedText('elevation')}[view];
    find('[data-measure]').textContent=[state.length,state.width,state.height].map(n=>fmt.format(n)).join(' × ')+' m';
    const keys=phone.matches || matchMedia('(pointer:coarse)').matches?'':' Piltastene roterer når tegningen er valgt.';
    find('[data-gesture]').textContent=attaching?'Trykk på veggen der tilbygget skal stå.'+(keys?' Tab og piltastene velger vegg, Enter setter tilbygget der.':'')+' Esc avbryter.':
      pop?.kind==='body' && view!=='facade'?'Dra tilbygget langs veggen, eller endre målene i ruten.'+(keys?' Piltastene flytter 0,1 m, med Shift 0,5 m.':''):
      placing?'Trykk på en vegg for å plassere '+ferroOpenings.types[placing].toLowerCase()+'en. Esc avbryter.':
      sel?.kind==='opening' && view!=='plan'?'Dra åpningen langs veggen, eller opp og ned.'+(phone.matches?'':' Piltastene flytter 0,1 m, med Shift 0,5 m. Esc lukker.'):
      sel?.kind==='room' && view!=='plan'?'Trykk på et annet rom for å endre det. Dobbeltklikk eller hold på rommet for å gi det nytt navn.':
      sel?.kind==='room'?'Dra en skillevegg for å endre størrelsen. Dobbeltklikk eller hold på rommet for å gi det nytt navn.':
      {volume:layer==='steel'?'Prinsippskisse av bæresystemet. Dra for å rotere.'+keys:'Dra i målene for å endre størrelsen, eller trykk for å skrive inn. Dra ellers for å rotere.'+(keys?' Trykk på taket eller en vegg for å endre den.'+keys:''),
        plan:level==='loft'?'Loftrommet er sentrert under mønet. Dra en kant for å endre bredde eller lengde.':level==='deck'?'Dra krysset for å flytte mesaninen. Dra i kanten for å endre størrelsen.':'Trykk på et rom for å endre det. Dra en hel sone mot en kant av en annen sone for å plassere den der.',
        facade:'Trykk på veggen eller en åpning for å endre den, eller dra åpningen langs veggen og opp og ned.'}[view];

    const preview=figureUI();
    const focusKey=drawing.contains(document.activeElement)?document.activeElement.dataset.key:'';
    drawingModel={...state,figureDraft:preview,activeFigure,measurements:measurements && view==='volume' && layer==='shell',showAxes,zoneGeometry,roomPath,section,layer,level,tilt,selected,placed:openingLayout.placed,elevationWall:field('elevation').value,zones:zones.map((z,i)=>({...z,color:colors[i]})),
      bodies:drawnBodies(),active,existing:bodies[active].existing,covered:null,attaching,area:newArea(),
      caption:bodies.length>1?(bodies.some(b=>b.existing)?'Tilbygg til eksisterende bygg':bodies.length+' bygningsdeler')+' · grunnflate '+fmt.format(newArea())+' m²':'',frameLock:drag?.kind==='body' && drag.moved?drag.frame:pull?.moving?pull.frame:null};
    drawingModel.covered=drawingModel.bodies[active].covered;
    drawnInset=levelInset();drawnWidth=drawing.clientWidth;
    projection=drawFerroSketch(drawing,{...drawingModel,assemble,scene:true,scaleFigures,tagScale:520/(drawing.clientWidth || 720),scaleVehicle:scaleFigures && !narrow.matches,rightInset:drawnInset,selection:sel || pop,hit:hitSize(),dragging:drag?.kind==='opening' && drag.moved?drag.wall:''},view,angle,true);
    assemble=false;
    drawing.classList.toggle('placing',!!placing || attaching);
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
    if(list.length<2) {const model={...state,zoneGeometry}, o=ferroChecks.overview(model);return {rows:ferroChecks.rows(o),checks:ferroChecks.run(model,o)};}
    const rects=ferroBodies.layout(list), m2=n=>fmt.format(n)+' m²', rows=[{label:'Grunnflate',value:m2(newArea()),depth:0}], checks=[];
    if(list.some(b=>b.existing)) rows.push({label:'Tilbygg til eksisterende bygg',value:'Ja',depth:0});
    list.forEach((b,i)=>{
      const size=[b.length,b.width,b.height].map(n=>fmt.format(n)).join(' × ')+' m';
      if(b.existing) {rows.push({label:'Eksisterende bygg · '+size,value:roofNames[b.roof],depth:0});return;}
      const name=i===0?(list.some(q=>q.existing)?'Tilbygg':'Hovedbygg'):bodyLabel(i);
      const model={...state,...b,covered:ferroBodies.covered(list,rects,i)};
      model.zoneGeometry=ferroZones.layout(b.zoneTree,b.zones,b.length,b.width);model.zoneGeometry.loftRuns=ferroRooms.loftRuns(model);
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
    } else if(t.zones) {view='plan';selectRoom(state.zones.length>1?selected:0,'ground','',false);focus=field('zoneShare');}
    else {selectRoom(t.zone,t.level,t.path);focus=field('roomW');}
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
    sel=null;closeRename(false);placing=null;showAddMenu(false);
    pop={kind,...extra};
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
  function partDeletable(kind=popKind()) {return !!active && (kind==='wall' || (kind==='room' && !canDelete()));}
  // After anything is deleted: the popover closes, the drawing, summary and checks are redrawn and the drawing has focus.
  function deleted() {
    closePop(false);update();drawing.focus({preventScroll:true});
  }
  find('[data-close-tools]').onclick=()=>{closePop();render();};
  // Shows the popover; on phones the drawing scrolls so the selection stays visible above the sheet.
  function showInspector(focus) {
    if(drag) return;
    toggleTools(true);placePop();
    if(focus!==false) requestAnimationFrame(()=>find('[data-inspector-title]').focus({preventScroll:true}));
    if(!phone.matches) return;
    requestAnimationFrame(()=>{
      const r=paper.getBoundingClientRect(), top=panelBox.getBoundingClientRect().top;
      if(r.bottom>top || r.top<0) window.scrollBy({top:Math.max(r.top-6,r.bottom-top+8),behavior:'instant'});
    });
  }
  function clearSelection(rerender=true) {
    closePop(false);
    if(rerender) render();
  }
  // Where the popover points: the selection marks, an opening or room, the roof chip, a wall or a part, in page pixels.
  function popAnchor() {
    const kind=popKind();
    if(kind==='roof' || kind==='body') {const chip=find('[data-roof-chip]');if(!chip.hidden && chip.offsetWidth) return chip.getBoundingClientRect();}
    const key=sel?keyOf(sel):kind==='wall'?'w:'+pop.wall:kind==='part'?'p:'+pop.side:'';
    const marks=sel?[...drawing.querySelectorAll('[data-selection]')]:[];
    const els=marks.length?marks:key?[drawing.querySelector('[data-key="'+key+'"]')].filter(Boolean):[];
    if(els.length) {
      const rects=els.map(el=>el.getBoundingClientRect());
      return {left:Math.min(...rects.map(q=>q.left)),right:Math.max(...rects.map(q=>q.right)),top:Math.min(...rects.map(q=>q.top)),bottom:Math.max(...rects.map(q=>q.bottom))};
    }
    const at=kind==='wall' && projection?.wallCentre?projection.wallCentre(pop.wall):kind==='roof'?projection?.handles?.roof:kind==='body' && projection?.centre;
    if(at) {
      const box=drawing.getBoundingClientRect(), x=box.left+at[0]*box.width/720, y=box.top+at[1]*box.height/440;
      return {left:x-6,right:x+6,top:y-6,bottom:y+6};
    }
    return addToggle.getBoundingClientRect();
  }
  // Beside the anchor where there is room (right, left, below, above), always inside the sheet and the window.
  // Placed once for each thing it opens for (placedFor). Changing a value inside it, or dragging an opening, leaves it where it is.
  const popTarget=()=>[popKind(),active,sel?keyOf(sel):pop?.wall || pop?.side || '',view,phone.matches].join('|');
  function placePop(force=false) {
    if(panelBox.hidden) {placedFor='';return;}
    const target=popTarget();
    if(!force && (target===placedFor || (drag?.kind==='opening' && drag.moved))) return;
    placedFor=target;panelBox.style.minHeight='';
    panelBox.classList.toggle('as-sheet',phone.matches);
    if(phone.matches) {panelBox.style.left=panelBox.style.top=panelBox.style.maxHeight='';return;}
    const box=paper.getBoundingClientRect(), a=popAnchor(), gap=10;
    const viewTop=Math.max(box.top,0)+4, viewBottom=Math.min(box.bottom,innerHeight)-4;
    // No taller than the part of the sheet in view, so its bottom edge with «Slett» is on screen; the content scrolls inside it.
    panelBox.style.maxHeight=Math.max(220,Math.min(box.height-8,innerHeight-16,viewBottom-viewTop))+'px';
    const w=panelBox.offsetWidth, h=panelBox.offsetHeight;
    if(popMoved) {setPop(popMoved.x,popMoved.y);return;}
    const fitsX=x=>x>=box.left+4 && x+w<=box.right-4, fitsY=y=>y>=box.top+4 && y+h<=box.bottom-4;
    const midY=Math.max(viewTop,Math.min(viewBottom-h,(a.top+a.bottom)/2-h/2));
    const midX=Math.max(box.left+4,Math.min(box.right-w-4,(a.left+a.right)/2-w/2));
    const tries=[[a.right+gap,midY],[a.left-gap-w,midY],[midX,a.bottom+gap],[midX,a.top-gap-h]];
    let [x,y]=tries.find(([x,y])=>fitsX(x) && fitsY(y)) || [box.right-w-4,box.top+4];
    x=Math.max(box.left+4,Math.min(box.right-w-4,x));y=Math.max(box.top+4,Math.min(box.bottom-h-4,y));
    panelBox.style.left=(x-box.left)+'px';panelBox.style.top=(y-box.top)+'px';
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
    const end=()=>{popHead.removeEventListener('pointermove',move);panelBox.classList.remove('is-moving');};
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
  phone.addEventListener('change',()=>placePop(true));
  // Outside the popover, its opener and the drawing, a press closes it.
  // The path is read, not the target: a press on the drawing redraws it first, so the pressed shape is gone from the page by now.
  document.addEventListener('pointerdown',e=>{
    if(panelBox.hidden || step!==2) return;
    const path=e.composedPath();
    if([panelBox,drawing,find('[data-add-tools]'),handleBar,dimBox,renameBox].some(el=>path.includes(el))) return;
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
    else selectRoom(Number(a),b,c || '');
  }
  const keyOf=s=>!s?'':s.kind==='opening'?'o:'+s.group+':'+s.copy:'r:'+s.zone+':'+s.level+':'+s.path;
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
  function canResize(tree,path,axis) {
    for(let d=path.length;d>0;d--) if(ferroRooms.parent(tree,path.slice(0,d)).axis===axis) return true;
    return false;
  }
  function fillInspector() {
    const kind=popKind(), title=find('[data-inspector-title]');
    root.querySelectorAll('[data-inspect]').forEach(p=>{const off=p.dataset.inspect!==kind && p.dataset.also!==kind;if(p.hidden!==off) p.hidden=off;});
    if(!kind) {panelBox.hidden=true;filledFor='';return;}
    // A further part is reached through its wall, or through its only room in the plan: those popovers take it away whole.
    const wholePart=partDeletable(kind);
    find('[data-body-delete]').parentElement.hidden=kind!=='body' && !wholePart;
    if(wholePart && kind==='room') find('[data-room-delete]').parentElement.hidden=true;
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
      const r=selectedRoom(), w=r.surface.w*r.cell.w, h=r.surface.h*r.cell.h;
      text(title,r.cell.node.name.trim() || ({deck:'Mesanin',loft:'Loftrom'}[sel.level] ?? r.zone.name));
      setValue(field('roomName'),r.cell.node.name);field('roomName').placeholder=r.zone.name;
      setValue(field('roomUse'),r.zone.name);
      text(find('[data-room-floor]'),ferroRooms.titles[sel.level]);
      setValue(field('roomW'),fmt2(w));setValue(field('roomD'),fmt2(h));
      field('roomW').disabled=!canResize(r.tree,sel.path,'x');field('roomD').disabled=!canResize(r.tree,sel.path,'y');
      text(find('[data-room-size]'),'Areal '+fmt.format(Math.round(w*h*10)/10)+' m²'+(field('roomW').disabled && field('roomD').disabled?' · Del rommet for å endre målene.':''));
      const shareBox=find('[data-zone-share]'), z=r.zone;
      shareBox.hidden=sel.level!=='ground' || state.zones.length<2;
      if(!shareBox.hidden) {
        const j=sel.zone<state.zones.length-1?sel.zone+1:sel.zone-1;
        field('zoneShare').max=z.share+state.zones[j].share-5;setValue(field('zoneShare'),z.share);
        text(shareBox.querySelector('output'),z.share+' % · '+zoneArea(z));
      }
      find('[data-deck-position]').hidden=sel.level!=='deck';
      find('[data-loft-size]').hidden=sel.level!=='loft';
      setValue(field('stories'),state.stories);
      const del=find('[data-room-delete]');
      del.disabled=!canDelete();
      text(del,sel.path?'Slett rom':{deck:'Slett mesaninen',loft:'Slett loftrommet'}[sel.level] || 'Slett sone');
    } else if(kind==='roof') text(title,'Tak');
    else if(kind==='wall') text(title,(bodies.length>1?bodyLabel(active)+' · ':'')+'Vegg · '+wallName(pop.wall));
    else if(kind==='body') fillBody(title);
    else if(kind==='part') {
      const part=state.parts[pop.side];
      text(title,part?ferroMassing.types[part.type]+' · '+ferroOpenings.walls[pop.side]:'Tilbygg');
      const del=find('[data-part-delete]');del.disabled=!part;text(del,part?'Slett '+ferroMassing.types[part.type].toLowerCase():'Slett');
    }
    if(panelBox.hidden) panelBox.hidden=false;
    filledFor=keyOf(sel);
  }
  // Opening fields.
  function ensurePinned() {
    const g=currentOpening();
    if(!ferroOpenings.pinned(state,g.wall)) {const map=ferroOpenings.pin(state,g.wall);sel={kind:'opening',group:map(sel.group,sel.copy),copy:0};if(placedFor) placedFor=popTarget();if(filledFor) filledFor=keyOf(sel);}
    return currentOpening();
  }
  const keepOnWall=g=>{if(Number.isFinite(g.x)) g.x=Math.round(Math.max(0,Math.min(g.x,ferroOpenings.spanOf(state,g.wall)-g.width))*1000)/1000;};
  // Typed values are kept inside the wall, clear of other openings and under the roof line (see js/openings.js).
  // While typing the field keeps what was typed; when it is left it shows the value the sketch uses.
  const number=e=>e.target.validity.valid && e.target.value!==''?e.target.valueAsNumber:NaN;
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
    if(g.count>1) g.count--;else state.openings.splice(sel.group,1);
    deleted();
  }
  find('[data-op-duplicate]').onclick=duplicateOpening;
  find('[data-op-delete]').onclick=deleteOpening;
  // The + on the model is the one place to add things: openings (choose, then tap a wall), rooms, a mezzanine or loft, and parts.
  const addMenu=find('[data-add-menu]'), addToggle=find('[data-add-toggle]'), placingNote=find('[data-placing-note]');
  function showAddMenu(open) {
    addMenu.hidden=!open;addToggle.setAttribute('aria-expanded',open);
    if(open) {
      find('[data-add-inside=loft]').hidden=state.roof!=='gable';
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
    closePop(false);placing=type;showAddMenu(false);steel=false;
    if(view==='plan' && level!=='ground') {level='ground';roomPath='';buildRoomEditor();}
    render();
  }
  function stopPlacing() {placing=null;render();addToggle.focus({preventScroll:true});}
  function placeOn(hit) {
    const type=placing, i=ferroOpenings.placeAt(cov(),type,hit.wall,hit.t);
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
    buildRoomEditor();update();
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
    const i=active;activate(0);bodies.splice(i,1);deleted();
  }
  find('[data-body-delete]').onclick=deleteBody;
  // A terrace or balcony goes with its popover's «Slett», as with «Ingen» in its list.
  function deletePart() {
    if(pop?.kind!=='part' || !state.parts[pop.side]) return;
    setPart(pop.side,'');loadPart();deleted();
  }
  find('[data-part-delete]').onclick=deletePart;
  find('[data-add-body]').onclick=()=>startAttaching();
  function placingUI() {
    find('[data-add-tools]').hidden=!!figureDraft || (view==='plan' && level!=='ground');
    addToggle.classList.toggle('is-active',!!placing || attaching);
    if(attaching) {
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
    renameBox.hidden=false;renameBox.value=r.cell.node.name;renameBox.placeholder=r.zone.name;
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
      if(r) {r.cell.node.name=renameBox.value.trim().slice(0,40);update();}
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
    closeDimension();editingDimension=dimensions.find(([id])=>id===prop);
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
    if(!projection.toSheet || (view==='plan' && level!=='ground')) return null;
    const at=projection.toSheet, L=state.length, W=state.width, b=bodies[active];
    const centre=at(L/2,W/2);
    const outside=(a,z,d)=>{
      const m=[(a[0]+z[0])/2,(a[1]+z[1])/2], n=Math.hypot(m[0]-centre[0],m[1]-centre[1]) || 1, k=[(m[0]-centre[0])*d/n,(m[1]-centre[1])*d/n];
      return [[a[0]+k[0],a[1]+k[1]],[z[0]+k[0],z[1]+k[1]]];
    };
    if(view==='plan') {
      // The lines go on the walls that do not stand against the part this one is attached to.
      const against=active?ferroBodies.localWall(b.turn || 0,{sideA:'sideB',sideB:'sideA',front:'back',back:'front'}[b.attach.side]):'';
      const y=against==='sideB'?W:0, x=against==='back'?0:L;
      // A building of one part has its own dimension lines just there: the chips sit on them.
      const [dl,dw]=bodies.length>1?[24,24]:[14,12];
      return {length:outside(at(0,y),at(L,y),dl),width:outside(at(x,0),at(x,W),dw)};
    }
    const wall=ferroBodies.localWall(b.turn || 0,field('elevation').value), key=wall.startsWith('side')?'length':'width', span=state[key];
    const point=t=>wall==='sideA'?[t,W]:wall==='sideB'?[t,0]:wall==='front'?[0,t]:[L,t];
    const a=at(...point(0)), z=at(...point(span)), right=point(a[0]>z[0]?0:span), foot=at(...right), top=at(...right,state.height);
    return {[key]:[[a[0],a[1]+24],[z[0],z[1]+24]],height:[[foot[0]+14,foot[1]],[top[0]+14,top[1]]]};
  }
  function placeHandles() {
    const lines=measureLines();
    // In the plan and the facade a chip covers the figure of the drawn dimension line: above a level line, right of an upright one.
    const onFigure=([a,z])=>{const m=[(a[0]+z[0])/2,(a[1]+z[1])/2];return Math.abs(z[0]-a[0])>=Math.abs(z[1]-a[1])?[m[0],m[1]-12]:[m[0]+31,m[1]];};
    const positions=view==='volume'?projection?.handles:lines && Object.fromEntries(Object.entries(lines).map(([k,ends])=>[k,onFigure(ends)]));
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
      } else for(const offset of [0,-1,1,-2,2,-3,3]){
        const test=bound(v*h/440+offset*(bh+4),bh/2+3,h-bh/2-3);
        if(free(x,test)){y=test;break;}
      }
      used.push({x,y,w:bw});button.style.left=x+'px';button.style.top=y+'px';
    }
  }
  // Pulling a measurement: press the chip or the round grip and pull along the line. The building follows live,
  // with the sheet held still, and the same rules as a typed size; less than 4 px is a tap and opens the number editor.
  const limitsOf=key=>{const input=field(fieldOf(key));return [Number(input.min),Number(input.max)];};
  const sizeText=key=>measureName(key)+' '+fmt.format(state[key])+' m';
  function snapshotBodies() {return allBodies().map(b=>({length:b.length,width:b.width,height:b.height,attach:b.attach && {...b.attach},openings:b.openings.map(g=>({...g}))}));}
  function restoreBodies(snapshot) {
    snapshot.forEach((o,i)=>Object.assign(bodies[i],{...o,attach:o.attach && {...o.attach},openings:o.openings.map(g=>({...g}))}));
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
      snapshot:snapshotBodies(),before:dims(),from:state[key],value:state[key],limits:limitsOf(key),moving:true});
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
    clearCovered();update();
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
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape' || !pull) return;
    e.preventDefault();e.stopImmediatePropagation();cancelPull();
  },true);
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
    if(sel?.kind==='room' && view!=='plan' && !openModel()) clearSelection(false);
    if(sel?.kind==='opening' && view==='facade') field('elevation').value=globalWall(state.openings[sel.group].wall);
    render();
  });
  drawing.onclick=e=>{
    if(figureDraft && view==='plan') {
      const point=figurePoint(e,drawingModel.figureDraft.box);
      const max=figureDraft.mode==='rectangle'?2:100;
      if(point.some(v=>v<0 || v>1)) figureMessage='Velg et punkt innenfor tegneområdet.';
      else if(figureDraft.points.length>=max) figureMessage='Lagre figuren eller angre siste punkt.';
      else {figureDraft.points.push(point);figureMessage='';}
      render();return;
    }
  };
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
  function sheetPoint(e) {return new DOMPoint(e.clientX,e.clientY).matrixTransform(drawing.getScreenCTM().inverse());}
  drawing.onpointerdown=e=>{
    if (e.button!==0 || drag || figureDraft) return;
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
    // The selected part is dragged along the wall it stands on; a tap on it closes its popover.
    if(pop?.kind==='body' && view!=='facade') {
      const hit=projection.pick(start.x,start.y);
      if(hit?.body===active) {
        drag={id:e.pointerId,kind:'body',x:e.clientX,y:e.clientY,from:projection.ground(start.x,start.y),offset:bodies[active].attach.offset,moved:false,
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
        z:hit?.z,x:e.clientX,y:e.clientY,moved:false,raised:false};
      e.preventDefault();drawing.setPointerCapture(e.pointerId);
      render();return;
    }
    if(view==='facade') {drag={id:e.pointerId,kind:'tap',x:e.clientX,y:e.clientY,surface:surfaceAt(e,start)};drawing.setPointerCapture(e.pointerId);return;}
    if(view==='plan') {
      const target=e.target.closest('[data-figure-id]');
      if(target) {
        activeFigure=target.dataset.figureId;figureMessage='';figureTools.open=true;
        const entry=currentFigure(),vertex=target.dataset.vertex;
        drag={id:e.pointerId,kind:'figure',entry,vertex:vertex===undefined?-1:Number(vertex),
          origin:figurePoint(e,entry.box),points:entry.shape.points.map(p=>p.slice())};
        e.preventDefault();drawing.setPointerCapture(e.pointerId);render();return;
      }
      const handle=e.target.closest('[data-grip]'), z=state.zones[selected];
      if(handle) {
        const kind=handle.dataset.grip;
        drag={kind,start,id:e.pointerId,zone:z,spanX:zoneGeometry.boxes[selected].w,spanY:zoneGeometry.boxes[selected].h,x:z.deckX,y:z.deckY,w:z.deckLength,h:z.depth};
        if(kind==='loftWidth' || kind==='loftLength') {
          drag.initial=z[kind];drag.fullSpan=kind==='loftWidth'?state.width:zoneGeometry.loftRuns[selected].w;
        }
        if(kind==='wall') {
          const path=handle.dataset.wallPath, tree=z.layouts[level];
          const node=ferroRooms.parent(tree,path+'0');
          Object.assign(drag,{node,ratio:node.ratio,span:Number(handle.dataset.span)});
          if(!roomPath.startsWith(path)) roomPath=ferroRooms.cells(tree).find(c=>c.path.startsWith(path)).path;
        }
      } else if(e.target.dataset.divider!==undefined) {
        const divider=Number(e.target.dataset.divider);
        drag={id:e.pointerId,kind:'zone',split:zoneGeometry.dividers[divider],start,shares:state.zones.map(z=>z.share)};
      } else if(e.target.dataset.room!==undefined) {
        drag={id:e.pointerId,kind:'room',x:e.clientX,y:e.clientY,from:e.target.dataset.room,zone:Number(e.target.dataset.zone)};
        // Tap and hold renames the room.
        drag.timer=setTimeout(()=>{
          const d=drag;
          if(!d || d.kind!=='room' || d.moved) return;
          drag=null;drawing.releasePointerCapture(d.id);
          selectRoom(d.zone,level,d.from);startRename();
        },550);
      } else drag={id:e.pointerId,kind:'tap',x:e.clientX,y:e.clientY,surface:surfaceAt(e,start)};
    } else {
      drag={id:e.pointerId,kind:'orbit',x:e.clientX,y:e.clientY,angle,tilt,surface:surfaceAt(e,start)};
      // A floor in the open model: a tap selects the room, a hold renames it, a drag still rotates.
      const room=openModel() && e.target.closest('[data-key^="r:"]');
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
  function dockTarget(e) {
    if(drag.from!=='' || ['deck','loft'].includes(level)) return null;
    const [x,y]=localPoint(sheetPoint(e));
    const target=zoneGeometry.boxes.findIndex((b,i)=>i!==drag.zone && x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h);
    if(target<0) return null;
    const b=zoneGeometry.boxes[target],u=(x-b.x)/b.w,v=(y-b.y)/b.h;
    const distances={above:v,below:1-v,left:u,right:1-u};
    const side=Object.keys(distances).reduce((a,b)=>distances[a]<distances[b]?a:b);
    return {target,side};
  }
  function showDockPreview(dock) {
    drawing.querySelector('[data-dock-preview]')?.remove();
    if(!dock) return;
    const proposed=ferroZones.place(state.zoneTree,drag.zone,dock.target,dock.side);
    const box=ferroZones.layout(proposed,state.zones,state.length,state.width).boxes[drag.zone];
    const rect=document.createElementNS(drawing.namespaceURI,'polygon');
    const corner=(x,y)=>projection.toSheet?projection.toSheet(x,y):[projection.left+x*projection.scale,projection.top+y*projection.scale];
    const points=[[box.x,box.y],[box.x+box.w,box.y],[box.x+box.w,box.y+box.h],[box.x,box.y+box.h]].map(([x,y])=>corner(x,y).join(',')).join(' ');
    const attrs={points,
      fill:'#ffce71','fill-opacity':.62,stroke:'#19384b','stroke-width':3,'stroke-dasharray':'6 3','pointer-events':'none','data-dock-preview':dock.side};
    for(const [k,v] of Object.entries(attrs)) rect.setAttribute(k,v);
    drawing.append(rect);
  }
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
    if(drag.kind==='tap') {if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5) drag.moved=true;return;}
    if(drag.kind==='orbit' && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4) drag.moved=true;
    if(drag.kind==='orbit' && drag.room && !drag.far) {
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=6) return;
      drag.far=true;clearTimeout(drag.timer);
    }
    if(drag.kind==='figure') {
      const {entry,origin,points,vertex}=drag;
      const now=figurePoint(e,entry.box),clamp=v=>Math.min(1,Math.max(0,v));
      const delta=now.map((v,k)=>Math.max(-Math.min(...points.map(p=>p[k])),Math.min(1-Math.max(...points.map(p=>p[k])),v-origin[k])));
      const next=points.map((p,i)=>vertex<0?[p[0]+delta[0],p[1]+delta[1]]:i===vertex?now.map(clamp):p);
      if(ferroFigures.valid(next)){entry.shape.points=next;render();}
      return;
    }
    if(drag.kind==='room') {
      if(!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return;
      drag.moved=true;clearTimeout(drag.timer);
      const dock=dockTarget(e);
      showDockPreview(dock);
      if(dock) {drawing.querySelector('.room-drop')?.classList.remove('room-drop');return;}
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-room]');
      const marked=drawing.querySelector('.room-drop');
      marked?.classList.remove('room-drop');
      if(target && drawing.contains(target)) drawing.querySelector('polygon[data-zone="'+target.dataset.zone+'"][data-room="'+target.dataset.room+'"]')?.classList.add('room-drop');
      return;
    }
    if (drag.kind==='orbit') {angle=drag.angle+(e.clientX-drag.x)*.012;tilt=Math.max(.12,Math.min(.91,drag.tilt+(e.clientY-drag.y)*.004));}
    else if (drag.kind==='zone') {
      const cut=drag.split, vertical=cut.axis==='x', now=localPoint(sheetPoint(e)), from=localPoint(drag.start);
      const delta=vertical?(now[0]-from[0])/cut.w:(now[1]-from[1])/cut.h;
      const total=[...cut.first,...cut.second].reduce((n,i)=>n+drag.shares[i],0);
      const first=Math.max(cut.first.length*5,Math.min(total-cut.second.length*5,Math.round(total*(cut.ratio+delta))));
      ferroZones.distribute(state.zones,cut.first,first,drag.shares);
      ferroZones.distribute(state.zones,cut.second,total-first,drag.shares);
    } else {
      const now=localPoint(sheetPoint(e)), from=localPoint(drag.start), dx=now[0]-from[0], dy=now[1]-from[1];
      const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
      if(drag.kind==='loftWidth' || drag.kind==='loftLength') {
        const wide=drag.kind==='loftWidth',delta=wide?dy:dx;
        drag.zone[drag.kind]=clamp(Math.round(drag.initial+200*delta/drag.fullSpan),10,wide?95:100);
      } else if(drag.kind==='wall') {
        const delta=drag.node.axis==='x'?dx:dy;
        drag.node.ratio=clamp(Math.round((drag.ratio+delta/drag.span)*100),1,99)/100;
      } else {
        const z=drag.zone, mx=Math.round(dx/drag.spanX*100), my=Math.round(dy/drag.spanY*100);
        if(drag.kind==='move') {
          z.deckX=clamp(drag.x+mx,0,100-drag.w);z.deckY=clamp(drag.y+my,0,100-drag.h);
        } else if(drag.kind==='left') {
          z.deckX=clamp(drag.x+mx,0,drag.x+drag.w-10);z.deckLength=drag.w+drag.x-z.deckX;
        } else if(drag.kind==='top') {
          z.deckY=clamp(drag.y+my,0,drag.y+drag.h-10);z.depth=drag.h+drag.y-z.deckY;
        } else if(drag.kind==='right') z.deckLength=clamp(drag.w+mx,10,100-drag.x);
        else if(drag.kind==='bottom') z.depth=clamp(drag.h+my,10,100-drag.y);
      }
    }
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
      const surface=drag.surface;
      drag=null;drawing.releasePointerCapture(e.pointerId);drawing.classList.remove('dragging');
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
    if(drag.kind!=='room') return;
    clearTimeout(drag.timer);
    const dock=drag.moved && dockTarget(e);
    if(dock) {place(drag.zone,dock.target,dock.side);return;}
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-room]');
    const target=drag.moved && hit && drawing.contains(hit)?hit.dataset:null;
    selected=drag.zone;roomPath=drag.from;
    if(target && (Number(target.zone)!==selected || target.room!==roomPath)) {
      const source=activeCell().node, sourceName=source.name || state.zones[selected].name;
      selected=Number(target.zone);roomPath=target.room;
      const dest=activeCell().node;source.name=dest.name || state.zones[selected].name;dest.name=sourceName;
    }
    drag=null;persist();selectRoom(selected,level,roomPath);
  };
  let swallowUntil=0;
  document.addEventListener('click',e=>{if(performance.now()<swallowUntil && !drawing.contains(e.target)) {e.preventDefault();e.stopPropagation();}},true);
  drawing.onlostpointercapture=()=>{
    drawing.querySelector('[data-dock-preview]')?.remove();drawing.querySelector('.room-drop')?.classList.remove('room-drop');
    const was=drag;drag=null;drawing.classList.remove('dragging');persist();
    if(was?.kind==='opening') {if(was.moved) render();showInspector();}
    if(was?.kind==='body' && was.moved) {clearCovered();update();}
  };
  const downloadButton=find('[data-download]');
  const downloadStatus=find('[data-pdf-status]');
  // The complete sketch PDF, for download and as the attachment of the inquiry.
  async function sketchPdf() {
    const model=structuredClone(drawingModel);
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
  buildRoomEditor();
  toggleTools(false);
  // Older deep links: ?panel=tegning shows the measurements, romplan/detaljer the plan, bygningsdeler the + menu.
  const panel=new URLSearchParams(location.search).get('panel');
  if(panel==='tegning') measurements=true;
  if(panel==='romplan' || panel==='detaljer') view='plan';
  // Three steps: 1 the start form, 2 the workspace, 3 review and send. The step lives only in memory.
  const start=find('.sketch-start'), bench=find('.sketch-workbench'), review=find('[data-review]'), steps=find('.sketch-steps');
  const saved=linked || stored();
  state.purpose=[...start.elements.purpose.options].some(o=>o.value===saved?.purpose)?saved.purpose:'Lager';
  function fillStart() {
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
    if(start.elements.roof.value!==state.roof){state.roof=start.elements.roof.value;buildRoomEditor();}
    fitOpenings(before);stash();settle();clearCovered();update();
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
    if(n===3) drawFerroSketch(find('[data-review-model]'),{...drawingModel,layer:'shell',measurements:false,figureDraft:null},'volume',angle);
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
