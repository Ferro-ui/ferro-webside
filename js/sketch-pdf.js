// The printed sketch. Every page is the same A3 drawing sheet: a frame with Ferro's title block on the right.
// Every drawing is vector line work in dark ink, made by the editor's own drawing code (js/sketch-drawing.js, model.ink
// and model.bare) and copied into the PDF shape by shape, so the text stays text and the file stays small. Dimensions,
// level marks and names are set by this file in paper millimetres around the drawing, at the size they print.

// The parts that need no browser: the sheet list and its drawing numbers, the choice of scale, dimension chains,
// setting labels apart, panel joints on paper, grouping openings and notes, and flowing long tables.
const ferroSheets=(()=>{
  // Standard scales, finest first.
  const SCALES=[50,100,150,200,250,300,400,500,750,1000,1250,1500,2000,2500,5000];
  const EPS=1e-6;
  // The finest standard scale 1:N at which a drawing of [width, height] metres fits a field of [width, height] mm,
  // with margin {l, r, t, b} mm kept free around it for its dimensions, level marks and names.
  function scaleFor(metres,field,margin={}) {
    const m={l:0,r:0,t:0,b:0,...margin};
    for(const n of SCALES) if(metres[0]*1000/n+m.l+m.r<=field[0]+1e-9 && metres[1]*1000/n+m.t+m.b<=field[1]+1e-9) return n;
    return SCALES.at(-1);
  }
  // Items of the given heights poured into slots of the given capacities, in order; the last capacity repeats.
  // Returns [start, end) per slot used. A slot of no capacity stays empty; an item taller than a slot gets one of its own.
  function flow(heights,capacities) {
    const out=[];let i=0;
    for(let slot=0;i<heights.length;slot++) {
      const cap=capacities[Math.min(slot,capacities.length-1)], start=i;
      if(!(cap>0)) {
        if(slot>=capacities.length-1) throw new Error('no room for the items');
        out.push([i,i]);continue;
      }
      let used=0;
      while(i<heights.length && (used+heights[i]<=cap+1e-9 || i===start)) {used+=heights[i];i++;}
      out.push([start,i]);
    }
    return out;
  }
  // Words of a text in lines no wider than max, measured by width(text). A word longer than a line is cut.
  function wrap(text,max,width) {
    const lines=[];let line='';
    for(const word of String(text).split(/\s+/).filter(Boolean)) {
      let rest=word;
      while(width(rest)>max) {
        let cut=1;
        while(cut<rest.length && width((line?line+' ':'')+rest.slice(0,cut+1))<=max) cut++;
        if(line && width(line+' '+rest.slice(0,cut))>max) {lines.push(line);line='';continue;}
        lines.push((line?line+' ':'')+rest.slice(0,cut));line='';rest=rest.slice(cut);
      }
      const next=line?line+' '+rest:rest;
      if(line && width(next)>max) {lines.push(line);line=rest;} else line=next;
    }
    if(line || !lines.length) lines.push(line);
    return lines;
  }
  // Centres for items {at, size} along a line, in their order, at least gap apart edge to edge and moved as little
  // as possible from where they want to be; inside [lo, hi] when there is room. Returns the centres in the given order.
  function spread(items,gap=0,lo=-Infinity,hi=Infinity) {
    const order=items.map((it,i)=>i).sort((a,b)=>items[a].at-items[b].at);
    const s=[];let acc=0;
    order.forEach((i,k)=>{if(k) acc+=(items[order[k-1]].size+items[i].size)/2+gap;s.push(acc);});
    // Isotonic regression of at−s: blocks of equal value, merged while they run backwards.
    const blocks=[];
    order.forEach((i,k)=>{
      blocks.push({sum:items[i].at-s[k],n:1});
      while(blocks.length>1 && blocks.at(-2).sum/blocks.at(-2).n>blocks.at(-1).sum/blocks.at(-1).n) {const b=blocks.pop();blocks.at(-1).sum+=b.sum;blocks.at(-1).n+=b.n;}
    });
    const fitted=blocks.flatMap(b=>Array(b.n).fill(b.sum/b.n));
    // Kept inside the bounds: the whole row moves in when it sticks out on one side only.
    const first=items[order[0]], last=items[order.at(-1)];
    if(order.length) {
      const low=lo+first.size/2-fitted[0], high=hi-last.size/2-(fitted.at(-1)+s.at(-1));
      if(low>0 && high>=low) fitted.forEach((v,k)=>fitted[k]=v+low);
      else if(high<0 && low<=high) fitted.forEach((v,k)=>fitted[k]=v+high);
      else if(low>0 || high<0) {const mid=(low+high)/2;fitted.forEach((v,k)=>fitted[k]=v+mid);}
    }
    const out=Array(items.length);
    order.forEach((i,k)=>out[i]=fitted[k]+s[k]);
    return out;
  }
  // The figures of one tier of a dimension chain: segments [a, b] (mm along the line) with text widths (mm).
  // A figure sits in the middle of its segment; one that does not fit between the ticks goes to a second row,
  // further out. Within a row the figures are set apart so none overlaps another. Returns [{at, row}].
  function figures(segments,widths,gap=1.2) {
    const row=segments.map(([a,b],i)=>widths[i]+gap>b-a?1:0);
    const out=segments.map(([a,b])=>({at:(a+b)/2,row:0}));
    for(const r of [0,1]) {
      const idx=segments.map((q,i)=>i).filter(i=>row[i]===r);
      const at=spread(idx.map(i=>({at:(segments[i][0]+segments[i][1])/2,size:widths[i]})),gap*2);
      idx.forEach((i,k)=>{out[i]={at:at[k],row:r};});
    }
    return out;
  }
  // Level marks set out in a column: each wants its text at the height of its level (mm, down the sheet) and is size mm
  // tall. Returns the text heights, at least gap apart; a mark that moved needs a dog-leg back to its true level.
  const stack=(levels,size,gap=1)=>spread(levels.map(at=>({at,size})),gap);
  // Panel joints spaced mm apart on paper: every one when they lie at least min mm apart, else every second or fourth;
  // none when even that is too dense. Returns the step, or 0 for none.
  function jointStep(mm,min=1.5) {
    if(!(mm>0)) return 0;
    for(const step of [1,2,4]) if(mm*step>=min-1e-9) return step;
    return 0;
  }
  // The outer edge of a building of rectangles seen from one side (top: smallest y, bottom: largest y, left: smallest x,
  // right: largest x): consecutive stretches along that side, each with the part that forms the edge there and how far out.
  function skyline(rects,side) {
    const list=rects.map((r,i)=>r && {r,i}).filter(Boolean);
    const alongX=side==='top' || side==='bottom';
    const lo=r=>alongX?r.x0:r.y0, hi=r=>alongX?r.x1:r.y1;
    const out=r=>side==='top'?-r.y0:side==='bottom'?r.y1:side==='left'?-r.x0:r.x1;
    const marks=[...new Set(list.flatMap(({r})=>[lo(r),hi(r)]).map(v=>Math.round(v*1000)/1000))].sort((a,b)=>a-b);
    const segs=[];
    for(let k=1;k<marks.length;k++) {
      const a=marks[k-1], b=marks[k], mid=(a+b)/2;
      const over=list.filter(({r})=>lo(r)<mid && hi(r)>mid);
      if(!over.length) continue;
      const best=over.reduce((p,q)=>out(q.r)>out(p.r)+EPS?q:p);
      const last=segs.at(-1);
      if(last && last.part===best.i && Math.abs(last.b-a)<EPS) last.b=b;
      else segs.push({a,b,part:best.i,edge:out(best.r)});
    }
    return segs;
  }
  // Dimension chains round a building of rectangles. Each side gets the cuts of its outer edge (every part's extent and
  // the steps between corners) as the inner tier and the overall length as the outer tier. Of two opposite sides with the
  // same cuts only the first is dimensioned; a side whose edge is one straight stretch gets the overall length only, and
  // only when the opposite side has nothing. Returns {side: {cuts, segments, inner, total}} for the sides to dimension.
  function chains(rects) {
    const all={};
    for(const side of ['top','bottom','left','right']) {
      const segments=skyline(rects,side);
      all[side]={segments,cuts:[segments[0].a,...segments.map(s=>s.b)]};
    }
    const same=(a,b)=>a.length===b.length && a.every((v,i)=>Math.abs(v-b[i])<EPS);
    const out={};
    for(const [p,q] of [['top','bottom'],['right','left']]) {
      const A=all[p], B=all[q], a=A.cuts.length>2, b=B.cuts.length>2;
      if(!a && !b) out[p]={...A,inner:false,total:true};
      else if(a && (!b || same(A.cuts,B.cuts))) out[p]={...A,inner:true,total:true};
      else if(!a) out[q]={...B,inner:true,total:true};
      else {out[p]={...A,inner:true,total:true};out[q]={...B,inner:true,total:true};}
    }
    return out;
  }
  // The axes a plan shows, from the merged grid of the building (ferroBodies.grid) and the sides its chains dimension:
  // the numbers on top (else bottom), the letters on the right (else left). With focus only the axes through that part
  // stay, labelled as in the whole building. Each axis {at, label, far}: far is the edge (m) of the parts it runs through
  // on the side away from its bubbles. A group {side, axes, cuts} (cuts ascending), or null when fewer than two axes.
  function planAxes(grid,rects,focus,c) {
    const pick=(list,side,far)=>{
      const axes=list.filter(a=>!Number.isInteger(focus) || a.bodies.includes(focus))
        .map(a=>({at:a.at,label:a.label,far:far(a.bodies.map(i=>rects[i]).filter(Boolean))})).sort((p,q)=>p.at-q.at);
      return axes.length<2?null:{side,axes,cuts:axes.map(a=>a.at)};
    };
    const top=c?.top?'top':'bottom', right=c?.right?'right':'left';
    const hi=k=>list=>Math.max(...list.map(r=>r[k])), lo=k=>list=>Math.min(...list.map(r=>r[k]));
    return {numbers:pick(grid.numbers,top,top==='top'?hi('y1'):lo('y0')),letters:pick(grid.letters,right,right==='right'?lo('x0'):hi('x1'))};
  }
  // Which of the bubbles at paper positions (mm, along their side) go in a second row: none when each is at least d
  // from the next, else every other one (0 first row, 1 second).
  function bubbleRows(pos,d) {
    const near=pos.some((v,i)=>i && Math.abs(v-pos[i-1])<d-1e-9);
    return pos.map((v,i)=>near?i%2:0);
  }
  // The bubbles of one side: radius (3.2 mm, 2.2 when two rows still touch) and a row for each.
  function bubbleLayout(pos) {
    const rows=bubbleRows(pos,2*3.2+.6);
    const tight=r=>rows.some(row=>row) && pos.some((v,i)=>i>1 && Math.abs(v-pos[i-2])<2*r+.6);
    return {r:tight(3.2)?2.2:3.2,rows};
  }
  // The cuts of the axis tier of a dimension side, or null when there are none or they repeat another tier of c.
  function axisTier(group,c) {
    const same=(a,b)=>a.length===b.length && a.every((v,i)=>Math.abs(v-b[i])<.005);
    if(!group || !c || (c.inner && same(group.cuts,c.cuts)) || (c.total && same(group.cuts,[c.cuts[0],c.cuts.at(-1)]))) return null;
    return group.cuts;
  }
  // Openings in the written description, one line per opening as the sketch lists them, grouped: equal openings
  // (type, size and wall) in the same part become one line with their count. Positions are left to the drawings;
  // a sill height stays when all share it, else its range is given.
  function groupOpenings(lines) {
    const re=/^(Vindu|Dør|Port) · (\d+) stk\. · ([^·]+ m) · ([^·]+?)((?: · .*)?)$/;
    const out=[], groups=new Map();
    for(const line of lines) {
      const m=re.exec(line);
      if(!m) {out.push(line);if(!/^\s/.test(line)) groups.clear();continue;}
      const [,type,count,size,wall,rest]=m, key=type+'|'+size+'|'+wall;
      const sill=/(brystning|terskel) ([\d,]+) m/.exec(rest);
      let g=groups.get(key);
      if(!g) {g={type,size,wall,count:0,sills:[],kind:sill?.[1],rest,lines:0};groups.set(key,g);out.push(g);}
      g.count+=Number(count);g.lines++;
      if(sill) g.sills.push(Number(sill[2].replace(',','.')));
    }
    const num=v=>String(Math.round(v*100)/100).replace('.',',');
    return out.map(g=>{
      if(typeof g==='string') return g;
      if(g.lines===1) return g.type+' · '+g.count+' stk. · '+g.size+' · '+g.wall+g.rest;
      const lo=Math.min(...g.sills), hi=Math.max(...g.sills);
      const sill=!g.sills.length?'':' · '+g.kind+' '+(hi-lo<.005?num(lo):num(lo)+'–'+num(hi))+' m';
      return g.type+' · '+g.count+' stk. · '+g.size+' · '+g.wall+sill;
    });
  }
  // Notes that say what the editor did to the sketch (openings or rooms taken away after a change), not what the
  // building needs clarified.
  const history=text=>/ble fjernet|fikk ikke plass/.test(text);
  const plural={Vindu:['vindu','vinduer'],Dør:['dør','dører'],Port:['port','porter']};
  // Notes merged: identical lines once, and openings removed from the same wall in one sentence
  // («4 vinduer og 1 port på langside B av del 1 ble fjernet, fordi …»).
  function mergeNotes(notes) {
    const out=[], removed=new Map(), re=/^(.*?: )?(Vindu|Dør|Port) (på .+?) ble fjernet, (.+)$/;
    for(const text of notes) {
      const m=re.exec(text);
      if(m) {
        const key=(m[1] || '')+'|'+m[3]+'|'+m[4];
        let g=removed.get(key);
        if(!g) {g={prefix:m[1] || '',where:m[3],why:m[4],counts:{}};removed.set(key,g);out.push(g);}
        g.counts[m[2]]=(g.counts[m[2]] || 0)+1;continue;
      }
      if(!out.includes(text)) out.push(text);
    }
    return out.map(g=>{
      if(typeof g==='string') return g;
      const kinds=Object.entries(g.counts).map(([k,n])=>n===1?'1 '+plural[k][0]:n+' '+plural[k][1]);
      const what=kinds.length>1?kinds.slice(0,-1).join(', ')+' og '+kinds.at(-1):kinds[0];
      const single=Object.values(g.counts).reduce((a,b)=>a+b,0)===1;
      const text=single?Object.keys(g.counts)[0]+' '+g.where+' ble fjernet, '+g.why:what+' '+g.where+' ble fjernet, '+g.why;
      return g.prefix+text;
    });
  }
  // The notes for the customer's sheet: what the building as drawn needs clarified, each said once.
  const sheetNotes=notes=>mergeNotes(notes.filter(n=>!history(n)));
  // One series of drawing numbers per kind of sheet; the sheets of a kind are numbered 01, 02 … in reading order.
  const SERIES={summary:'00',plan:'20',section:'40',facade:'41',steel:'50',perspective:'60',open:'61',text:'99'};
  const number=(kind,i)=>'F-'+SERIES[kind]+'.'+String(i).padStart(2,'0');
  // The sheets of a sketch in reading order, each {kind, title, no, sheet, of, …}.
  // levels: [{level, title, focus?}] for the plans (focus: the one part a level concerns, drawn enlarged with a key plan);
  // facades: groups of [{wall, title}] that share a sheet; open: false when there are no rooms to show inside;
  // section: true for section A–A (the cross-section the ground plan marks), between the plans and the facades.
  function list({summaryPages=1,levels=[{level:'ground',title:'1. etasje'}],section=false,facades=[],perspective=true,open=true,textPages=1}={}) {
    const out=[], add=(kind,title,extra={})=>{
      const i=out.filter(s=>s.kind===kind).length+1;
      out.push({kind,title,no:number(kind,i),...extra});
    };
    for(let i=0;i<summaryPages;i++) add('summary',i?'Oppsummering, fortsetter':'Oppsummering',{page:i});
    for(const l of levels) add('plan','Plan · '+l.title+(l.focusTitle?' · '+l.focusTitle:''),{level:l.level,...(Number.isInteger(l.focus)?{focus:l.focus}:{})});
    if(section) add('section','Snitt A–A');
    for(const group of facades) add('facade',group.length>1?'Fasader · '+group.map(f=>f.title).join(' og '):'Fasade · '+group[0].title,{walls:group.map(f=>f.wall)});
    if(perspective) add('perspective','Perspektiv');
    if(open) add('open','Åpen modell');
    for(let i=0;i<textPages;i++) add('text',i?'Prosjektopplysninger, fortsetter':'Prosjektopplysninger',{page:i});
    out.forEach((s,i)=>{s.sheet=i+1;s.of=out.length;});
    return out;
  }
  // The parts of a sketch, each with all its own fields: model.bodies, with the active part's fields from model itself.
  // A sketch of one part (or none listed) is that part, at the origin.
  function partsOf(model) {
    const list=model.bodies;
    const name=(b,i,all)=>i===0?(all.some(q=>q.existing)?'Tilbygg':'Hovedbygg'):b.existing?'Eksisterende bygg':b.label || 'Del '+(i+1);
    if(!list?.length) return [{...model,bodies:undefined,turn:0,rect:{x0:0,y0:0,x1:model.length,y1:model.width},name:'Hovedbygg'}];
    const active=Math.min(model.active || 0,list.length-1);
    return list.map((b,i)=>({...(i===active?{...model,...b,rooms:model.rooms,openings:model.openings,placed:model.placed,parts:model.parts,bodies:undefined}:b),
      turn:b.turn || 0,rect:b.rect || (i===0?{x0:0,y0:0,x1:b.length,y1:b.width}:null),name:name(b,i,list)}));
  }
  // The plans the sketch needs: 1. etasje always, then every level that has rooms in a new part. A level that only one
  // part of several has is drawn for that part (focus: its index).
  function levels(model) {
    const parts=partsOf(model), has=(p,level)=>!p.existing && ferroRooms.levels(p,p.rooms || []).includes(level);
    return ferroRooms.order.filter(level=>level==='ground' || parts.some(p=>has(p,level))).map(level=>{
      const own=parts.map((p,i)=>has(p,level)?i:-1).filter(i=>i>=0);
      const focus=level!=='ground' && parts.length>1 && own.length===1?own[0]:null;
      return {level,title:ferroRooms.titles[level],...(focus===null?{}:{focus,focusTitle:parts[focus].name})};
    });
  }
  // The table of areas and openings: the totals of the building first, then one compact block per part.
  // Rows {label, value, depth, head?}. Openings are one row, without the kinds the part has none of.
  function table(model) {
    const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2}), m2=n=>fmt.format(Math.round(n*100)/100)+' m²';
    const roofs={gable:'Saltak',mono:'Pulttak',flat:'Flatt tak'};
    const parts=partsOf(model), several=parts.length>1;
    const openings=c=>[[c.window,'vindu','vinduer'],[c.door,'dør','dører'],[c.gate,'port','porter']].filter(([n])=>n).map(([n,a,b])=>n+' '+(n===1?a:b)).join(' · ') || 'Ingen';
    const fresh=parts.filter(p=>!p.existing), views=fresh.map(p=>({p,o:ferroChecks.overview({...p,openings:p.openings || [],rooms:p.rooms || []})}));
    const sum=f=>views.reduce((n,v)=>n+f(v.o),0);
    const counts={window:sum(o=>o.counts.window),door:sum(o=>o.counts.door),gate:sum(o=>o.counts.gate)};
    const rows=[];
    // Areas of the rooms by use over all new parts, biggest first, then the room area per level (BRA for the storeys; a
    // mezzanine and a loft are listed apart). Nothing when there are no rooms.
    const useRows=()=>{
      const by=new Map(), per=new Map();
      for(const {o} of views) for(const l of o.levels) for(const r of l.rooms) {
        const g=by.get(r.use) || {n:0,a:0};g.n++;g.a+=r.area;by.set(r.use,g);
        per.set(l.level,(per.get(l.level) || 0)+r.area);
      }
      if(!by.size) return [];
      const out=[{label:'Areal etter bruk',value:'',depth:0,head:true}];
      for(const [use,g] of [...by].sort((a,b)=>b[1].a-a[1].a || a[0].localeCompare(b[0],'nb'))) out.push({label:use+' ('+g.n+')',value:m2(g.a),depth:1});
      for(const level of ferroRooms.order) if(per.has(level)) out.push({label:(ferroRooms.storeys.includes(level)?'BRA ':'Rom på ')+ferroRooms.titles[level].toLowerCase(),value:m2(per.get(level)),depth:1});
      return out;
    };
    if(several) rows.push({label:'Grunnflate, nye deler',value:m2(sum(o=>o.enclosed)),depth:0,head:true});
    else rows.push({label:'Mål (L × B × H)',value:[model.length,model.width,model.height].map(n=>fmt.format(n)).join(' × ')+' m',depth:0},
      {label:'Grunnflate',value:m2(sum(o=>o.enclosed)),depth:0,head:true});
    if(Math.abs(sum(o=>o.floorArea)-sum(o=>o.enclosed))>1e-6) rows.push({label:'Samlet gulvareal',value:m2(sum(o=>o.floorArea)),depth:0,head:true});
    rows.push({label:'Åpninger',value:openings(counts),depth:0,head:true});
    const levelRows=(o,depth)=>{
      const out=[], ground=o.levels[0];
      if(ground.rooms.length) {
        out.push({label:ground.title,value:m2(ground.area),depth},{label:'Åpen hall · '+o.hall.name,value:m2(o.hall.area),depth:depth+1});
        for(const r of ground.rooms) out.push({label:r.name,value:m2(r.area),depth:depth+1});
      } else out.push({label:'Åpen hall · '+o.hall.name,value:m2(o.hall.area),depth});
      for(const l of o.levels.slice(1)) {
        out.push({label:l.title,value:m2(l.area),depth});
        if(l.rooms.length>1 || l.rooms.some(r=>r.named)) for(const r of l.rooms) out.push({label:r.name,value:m2(r.area),depth:depth+1});
      }
      for(const p of o.parts) out.push({label:p.label+' · '+p.wall,value:m2(p.area),depth});
      return out;
    };
    if(!several) {rows.push(...levelRows(views[0].o,0),...useRows());return rows;}
    parts.forEach(p=>{
      const size=[p.length,p.width,p.height].map(n=>fmt.format(n)).join(' × ')+' m';
      if(p.existing) {rows.push({label:p.name+' · '+size,value:roofs[p.roof] || '',depth:0,part:true});return;}
      const {o}=views.find(v=>v.p===p);
      rows.push({label:p.name+' · '+size,value:roofs[p.roof] || '',depth:0,part:true},{label:'Grunnflate',value:m2(o.enclosed),depth:1});
      if(Math.abs(o.floorArea-o.enclosed)>1e-6) rows.push({label:'Samlet gulvareal',value:m2(o.floorArea),depth:1});
      rows.push(...levelRows(o,1));
      if(o.counts.window+o.counts.door+o.counts.gate) rows.push({label:'Åpninger',value:openings(o.counts),depth:1});
    });
    rows.push(...useRows());
    return rows;
  }
  // Section A–A on the plan (for the section sheet): cut across the building through the middle of a bay near the middle
  // of its length (cuts: the frame axes, metres along x), at the first place clear(x) allows; marked outside both long
  // walls of the parts it crosses (shown: their rectangles). Null when it crosses nothing.
  function section(cuts,shown,clear=()=>true) {
    const list=shown.filter(Boolean);
    if(!list.length) return null;
    const lo=Math.min(...list.map(r=>r.x0)), hi=Math.max(...list.map(r=>r.x1)), mid=(lo+hi)/2;
    const bays=(cuts || []).slice(1).map((c,i)=>(c+cuts[i])/2).filter(v=>v>lo && v<hi);
    const tries=[...bays,mid,lo+(hi-lo)*.3,lo+(hi-lo)*.7].sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid));
    const at=tries.find(clear) ?? (bays.length?tries.find(v=>bays.includes(v)):mid);
    const across=list.filter(r=>r.x0<=at+1e-6 && r.x1>=at-1e-6);
    if(!across.length || !Number.isFinite(at)) return null;
    const y0=Math.min(...across.map(r=>r.y0)), y1=Math.max(...across.map(r=>r.y1));
    return {at,marks:[{side:'top',y:y0,dir:-1,letter:'A'},{side:'bottom',y:y1,dir:1,letter:'A'}]};
  }
  // Where the north arrow goes: the first corner of the field (top right, top left, bottom right, bottom left) where a
  // circle of radius r with its «N» above stays clear of what the drawing takes; else top right.
  function northSpot(field,taken,r) {
    const spots=[[field.x1-r-2,field.y0+r+6],[field.x0+r+2,field.y0+r+6],[field.x1-r-2,field.y1-r-2],[field.x0+r+2,field.y1-r-2]];
    const clear=([cx,cy])=>cx+r<taken.x0 || cx-r>taken.x1 || cy+r<taken.y0 || cy-r-5>taken.y1;
    return spots.find(clear) || spots[0];
  }
  return {SCALES,scaleFor,flow,wrap,spread,figures,stack,jointStep,skyline,chains,planAxes,bubbleRows,bubbleLayout,axisTier,section,northSpot,groupOpenings,mergeNotes,sheetNotes,history,number,list,partsOf,levels,table};
})();

