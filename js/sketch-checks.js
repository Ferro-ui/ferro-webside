// Summary and plain-language checks computed from the sketch state. Pure functions: no DOM.
// Each hint: {id, level:'viktig'|'tips', text, target} where target tells the editor what to open.
const ferroChecks=(()=>{
  const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
  const corner=.3, minRoom=6, gateMargin=1, eps=1e-8;
  const m=n=>fmt.format(n)+' m', m2=n=>fmt.format(n)+' m²';
  const span=(model,wall)=>wall.startsWith('side')?model.length:model.width;
  function geometry(model) {
    if(model.zoneGeometry?.loftRuns) return model.zoneGeometry;
    const g=ferroZones.layout(model.zoneTree,model.zones,model.length,model.width);
    g.loftRuns=ferroRooms.loftRuns(model);
    return g;
  }
  // Areas per zone, level and room, using the same geometry as the plan drawing.
  function overview(model) {
    const zoneGeometry=geometry(model), full={...model,zoneGeometry};
    const zones=model.zones.map((z,index)=>{
      const levels=ferroRooms.levels(z,model).map(level=>{
        const s=ferroRooms.surface(full,index,level), area=s.w*s.h;
        const rooms=ferroRooms.cells(z.layouts[level]).map(cell=>({name:cell.node.name?.trim() || z.name,named:!!cell.node.name?.trim(),path:cell.path,area:area*cell.w*cell.h}));
        return {level,title:ferroRooms.titles[level],area,rooms};
      });
      return {index,name:z.layouts.ground.name?.trim() || z.name,share:z.share,area:model.length*model.width*z.share/100,levels};
    });
    const counts={window:0,door:0,gate:0};
    for(const g of model.openings) counts[g.type]+=g.count;
    const parts=ferroMassing.parts(model).map(p=>({type:p.type,label:ferroMassing.types[p.type],side:p.side,wall:ferroOpenings.walls[p.side],area:p.area}));
    const footprint=model.length*model.width, enclosed=ferroMassing.enclosedArea(model);
    const extraFloors=zones.reduce((n,z)=>n+z.levels.filter(l=>l.level!=='ground').reduce((a,l)=>a+l.area,0),0);
    return {length:model.length,width:model.width,height:model.height,footprint,enclosed,floorArea:enclosed+extraFloors,zones,counts,parts};
  }
  // Table rows shared by the page and the PDF: {label, value, depth}.
  function rows(o) {
    const out=[{label:'Mål (L × B × H)',value:[o.length,o.width,o.height].map(n=>fmt.format(n)).join(' × ')+' m',depth:0},
      {label:'Grunnflate',value:m2(o.enclosed),depth:0}];
    if(Math.abs(o.floorArea-o.enclosed)>eps) out.push({label:'Samlet gulvareal',value:m2(o.floorArea),depth:0});
    o.zones.forEach((z,i)=>{
      out.push({label:(i+1)+'. '+z.name+(o.zones.length>1?' ('+z.share+' %)':''),value:m2(z.area),depth:0});
      for(const l of z.levels) {
        const extra=l.level!=='ground';
        if(extra) out.push({label:l.title,value:m2(l.area),depth:1});
        if(l.rooms.length>1 || l.rooms.some(r=>r.named)) for(const r of l.rooms) out.push({label:r.name,value:m2(r.area),depth:extra?2:1});
      }
    });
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
        if(g.type==='gate' && g.width<=length+eps && length<g.width+gateMargin-eps) hints.push({id:'gate-'+i,level:'tips',text:label(g,i)+' tar nesten hele '+name+' ('+m(length)+'). Regn med minst '+m(gateMargin)+' vegg ved siden av porten.',target:{tab:'openings',group:i,wall}});
      }
    }
    if(!model.openings.some(g=>g.type==='door')) hints.push({id:'no-door',level:'tips',text:'Bygget har ingen dør. Legg til en dør for inngang og rømning.',target:{tab:'openings',add:'door'}});
    return hints;
  }
  function zoneChecks(model,o) {
    const hints=[];
    const total=model.zones.reduce((n,z)=>n+z.share,0);
    if(total!==100 || model.zones.some(z=>!(z.share>=5))) hints.push({id:'shares',level:'viktig',text:'Sonene utgjør til sammen '+fmt.format(total)+' % av grunnflaten. Fordelingen må bli 100 %.',target:{tab:'zones',zones:true}});
    for(const z of o.zones) for(const l of z.levels) for(const r of l.rooms) {
      if(r.area<minRoom-eps) hints.push({id:'small-'+z.index+'-'+l.level+'-'+r.path,level:'tips',
        text:r.name+(z.levels.length>1?' ('+l.title.toLowerCase()+')':'')+' er bare '+m2(r.area)+'. Rom under '+m2(minRoom)+' blir trange.',
        target:{tab:'zones',zone:z.index,level:l.level,path:r.path}});
    }
    return hints;
  }
  function run(model,o=overview(model)) {
    const hints=[...openingChecks(model),...zoneChecks(model,o)];
    return hints.sort((a,b)=>(a.level==='viktig'?0:1)-(b.level==='viktig'?0:1));
  }
  const levels={viktig:'Viktig',tips:'Tips'};
  return {overview,rows,run,levels,corner,minRoom};
})();
