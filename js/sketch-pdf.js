// The printed sketch. Every page is the same A3 drawing sheet: a frame with Ferro's title block on the right.
// Every drawing is vector line work in dark ink, made by the editor's own drawing code (js/sketch-drawing.js, model.ink)
// and copied into the PDF shape by shape, so the text stays text and the file stays small.

// The parts that need no browser: the sheet list and its drawing numbers, the choice of scale, and flowing
// long tables over several columns and sheets.
const ferroSheets=(()=>{
  // Standard scales, finest first.
  const SCALES=[50,100,200,250,500,1000,2000];
  // The finest standard scale 1:N at which a drawing of [width, height] metres fits a field of [width, height] mm.
  function scaleFor(metres,field) {
    for(const n of SCALES) if(metres[0]*1000/n<=field[0]+1e-9 && metres[1]*1000/n<=field[1]+1e-9) return n;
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
  // One series of drawing numbers per kind of sheet; the sheets of a kind are numbered 01, 02 … in reading order.
  const SERIES={summary:'00',plan:'10',facade:'20',section:'30',steel:'40',perspective:'90',open:'91',text:'99'};
  const number=(kind,i)=>'F-'+SERIES[kind]+'.'+String(i).padStart(2,'0');
  // The sheets of a sketch in reading order, each {kind, title, no, sheet, of, …}.
  // levels: [{level, title}] for the plans; facades: groups of [{wall, title}] that share a sheet.
  function list({summaryPages=1,levels=[{level:'ground',title:'1. etasje'}],facades=[],perspective=true,open=true,textPages=1}={}) {
    const out=[], add=(kind,title,extra={})=>{
      const i=out.filter(s=>s.kind===kind).length+1;
      out.push({kind,title,no:number(kind,i),...extra});
    };
    for(let i=0;i<summaryPages;i++) add('summary',i?'Oppsummering, fortsetter':'Oppsummering',{page:i});
    for(const l of levels) add('plan','Plan · '+l.title,{level:l.level});
    for(const group of facades) add('facade',group.length>1?'Fasader · '+group.map(f=>f.title).join(' og '):'Fasade · '+group[0].title,{walls:group.map(f=>f.wall)});
    if(perspective) add('perspective','Perspektiv');
    if(open) add('open','Åpen modell');
    for(let i=0;i<textPages;i++) add('text',i?'Prosjektopplysninger, fortsetter':'Prosjektopplysninger',{page:i});
    out.forEach((s,i)=>{s.sheet=i+1;s.of=out.length;});
    return out;
  }
  // The plans the sketch needs: 1. etasje always, then every level that has rooms in a new part.
  function levels(model) {
    return ferroRooms.order.filter(level=>level==='ground' || [model,...(model.bodies || [])].some(m=>!m.existing && ferroRooms.levels(m,m.rooms || []).includes(level)))
      .map(level=>({level,title:ferroRooms.titles[level]}));
  }
  return {SCALES,scaleFor,flow,wrap,number,list,levels};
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
    const base={stroke:width>0?stroke:null,width,dash,cap:attr(n,'stroke-linecap') || ''};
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
  const {PDFDocument,StandardFonts,rgb}=lib;
  const pdf=await PDFDocument.create();
  pdf.setTitle('Ferro · Byggskisse');
  pdf.setAuthor('Ferro Stålentreprenør');
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.11,.20,.32), muted=rgb(.30,.40,.50), faint=rgb(.78,.83,.88), white=rgb(1,1,1);
  const fmt=new Intl.NumberFormat('nb-NO',{maximumFractionDigits:2});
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
  const plainText=value=>String(value).replace(/[\u0000-\u001f]/g,' ').replace(/\u2212/g,'–').replace(/[\u202f\u2009\u00a0]/g,' ');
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

  // Drawings ------------------------------------------------------------------------------------------------
  // Text and line weights on paper do not follow the drawing's scale: drawing units give points by fixed factors.
  const FONT=.7, LINE=.55, DASH=.8;
  function render(descriptor,view) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 720 440');
    const legend=new Set();
    const result=drawFerroSketch(svg,{...model,...descriptor,ink:true,legend,showAxes:false,section:'all',scene:false,measurements:false,selection:null,frameLock:null},view,angle);
    return {items:ferroInkShapes(svg),legend,unitsPerM:result?.scale || 1};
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
  // Fits a drawing into a field (mm). With scales, the finest standard scale it fits at; otherwise as large as it fits.
  function fit(drawing,field,{scales=null}={}) {
    const fw=(field.x1-field.x0)*mm, fh=(field.y1-field.y0)*mm;
    const sized=k=>{const b=extent(drawing.items,k);return {k,b,w:b.x1-b.x0,h:b.y1-b.y0};};
    let s;
    if(scales) {
      for(const n of scales) {s=sized(1000/n/drawing.unitsPerM*mm);s.n=n;if(s.w<=fw && s.h<=fh) break;}
    } else {
      const g=extent(drawing.items.filter(it=>it.type!=='text'),1);
      s=sized(Math.min(fw/Math.max(1,g.x1-g.x0),fh/Math.max(1,g.y1-g.y0)));
      for(let i=0;i<6;i++) {const r=Math.min(fw/s.w,fh/s.h);if(r>.995 && r<1.005) break;s=sized(s.k*Math.min(r,1.5)*.999);}
    }
    // Centre the drawing's whole extent in the field.
    return {...s,dx:toX((field.x0+field.x1)/2)-(s.b.x0+s.b.x1)/2,dy:toY((field.y0+field.y1)/2)-(s.b.y0+s.b.y1)/2};
  }
  // The finest standard scale at which every drawing fits its field, so the sheets of one kind share a scale.
  const commonScale=pairs=>Math.max(...pairs.map(([d,f])=>fit(d,f,{scales:ferroSheets.SCALES}).n));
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
        set('width',r(Math.max(.2,it.width*LINE)),()=>lib.setLineWidth(r(Math.max(.2,it.width*LINE))));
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
    room:['Rom',(x,y,p)=>p.box(x,y-2.2,11,4.4,rgb(.925,.937,.949),ink,.6)],
    above:['Over snittet',(x,y,p)=>p.line(x,y,x+11,y,.6,[3,2])],
    stair:['Trapp',(x,y,p)=>{p.box(x,y-2.2,11,4.4,white,ink,.5);for(let i=1;i<5;i++) p.line(x+i*2.2,y-2.2,x+i*2.2,y+2.2,.35);}],
    existing:['Eksisterende bygg',(x,y,p)=>{p.box(x,y-2.2,11,4.4,rgb(.965,.97,.973),rgb(.55,.6,.64),.5);for(let i=0;i<6;i++) p.line(x+i*2.2,y+2.2,Math.min(x+11,x+i*2.2+4.4),y+2.2-Math.min(4.4,11-i*2.2),.25,null,rgb(.66,.7,.75));}],
    base:[ferroOpenings.base.text,(x,y,p)=>{p.box(x,y-1.6,11,3.2,rgb(.9,.906,.894),rgb(.44,.46,.44),.5);},'Betongbrystning'],
    junction:['Skjøt mellom deler',(x,y,p)=>p.line(x,y,x+11,y,.6,[4,1.5,1,1.5])],
    glass:['Glassfelt',(x,y,p)=>p.box(x,y-1.6,11,3.2,rgb(.84,.92,.97),ink,.4)],
    door:['Dør',(x,y,p)=>p.box(x+3,y-2.6,5,5.2,rgb(.15,.24,.36))],
    gate:['Port',(x,y,p)=>{p.box(x,y-2.6,11,5.2,rgb(.89,.91,.92),ink,.4);for(let i=1;i<4;i++) p.line(x,y-2.6+i*1.3,x+11,y-2.6+i*1.3,.3);}],
    pwindow:['Vindu',(x,y,p)=>{p.line(x,y,x+11,y,3.4,null,rgb(.84,.92,.97));p.line(x,y,x+11,y,.4);}],
    pdoor:['Dør',(x,y,p)=>{p.line(x,y-1.4,x,y+1.4,.8);p.line(x+8,y-1.4,x+8,y+1.4,.8);p.line(x,y,x+3.4,y+2.6,.6);}],
    pgate:['Port',(x,y,p)=>{p.line(x,y-1.4,x,y+1.4,.8);p.line(x+11,y-1.4,x+11,y+1.4,.8);p.line(x,y,x+11,y,.5,[2.5,1.5]);}],
    dim:['Målelinje',(x,y,p)=>{p.line(x,y,x+11,y,.5);for(const t of [x,x+11]) p.line(t-.9,y+.9,t+.9,y-.9,.8);}],
    level:['Kotehøyde',(x,y,p)=>{p.line(x+2,y-1.6,x+11,y-1.6,.6);p.tri(x+3.5,y);}],
  };
  const NOTES={
    summary:['Arealer er beregnet fra skissen.','Kontrollen er automatisk og','erstatter ikke prosjektering.','Mål kontrolleres på stedet.'],
    plan:['Mål i m. Arealer i m².','Romplassering er veiledende.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
    facade:['Mål i m.','Åpninger er vist omtrentlig.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
    perspective:['Ytre mål i mm. Koter i m.','OK ferdig gulv = ±0,000.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
    open:['Veggene er vist åpne, slik','at rom og dekker synes.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
    text:['Teksten er hentet fra skissen','og kommentaren i steg 3.','Grunnlag: kundens byggskisse.','Mål kontrolleres på stedet.'],
  };
  // Drawing helpers in mm on one page.
  function pen(page) {
    const text=(x,y,value,size=9,font=regular,color=ink)=>page.drawText(safe(font,value),{x:toX(x),y:toY(y),size,font,color});
    return {
      text,
      right:(x,y,value,size=9,font=regular,color=ink)=>{const v=safe(font,value);page.drawText(v,{x:toX(x)-font.widthOfTextAtSize(v,size),y:toY(y),size,font,color});},
      line:(x,y,xx,yy,thickness=.65,dash=null,color=ink)=>{if(thickness>0) page.drawLine({start:{x:toX(x),y:toY(y)},end:{x:toX(xx),y:toY(yy)},thickness,color,...(dash?{dashArray:dash.map(v=>v*mm)}:{})});},
      box:(x,y,w,h,color,border=null,borderWidth=0)=>page.drawRectangle({x:toX(x),y:toY(y+h),width:w*mm,height:h*mm,...(color?{color}:{}),...(border?{borderColor:border,borderWidth}:{})}),
      tri:(x,y)=>page.drawSvgPath('M 0 0 L 2 -1.8 L -2 -1.8 Z',{x:toX(x),y:toY(y),scale:mm,color:ink}),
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
    p.line(TB,100,410,100);p.text(339,108,'TEGNFORKLARING',9,bold);
    const keys=Object.keys(LEGEND).filter(k=>legend.includes(k));
    if(!keys.length) p.text(339,116,'Ingen tegning på arket.',8,regular,muted);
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

  // Content -----------------------------------------------------------------------------------------------------
  const levels=ferroSheets.levels(model);
  const walls=ferroOpenings.walls;
  const facadeGroups=[['sideA','sideB'],['front','back']].map(g=>g.map(wall=>({wall,title:walls[wall]})));
  // The summary: the table of areas and openings to the right of the picture, the checks under it; what does not fit
  // flows on in two columns on «Oppsummering, fortsetter».
  const LEAD=5.4, HINT=4.6, COL=242;
  const rowHeights=review.rows.map(()=>LEAD);
  const hintLines=w=>review.hints.map(h=>ferroSheets.wrap(safe(regular,h),w*mm,v=>regular.widthOfTextAtSize(v,9.5)));
  const firstHints=hintLines(164);
  const tableSlots=ferroSheets.flow(rowHeights,[COL-10,COL]);
  const hintSlots=ferroSheets.flow(firstHints.map(l=>l.length*HINT+1.6),[281-157-6,COL]);
  const restRows=review.rows.slice(tableSlots[0]?.[1] ?? 0);
  const restHints=review.hints.slice(hintSlots[0]?.[1] ?? 0);
  const more=[];
  if(restRows.length) more.push({head:'Areal og åpninger, fortsetter'},...restRows.map(r=>({row:r})));
  if(restHints.length) more.push({head:'Kontroll, fortsetter'},...hintLines(140).slice(review.hints.length-restHints.length).map(lines=>({hint:lines})));
  const moreHeight=it=>it.head?9:it.row?LEAD:it.hint.length*HINT+1.6;
  const moreSlots=more.length?ferroSheets.flow(more.map(moreHeight),[COL]):[];
  // The written description: the sketch summary, the comment and the attached drawings, in two columns.
  const attachmentNames=[];
  for(const file of files) {
    let name=file.name;
    for(let i=2;attachmentNames.includes(name);i++) name=i+'-'+file.name;
    attachmentNames.push(name);
  }
  // In sections: the building, what is asked for, the visitor's comment (always last in the summary) and the attachments.
  const raw=brief.split(/\r?\n/).map(plainText), at=raw.findIndex(l=>l.startsWith('Kommentar: '));
  const comment=at<0?[]:[raw[at].slice('Kommentar: '.length),...raw.slice(at+1)];
  const described=at<0?raw:raw.slice(0,at);
  const asked=described.filter(l=>l.startsWith('Forespørsel: ')).map(l=>l.slice('Forespørsel: '.length));
  const sections=[['Beskrivelse',described.filter(l=>!l.startsWith('Forespørsel: '))],['Forespørsel',asked],['Kommentar',comment],
    ['Vedlagte originaltegninger',attachmentNames]].filter(([,lines])=>lines.some(l=>l.trim()));
  const TEXT=10, TLEAD=5.2, TCOL=281-38;
  const measureText=v=>fits(regular,v)?regular.widthOfTextAtSize(v,TEXT):v.length*TEXT*.6;
  const textLines=sections.flatMap(([title,lines],i)=>[{head:title,first:!i},
    ...lines.flatMap(line=>line.trim()?ferroSheets.wrap(line,140*mm,measureText).map(text=>({text})):[{text:''}])]);
  const textSlots=ferroSheets.flow(textLines.map(l=>l.head?(l.first?7:11):TLEAD),[TCOL]);
  // The drawings, made once and fitted to their fields.
  const summaryPicture=render({view:'volume',layer:'drawing',annotate:false},'volume');
  let plans=levels.map(l=>({...l,drawing:render({view:'plan',level:l.level},'plan')}));
  const facades=facadeGroups.map(group=>group.map(f=>({...f,drawing:render({view:'facade',elevationWall:f.wall},'facade')})));
  const perspective=render({view:'volume',layer:'drawing'},'volume');
  const open=render({view:'volume',layer:'open'},'volume');
  const sheets=ferroSheets.list({summaryPages:1+Math.ceil(moreSlots.length/2),levels,facades:facadeGroups,textPages:Math.max(1,Math.ceil(textSlots.length/2))});
  const planScale=plans.length?commonScale(plans.map(q=>[q.drawing,FIELD])):100;
  // Once the scale is known the plans are drawn again, so room names are fitted to the size they print at.
  const inkPt=d=>1000/planScale/d.unitsPerM*mm;
  plans=plans.map(q=>({...q,drawing:render({view:'plan',level:q.level,inkPt:inkPt(q.drawing)},'plan')}));
  // Two facades share a sheet: one above the other, or side by side when that gives the finer scale.
  const gap=8, head=7;
  const halves={
    stacked:[{...FIELD,y1:(FIELD.y0+FIELD.y1-gap)/2},{...FIELD,y0:(FIELD.y0+FIELD.y1+gap)/2}],
    beside:[{...FIELD,x1:(FIELD.x0+FIELD.x1-gap)/2},{...FIELD,x0:(FIELD.x0+FIELD.x1+gap)/2}],
  };
  const drawingField=f=>({...f,y0:f.y0+head});
  const facadeLayout={};
  for(const name of ['stacked','beside']) facadeLayout[name]=commonScale(facades.flatMap(g=>g.map((f,i)=>[f.drawing,drawingField(halves[name][i])])));
  const facadeArrangement=facadeLayout.beside<facadeLayout.stacked?'beside':'stacked';
  const facadeScale=facadeLayout[facadeArrangement];
  // Drawn again at that scale, so texts set beside the walls (the base wall's level marks) are sized as they print.
  for(const group of facades) for(const f of group) f.drawing=render({view:'facade',elevationWall:f.wall,inkPt:1000/facadeScale/f.drawing.unitsPerM*mm},'facade');
  const summaryField={x0:FIELD.x0,y0:FIELD.y0,x1:198,y1:142};

  for(const sheet of sheets) {
    if(sheet.kind==='summary' && sheet.page===0) {
      const {page,p}=sheetPage(sheet,{legend:[...summaryPicture.legend].filter(k=>!['dim','level'].includes(k))});
      paint(page,summaryPicture.items,fit(summaryPicture,summaryField));
      const tx=205,tw=124;
      p.text(tx,32,'AREAL OG ÅPNINGER',9,bold);p.line(tx,35,tx+tw,35);
      let y=41;
      for(const r of review.rows.slice(...(tableSlots[0] || [0,0]))) {
        const size=r.depth?8.5:9.5,font=r.depth?regular:bold,color=r.depth?muted:ink;
        p.text(tx+r.depth*4,y,r.label,size,font,color);p.right(tx+tw,y,r.value,size,font,color);
        p.line(tx,y+1.8,tx+tw,y+1.8,.3,null,faint);
        y+=LEAD;
      }
      if(restRows.length) p.text(tx,y+2,'Fortsetter på '+ferroSheets.number('summary',2)+'.',8,regular,muted);
      const hx=26,hw=168;
      let hy=148;
      p.text(hx,hy,'KONTROLL'+(review.hints.length?' · '+review.hints.length+' merknad'+(review.hints.length===1?'':'er'):''),9,bold);p.line(hx,hy+3,hx+hw,hy+3);
      hy+=9;
      if(!review.hints.length) p.text(hx,hy,'Ingen merknader',10);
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
            const r=it.row,size=r.depth?8.5:9.5,font=r.depth?regular:bold,color=r.depth?muted:ink;
            p.text(x+r.depth*4,y,r.label,size,font,color);p.right(x+w,y,r.value,size,font,color);
            p.line(x,y+1.8,x+w,y+1.8,.3,null,faint);y+=LEAD;continue;
          }
          p.text(x,y,'•',9.5);
          for(const line of it.hint) {p.text(x+4,y,line,9.5);y+=HINT;}
          y+=1.6;
        }
      });
    } else if(sheet.kind==='plan') {
      const plan=plans.find(q=>q.level===sheet.level);
      const {page}=sheetPage(sheet,{scale:'1:'+planScale,legend:[...plan.drawing.legend]});
      paint(page,plan.drawing.items,fit(plan.drawing,FIELD,{scales:[planScale]}));
    } else if(sheet.kind==='facade') {
      const group=facades[sheets.filter(s=>s.kind==='facade').indexOf(sheet)];
      const {page,p}=sheetPage(sheet,{scale:'1:'+facadeScale,legend:[...new Set(group.flatMap(f=>[...f.drawing.legend]))]});
      group.forEach((f,i)=>{
        const half=halves[facadeArrangement][i];
        p.text(half.x0,half.y0+3,('Fasade · '+f.title).toUpperCase(),9,bold);
        p.text(half.x0+bold.widthOfTextAtSize(safe(bold,('Fasade · '+f.title).toUpperCase()),9)/mm+4,half.y0+3,'1:'+facadeScale,8,regular,muted);
        paint(page,f.drawing.items,fit(f.drawing,drawingField(half),{scales:[facadeScale]}));
      });
    } else if(sheet.kind==='perspective' || sheet.kind==='open') {
      const drawing=sheet.kind==='open'?open:perspective;
      const {page}=sheetPage(sheet,{legend:[...drawing.legend]});
      paint(page,drawing.items,fit(drawing,FIELD));
    } else {
      const {page,p}=sheetPage(sheet);
      const columns=textSlots.slice(sheet.page*2,sheet.page*2+2);
      for(const [c,[a,b]] of columns.entries()) {
        const x=c?183:26;
        let y=38;
        for(const [n,item] of textLines.slice(a,b).entries()) {
          if(item.head) {y+=n?4:0;p.text(x,y,item.head.toUpperCase(),9,bold);p.line(x,y+2.5,x+146,y+2.5);y+=7;continue;}
          const line=item.text;
          if(line) {
            if(fits(regular,line)) p.text(x,y,line,TEXT);
            else {
              // A line with characters the standard font lacks (emoji and the like) is set as a picture of its text.
              const width=146*mm, strip=canvas(Math.ceil(width*3),Math.ceil(TLEAD*mm*3)), ctx=strip.getContext('2d');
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