// A drawing made by js/sketch-drawing.js as a flat list of shapes and texts, in drawing units (the 720 × 440 sheet).
// Hit areas, selection outlines, shadows and the white ground are left out; transparency is mixed with white.
function ferroInkShapes(svg) {
  const kids=n=>[...(n.children || [])];
  const tagOf=n=>String(n.tagName || n.tag || '').toLowerCase();
  const attr=(n,k)=>n.getAttribute?.(k) ?? null;
  const ids={};
  (function index(n) {const id=attr(n,'id');if(id) ids[id]=n;kids(n).forEach(index);})(svg);
  const SKIP=new Set(['defs','clippath','filter','lineargradient','radialgradient','title','style']);
  function colour(value,alpha=1) {
    if(!value || value==='none' || value==='transparent' || value.startsWith('url(')) return null;
    let c;
    if(value==='white' || value==='#fff') c=[1,1,1];
    else if(value==='black') c=[0,0,0];
    else if(value[0]==='#') {
      const h=value.length===4?[...value.slice(1)].map(d=>d+d).join(''):value.slice(1,7);
      c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255);
    } else {
      const m=value.match(/rgba?\(([^)]+)\)/);
      if(!m) return null;
      c=m[1].split(',').slice(0,3).map(v=>Number(v)/255);
    }
    if(c.some(v=>!Number.isFinite(v))) return null;
    return alpha>=1?c:c.map(v=>1-(1-v)*Math.max(0,alpha));
  }
  const num=(v,d=0)=>{const n=Number(v);return Number.isFinite(n)?n:d;};
  const points=text=>{
    const v=String(text || '').trim().split(/[\s,]+/).map(Number);
    const out=[];for(let i=0;i+1<v.length;i+=2) out.push([v[i],v[i+1]]);
    return out;
  };
  const ring=(cx,cy,rx,ry)=>Array.from({length:24},(_,i)=>[cx+rx*Math.cos(i*Math.PI/12),cy+ry*Math.sin(i*Math.PI/12)]);
  function visit(n,list,opacity) {
    const tag=tagOf(n);
    if(!tag || SKIP.has(tag)) return;
    if(/\b(hit|hit-surface|room-handle|attach-target)\b/.test(attr(n,'class') || '')) return;
    if(n.dataset && ('selection' in n.dataset || 'shadow' in n.dataset || 'roomHandle' in n.dataset)) return;
    if(attr(n,'data-selection')!==null || attr(n,'data-shadow')!==null) return;
    const o=opacity*num(attr(n,'opacity') ?? 1,1);
    if(tag==='g' || tag==='svg') {
      const clip=/url\(#([^)]+)\)/.exec(attr(n,'clip-path') || '');
      const shape=clip && ids[clip[1]] && kids(ids[clip[1]]).find(c=>tagOf(c)==='polygon');
      if(shape) {const items=[];kids(n).forEach(c=>visit(c,items,o));list.push({type:'clip',pts:points(attr(shape,'points')),items});}
      else kids(n).forEach(c=>visit(c,list,o));
      return;
    }
    const fillAlpha=o*num(attr(n,'fill-opacity') ?? 1,1), strokeAlpha=o*num(attr(n,'stroke-opacity') ?? 1,1);
    const stroke=colour(attr(n,'stroke'),strokeAlpha), width=num(attr(n,'stroke-width') ?? 1,1);
    const dash=String(attr(n,'stroke-dasharray') || '').split(/[\s,]+/).map(Number).filter(v=>v>0);
    const base={stroke:width>0?stroke:null,width,dash,cap:attr(n,'stroke-linecap') || '',...(attr(n,'data-pen')?{pen:attr(n,'data-pen')}:{})};
    if(tag==='text') {
      const value=String(n.textContent || '').trim();
      if(!value) return;
      const halo=colour(attr(n,'stroke'))?.every(v=>v>.98) && num(attr(n,'stroke-width'))>0;
      list.push({type:'text',x:num(attr(n,'x')),y:num(attr(n,'y')),value,size:num(attr(n,'font-size'),12),bold:num(attr(n,'font-weight'),400)>=600,
        anchor:attr(n,'text-anchor') || 'start',fill:colour(attr(n,'fill') ?? '#000',fillAlpha) || [0,0,0],halo});
      return;
    }
    if(tag==='line') {
      if(!base.stroke) return;
      list.push({type:'path',pts:[[num(attr(n,'x1')),num(attr(n,'y1'))],[num(attr(n,'x2')),num(attr(n,'y2'))]],closed:false,fill:null,...base});
      return;
    }
    let pts, closed=true;
    if(tag==='polygon' || tag==='polyline') {pts=points(attr(n,'points'));closed=tag==='polygon';}
    else if(tag==='rect') {
      const x=num(attr(n,'x')), y=num(attr(n,'y')), w=num(attr(n,'width')), h=num(attr(n,'height'));
      if(w>=719 && h>=439) return; // The sheet's own white ground.
      pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    } else if(tag==='circle') pts=ring(num(attr(n,'cx')),num(attr(n,'cy')),num(attr(n,'r')),num(attr(n,'r')));
    else if(tag==='ellipse') pts=ring(num(attr(n,'cx')),num(attr(n,'cy')),num(attr(n,'rx')),num(attr(n,'ry')));
    else return;
    const fill=closed?colour(attr(n,'fill') ?? '#000',fillAlpha):null;
    if(pts.length<2 || (!fill && !base.stroke)) return;
    list.push({type:'path',pts,closed,fill,hatch:attr(n,'data-hatch')!==null,...base});
  }
  const list=[];
  kids(svg).forEach(n=>visit(n,list,1));
  return list;
}

