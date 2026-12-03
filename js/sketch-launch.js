// The card that opens the sketch tool. At rest it shows an empty plot; while the pointer
// (or keyboard focus) is on it, a building is raised on the plot: footprint, steel frame,
// cladding. Each visit shows the next building. Without hover the build plays once.
(() => {
  const card=document.querySelector('[data-sketch-launch]'), svg=card && card.querySelector('[data-launch-art]');
  if(!svg) return;
  const NS='http://www.w3.org/2000/svg';
  const A=-.64, TILT=.38, K=Math.sqrt(1-TILT*TILT), c=Math.cos(A), s=Math.sin(A);
  const proj=(x,y,z=0)=>[x*c-y*s,(x*s+y*c)*TILT-z*K];
  // The plot is the same in every picture, so the buildings read as different sizes.
  const PLOT={l:48,w:28};
  const BUILDINGS=[
    {label:'Lager · 20 × 40 m',l:40,w:20,h:6.4,rise:2.8,roof:'gable',gate:[4.5,4.4]},
    {label:'Verksted · 15 × 24 m',l:24,w:15,h:5.2,rise:1.9,roof:'mono',gate:[4,4]},
    {label:'Landbruk · 18 × 30 m',l:30,w:18,h:5.6,rise:3.1,roof:'gable',gate:[4.2,4.2]}
  ];
  const REST='Hva skal stå her?';
  const el=(parent,tag,attrs={},text)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);if(text!==undefined) n.textContent=text;parent.append(n);return n;};
  const pts=list=>list.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
  const path=list=>'M'+list.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L');

  function draw(svg) {
    svg.replaceChildren();
    // Fit the plot (and the tallest building on it) into the picture.
    const ox=b=>(PLOT.l-b.l)/2, oy=b=>(PLOT.w-b.w)/2;
    const all=[[0,0,0],[PLOT.l,0,0],[0,PLOT.w,0],[PLOT.l,PLOT.w,0]].map(p=>proj(...p));
    for(const b of BUILDINGS) for(const x of [0,b.l]) for(const y of [0,b.w/2,b.w]) all.push(proj(ox(b)+x,oy(b)+y,b.h+b.rise));
    const xs=all.map(p=>p[0]), ys=all.map(p=>p[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const VW=320,VH=150,pad=6;
    const k=Math.min((VW-2*pad)/(maxX-minX),(VH-2*pad)/(maxY-minY));
    const dx=(VW-(maxX-minX)*k)/2-minX*k, dy=VH-pad-maxY*k;
    const P=(x,y,z=0)=>{const p=proj(x,y,z);return [p[0]*k+dx,p[1]*k+dy];};
    svg.setAttribute('viewBox','0 0 '+VW+' '+VH);

    const plot=[P(0,0),P(PLOT.l,0),P(PLOT.l,PLOT.w),P(0,PLOT.w)];
    el(svg,'polygon',{class:'plot',points:pts(plot)});
    for(const p of plot) el(svg,'circle',{class:'peg',cx:p[0],cy:p[1],r:1.7});

    const groups=BUILDINGS.map(b=>{
      const g=el(svg,'g',{class:'bld','data-stage':'out'});
      const X=ox(b),Y=oy(b);
      const top=y=>b.h+b.rise*(b.roof==='mono'?y/b.w:1-Math.abs(2*y/b.w-1));
      const folds=b.roof==='gable'?[0,b.w/2,b.w]:[0,b.w];
      const Q=(x,y,z=0)=>P(X+x,Y+y,z);
      el(g,'polygon',{class:'shadow',points:pts([Q(-1,2),Q(b.l+3,2),Q(b.l+3,b.w+4),Q(-1,b.w+4)])});
      el(g,'path',{class:'foot',pathLength:1,d:path([Q(0,0),Q(b.l,0),Q(b.l,b.w),Q(0,b.w)])+'Z'});
      // Steel frames about 5 m apart, painted from the far gable towards the viewer.
      const bays=Math.round(b.l/5), frames=el(g,'g',{});
      for(let i=bays;i>=0;i--) {
        const x=b.l*i/bays;
        el(frames,'path',{class:'steel',pathLength:1,style:'--i:'+(bays-i),d:path([Q(x,0,0),...folds.map(y=>Q(x,y,top(y))),Q(x,b.w,0)])});
      }
      for(const [n,y] of folds.entries()) el(frames,'path',{class:'steel thin',pathLength:1,style:'--i:'+(bays+1+n),d:path([Q(b.l,y,top(y)),Q(0,y,top(y))])});
      // Cladding: roof, then the long wall, then the gable with its gate.
      const skin=(k,fill,list)=>{const s=el(g,'g',{class:'skin',style:'--k:'+k});el(s,'polygon',{fill,points:pts(list)});return s;};
      if(b.roof==='gable') skin(0,'#3d434c',[Q(0,0,top(0)),Q(b.l,0,top(0)),Q(b.l,b.w/2,top(b.w/2)),Q(0,b.w/2,top(b.w/2))]);
      const near=folds[folds.length-2];
      const side=skin(1,'#c6ccd3',[Q(0,b.w,0),Q(b.l,b.w,0),Q(b.l,b.w,top(b.w)),Q(0,b.w,top(b.w))]);
      for(let i=1;i<bays;i++) {const x=b.l*i/bays,a=Q(x,b.w,0),t=Q(x,b.w,top(b.w));el(side,'line',{class:'seam',x1:a[0],y1:a[1],x2:t[0],y2:t[1]});}
      const gable=skin(2,'#e0e4e9',[Q(0,0,0),Q(0,b.w,0),...folds.slice().reverse().map(y=>Q(0,y,top(y)))]);
      const [gw,gh]=b.gate, g0=(b.w-gw)/2;
      el(gable,'polygon',{fill:'#aeb6c0',points:pts([Q(0,g0,0),Q(0,g0+gw,0),Q(0,g0+gw,gh),Q(0,g0,gh)])});
      for(let i=1;i<4;i++) {const a=Q(0,g0,gh*i/4),t=Q(0,g0+gw,gh*i/4);el(gable,'line',{class:'seam',x1:a[0],y1:a[1],x2:t[0],y2:t[1]});}
      skin(3,b.roof==='gable'?'#4d545e':'#474d57',[Q(0,near,top(near)),Q(b.l,near,top(near)),Q(b.l,b.w,top(b.w)),Q(0,b.w,top(b.w))]);
      return g;
    });
    const mid=P(PLOT.l/2,PLOT.w/2);
    const plus=el(svg,'g',{class:'plus',transform:'translate('+mid[0].toFixed(1)+' '+mid[1].toFixed(1)+')'});
    const mark=el(plus,'g',{class:'plus-in'});el(mark,'circle',{r:9});el(mark,'path',{d:'M-4 0H4M0 -4V4'});
    return groups;
  }

  const groups=draw(svg);
  card.hidden=false;
  const texts=[...card.querySelectorAll('.launch-text > span')];
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timers=[], turn=0, shown=-1;
  const later=(ms,fn)=>timers.push(setTimeout(fn,ms));
  const stage=(g,name)=>g.setAttribute('data-stage',name);
  const shellAt=n=>600+groups[n].querySelectorAll('.steel').length*110+350;
  const say=text=>{ // Cross-fades the line under the picture.
    const on=texts.find(t=>!t.hasAttribute('data-off')), other=texts.find(t=>t!==on);
    if(on.textContent===text) return;
    other.textContent=text;other.removeAttribute('data-off');on.setAttribute('data-off','');
  };
  function reset() {
    timers.forEach(clearTimeout);timers=[];
    for(const g of groups) stage(g,'out');
    svg.removeAttribute('data-busy');
    say(REST);
    const was=shown;shown=-1;
    return was>=0;
  }
  function build(n) { // empty -> footprint -> steel frame -> cladding
    if(shown===n) return;
    reset();shown=n;
    const g=groups[n], label=BUILDINGS[n].label;
    svg.setAttribute('data-busy','');
    if(reduce) {stage(g,'shell');say(label);return;}
    stage(g,'foot');
    later(600,()=>{say(label);stage(g,'frame');});
    later(shellAt(n),()=>stage(g,'shell'));
  }
  const enter=()=>build(turn);
  const leave=()=>{if(reset()) turn=(turn+1)%BUILDINGS.length;};
  card.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse') enter();});
  card.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse') leave();});
  card.addEventListener('focus',()=>{if(card.matches(':focus-visible')) enter();});
  card.addEventListener('blur',leave);
  addEventListener('hashchange',()=>reset());

  // Without hover the build plays once, when the card first comes into view.
  if(!reduce && matchMedia('(hover: none)').matches && 'IntersectionObserver' in window) {
    const seen=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting && e.intersectionRatio>=.6)) return;
      seen.disconnect();
      later(1500,()=>{build(0);later(shellAt(0)+4700,leave);});
    },{threshold:.6});
    seen.observe(card);
  }
})();
