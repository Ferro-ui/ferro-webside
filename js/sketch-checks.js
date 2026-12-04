// Summary and plain-language checks computed from the sketch state. Pure functions: no DOM.
// Each hint: {id, level:'viktig'|'tips', text, target} where target tells the editor what to open.
const ferroChecks=(()=>{
  const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
  const corner=.3, minRoom=6, gateMargin=1, eps=1e-8;
  const m=n=>fmt.format(n)+' m', m2=n=>fmt.format(n)+' m²', low=t=>t.charAt(0).toLowerCase()+t.slice(1);
  const span=(model,wall)=>wall.startsWith('side')?model.length:model.width;
  // Areas per level and room. Rooms on a loft only count under a gable roof, as only there they are drawn.
  // A room that does not fit (after the part got smaller) is left out of every area until it is moved or made smaller.
  // A loft counts only where it has 1,9 m of headroom.
  function overview(model) {
    const stuck=ferroRooms.misfits(model);
    const rooms=(model.rooms || []).filter(r=>(r.level!=='loft' || model.roof==='gable') && !stuck.has(r.id)), footprint=model.length*model.width;
    const shown=ferroRooms.names(model.rooms || []);
    const levels=ferroRooms.levels(model,rooms).map(level=>{
      const items=rooms.filter(r=>r.level===level).map(r=>({id:r.id,name:shown(r),named:!!r.name?.trim(),use:r.use,area:level==='loft'?ferroRooms.loftArea(model,r):r.w*r.d,w:r.w,d:r.d}));
      return {level,title:ferroRooms.titles[level],area:level==='ground'?footprint:items.reduce((n,r)=>n+r.area,0),rooms:items};
    });
    const counts={window:0,door:0,gate:0};
    for(const g of model.openings) counts[g.type]+=g.count;
    const parts=ferroMassing.parts(model).map(p=>({type:p.type,label:ferroMassing.types[p.type],side:p.side,wall:ferroOpenings.walls[p.side],area:p.area}));
    const enclosed=ferroMassing.enclosedArea(model);
    const extraFloors=levels.filter(l=>l.level!=='ground').reduce((n,l)=>n+l.area,0);
    return {length:model.length,width:model.width,height:model.height,footprint,enclosed,floorArea:enclosed+extraFloors,
      hall:{name:model.purpose || 'Lager',area:ferroRooms.hall(model,rooms)},levels,counts,parts};
  }
  // Table rows shared by the page and the PDF: {label, value, depth}.
  function rows(o) {
    const out=[{label:'Mål (L × B × H)',value:[o.length,o.width,o.height].map(n=>fmt.format(n)).join(' × ')+' m',depth:0},
      {label:'Grunnflate',value:m2(o.enclosed),depth:0}];
    if(Math.abs(o.floorArea-o.enclosed)>eps) out.push({label:'Samlet gulvareal',value:m2(o.floorArea),depth:0});
    const ground=o.levels[0], hall={label:'Åpen hall · '+o.hall.name,value:m2(o.hall.area)};
    if(ground.rooms.length) {
      out.push({label:ground.title,value:m2(ground.area),depth:0},{...hall,depth:1});
      for(const r of ground.rooms) out.push({label:r.name,value:m2(r.area),depth:1});
    } else out.push({...hall,depth:0});
    for(const l of o.levels.slice(1)) {
      out.push({label:l.title,value:m2(l.area),depth:0});
      if(l.rooms.length>1 || l.rooms.some(r=>r.named)) for(const r of l.rooms) out.push({label:r.name,value:m2(r.area),depth:1});
    }
    for(const p of o.parts) out.push({label:p.label+' · '+p.wall,value:m2(p.area),depth:0});
    out.push({label:'Vinduer',value:String(o.counts.window),depth:0},{label:'Dører',value:String(o.counts.door),depth:0},{label:'Porter',value:String(o.counts.gate),depth:0});
    return out;
  }
  function openingChecks(model) {
    const hints=[];
    const label=(g,i)=>ferroOpenings.types[g.type]+' '+(i+1);
    const limit=ferroOpenings.limits(model);
    for(const wall of Object.keys(ferroOpenings.walls)) {
      const groups=model.openings.map((g,i)=>({g,i})).filter(({g})=>g.wall===wall);
      if(!groups.length) continue;
      const length=span(model,wall), name=ferroOpenings.walls[wall];
      const used=groups.reduce((n,{g})=>n+g.count*g.width,0), count=groups.reduce((n,{g})=>n+g.count,0);
      const wide=groups.filter(({g})=>g.width>length+eps);
      for(const {g,i} of wide) hints.push({id:'wide-'+i,level:'viktig',text:label(g,i)+' er bredere enn veggen: '+m(g.width)+' på '+name+', som er '+m(length)+'.',target:{tab:'openings',group:i,wall}});
      if(ferroOpenings.pinned(model,wall)) {
        // Hand-placed: check the real gaps from corner to opening to opening to corner.
        const row=ferroOpenings.positions(model,wall);
        const clash=row.findIndex((p,k)=>k>0 && p.start<row[k-1].end-eps);
        const tight=row.findIndex((p,k)=>(k===0?p.start:p.start-row[k-1].end)<corner-eps || (k===row.length-1 && length-p.end<corner-eps));
        if(!wide.length && clash>=0) hints.push({id:'overlap-'+wall,level:'viktig',text:label(model.openings[row[clash].group],row[clash].group)+' overlapper en annen åpning på '+name+'.',target:{tab:'openings',group:row[clash].group,wall,prop:'left'}});
        else if(!wide.length && tight>=0) hints.push({id:'corner-'+wall,level:'viktig',text:label(model.openings[row[tight].group],row[tight].group)+' på '+name+' står nærmere enn '+m(corner)+' fra hjørnet eller fra en annen åpning. Flytt den litt.',target:{tab:'openings',group:row[tight].group,wall,prop:'left'}});
      } else if(!wide.length && used>length+eps) {
        hints.push({id:'overlap-'+wall,level:'viktig',text:'Åpningene på '+name+' overlapper: til sammen '+m(used)+' på en vegg som er '+m(length)+'.',target:{tab:'openings',group:groups[0].i,wall}});
      } else if(!wide.length && (length-used)/(count+1)<corner-eps) {
        hints.push({id:'corner-'+wall,level:'viktig',text:'Åpningene på '+name+' står nærmere enn '+m(corner)+' fra hjørnet eller fra hverandre. Gjør dem smalere eller færre.',target:{tab:'openings',group:groups[0].i,wall}});
      }
      for(const {g,i} of groups) {
        if(ferroOpenings.sill(model,g)+g.height>limit[i]+eps && Number.isFinite(g.sill)) hints.push({id:'tall-'+i,level:'viktig',text:label(g,i)+' når over veggen: brystning '+m(g.sill)+' + høyde '+m(g.height)+' mot '+m(limit[i])+'.',target:{tab:'openings',group:i,wall,prop:'sill'}});
        else if(g.height>limit[i]+eps) hints.push({id:'tall-'+i,level:'viktig',text:label(g,i)+(wall.startsWith('side')?' er høyere enn vegghøyden: ':' er høyere enn gavlveggen der den står: ')+m(g.height)+' mot '+m(limit[i])+'.',target:{tab:'openings',group:i,wall,prop:'height'}});
        // A window is never moved for the base wall; one that reaches down into it gets a tip.
        if(g.type==='window' && ferroOpenings.hasBase(model) && ferroOpenings.sill(model,g)<ferroOpenings.base.top-eps)
          hints.push({id:'base-'+i,level:'tips',text:label(g,i)+' går ned i betongbrystningen. Løft vinduet til 0,9 m eller fjern brystningen.',target:{tab:'openings',group:i,wall,prop:'sill'}});
        if(g.type==='gate' && g.width<=length+eps && length<g.width+gateMargin-eps) hints.push({id:'gate-'+i,level:'tips',text:label(g,i)+' tar nesten hele '+name+' ('+m(length)+'). Regn med minst '+m(gateMargin)+' vegg ved siden av porten.',target:{tab:'openings',group:i,wall}});
      }
    }
    if(!model.openings.some(g=>g.type==='door')) hints.push({id:'no-door',level:'tips',text:'Bygget har ingen dør. Legg til en dør for inngang og rømning.',target:{tab:'openings',add:'door'}});
    return hints;
  }
  // Rooms: small rooms, storeys the wall height has no room for, a loft without a gable roof, headroom by a mezzanine
  // and a stair that finds no place at the edge of its platform.
  function roomChecks(model,o) {
    const hints=[], rooms=model.rooms || [], name=ferroRooms.names(rooms);
    for(const l of o.levels) for(const r of l.rooms) {
      if(l.level==='ground' || l.level==='second' || l.level==='third') if(r.area<minRoom-eps && !ferroRooms.smallUses.includes(r.use)) hints.push({id:'small-'+r.id,level:'tips',
        text:r.name+(o.levels.length>1?' ('+l.title.toLowerCase()+')':'')+' er bare '+m2(r.area)+'. Rom under '+m2(minRoom)+' blir trange.',target:{tab:'rooms',room:r.id}});
    }
    // Every room on 1. etasje needs a way in: its inner door, or an outer door in a wall it stands against.
    const placed=ferroOpenings.layout(model).placed;
    for(const r of rooms.filter(q=>q.level==='ground')) if(!ferroRooms.reachable(model,rooms,r,placed)) hints.push({id:'access-'+r.id,level:'tips',target:{tab:'openings',add:'door'},
      text:name(r)+' har ingen vei inn: alle veggene er yttervegger. Legg en dør i ytterveggen.'});
    for(const level of ['second','third']) {
      const first=rooms.find(r=>r.level===level);
      if(first && !ferroRooms.allowed(model,level)) hints.push({id:'storey-'+level,level:'viktig',target:{tab:'rooms',room:first.id},
        text:ferroRooms.titles[level]+' trenger minst '+m(ferroRooms.storeyNeed(level))+' vegghøyde. Veggene er '+m(model.height)+'. Gjør veggene høyere, eller flytt rommene ned.'});
    }
    const loft=rooms.find(r=>r.level==='loft');
    if(loft && model.roof!=='gable') hints.push({id:'loft-roof',level:'tips',target:{tab:'roof'},text:'Loftet vises bare under saltak. Velg saltak, eller slett loftet.'});
    else if(loft && !ferroRooms.loftUseful(model)) hints.push({id:'loft-low',level:'viktig',target:{tab:'roof'},
      text:'Loftet får under '+m(ferroRooms.LOFT_HEAD)+' takhøyde. Gjør taket brattere med en høyere møne, eller slett loftet.'});
    for(const id of ferroRooms.misfits(model)) hints.push({id:'misfit-'+id,level:'viktig',target:{tab:'rooms',room:id},
      text:name(id)+' får ikke plass. Flytt rommet eller gjør det mindre. Det er ikke regnet med i arealene.'});
    for(const r of rooms.filter(q=>q.level==='deck')) {
      const z=ferroRooms.floorHeight(model,'deck',r);
      if(z>=model.height-eps) hints.push({id:'deck-high-'+r.id,level:'viktig',target:{tab:'rooms',room:r.id},text:name(r)+' ligger på '+m(z)+', like høyt som veggene. Senk dekket.'});
      else if(z<2-eps) hints.push({id:'deck-low-'+r.id,level:'tips',target:{tab:'rooms',room:r.id},text:'Under '+low(name(r))+' blir det bare '+m(z)+' fri høyde. Regn med minst 2 m.'});
      else if(model.height-z<1.8-eps) hints.push({id:'deck-top-'+r.id,level:'tips',target:{tab:'rooms',room:r.id},text:'Over '+low(name(r))+' blir det bare '+m(model.height-z)+' opp til raftet.'});
    }
    // A deck with under 2,1 m to the wall top is a technical mezzanine, not a room to stand in.
    for(const r of rooms.filter(q=>q.level==='deck')) {
      const z=ferroRooms.floorHeight(model,'deck',r);
      if(!(z<model.height-eps && model.height-z<2.1-eps)) continue;
      // The «bare … opp til raftet» tip already names the low headroom: it gets the advice added instead of a second tip.
      const top=hints.find(h=>h.id==='deck-top-'+r.id);
      if(top) {top.text+=' Teknisk mesanin – vurder driftstrapp eller leider.';continue;}
      hints.push({id:'deck-technical-'+r.id,level:'tips',target:{tab:'rooms',room:r.id},
        text:'Lav høyde over dekket: teknisk mesanin – vurder driftstrapp eller leider.'});
    }
    for(const s of ferroStairs.place(model)) {
      if(s.missing) hints.push({id:'stair-'+s.to,level:'tips',target:{tab:'rooms',room:s.to},
        text:'Det er ikke plass til trapp ved kanten av '+low(name(s.to))+'. Plasseringen av trappen avklares i tilbudsfasen.'});
      // A stair placed by hand is never moved by the sketch: one that no longer fits is named, and kept.
      else if(s.invalid) hints.push({id:'stair-place-'+s.to+'-'+s.index,level:'viktig',target:{tab:'stair',room:s.to,index:s.index},
        text:'Trappen til '+ferroStairs.target(model,s.to)+' får ikke plass der den står. Flytt den, eller velg Plasser automatisk.'});
    }
    // An L or round-a-lift stair keeps its geometry: a flight above 3,3 m has no landing and is named.
    for(const s of ferroStairs.place(model)) if(!s.missing && s.parts && s.parts.some(q=>q.z1-q.z0>ferroStairs.LANDING_FROM+eps)) hints.push({id:'stair-long-'+s.to+'-'+s.index,level:'tips',target:{tab:'stair',room:s.to,index:s.index},
      text:'Trappen til '+ferroStairs.target(model,s.to)+' har et løp på over 3,3 m uten repos. Velg en rett trapp, eller avklar i tilbudsfasen.'});
    // A service stair or a ladder is no escape route and no way to a regular workplace.
    for(const s of ferroStairs.place(model)) if(!s.missing && s.pitch) hints.push({id:'stair-pitch-'+s.to+'-'+s.index,level:'tips',target:{tab:'stair',room:s.to,index:s.index},
      text:'Driftstrapp/leider er ikke rømningsvei eller atkomst til fast arbeidsplass.'});
    for(const id of ferroStairs.bare(model)) hints.push({id:'stair-none-'+id,level:'tips',target:{tab:'rooms',room:id},
      text:(t=>t.charAt(0).toUpperCase()+t.slice(1))(ferroStairs.target(model,id))+' har ingen trapp. Legg til en trapp.'});
    return hints;
  }
  function run(model,o=overview(model)) {
    const hints=[...openingChecks(model),...roomChecks(model,o)];
    return hints.sort((a,b)=>(a.level==='viktig'?0:1)-(b.level==='viktig'?0:1));
  }
  const levels={viktig:'Viktig',tips:'Tips'};
  return {overview,rows,run,levels,corner,minRoom};
})();