async function ferroSketchPdf(model,angle,brief,files,brand,review={rows:[],hints:[]}) {
  const lib=await import('./vendor/pdf-lib.min.mjs');
  const {PDFDocument,StandardFonts,rgb,degrees}=lib;
  const pdf=await PDFDocument.create();
  pdf.setTitle('Ferro · Byggskisse');
  pdf.setAuthor('Ferro Stålentreprenør');
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.11,.20,.32), muted=rgb(.30,.40,.50), thin=rgb(.52,.58,.65), faint=rgb(.78,.83,.88), white=rgb(1,1,1), roomTone=rgb(.925,.937,.949);
  const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
  const num=v=>fmt.format(Math.round(v*100)/100);
  const area=Number.isFinite(model.area)?model.area:ferroMassing.enclosedArea(model);
  const date=new Date().toLocaleDateString('nb-NO',{day:'2-digit',month:'2-digit',year:'numeric'});
  const caption=model.caption || 'Hovedbygg '+[model.length,model.width,model.height].map(n=>fmt.format(n)).join(' × ')+' m';
  const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  async function png(surface) {
    const blob=await new Promise((resolve,reject)=>surface.toBlob(value=>value?resolve(value):reject(new Error('PNG export failed')),'image/png'));
    return pdf.embedPng(await blob.arrayBuffer());
  }
  let logo;
  if(brand?.complete && brand.naturalWidth) {
    const mark=canvas(243,162);
    mark.getContext('2d').drawImage(brand,0,0,243,162);
    logo=await png(mark);
  }
  // The minus sign and the narrow spaces of Norwegian number formatting have plain equivalents in the standard font.
  const plainText=value=>String(value).replace(/[\u0000-\u001f]/g,' ').replace(/−/g,'–').replace(/[   ]/g,' ');
  // Characters outside the standard font's set are replaced, so a room name never breaks the PDF.
  function safe(font,value) {
    value=plainText(value);
    try {font.encodeText(value);return value;}
    catch {return [...value].map(ch=>{try {font.encodeText(ch);return ch;} catch {return '?';}}).join('');}
  }
  const fits=(font,value)=>{try {font.encodeText(value);return true;} catch {return false;}};

  // A3 landscape in mm, measured from the top left. The frame and the title block are the same on every sheet.
  const mm=72/25.4, W=420, H=297, TB=335;
  // The drawing field: inside the frame, left of the title block, under the sheet title, with even margins.
  const FIELD={x0:26,y0:32,x1:329,y1:281};
  const toX=x=>x*mm, toY=y=>(H-y)*mm;
  // Text on paper: width and height in mm of a value at a size in points.
  const wide=(value,size,font=regular)=>font.widthOfTextAtSize(safe(font,value),size)/mm;
  const tall=size=>size*.3528;
  // Line weights on paper (points): dimensions thin, their ticks a little heavier, witness lines thinnest.
  const DIM=.3, TICK=.6, WITNESS=.25, AXIS=rgb(.42,.5,.6), BUBBLE=3.2;

  // Drawings ------------------------------------------------------------------------------------------------
  // Text and line weights on paper do not follow the drawing's scale: drawing units give points by fixed factors.
  const FONT=.7, LINE=.55, DASH=.8;
  // Pens of the ISO 0,5 group, mm on paper, for lines the drawing names by role (data-pen): a cut wall, a visible edge,
  // a hidden edge, thin lines (door swings, windows, hatching) and axes.
  const PEN={frame:.7,cut:.5,visible:.35,hidden:.25,thin:.18,axis:.18}, HATCH=.13;
  // A drawing for a sheet: bare, so it carries no dimensions, levels or names of its own. map: the drawing's own
  // placement (scale in units per metre, left and top, and global(x, y, z) from metres to units).
  function render(descriptor,view) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 720 440');
    const legend=new Set();
    const result=drawFerroSketch(svg,{...model,...descriptor,ink:true,bare:true,legend,showAxes:false,section:'all',scene:false,measurements:false,selection:null,frameLock:null},view,angle);
    return {items:ferroInkShapes(svg),legend,unitsPerM:result?.scale || 1,map:result};
  }
  // The extent on paper (points, y up, origin at the drawing's 0,0) of a drawing at k points per drawing unit.
  function extent(items,k) {
    const box={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity};
    const grow=(x,y)=>{box.x0=Math.min(box.x0,x);box.x1=Math.max(box.x1,x);box.y0=Math.min(box.y0,y);box.y1=Math.max(box.y1,y);};
    for(const it of items) {
      if(it.type==='clip') {for(const [x,y] of it.pts) grow(x*k,-y*k);continue;}
      if(it.type==='path') {const pad=it.stroke?it.width*LINE/2:0;for(const [x,y] of it.pts) {grow(x*k-pad,-y*k-pad);grow(x*k+pad,-y*k+pad);}continue;}
      const size=it.size*FONT, w=(it.bold?bold:regular).widthOfTextAtSize(safe(it.bold?bold:regular,it.value),size);
      const x=it.x*k-(it.anchor==='middle'?w/2:it.anchor==='end'?w:0), y=-it.y*k;
      grow(x-1,y-size*.25);grow(x+w+1,y+size*.8);
    }
    return box;
  }
  // The drawn lines of a drawing in its own units (texts left out).
  function lines(items) {
    const box={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity};
    const walk=list=>{for(const it of list) {
      if(it.type==='clip') {walk(it.items);continue;}
      if(it.type!=='path') continue;
      for(const [x,y] of it.pts) {box.x0=Math.min(box.x0,x);box.x1=Math.max(box.x1,x);box.y0=Math.min(box.y0,y);box.y1=Math.max(box.y1,y);}
    }};
    walk(items);
    return box;
  }
  // A picture without a scale (the 3D views): as large as it fits the field, centred.
  function fit(drawing,field) {
    const fw=(field.x1-field.x0)*mm, fh=(field.y1-field.y0)*mm;
    const sized=k=>{const b=extent(drawing.items,k);return {k,b,w:b.x1-b.x0,h:b.y1-b.y0};};
    const g=extent(drawing.items.filter(it=>it.type!=='text'),1);
    let s=sized(Math.min(fw/Math.max(1,g.x1-g.x0),fh/Math.max(1,g.y1-g.y0)));
    for(let i=0;i<6;i++) {const r=Math.min(fw/s.w,fh/s.h);if(r>.995 && r<1.005) break;s=sized(s.k*Math.min(r,1.5)*.999);}
    return {...s,dx:toX((field.x0+field.x1)/2)-(s.b.x0+s.b.x1)/2,dy:toY((field.y0+field.y1)/2)-(s.b.y0+s.b.y1)/2};
  }
  // A drawing at s mm per metre with its point (mx, my) in metres (my down the sheet; −z in a facade) at (x, y) mm.
  function place(drawing,s,x,y,mx,my) {
    const {left,top,scale}=drawing.map, k=s*mm/scale;
    return {k,dx:(x-mx*s)*mm-left*k,dy:(H-y+my*s)*mm+top*k};
  }
  // Paper mm of a point in drawing units, for a placement.
  const onPaper=(at,[u,v])=>[(u*at.k+at.dx)/mm,H-(-v*at.k+at.dy)/mm];
  function paint(page,items,{k,dx,dy}) {
    const r=v=>Math.round(v*100)/100, X=x=>r(x*k+dx), Y=y=>r(-y*k+dy);
    let ops=[], state={};
    const flush=()=>{if(ops.length) page.pushOperators(...ops);ops=[];};
    const set=(key,value,make)=>{const v=JSON.stringify(value);if(state[key]!==v) {state[key]=v;ops.push(...[].concat(make()));}};
    const trace=(pts,closed)=>{
      ops.push(lib.moveTo(X(pts[0][0]),Y(pts[0][1])));
      for(const q of pts.slice(1)) ops.push(lib.lineTo(X(q[0]),Y(q[1])));
      if(closed) ops.push(lib.closePath());
    };
    function hatch(pts) {
      const xs=pts.map(q=>X(q[0])), ys=pts.map(q=>Y(q[1]));
      const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys), gap=2*mm;
      const saved={...state};
      ops.push(lib.pushGraphicsState());trace(pts,true);ops.push(lib.clip(),lib.endPath());
      ops.push(lib.setStrokingRgbColor(.66,.70,.75),lib.setLineWidth(.3),lib.setDashPattern([],0));
      for(let c=x0-(y1-y0);c<x1;c+=gap) ops.push(lib.moveTo(r(c),r(y0)),lib.lineTo(r(c+(y1-y0)),r(y1)));
      ops.push(lib.stroke(),lib.popGraphicsState());state=saved;
    }
    function shape(it) {
      if(it.type==='clip') {
        const saved={...state};
        ops.push(lib.pushGraphicsState());trace(it.pts,true);ops.push(lib.clip(),lib.endPath());
        it.items.forEach(shape);
        ops.push(lib.popGraphicsState());state=saved;return;
      }
      if(it.type==='text') {
        const font=it.bold?bold:regular, value=safe(font,it.value), size=r(it.size*FONT), w=font.widthOfTextAtSize(value,size);
        const x=X(it.x)-(it.anchor==='middle'?w/2:it.anchor==='end'?w:0), y=Y(it.y);
        flush();
        if(it.halo) page.drawRectangle({x:x-1.2,y:y-size*.28,width:w+2.4,height:size*1.08,color:white});
        page.drawText(value,{x,y,size,font,color:rgb(...it.fill)});
        return;
      }
      if(it.fill) set('fill',it.fill,()=>lib.setFillingRgbColor(...it.fill));
      if(it.stroke) {
        set('stroke',it.stroke,()=>lib.setStrokingRgbColor(...it.stroke));
        const weight=r(PEN[it.pen]?PEN[it.pen]*mm:Math.max(.2,it.width*LINE));
        set('width',weight,()=>lib.setLineWidth(weight));
        set('dash',it.dash,()=>lib.setDashPattern(it.dash.map(v=>r(v*DASH)),0));
        set('cap',it.cap,()=>lib.setLineCap({round:1,square:2}[it.cap] || 0));
      }
      if(it.hatch && it.fill) {trace(it.pts,true);ops.push(lib.fill());hatch(it.pts);if(it.stroke) {trace(it.pts,true);ops.push(lib.stroke());}return;}
      trace(it.pts,it.closed);
      ops.push(it.fill && it.stroke?lib.fillAndStroke():it.fill?lib.fill():lib.stroke());
    }
    ops.push(lib.pushGraphicsState(),lib.setLineJoin(1));
    items.forEach(shape);
    ops.push(lib.popGraphicsState());
    flush();
  }

  // The sheet -------------------------------------------------------------------------------------------------
  const LEGEND={
    edge:['Synlig kant',(x,y,p)=>p.line(x,y,x+11,y,.9)],
    hall:['Åpen hall',(x,y,p)=>p.box(x,y-2.2,11,4.4,white,ink,1.2)],
    room:['Rom',(x,y,p)=>p.box(x,y-2.2,11,4.4,roomTone,ink,.6)],
    floor:['Gulv',(x,y,p)=>p.box(x,y-2.2,11,4.4,rgb(.933,.945,.957),ink,.7)],
    deck:['Mesanin',(x,y,p)=>p.box(x,y-1.2,11,2.4,rgb(.867,.89,.914),ink,.5)],
    above:['Over snittet',(x,y,p)=>p.line(x,y,x+11,y,.6,[3,2])],
    stair:['Trapp',(x,y,p)=>{p.box(x,y-2.2,11,4.4,white,ink,.5);for(let i=1;i<5;i++) p.line(x+i*2.2,y-2.2,x+i*2.2,y+2.2,.35);}],
    existing:['Eksisterende bygg',(x,y,p)=>{p.box(x,y-2.2,11,4.4,rgb(.965,.97,.973),rgb(.55,.6,.64),.5);for(let i=0;i<6;i++) p.line(x+i*2.2,y+2.2,Math.min(x+11,x+i*2.2+4.4),y+2.2-Math.min(4.4,11-i*2.2),.25,null,rgb(.66,.7,.75));}],
    base:[ferroOpenings.base.text,(x,y,p)=>{p.box(x,y-1.6,11,3.2,rgb(.9,.906,.894),rgb(.44,.46,.44),.5);},'Betongbrystning'],
    junction:['Skjøt mellom deler',(x,y,p)=>p.line(x,y,x+11,y,.5,[4,1.5,1,1.5])],
    glass:['Glassfelt',(x,y,p)=>p.box(x,y-1.6,11,3.2,rgb(.84,.92,.97),ink,.4)],
    door:['Dør',(x,y,p)=>p.box(x+3,y-2.6,5,5.2,rgb(.15,.24,.36))],
    gate:['Port',(x,y,p)=>{p.box(x,y-2.6,11,5.2,rgb(.89,.91,.92),ink,.4);for(let i=1;i<4;i++) p.line(x,y-2.6+i*1.3,x+11,y-2.6+i*1.3,.3);}],
    wall:['Yttervegg',(x,y,p)=>{p.box(x,y-.8,11,1.6,rgb(.894,.91,.925));p.line(x,y-.8,x+11,y-.8,PEN.cut*mm);p.line(x,y+.8,x+11,y+.8,PEN.visible*mm);}],
    column:['Stålsøyle',(x,y,p)=>p.box(x+4.6,y-.9,1.8,1.8,ink)],
    pwindow:['Vindu',(x,y,p)=>{for(const d of [-.8,0,.8]) p.line(x,y+d,x+11,y+d,PEN.thin*mm);for(const t of [x,x+11]) p.line(t,y-.8,t,y+.8,PEN.visible*mm);}],
    pdoor:['Dør',(x,y,p)=>{p.line(x+2,y+2,x+2,y-2.6,PEN.visible*mm);const a=Array.from({length:9},(_,i)=>{const t=i/8*Math.PI/2;return [x+2+4.6*Math.sin(t),y+2-4.6*Math.cos(t)];});for(let i=1;i<a.length;i++) p.line(...a[i-1],...a[i],PEN.thin*mm);p.line(x,y+2,x+2,y+2,PEN.cut*mm);p.line(x+6.6,y+2,x+11,y+2,PEN.cut*mm);}],
    pgate:['Port',(x,y,p)=>{p.line(x,y-1.4,x,y+1.4,PEN.visible*mm);p.line(x+11,y-1.4,x+11,y+1.4,PEN.visible*mm);p.line(x,y,x+11,y,PEN.thin*mm,[2.5,1.5]);}],
    axis:['Akse',(x,y,p)=>p.line(x,y,x+11,y,PEN.axis*mm,[6,1.2,.6,1.2],AXIS)],
    dim:['Målelinje',(x,y,p)=>{p.line(x,y,x+11,y,DIM);for(const t of [x,x+11]) p.line(t-.9,y+.9,t+.9,y-.9,TICK);}],
    level:['Kotehøyde',(x,y,p)=>{p.line(x+2,y,x+11,y,DIM);p.tri(x+3.5,y);}],
    concrete:['Betong',(x,y,p)=>{p.box(x,y-2.2,11,4.4,white,ink,PEN.cut*mm);diagonals(p,x,y-2.2,11,4.4,1.4);}],
    insulation:['Isolasjon / sandwich',(x,y,p)=>{p.box(x,y-1.6,11,3.2,white,ink,PEN.cut*mm);for(let i=0;i<7;i++) p.line(x+i*1.6,y+(i%2?1.4:-1.4),x+(i+1)*1.6>x+11?x+11:x+(i+1)*1.6,y+(i%2?-1.4:1.4),HATCH*mm,null,thin);},'Isolasjon'],
    terrain:['Terreng',(x,y,p)=>{p.line(x,y,x+11,y,PEN.visible*mm);for(let i=0;i<6;i++) p.line(x+1+i*1.8,y,x+i*1.8,y+1,HATCH*mm,null,thin);}],
    steel:['Stål (sett)',(x,y,p)=>{p.line(x,y-.7,x+11,y-.7,PEN.visible*mm);p.line(x,y+.7,x+11,y+.7,PEN.visible*mm);p.line(x+2,y+.7,x+5,y-.7,PEN.visible*mm);p.line(x+5,y-.7,x+8,y+.7,PEN.visible*mm);}],
  };
  const NOTES={
    summary:['Arealer er beregnet fra skissen.','Merknadene viser hva som må','avklares i tilbudsfasen.','Mål kontrolleres på stedet.'],
    plan:['Mål i meter. Arealer i m².','Rom og akser er veiledende;','endelig aksesystem fastsettes','i prosjektering.','Mål kontrolleres på stedet.'],
    facade:['Mål i meter. Koter i meter.','OK ferdig gulv = ±0,000.','Åpninger er vist omtrentlig.','Mål kontrolleres på stedet.'],
    section:['Mål i meter. Koter i meter.','OK ferdig gulv = ±0,000.','Stålramme vist som prinsipp;','dimensjoner fastsettes ved','prosjektering.'],
    perspective:['Mål i meter. Koter i meter.','OK ferdig gulv = ±0,000.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
    open:['Veggene mot betrakteren er','tatt bort, slik at rom og','dekker synes.','Mål kontrolleres på stedet.'],
    text:['Teksten er hentet fra skissen','og kommentaren i steg 3.','Åpningenes plass: se fasadene.','Mål kontrolleres på stedet.'],
  };
  // 45° hatch lines inside a box (mm), gap apart along its width.
  function diagonals(p,x,y0,w,h,gap) {
    for(let c=-h+gap/2;c<w;c+=gap) {
      const t0=Math.max(0,-c), t1=Math.min(h,w-c);
      if(t1-t0>.05) p.line(x+c+t0,y0+h-t0,x+c+t1,y0+h-t1,HATCH*mm,null,thin);
    }
  }
  // Drawing helpers in mm on one page.
  function pen(page) {
    const text=(x,y,value,size=9,font=regular,color=ink)=>page.drawText(safe(font,value),{x:toX(x),y:toY(y),size,font,color});
    const line=(x,y,xx,yy,thickness=.65,dash=null,color=ink)=>{if(thickness>0) page.drawLine({start:{x:toX(x),y:toY(y)},end:{x:toX(xx),y:toY(yy)},thickness,color,...(dash?{dashArray:dash.map(v=>v*mm)}:{})});};
    const box=(x,y,w,h,color,border=null,borderWidth=0)=>page.drawRectangle({x:toX(x),y:toY(y+h),width:w*mm,height:h*mm,...(color?{color}:{}),...(border?{borderColor:border,borderWidth}:{})});
    return {
      text,line,box,
      circle:(x,y,r,color,border,borderWidth)=>page.drawCircle({x:toX(x),y:toY(y),size:r*mm,color,borderColor:border,borderWidth}),
      right:(x,y,value,size=9,font=regular,color=ink)=>{const v=safe(font,value);page.drawText(v,{x:toX(x)-font.widthOfTextAtSize(v,size),y:toY(y),size,font,color});},
      // Centred on (x, y): the middle of the text's height. up: turned a quarter, read from below. mask: a ground under it.
      centred:(x,y,value,size,font=regular,color=ink,{up=false,mask=null}={})=>{
        const v=safe(font,value), w=font.widthOfTextAtSize(v,size)/mm, h=tall(size);
        if(mask) up?box(x-h*.62,y-w/2-.5,h*1.24,w+1,mask):box(x-w/2-.5,y-h*.62,w+1,h*1.24,mask);
        if(up) page.drawText(v,{x:toX(x+h*.36),y:toY(y+w/2),size,font,color,rotate:degrees(90)});
        else page.drawText(v,{x:toX(x-w/2),y:toY(y+h*.36),size,font,color});
      },
      tri:(x,y,s=1)=>page.drawSvgPath('M 0 0 L 2 -1.8 L -2 -1.8 Z',{x:toX(x),y:toY(y),scale:mm*s,color:ink}),
      fitText:(x,y,value,size,font,max)=>{let s=size;while(s>7 && font.widthOfTextAtSize(safe(font,value),s)>max*mm) s-=.5;text(x,y,value,s,font);},
    };
  }
  function sheetPage(sheet,{scale='Ikke i målestokk',legend=[]}={}) {
    const page=pdf.addPage([W*mm,H*mm]), p=pen(page);
    page.drawRectangle({x:toX(20),y:toY(287),width:390*mm,height:277*mm,borderColor:ink,borderWidth:1.15});
    p.line(TB,10,TB,287);
    p.text(25,22,sheet.title.toUpperCase(),16,bold);
    p.text(25,27.5,caption,8,regular,muted);
    if(logo) page.drawImage(logo,{x:toX(352),y:toY(48),width:41*mm,height:27*mm});
    else p.text(343,35,'FERRO',22,bold);
    p.line(TB,56,410,56);p.text(339,64,'MERKNADER',9,bold);
    NOTES[sheet.kind].forEach((note,i)=>p.text(339,72+i*6.4,note,8.5));
    p.line(TB,100,410,100);
    const keys=Object.keys(LEGEND).filter(k=>legend.includes(k));
    // A sheet without a drawing keeps the legend box empty.
    if(keys.length) p.text(339,108,'TEGNFORKLARING',9,bold);
    const two=keys.length>7;
    keys.forEach((k,i)=>{
      const col=two?i%2:0, row=two?Math.floor(i/2):i, x=339+col*36, y=115+row*6;
      LEGEND[k][1](x,y,p);
      const name=two && LEGEND[k][2] || LEGEND[k][0];
      p.fitText(x+(two?13:14),y+1.1,name,two?6.8:8,regular,two?22:55);
    });
    p.box(TB,158,75,14,ink);
    p.text(339,164.5,'IDÉSKISSE',12,bold,white);
    p.text(339,169.8,'Ikke for bygging',8.5,regular,white);
    const field=(x,y,w,name,value)=>{p.text(x+4,y+5,name,7,regular,muted);p.fitText(x+4,y+13,value,11,bold,w-6);};
    field(TB,172,75,'PROSJEKT','Byggskisse · '+fmt.format(area)+' m²');
    p.line(TB,190,410,190);field(TB,190,75,'TEGNING',sheet.title);
    p.line(TB,208,410,208);field(TB,208,75,'MÅLESTOKK (A3)',scale);
    p.line(TB,226,410,226);field(TB,226,40,'DATO',date);p.line(375,226,375,244);field(375,226,35,'TEGNET','Ferro');
    p.line(TB,244,410,244);field(TB,244,75,'ARK',sheet.sheet+' av '+sheet.of);
    p.box(TB+.2,262,74.6,24.7,rgb(.90,.93,.96));
    p.line(TB,262,410,262);p.text(339,269,'TEGNINGSNR.',8,regular,muted);p.text(339,281,sheet.no,23,bold);
    return {page,p};
  }

  // Dimensions and level marks on paper ------------------------------------------------------------------------
  const DSIZE=7, FIRST=7, LABEL=6.5;
  // How far a side's dimensions reach out from the building (mm), and where its outer tier lies.
  const reachOf=c=>!c?0:FIRST+(c.inner?4.6+3:0)+tall(DSIZE)+1.5;
  // What the axes add on a side: their own tier of spacings, a row of bubbles and, when they crowd, a second row.
  const axisReach=({tier,bubbles,stagger}={})=>(tier?7.6:0)+(bubbles?1+2*BUBBLE:0)+(stagger?2*BUBBLE+.6:0);
  // One side of dimension chains. side: top, bottom, left or right. at(m): paper position along the side of a cut in
  // metres; edge: paper position across the side of the building's outer edge; from(cut): where its witness line starts.
  function chainSide(p,side,c,{at,edge,from,axis=null}) {
    const horizontal=side==='top' || side==='bottom', out=side==='top' || side==='left'?-1:1;
    // axis: the cuts of the axes, a tier of their own between the steps and the overall length, without witness lines.
    const tiers=[];
    if(c.inner) tiers.push({cuts:c.cuts});
    if(axis) tiers.push({cuts:axis,bare:true});
    if(c.total) tiers.push({cuts:[c.cuts[0],c.cuts.at(-1)]});
    let d=FIRST, last=edge;
    tiers.forEach(({cuts,bare})=>{
      const pos=cuts.map(at), across=edge+out*d;
      const seg=pos.slice(1).map((v,i)=>[Math.min(pos[i],v),Math.max(pos[i],v)]);
      const values=cuts.slice(1).map((v,i)=>num(Math.abs(v-cuts[i])));
      const placed=ferroSheets.figures(seg,values.map(v=>wide(v,DSIZE)));
      // Witness lines from just off the building to just past the line; the line, its ticks and the figures.
      if(!bare) cuts.forEach((cut,i)=>{
        const start=from(cut)+out*1.5, end=across+out*1.2, a=pos[i];
        if(horizontal) p.line(a,start,a,end,WITNESS,null,thin); else p.line(start,a,end,a,WITNESS,null,thin);
      });
      if(horizontal) p.line(Math.min(...pos),across,Math.max(...pos),across,DIM); else p.line(across,Math.min(...pos),across,Math.max(...pos),DIM);
      for(const a of pos) horizontal?p.line(a-1,across+1,a+1,across-1,TICK):p.line(across-1,a+1,across+1,a-1,TICK);
      placed.forEach(({at:a,row},i)=>{
        const lift=1.2+tall(DSIZE)/2+row*(tall(DSIZE)+.8);
        if(horizontal) p.centred(a,across-lift,values[i],DSIZE);
        else p.centred(across-lift,a,values[i],DSIZE,regular,ink,{up:true});
        // A figure moved off its segment points back to it.
        if(Math.abs(a-(seg[i][0]+seg[i][1])/2)>(seg[i][1]-seg[i][0])/2) {
          const mid=(seg[i][0]+seg[i][1])/2;
          if(horizontal) p.line(mid,across-.4,a,across-lift+tall(DSIZE)/2,WITNESS); else p.line(across-.4,mid,across-lift+tall(DSIZE)/2,a,WITNESS);
        }
      });
      last=across+out*(1.2+tall(DSIZE)*(placed.some(f=>f.row)?2.2:1)+.6);
      d+=4.6+(placed.some(f=>f.row)?3:0);
    });
    return last;
  }
  const levelText=z=>Math.abs(z)<5e-4?'±0,000':(z>0?'+':'−')+Math.abs(z).toFixed(3).replace('.',',');
  // A column of level marks at paper x, read from the right (side −1: the column is left of the drawing, its text ends at x)
  // or from the left (side 1). Each mark: {y (its true level on paper), caption, from (x where its witness line starts)}.
  // The arrow sits at the true level; a text that had to move up or down is joined to it by a dog-leg.
  function levelColumn(p,marks,x,dir) {
    if(!marks.length) return;
    const ys=ferroSheets.stack(marks.map(m=>m.y-1.6),tall(LABEL)+.6,1.2);
    marks.forEach((m,i)=>{
      const a=x+dir*6, ty=ys[i]+1.6, w=wide(m.caption,LABEL)+1.5;
      if(m.from!==undefined && Math.abs(m.from-x)>3) p.line(m.from+dir*1.5,m.y,x,m.y,WITNESS,[1.2,.9]);
      p.line(x,m.y,a,m.y,DIM);
      p.tri(x+dir*2.4,m.y,.7);
      const bend=Math.abs(ty-m.y)>.3, start=bend?a+dir*1.5:a;
      if(bend) p.line(a,m.y,start,ty,DIM);
      p.line(start,ty,start+dir*w,ty,DIM);
      p.text(dir<0?start-w+.5:start+.6,ty-.8,m.caption,LABEL);
    });
  }

  // The building --------------------------------------------------------------------------------------------------
  const parts=ferroSheets.partsOf(model), rects=parts.map(q=>q.rect), several=parts.length>1;
  const bounds=list=>({x0:Math.min(...list.map(r=>r.x0)),y0:Math.min(...list.map(r=>r.y0)),x1:Math.max(...list.map(r=>r.x1)),y1:Math.max(...list.map(r=>r.y1))});
  const whole=bounds(rects.filter(Boolean));
  const toGlobal=(q,pt)=>q.rect?ferroBodies.toGlobal(q.rect,q.turn || 0,pt):pt;
  // A rectangle of a part's own plan (metres) in global metres.
  function globalBox(q,r) {
    const a=toGlobal(q,[r.x,r.y]), b=toGlobal(q,[r.x+r.w,r.y+r.d]);
    return {x0:Math.min(a[0],b[0]),y0:Math.min(a[1],b[1]),x1:Math.max(a[0],b[0]),y1:Math.max(a[1],b[1])};
  }
  const rise=q=>ferroOpenings.rise(q);
  const roofLevels=q=>q.roof==='gable'?[['Raft',q.height],['Møne',q.height+rise(q)]]:q.roof==='mono'?[['Lav raft',q.height],['Høy raft',q.height+rise(q)]]:[['Tak',q.height]];
  const anyBase=parts.some(q=>!q.existing && ferroOpenings.hasBase(q));

  // Plans --------------------------------------------------------------------------------------------------------
  const SIDE_NAME={top:'Langside B',bottom:'Langside A',left:'Fremre gavl',right:'Bakre gavl'};
  // Paper margins round a plan of rectangles: its dimensions and the names of its sides.
  const planMargins=(c,ax={})=>Object.fromEntries([['t','top'],['b','bottom'],['l','left'],['r','right']].map(([k,s])=>[k,reachOf(c[s])+axisReach(ax[s])+6.5]));
  // The axes follow the steel's structural lines (js/sketch-steel.js) when it is loaded, else the even frame grid.
  const grid=ferroBodies.grid(parts,rects,typeof ferroSteel!=='undefined'?{...ferroFrame,grid:ferroSteel.grid}:ferroFrame);
  const KEY=64;
  // Where the ground plan cut section A–A (global metres along x), for the section sheet that follows the plans.
  let sectionCut=null;
  function planSheet(sheet) {
    const focus=Number.isInteger(sheet.focus)?sheet.focus:null;
    const drawing=render({view:'plan',level:sheet.level},'plan');
    const sc=drawing.unitsPerM, map=drawing.map;
    const shown=focus===null?rects:[rects[focus]];
    const c=ferroSheets.chains(shown.filter(Boolean));
    // The region in metres: the parts shown, and anything drawn past them (terraces and the like) on a whole plan.
    let box=bounds(shown.filter(Boolean));
    if(focus===null) {
      const g=lines(drawing.items);
      box={x0:Math.min(box.x0,(g.x0-map.left)/sc),y0:Math.min(box.y0,(g.y0-map.top)/sc),x1:Math.max(box.x1,(g.x1-map.left)/sc),y1:Math.max(box.y1,(g.y1-map.top)/sc)};
    }
    const field=focus===null?FIELD:{...FIELD,x1:FIELD.x1-KEY-4};
    // The axes of the plan: a group on one side of each direction; their tier of spacings unless it repeats another tier.
    const axes=ferroSheets.planAxes(grid,rects,focus,c), groups={};
    for(const g of [axes.numbers,axes.letters]) if(g) groups[g.side]=g;
    const tier=Object.fromEntries(Object.entries(groups).map(([side,g])=>[side,ferroSheets.axisTier(g,c[side])]));
    const fw=field.x1-field.x0, fh=field.y1-field.y0, w=box.x1-box.x0, h=box.y1-box.y0;
    // Bubbles that crowd take a second row, which needs room; at a smaller scale they crowd more, so the margins grow only.
    let n, s, m, stagger={};
    for(let k=0;k<3;k++) {
      m=planMargins(c,Object.fromEntries(Object.entries(groups).map(([side])=>[side,{tier:!!tier[side],bubbles:true,stagger:!!stagger[side]}])));
      n=ferroSheets.scaleFor([w,h],[fw,fh],m);s=1000/n;
      const more=Object.entries(groups).filter(([side,g])=>!stagger[side] && ferroSheets.bubbleRows(g.cuts.map(v=>v*s),2*BUBBLE+.6).some(Boolean));
      if(!more.length) break;
      for(const [side] of more) stagger[side]=true;
    }
    const x0=field.x0+(fw-(w*s+m.l+m.r))/2+m.l, y0=field.y0+(fh-(h*s+m.t+m.b))/2+m.t;
    const X=xm=>x0+(xm-box.x0)*s, Y=ym=>y0+(ym-box.y0)*s;
    // Drawn again now that its scale on paper is known, so the columns keep at least 1 mm.
    const drawn=render({view:'plan',level:sheet.level,inkPt:s*mm/sc},'plan');
    const legend=[...drawn.legend,'dim',...(Object.keys(groups).length?['axis']:[])];
    const {page,p}=sheetPage(sheet,{scale:'1:'+n,legend});
    let items=drawn.items;
    if(focus!==null) {
      // A plan of one part: the drawing cut a little outside its walls.
      const r=rects[focus], e=.6, u=x=>map.left+x*sc, v=y=>map.top+y*sc;
      items=[{type:'clip',pts:[[u(r.x0-e),v(r.y0-e)],[u(r.x1+e),v(r.y0-e)],[u(r.x1+e),v(r.y1+e)],[u(r.x0-e),v(r.y1+e)]],items}];
    }
    paint(page,items,place(drawn,s,X(box.x0),Y(box.y0),box.x0,box.y0));
    // Dimension chains, the axes with their bubbles and the names of the sides.
    const ends={};
    for(const side of ['top','bottom','left','right']) {
      const segs=ferroSheets.skyline(shown.filter(Boolean),side);
      const horizontal=side==='top' || side==='bottom';
      const edgeMm=e=>side==='top'?Y(-e):side==='bottom'?Y(e):side==='left'?X(-e):X(e);
      const outer=side==='top' || side==='left'?Math.min(...segs.map(q=>edgeMm(q.edge))):Math.max(...segs.map(q=>edgeMm(q.edge)));
      const from=cut=>{
        const near=segs.filter(q=>Math.abs(q.a-cut)<1e-6 || Math.abs(q.b-cut)<1e-6).map(q=>edgeMm(q.edge));
        return side==='top' || side==='left'?Math.min(...near):Math.max(...near);
      };
      const at=v=>horizontal?X(v):Y(v);
      ends[side]=c[side]?chainSide(p,side,c[side],{at,edge:outer,from,axis:tier[side]}):outer+(side==='top' || side==='left'?-2:2);
      const g=groups[side];
      if(g) {
        // Dash-dot axis lines from just past the parts they run through to their bubbles: lines first, then the bubbles on top.
        const sign=side==='top' || side==='left'?-1:1, pos=g.cuts.map(at), {r,rows}=ferroSheets.bubbleLayout(pos), pitch=2*r+.6;
        const centre=ends[side]+sign*(1+r), reach=i=>centre+sign*rows[i]*pitch;
        // The line breaks where the dimension chains run (their ticks mark the axes there), so no figure is crossed.
        const run=(v,a,b)=>{if(sign*(b-a)>.3) horizontal?p.line(v,a,v,b,PEN.axis*mm,[6,1.2,.6,1.2],AXIS):p.line(a,v,b,v,PEN.axis*mm,[6,1.2,.6,1.2],AXIS);};
        const gap=c[side]?ends[side]-sign*.4:null;
        g.axes.forEach((a,i)=>{
          const far=(horizontal?Y(a.far):X(a.far))-sign*3, end=reach(i)-sign*r, v=pos[i];
          if(gap===null) run(v,far,end);
          else {run(v,far,outer+sign*1.5);run(v,gap,end);}
        });
        g.axes.forEach((a,i)=>{
          const [cx,cy]=horizontal?[pos[i],reach(i)]:[reach(i),pos[i]];
          p.circle(cx,cy,r,white,ink,.18);
          p.centred(cx,cy,a.label,r<3?6:7.5,bold);
        });
        ends[side]=reach(rows.lastIndexOf(Math.max(...rows)))+sign*r;
      }
      const mid=horizontal?(X(box.x0)+X(box.x1))/2:(Y(box.y0)+Y(box.y1))/2, name=SIDE_NAME[side].toUpperCase();
      const off=(side==='top' || side==='left'?-1:1)*(2.2+tall(LABEL)/2);
      if(horizontal) p.centred(mid,ends[side]+off,name,LABEL,bold,muted);
      else p.centred(ends[side]+off,mid,name,LABEL,bold,muted,{up:true});
    }
    // Names: the open hall, each room with its size, the levels above the cut and the parts.
    const level=sheet.level;
    parts.forEach((q,i)=>{
      if(!q.rect || (focus!==null && i!==focus)) return;
      const rooms=(q.rooms || []).filter(r=>!q.existing && r.level===level && (level!=='loft' || q.roof==='gable'));
      const paperBox=b=>({x0:X(b.x0),y0:Y(b.y0),x1:X(b.x1),y1:Y(b.y1)});
      for(const r of rooms) roomName(p,paperBox(globalBox(q,r)),ferroRooms.label(r),num(r.w)+' × '+num(r.d)+' m');
      // The next level up with rooms lies above the cut, dashed in the drawing; its names go in a corner.
      const above=ferroRooms.order.slice(ferroRooms.order.indexOf(level)+1).find(l=>(q.rooms || []).some(r=>r.level===l && (l!=='loft' || q.roof==='gable')));
      if(!q.existing && above) for(const r of q.rooms.filter(r=>r.level===above)) {
        const b=paperBox(globalBox(q,r)), text=ferroRooms.label(r)+' over';
        if(b.x1-b.x0>wide(text,6)+3 && b.y1-b.y0>6) p.centred(b.x0+1.5+wide(text,6)/2,b.y0+2.6,text,6,regular,ink,{mask:white});
      }
      const own=ferroStairs.place({...q,rooms:q.rooms || []}).filter(st=>!st.missing && st.from===level).map(st=>({...st,level}));
      const free=q.existing?{x:0,y:0,w:q.length,d:q.width}:ferroRooms.largestFree({...q,rooms:q.rooms || []},[...rooms,...own],level);
      if(!free) return;
      const fb=paperBox(globalBox(q,{x:free.x,y:free.y,w:free.w,d:free.d}));
      if(several) {
        const name=q.name, size=7;
        if(fb.x1-fb.x0>wide(name,size,bold)+4 && fb.y1-fb.y0>8) p.text(fb.x0+2,fb.y0+2+tall(size),name,size,bold,q.existing?muted:ink);
      }
      if(level!=='ground' || q.existing) return;
      // The hall's name and floor area, clear of the ridge line drawn along the middle of a saltak.
      // With no rooms on the level the open hall is the whole floor inside the outer walls: its BRA (NS 3940, roughly).
      const hallArea=num(ferroRooms.hall({...q,rooms:q.rooms || []},rooms))+' m²';
      const hall=model.purpose || 'Lager', size=7.5, sub=rooms.length || own.length?hallArea:'BRA ca. '+hallArea;
      const bw=Math.max(wide(hall,size),wide(sub,6.5))+2, bh=tall(size)+tall(6.5)+2.4;
      if(fb.x1-fb.x0<bw+2 || fb.y1-fb.y0<bh+(several?9:2)) return;
      let cx=(fb.x0+fb.x1)/2, cy=(fb.y0+fb.y1)/2+(several?2.5:0);
      const top=[...ferroRooms.storeys].reverse().find(l=>l==='ground' || (q.rooms || []).some(r=>r.level===l));
      if(q.roof==='gable' && top==='ground') {
        const a=toGlobal(q,[0,q.width/2]), b=toGlobal(q,[q.length,q.width/2]);
        if(Math.abs(a[1]-b[1])<1e-6) {const ry=Y(a[1]);if(Math.abs(cy-ry)<bh/2+1.5) cy=ry+(cy>=ry?1:-1)*(bh/2+2.5);}
        else {const rx=X(a[0]);if(Math.abs(cx-rx)<bw/2+1.5) cx=rx+(cx>=rx?1:-1)*(bw/2+2.5);}
      }
      p.centred(cx,cy-bh/2+1.2+tall(size)/2,hall,size,regular,ink,{mask:white});
      p.centred(cx,cy+bh/2-1.2-tall(6.5)/2,sub,6.5,regular,muted,{mask:white});
    });
    if(focus!==null) keyPlan(p,{x0:FIELD.x1-KEY,y0:FIELD.y1-KEY*.8,x1:FIELD.x1,y1:FIELD.y1},focus);
    // What the drawing takes on paper, with its dimensions and axes round it.
    const taken={x0:x0-m.l,y0:y0-m.t,x1:X(box.x1)+m.r,y1:Y(box.y1)+m.b};
    northArrow(page,p,field,taken);
    if(level==='ground') {
      // The names of the long sides sit in the middle of them: the section is cut through a bay clear of them.
      const nameSpan=['top','bottom'].map(side=>{const w=wide(SIDE_NAME[side].toUpperCase(),LABEL,bold);return [(X(box.x0)+X(box.x1))/2-w/2-1,(X(box.x0)+X(box.x1))/2+w/2+1];});
      const cut=ferroSheets.section(axes.numbers?.cuts || [],shown,v=>nameSpan.every(([a,b])=>X(v)+9<a || X(v)-3>b));
      // Each mark stands outside everything on its side: the wall, and the dimension chains and bubbles where there are any.
      if(cut) sectionCut=cut.at;
      if(cut) sectionMarks(page,p,X(cut.at),cut.marks.map(q=>({...q,y:q.dir<0?Math.min(Y(q.y)-.15*s-1,ends[q.side]):Math.max(Y(q.y)+.15*s+1,ends[q.side])})));
    }
  }
  // A north arrow in a free corner of the drawing field, pointing up the sheet.
  function northArrow(page,p,field,taken) {
    const r=4.5, [cx,cy]=ferroSheets.northSpot(field,taken,r);
    p.circle(cx,cy,r,white,ink,PEN.thin*mm);
    page.drawSvgPath('M 0 -3.6 L 1.5 2.6 L 0 1.4 L -1.5 2.6 Z',{x:toX(cx),y:toY(cy),scale:mm,color:ink});
    p.centred(cx,cy-r-2.2,'N',8,bold);
  }
  // Section A–A across the building through a bay near the middle of its length: a short heavy stroke outside each long
  // wall, an arrow along the direction the section looks (towards Bakre gavl) and the letter.
  function sectionMarks(page,p,x,marks) {
    for(const {y,dir,letter} of marks) {
      const a=y+dir*.5, b=y+dir*6;
      p.line(x,a,x,b,PEN.frame*mm*1.6);
      p.line(x,b,x+5,b,PEN.visible*mm);
      page.drawSvgPath('M 0 0 L -2 -.8 L -2 .8 Z',{x:toX(x+5.6),y:toY(b),scale:mm,color:ink});
      p.centred(x-2.6,b,letter,9,bold);
    }
  }
  // A room's name and size in the middle of it: across the room when it fits, turned along a tall narrow room, smaller,
  // or on two lines; left out when nothing fits (the table lists every room).
  function roomName(p,b,name,size) {
    const w=b.x1-b.x0, h=b.y1-b.y0, cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2;
    const tries=[];
    for(const [big,small] of [[7,6],[6,5.5]]) for(const up of [false,true]) tries.push({big,small,up,sub:true});
    for(const big of [7,6,5.5]) for(const up of [false,true]) tries.push({big,up,sub:false});
    for(const {big,small,up,sub} of tries) {
      const across=(up?h:w)-2, deep=(up?w:h)-1.5;
      // Whole words only: a name is never cut inside a word.
      const names=ferroSheets.wrap(name,across,v=>wide(v,big));
      if(names.length>2 || names.join(' ')!==name.trim().split(/\s+/).join(' ') || names.some(v=>wide(v,big)>across)) continue;
      if(sub && wide(size,small)>across) continue;
      const rows=[...names.map(v=>[v,big,ink]),...(sub?[[size,small,muted]]:[])];
      const depth=rows.reduce((t,[,s])=>t+tall(s)*1.25,0);
      if(depth>deep) continue;
      let at=-depth/2;
      for(const [v,s,color] of rows) {
        const mid=at+tall(s)*.625;
        up?p.centred(cx+mid,cy,v,s,regular,color,{up:true,mask:roomTone}):p.centred(cx,cy+mid,v,s,regular,color,{mask:roomTone});
        at+=tall(s)*1.25;
      }
      return true;
    }
    return false;
  }
  // A small plan of the whole building in a corner, with the part the sheet shows filled.
  function keyPlan(p,area,focus) {
    const list=rects.filter(Boolean), b=bounds(list), pad=3, head=6;
    const s=Math.min((area.x1-area.x0-2*pad)/(b.x1-b.x0),(area.y1-area.y0-2*pad-head)/(b.y1-b.y0));
    const ox=area.x0+(area.x1-area.x0-(b.x1-b.x0)*s)/2, oy=area.y0+head+(area.y1-area.y0-head-(b.y1-b.y0)*s)/2;
    p.box(area.x0,area.y0,area.x1-area.x0,area.y1-area.y0,null,faint,.5);
    p.text(area.x0+2,area.y0+4.2,'NØKKELPLAN',6.5,bold,muted);
    rects.forEach((r,i)=>{
      if(!r) return;
      p.box(ox+(r.x0-b.x0)*s,oy+(r.y0-b.y0)*s,(r.x1-r.x0)*s,(r.y1-r.y0)*s,i===focus?rgb(.62,.69,.77):white,ink,i===focus?.9:.5);
    });
  }

  // Facades -------------------------------------------------------------------------------------------------------
  const WALLS=['sideA','sideB','front','back'];
  const SKY={sideA:'bottom',sideB:'top',front:'left',back:'right'};
  // What a facade shows: each part's stretch along it (metres from its left end as seen from outside), how far back
  // it stands, whether any of it is seen, the cuts of the parts in front at ground level, and its level marks.
  function facadeOf(wall) {
    const along=(x,y)=>wall==='sideA'?x:wall==='sideB'?whole.x1-x:wall==='front'?y:whole.y1-y;
    const depth=r=>wall==='sideA'?r.y1:wall==='sideB'?-r.y0:wall==='front'?-r.x0:r.x1;
    const info=parts.map((q,i)=>{
      const r=q.rect;if(!r) return null;
      const ends=[along(r.x0,r.y0),along(r.x1,r.y1)].sort((a,b)=>a-b);
      return {i,q,lo:ends[0],hi:ends[1],depth:depth(r),top:q.height+rise(q)};
    }).filter(Boolean);
    for(const f of info) f.seen=!info.some(g=>g!==f && g.depth>f.depth+1e-6 && g.lo<=f.lo+1e-6 && g.hi>=f.hi-1e-6 && g.top>=f.top-1e-6);
    const segs=ferroSheets.skyline(rects,SKY[wall]).map(q=>{const a=along(...(SKY[wall]==='top' || SKY[wall]==='bottom'?[q.a,0]:[0,q.a])), b=along(...(SKY[wall]==='top' || SKY[wall]==='bottom'?[q.b,0]:[0,q.b]));return {a:Math.min(a,b),b:Math.max(a,b),part:q.part};}).sort((p,q)=>p.a-q.a);
    return {wall,info,segs,lo:Math.min(...info.map(f=>f.lo)),hi:Math.max(...info.map(f=>f.hi))};
  }
  const facadesInfo=Object.fromEntries(WALLS.map(w=>[w,facadeOf(w)]));
  // Paper room a facade needs round it: the chain under it, the heights at its ends and the columns of level marks.
  function facadeLayout(f) {
    const seen=f.info.filter(g=>g.seen), cuts=[f.segs[0].a,...f.segs.map(q=>q.b)];
    const leftPart=parts[f.segs[0].part], rightPart=parts[f.segs.at(-1).part];
    const heightCuts=q=>[0,q.height,...(rise(q)>.01?[q.height+rise(q)]:[])];
    const lc=heightCuts(leftPart), rc=heightCuts(rightPart);
    const bothEnds=leftPart!==rightPart && lc.join()!==rc.join();
    const mid=(f.lo+f.hi)/2;
    const marks=[];
    const add=(z,caption,from,side)=>{if(!marks.some(m=>m.caption===caption)) marks.push({z,caption,from,side});};
    add(0,'OK gulv '+levelText(0),f.lo,-1);
    if(anyBase) {add(ferroOpenings.base.top,'OK brystning '+levelText(ferroOpenings.base.top),f.lo,-1);add(-ferroOpenings.base.below,'UK brystning '+levelText(-ferroOpenings.base.below),f.lo,-1);}
    for(const g of seen) {
      const side=(g.lo+g.hi)/2<=mid+1e-6?-1:1;
      for(const [name,z] of roofLevels(g.q)) add(z,(several?g.q.name+' · ':'')+name+' '+levelText(z),side<0?g.lo:g.hi,side);
    }
    const colW=side=>{const ms=marks.filter(m=>m.side===side);return ms.length?Math.max(...ms.map(m=>wide(m.caption,LABEL)))+9:0;};
    const dimL=bothEnds?FIRST+4.6+tall(DSIZE)+3:0, dimR=FIRST+(rc.length>2?4.6:0)+tall(DSIZE)+2;
    const margin={l:dimL+colW(-1)+2,r:dimR+colW(1)+2,t:4,b:FIRST+(cuts.length>2?4.6+3:0)+tall(DSIZE)+2};
    const zlo=anyBase?-ferroOpenings.base.below:0, zhi=Math.max(...seen.map(g=>g.top));
    return {cuts,lc,rc,bothEnds,marks,margin,dimL,dimR,zlo,zhi,metres:[f.hi-f.lo,zhi-zlo]};
  }
  const layouts=Object.fromEntries(WALLS.map(w=>[w,facadeLayout(facadesInfo[w])]));
  const HEAD=7, GAP=8;
  const halves={
    stacked:[{...FIELD,y1:(FIELD.y0+FIELD.y1-GAP)/2},{...FIELD,y0:(FIELD.y0+FIELD.y1+GAP)/2}],
    beside:[{...FIELD,x1:(FIELD.x0+FIELD.x1-GAP)/2},{...FIELD,x0:(FIELD.x0+FIELD.x1+GAP)/2}],
    single:[FIELD],
  };
  const below=f=>({...f,y0:f.y0+HEAD});
  const scaleIn=(field,l)=>ferroSheets.scaleFor(l.metres,[field.x1-field.x0,field.y1-field.y0-HEAD],l.margin);
  const common=(name,walls)=>Math.max(...walls.map(w=>scaleIn(halves[name][0],layouts[w])));
  // The two long sides share a sheet, and so do the two gables, when they get the same scale there as one alone would;
  // otherwise each facade gets its own sheet rather than being shrunk.
  const facadeGroups=[];
  for(const pair of [['sideA','sideB'],['front','back']]) {
    const one=common('single',pair), stacked=common('stacked',pair), beside=common('beside',pair), two=Math.min(stacked,beside);
    const title=wall=>({wall,title:ferroOpenings.walls[wall]});
    if(two<=one) facadeGroups.push({walls:pair.map(title),arrangement:stacked<=beside?'stacked':'beside',scale:two});
    else for(const wall of pair) facadeGroups.push({walls:[title(wall)],arrangement:'single',scale:scaleIn(FIELD,layouts[wall])});
  }
  function facadeDrawing(p,page,f,l,field,s) {
    const fw=field.x1-field.x0, fh=field.y1-field.y0, [w,h]=l.metres;
    const x0=field.x0+(fw-(w*s+l.margin.l+l.margin.r))/2+l.margin.l, y0=field.y0+(fh-(h*s+l.margin.t+l.margin.b))/2+l.margin.t;
    const X=a=>x0+(a-f.lo)*s, Y=z=>y0+(l.zhi-z)*s;
    let drawing=render({view:'facade',elevationWall:f.wall},'facade');
    // Drawn again with its size on paper known, so the panel joints are thinned to what reads at this scale.
    drawing=render({view:'facade',elevationWall:f.wall,inkPt:s*mm/drawing.unitsPerM},'facade');
    paint(page,drawing.items,place(drawing,s,X(0),Y(0),0,0));
    // The chain under the facade: the stretches of the parts seen at ground level, then the whole length.
    const foot=Y(l.zlo);
    chainSide(p,'bottom',{cuts:l.cuts,inner:l.cuts.length>2,total:true},{at:X,edge:foot,from:()=>foot});
    // The heights at the ends: wall and roof of the part at that end.
    const right=X(f.hi), left=X(f.lo);
    const vert=(side,cuts,x)=>chainSide(p,side,{cuts,inner:cuts.length>2,total:true},{at:z=>Y(z),edge:x,from:()=>x});
    const rEnd=vert('right',l.rc,right), lEnd=l.bothEnds?vert('left',l.lc,left):left-2;
    levelColumn(p,l.marks.filter(m=>m.side<0).map(m=>({y:Y(m.z),caption:m.caption,from:X(m.from)})),lEnd-2,-1);
    levelColumn(p,l.marks.filter(m=>m.side>0).map(m=>({y:Y(m.z),caption:m.caption,from:X(m.from)})),rEnd+2,1);
    return drawing.legend;
  }
  function facadeSheet(sheet,{walls:group,arrangement,scale:facadeScale}) {
    const fields=halves[arrangement];
    const {page,p}=sheetPage(sheet,{scale:'1:'+facadeScale,legend:[]});
    const legend=new Set(['dim','level']);
    group.forEach((g,i)=>{
      const field=fields[i], title=('Fasade · '+g.title).toUpperCase();
      if(group.length>1) {
        p.text(field.x0,field.y0+3,title,9,bold);
        p.text(field.x0+wide(title,9,bold)+4,field.y0+3,'1:'+facadeScale,8,regular,muted);
      }
      for(const k of facadeDrawing(p,page,facadesInfo[g.wall],layouts[g.wall],group.length>1?below(field):field,1000/facadeScale)) legend.add(k);
    });
    legend.delete('junction');
    // The legend is drawn last into the title block, now that the drawings have said what they use.
    drawLegend(p,[...legend]);
  }
  function drawLegend(p,legend) {
    const keys=Object.keys(LEGEND).filter(k=>legend.includes(k));
    if(!keys.length) return;
    p.text(339,108,'TEGNFORKLARING',9,bold);
    const two=keys.length>7;
    keys.forEach((k,i)=>{
      const col=two?i%2:0, row=two?Math.floor(i/2):i, x=339+col*36, y=115+row*6;
      LEGEND[k][1](x,y,p);
      p.fitText(x+(two?13:14),y+1.1,two && LEGEND[k][2] || LEGEND[k][0],two?6.8:8,regular,two?22:55);
    });
  }

  // Section A–A --------------------------------------------------------------------------------------------------
  // The cross-section of the main part (js/sketch-section.js) at the cut the ground plan marks, looking towards Bakre gavl:
  // Langside A on the left. Cut concrete, walls and roof heavy and hatched, the steel of the frame seen beyond the cut.
  const mainPart=parts[0];
  const hasSection=typeof ferroSection!=='undefined' && mainPart && !mainPart.existing && mainPart.width>0 && mainPart.height>0;
  // The cut in the main part's own metres: the plan's when it crosses the part along its length, else a bay near the middle.
  function sectionX(q) {
    const r=q.rect;
    if(sectionCut!==null && r && !(q.turn % 2) && sectionCut>r.x0+1e-6 && sectionCut<r.x1-1e-6) return q.turn===2?r.x1-sectionCut:sectionCut-r.x0;
    const frames=(typeof ferroSteel!=='undefined'?ferroSteel.grid(q):ferroFrame.grid(q)).frames;
    return ferroSheets.section(frames,[{x0:0,y0:0,x1:q.length,y1:q.width}])?.at ?? q.length/2;
  }
  function sectionSheet(sheet) {
    const q={...mainPart,rooms:mainPart.rooms || [],openings:mainPart.openings || [],parts:mainPart.parts || {}};
    const W=q.width, H=q.height, rise=ferroOpenings.rise(q), at=sectionX(q);
    const items=ferroSection.section(q,at), marks=ferroSection.levels(q);
    const T=ferroSection.WALL+3, zlo=Math.min(...marks.map(m=>m.z),-ferroSection.SLAB), zhi=H+rise+ferroSection.ROOF*1.2;
    // Seen from the cut towards Bakre gavl: u = width − y, so Langside A (y = width) is on the left.
    const lo=-T, hi=W+T;
    const gridQ=typeof ferroSteel!=='undefined'?ferroSteel.grid(q):ferroFrame.grid(q);
    const letterCuts=gridQ.letters.map(l=>W-l.at).sort((a,b)=>a-b), cuts=letterCuts.length>1?letterCuts:[0,W];
    const levelW=Math.max(...marks.map(m=>wide(m.caption,LABEL)))+10;
    const margin={l:levelW+4,r:4,t:16,b:reachOf({inner:cuts.length>2,total:true})+axisReach({bubbles:true,stagger:true})+4};
    const field={...FIELD,y0:FIELD.y0+6};
    const fw=field.x1-field.x0, fh=field.y1-field.y0;
    const n=ferroSheets.scaleFor([hi-lo,zhi-zlo],[fw,fh],margin), s=1000/n;
    const x0=field.x0+(fw-((hi-lo)*s+margin.l+margin.r))/2+margin.l, y0=field.y0+(fh-((zhi-zlo)*s+margin.t+margin.b))/2+margin.t;
    const U=u=>x0+(u-lo)*s, X=y=>U(W-y), Y=z=>y0+(zhi-z)*s;
    const legend=['concrete','insulation','terrain','steel','dim','level','axis'];
    const {page,p}=sheetPage(sheet,{scale:'1:'+n,legend});
    p.text(field.x0,FIELD.y0+3,'Sett mot bakre gavl'+(several?' · snittet viser bare '+mainPart.name.toLowerCase():''),8,regular,muted);
    paintSection(page,items,X,Y,s);
    // Level marks on the left, their witness lines from the outer wall face.
    levelColumn(p,marks.map(m=>({y:Y(m.z),caption:m.caption,from:X(W+ferroSection.WALL)})),U(lo)-2,-1);
    // The chain under the section: the column lines across, then the whole width; the axes' bubbles under it.
    const foot=Y(zlo);
    const end=chainSide(p,'bottom',{cuts,inner:cuts.length>2,total:true},{at:U,edge:foot,from:()=>foot});
    const letters=gridQ.letters.map(l=>({u:W-l.at,label:l.label})).sort((a,b)=>a.u-b.u);
    const pos=letters.map(l=>U(l.u)), {r,rows}=ferroSheets.bubbleLayout(pos), pitch=2*r+.6;
    letters.forEach((l,i)=>{
      const cy=end+1+r+rows[i]*pitch;
      p.line(pos[i],end-.6,pos[i],cy-r,PEN.axis*mm,[6,1.2,.6,1.2],AXIS);
      p.circle(pos[i],cy,r,white,ink,.18);
      p.centred(pos[i],cy,l.label,r<3?6:7.5,bold);
    });
    // The clear height under the roof steel near Langside A.
    const clear=ferroSection.clearHeight(q);
    if(clear>0) {
      const ux=U(Math.min(1.6,W*.12)), a=Y(0), b=Y(clear);
      p.line(ux,a,ux,b,DIM);
      for(const t of [a,b]) p.line(ux-1,t+1,ux+1,t-1,TICK);
      p.centred(ux+1.2+tall(DSIZE)/2,(a+b)/2,'Fri høyde ca. '+num(Math.round(clear*10)/10)+' m',DSIZE,regular,ink,{up:true});
    }
    // The roof pitch over each slope: the angle and a small triangle with its hypotenuse along the roof.
    if(q.roof!=='flat' && rise>.01) {
      const pitch='Takvinkel '+fmt.format(Math.round(ferroRooms.pitchOf(q)*10)/10)+'°';
      const slopes=q.roof==='gable'?[[0,W/2],[W/2,W]]:[[0,W]];
      for(const [ya,yb] of slopes) {
        const ym=(ya+yb)/2, cx=X(ym), cy=Y(ferroSection.roofAt(q,ym)+ferroSection.ROOF)-5;
        const k=(Y(ferroSection.roofAt(q,yb))-Y(ferroSection.roofAt(q,ya)))/(X(yb)-X(ya)), L=6;
        // k: paper slope (mm down per mm right); the triangle's vertical leg stands at its high end.
        const left=[cx-L,cy], right=[cx+L,cy];
        const highRight=k<0, rise2=Math.abs(k)*2*L;
        const apex=highRight?[right[0],cy-rise2]:[left[0],cy-rise2];
        p.line(left[0],cy,right[0],cy,PEN.thin*mm);
        p.line(apex[0],apex[1],apex[0],cy,PEN.thin*mm);
        p.line(highRight?left[0]:right[0],cy,apex[0],apex[1],PEN.thin*mm);
        p.centred(cx,cy-rise2-2.2,pitch,DSIZE);
      }
    }
  }
  // The primitives of a section on paper: X(y), Y(z) give mm. Cut parts are filled white and hatched, then outlined.
  function paintSection(page,items,X,Y,s) {
    const r=v=>Math.round(v*100)/100, PX=([y,z])=>[r(toX(X(y))),r(toY(Y(z)))];
    const ops=[];
    const trace=(pts,closed)=>{
      const q=pts.map(PX);
      ops.push(lib.moveTo(...q[0]));
      for(const v of q.slice(1)) ops.push(lib.lineTo(...v));
      if(closed) ops.push(lib.closePath());
    };
    const strokeOf=(pen,colour=[.11,.20,.32])=>[lib.setStrokingRgbColor(...colour),lib.setLineWidth(r(PEN[pen]*mm)),lib.setDashPattern(pen==='hidden'?[3*mm,1.5*mm]:[],0)];
    const clipTo=(pts,draw)=>{ops.push(lib.pushGraphicsState());trace(pts,true);ops.push(lib.clip(),lib.endPath());draw();ops.push(lib.popGraphicsState());};
    // Hatch lines in paper mm.
    const seg=(a,b)=>{ops.push(lib.moveTo(r(toX(a[0])),r(toY(a[1]))),lib.lineTo(r(toX(b[0])),r(toY(b[1]))));};
    const hatchLines=()=>ops.push(lib.setStrokingRgbColor(.42,.48,.56),lib.setLineWidth(r(HATCH*mm)),lib.setDashPattern([],0));
    function hatch(it) {
      const mmPts=it.points.map(([y,z])=>[X(y),Y(z)]);
      const xs=mmPts.map(v=>v[0]), ys=mmPts.map(v=>v[1]);
      const bx0=Math.min(...xs), bx1=Math.max(...xs), by0=Math.min(...ys), by1=Math.max(...ys);
      if(it.hatch==='concrete') clipTo(it.points,()=>{
        hatchLines();
        const h=by1-by0;
        for(let c=bx0-h;c<bx1;c+=1.3) seg([c,by1],[c+h,by0]);
        ops.push(lib.stroke());
      });
      else if(it.hatch==='insulation' && it.axis) {
        const t=it.thick*s;
        if(t<.6) return;
        const [a,b]=it.axis.map(([y,z])=>[X(y),Y(z)]), len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len<.5) return;
        const d=[(b[0]-a[0])/len,(b[1]-a[1])/len], nrm=[-d[1],d[0]], step=Math.max(.5,t*.55), amp=t*.42;
        clipTo(it.points,()=>{
          hatchLines();
          let prev=null;
          for(let k=0,l=-step;l<=len+step;k++,l+=step) {
            const sgn=k%2?1:-1, pt=[a[0]+d[0]*l+nrm[0]*amp*sgn,a[1]+d[1]*l+nrm[1]*amp*sgn];
            if(prev) seg(prev,pt);
            prev=pt;
          }
          ops.push(lib.stroke());
        });
      }
    }
    ops.push(lib.pushGraphicsState(),lib.setLineJoin(1),lib.setLineCap(0));
    const order=[...items.filter(it=>it.fill),...items.filter(it=>!it.fill && it.pen!=='cut'),...items.filter(it=>!it.fill && it.pen==='cut')];
    for(const it of order) {
      const closed=it.type==='poly';
      if(it.fill) {ops.push(lib.setFillingRgbColor(1,1,1));trace(it.points,true);ops.push(lib.fill());}
      if(it.hatch && it.hatch!=='earth') hatch(it);
      ops.push(...strokeOf(it.pen));
      trace(it.points,closed);
      ops.push(lib.stroke());
      if(it.hatch==='earth') {
        // Short 45° tufts under the terrain line.
        const [a,b]=it.points.map(([y,z])=>[X(y),Y(z)]), from=Math.min(a[0],b[0]), to=Math.max(a[0],b[0]);
        hatchLines();
        for(let x=from+.6;x<to-.6;x+=1.8) seg([x+.9,a[1]],[x,a[1]+.9]);
        ops.push(lib.stroke());
      }
    }
    ops.push(lib.popGraphicsState());
    page.pushOperators(...ops);
  }

  // 3D views ------------------------------------------------------------------------------------------------------
  // Drawn once to find its size on paper, then again so the panel joints are thinned to what reads at that size.
  function picture(descriptor,field) {
    let d=render(descriptor,'volume'), at=fit(d,field);
    d=render({...descriptor,inkPt:at.k},'volume');at=fit(d,field);
    return {d,at};
  }
  // The parts with their sizes and roof levels, as a small table under the perspective.
  function partsTable(p,x,y,w) {
    const rows=parts.filter(q=>q.rect);
    p.text(x,y,'BYGNINGSDELER',8,bold);p.line(x,y+2,x+w,y+2,.5);
    const cols=[0,.3,.55,.72].map(v=>x+v*w);
    ['Del','L × B × H','Tak','Øverste kote'].forEach((t,i)=>p.text(cols[i],y+6.5,t,7,regular,muted));
    rows.forEach((q,i)=>{
      const yy=y+11.5+i*5, top=roofLevels(q).at(-1);
      p.text(cols[0],yy,q.name,8,regular,q.existing?muted:ink);
      p.text(cols[1],yy,[q.length,q.width,q.height].map(num).join(' × ')+' m',8);
      p.text(cols[2],yy,{gable:'Saltak',mono:'Pulttak',flat:'Flatt tak'}[q.roof] || '',8);
      p.text(cols[3],yy,top[0]+' '+levelText(top[1]),8);
      p.line(x,yy+1.6,x+w,yy+1.6,.3,null,faint);
    });
    return 11.5+rows.length*5;
  }
  // Rooms and mezzanines of the open model, named beside the picture with leaders to their tops.
  function openLabels(p,d,at,field) {
    const g=d.map?.global;if(!g) return;
    const items=[];
    for(const q of parts) {
      if(q.existing || !q.rect) continue;
      const m={...q,rooms:q.rooms || []};
      for(const r of m.rooms) {
        if(r.level==='loft' && q.roof!=='gable') continue;
        const z0=ferroRooms.floorHeight(m,r.level,r), z=r.level==='deck' || r.level==='loft'?z0:z0+ferroRooms.roomHeight(m,r);
        const [cx,cy]=toGlobal(q,[r.x+r.w/2,r.y+r.d/2]);
        const [x,y]=onPaper(at,g(cx,cy,z));
        const where=r.level==='deck'?'dekke '+levelText(z0):ferroRooms.titles[r.level];
        items.push({x,y,name:ferroRooms.label(r),sub:where+' · '+num(r.w)+' × '+num(r.d)+' m'});
      }
    }
    const mid=(field.x0+field.x1)/2, size=7, rowH=tall(size)+tall(6)+2.2;
    for(const side of [-1,1]) {
      const list=items.filter(it=>side<0?it.x<mid:it.x>=mid);
      if(!list.length) continue;
      const ys=ferroSheets.spread(list.map(it=>({at:it.y,size:rowH})),1.2,field.y0,field.y1);
      const colX=side<0?field.x0:field.x1;
      list.forEach((it,i)=>{
        const ty=ys[i], w=Math.max(wide(it.name,size,bold),wide(it.sub,6));
        const tx=side<0?colX:colX-w, near=side<0?colX+w+1.5:colX-w-1.5;
        p.text(tx,ty-rowH/2+tall(size)+.4,it.name,size,bold);
        p.text(tx,ty+rowH/2-1,it.sub,6,regular,muted);
        p.line(near,ty,near+side*-4,ty,WITNESS*1.4);
        p.line(near+side*-4,ty,it.x,it.y,WITNESS*1.4);
        p.box(it.x-.6,it.y-.6,1.2,1.2,ink);
      });
    }
  }

  // Content -----------------------------------------------------------------------------------------------------
  const levels=ferroSheets.levels(model);
  const hasRooms=parts.some(q=>!q.existing && (q.rooms || []).some(r=>r.level!=='loft' || q.roof==='gable'));
  // The summary: the table of areas and openings to the right of the picture, the notes under it; what does not fit
  // flows on in two columns on «Oppsummering, fortsetter».
  const rowsOf=ferroSheets.table(model), notes=ferroSheets.sheetNotes(review.hints || []);
  const LEAD=5.4, HINT=4.6, COL=242;
  const rowHeights=rowsOf.map(r=>r.part?LEAD+1.4:LEAD);
  const hintLines=w=>notes.map(h=>ferroSheets.wrap(safe(regular,h),w*mm,v=>regular.widthOfTextAtSize(v,9.5)));
  const firstHints=hintLines(164);
  const tableSlots=ferroSheets.flow(rowHeights,[COL-10,COL]);
  const hintSlots=ferroSheets.flow(firstHints.map(l=>l.length*HINT+1.6),[281-157-6,COL]);
  const restRows=rowsOf.slice(tableSlots[0]?.[1] ?? 0);
  const restHints=notes.slice(hintSlots[0]?.[1] ?? 0);
  const more=[];
  if(restRows.length) more.push({head:'Areal og åpninger, fortsetter'},...restRows.map(r=>({row:r})));
  if(restHints.length) more.push({head:'Merknader, fortsetter'},...hintLines(140).slice(notes.length-restHints.length).map(lines=>({hint:lines})));
  const moreHeight=it=>it.head?9:it.row?LEAD:it.hint.length*HINT+1.6;
  const moreSlots=more.length?ferroSheets.flow(more.map(moreHeight),[COL]):[];
  // The written description: the sketch summary, the comment and the attached drawings, in two columns.
  const attachmentNames=[];
  for(const file of files) {
    let name=file.name;
    for(let i=2;attachmentNames.includes(name);i++) name=i+'-'+file.name;
    attachmentNames.push(name);
  }
  // In sections: the building part by part, what is asked for, the visitor's comment (always last in the summary) and
  // the attachments. Equal openings are one line; the line that starts a part is its sub-heading.
  const raw=brief.split(/\r?\n/).map(plainText), at=raw.findIndex(l=>l.startsWith('Kommentar: '));
  const comment=at<0?[]:[raw[at].slice('Kommentar: '.length),...raw.slice(at+1)];
  const described=ferroSheets.groupOpenings(at<0?raw:raw.slice(0,at));
  const asked=described.filter(l=>l.startsWith('Forespørsel: ')).map(l=>l.slice('Forespørsel: '.length));
  const sections=[['Beskrivelse',described.filter(l=>!l.startsWith('Forespørsel: '))],['Forespørsel',asked],['Kommentar',comment],
    ['Vedlagte originaltegninger',attachmentNames]].filter(([,lines])=>lines.some(l=>l.trim()));
  const TEXT=9.5, TLEAD=4.9, TCOL=281-38, TW=146;
  const partLine=/^(Hovedbygg|Tilbygg|Del \d+|Eksisterende bygg) · /;
  const measureText=(size,font=regular)=>v=>fits(font,v)?font.widthOfTextAtSize(v,size):v.length*size*.6;
  const textLines=sections.flatMap(([title,lines],i)=>[{head:title,first:!i},
    ...lines.flatMap(line=>{
      if(!line.trim()) return [{text:''}];
      const sub=partLine.test(line) && several, indent=/^\s/.test(line)?4:0;
      // A part's heading is set in bold over the first of its lines; the rest of a long heading follows in plain text.
      const lines=ferroSheets.wrap(line.trim(),(TW-indent)*mm,measureText(TEXT,sub?bold:regular));
      return lines.map((text,k)=>({text,sub:sub && !k,indent}));
    })]);
  const lineHeight=l=>l.head?(l.first?7:11):l.sub?TLEAD+2.4:TLEAD;
  // Two even columns: the text is split near its middle, never right after a heading.
  const total=textLines.reduce((n,l)=>n+lineHeight(l),0);
  // The first column ends before the part heading or section heading nearest the middle, when one is close to it.
  let firstCol=total<=TCOL*.35?TCOL:Math.min(TCOL,total/2+TLEAD);
  {
    let y=0, best=null;
    textLines.forEach((l,i)=>{if(i && (l.head || l.sub) && Math.abs(y-total/2)<total*.2 && y<=TCOL && (!best || Math.abs(y-total/2)<Math.abs(best-total/2))) best=y;y+=lineHeight(l);});
    if(best && total>TCOL*.35) firstCol=best+.01;
  }
  const textSlots=ferroSheets.flow(textLines.map(lineHeight),[firstCol,TCOL]);
  for(const slot of textSlots) while(slot[1]-slot[0]>1 && (textLines[slot[1]-1].head || textLines[slot[1]-1].sub)) {
    const next=textSlots[textSlots.indexOf(slot)+1];if(!next) break;slot[1]--;next[0]--;
  }
  const facadeSheets=facadeGroups.map(g=>g.walls);
  const sheets=ferroSheets.list({summaryPages:1+Math.ceil(moreSlots.length/2),levels,section:hasSection,facades:facadeSheets,open:hasRooms,textPages:Math.max(1,Math.ceil(textSlots.length/2))});
  const summaryField={x0:FIELD.x0,y0:FIELD.y0+2,x1:196,y1:140};

  for(const sheet of sheets) {
    if(sheet.kind==='summary' && sheet.page===0) {
      const {d,at}=picture({view:'volume',layer:'drawing',annotate:false},summaryField);
      const {page,p}=sheetPage(sheet,{legend:[...d.legend].filter(k=>!['dim','level','junction'].includes(k))});
      paint(page,d.items,at);
      const tx=205,tw=124;
      p.text(tx,32,'AREAL OG ÅPNINGER',9,bold);p.line(tx,35,tx+tw,35);
      let y=41;
      for(const r of rowsOf.slice(...(tableSlots[0] || [0,0]))) {
        if(r.part) y+=1.4;
        const size=r.depth?8.5:9.5,font=r.head || r.part?bold:regular,color=r.depth>1?muted:ink;
        p.text(tx+r.depth*4,y,r.label,size,font,color);p.right(tx+tw,y,r.value,size,font,color);
        p.line(tx,y+1.8,tx+tw,y+1.8,r.part?.5:.3,null,r.part?muted:faint);
        y+=LEAD;
      }
      if(restRows.length) p.text(tx,y+2,'Fortsetter på '+ferroSheets.number('summary',2)+'.',8,regular,muted);
      const hx=26,hw=168;
      let hy=148;
      p.text(hx,hy,'MERKNADER TIL TILBUDET'+(notes.length?' · '+notes.length:''),9,bold);p.line(hx,hy+3,hx+hw,hy+3);
      hy+=9;
      if(!notes.length) p.text(hx,hy,'Ingen merknader',10);
      for(const lines of firstHints.slice(...(hintSlots[0] || [0,0]))) {
        p.text(hx,hy,'•',9.5);
        for(const line of lines) {p.text(hx+4,hy,line,9.5);hy+=HINT;}
        hy+=1.6;
      }
      if(restHints.length) p.text(hx,Math.min(hy,279),'Fortsetter på '+ferroSheets.number('summary',2)+'.',8,regular,muted);
    } else if(sheet.kind==='summary') {
      const {p}=sheetPage(sheet);
      moreSlots.slice((sheet.page-1)*2,(sheet.page-1)*2+2).forEach(([a,b],c)=>{
        const x=c?183:26, w=146;
        let y=38;
        for(const it of more.slice(a,b)) {
          if(it.head) {y+=it===more[a]?0:3;p.text(x,y,it.head.toUpperCase(),9,bold);p.line(x,y+3,x+w,y+3);y+=6;continue;}
          if(it.row) {
            const r=it.row,size=r.depth?8.5:9.5,font=r.head || r.part?bold:regular,color=r.depth>1?muted:ink;
            p.text(x+r.depth*4,y,r.label,size,font,color);p.right(x+w,y,r.value,size,font,color);
            p.line(x,y+1.8,x+w,y+1.8,.3,null,faint);y+=LEAD;continue;
          }
          p.text(x,y,'•',9.5);
          for(const line of it.hint) {p.text(x+4,y,line,9.5);y+=HINT;}
          y+=1.6;
        }
      });
    } else if(sheet.kind==='plan') planSheet(sheet);
    else if(sheet.kind==='section') sectionSheet(sheet);
    else if(sheet.kind==='facade') facadeSheet(sheet,facadeGroups[sheets.filter(s=>s.kind==='facade').indexOf(sheet)]);
    else if(sheet.kind==='perspective') {
      const tableH=11.5+parts.filter(q=>q.rect).length*5;
      const field={...FIELD,y1:FIELD.y1-tableH-8};
      const {d,at}=picture({view:'volume',layer:'drawing'},field);
      const {page,p}=sheetPage(sheet,{legend:[...d.legend].filter(k=>!['dim','level','junction'].includes(k))});
      paint(page,d.items,at);
      partsTable(p,FIELD.x0,FIELD.y1-tableH+2,170);
    } else if(sheet.kind==='open') {
      const field={...FIELD,x0:FIELD.x0+50,x1:FIELD.x1-50};
      const {d,at}=picture({view:'volume',layer:'open'},field);
      const {page,p}=sheetPage(sheet,{legend:[...d.legend]});
      paint(page,d.items,at);
      openLabels(p,d,at,FIELD);
    } else {
      const {page,p}=sheetPage(sheet);
      const columns=textSlots.slice(sheet.page*2,sheet.page*2+2);
      for(const [c,[a,b]] of columns.entries()) {
        const x=c?183:26;
        let y=38;
        for(const [n,item] of textLines.slice(a,b).entries()) {
          if(item.head) {y+=n?4:0;p.text(x,y,item.head.toUpperCase(),9,bold);p.line(x,y+2.5,x+TW,y+2.5);y+=7;continue;}
          if(item.sub) {y+=2.4;p.text(x,y,item.text,TEXT,bold);y+=TLEAD;continue;}
          const line=item.text;
          if(line) {
            if(fits(regular,line)) p.text(x+item.indent,y,line,TEXT);
            else {
              // A line with characters the standard font lacks (emoji and the like) is set as a picture of its text.
              const width=TW*mm, strip=canvas(Math.ceil(width*3),Math.ceil(TLEAD*mm*3)), ctx=strip.getContext('2d');
              ctx.scale(3,3);ctx.font=TEXT+'px Arial';ctx.fillStyle='#1c3452';ctx.fillText(line,0,TEXT);
              page.drawImage(await png(strip),{x:toX(x),y:toY(y)-TLEAD*mm+TEXT,width,height:TLEAD*mm});
            }
          }
          y+=TLEAD;
        }
      }
    }
  }
  for(const [i,file] of files.entries()) await pdf.attach(await file.arrayBuffer(),attachmentNames[i],{mimeType:file.type || 'application/octet-stream'});
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
