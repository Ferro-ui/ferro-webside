// Ready-made plan layouts for step 1 of the sketch: a starting set of rooms (and stairs) scaled to the length, width and
// height the visitor entered. build(id, {length, width, height, roof, openings?}) gives {rooms, floor2?} or null, and
// why(id, dims) says in Norwegian why a layout does not fit those measures ('' when it does). Metres in the part's own plan:
// x along the length from Fremre gavl, y across from Langside B. Every size is on the 0.1 m grid and the rooms are
// numbered 1..n. Needs ferroRooms, and ferroStairs for the stairs. Pure: no DOM.
const ferroPresets=(()=>{
  const list=[
    {id:'none',name:'Tom hall',text:'Start med en åpen hall og tegn rommene selv.'},
    {id:'office',name:'Hall med kontordel i to etasjer',text:'Kontor, garderobe, WC og spiserom i 1. etasje, kontorer og møterom over, med trapp.'},
    {id:'mezzanine',name:'Hall med mesanin',text:'Mesanin over hele bredden ved Bakre gavl, med trapp.'},
    {id:'office-mezzanine',name:'Kontordel + åpen mesanin',text:'Kontordel i to etasjer ved Fremre gavl og en smal åpen mesanin langs Langside B med lang trapp.'}
  ];
  const EPS=1e-6, CORE=4;
  const r1=n=>Math.round(n*10)/10;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const fmt=n=>String(r1(n)).replace('.',',');
  // The office block: its length along the hall.
  const officeLength=L=>clamp(Math.round(.25*L),6,18);
  const mezzDepth=L=>clamp(Math.round(.2*L),4,10);
  // The floor of 2. etasje when the visitor's wall height allows a tall 1. etasje under a lower upper storey.
  const floor2For=H=>H>=5.4-EPS?r1(clamp(H-2.9,2.5,H-2.5)):undefined;
  function why(id,{length:L,width:W,height:H,roof}={}) {
    if(id==='office') {
      if(!(L>=14)) return 'Trenger lengde på minst 14 m';
      if(!(W>=8)) return 'Trenger bredde på minst 8 m';
      if(!(H>=5)) return 'Trenger vegghøyde på minst 5 m for to etasjer';
    }
    if(id==='mezzanine') {
      if(!(L>=12)) return 'Trenger lengde på minst 12 m';
      if(!(W>=6)) return 'Trenger bredde på minst 6 m';
      if(!(H>=4.7)) return 'Trenger vegghøyde på minst 4,7 m';
    }
    if(id==='office-mezzanine') {
      if(!(L>=26)) return 'Trenger lengde på minst 26 m';
      if(!(W>=10)) return 'Trenger bredde på minst 10 m';
      if(!(H>=5)) return 'Trenger vegghøyde på minst 5 m for to etasjer';
    }
    return '';
  }
  const room=(level,x,y,w,d,name,use,extra={})=>({level,x:r1(x),y:r1(y),w:r1(w),d:r1(d),name,use,...extra});
  // The office block of length K across the whole width: 1. etasje with a free 4 × 4 m core at the hall side by Langside B,
  // 2. etasje over it. The room over the core is the meeting room, and the stair goes up through it.
  function office(L,W,K) {
    const a=K-CORE, D=W-CORE, rc=clamp(Math.round(K*.4),3,7), wcD=D<6?2:2.4;
    const ground=[
      room('ground',0,0,a,CORE,'Garderobe','Garderobe'),
      room('ground',0,CORE,K-rc,D,'Kontor','Kontor'),
      room('ground',K-rc,CORE,rc,wcD,'WC','WC'),
      room('ground',K-rc,CORE+wcD,rc,D-wcD,'Spiserom','Spiserom')
    ];
    const n=Math.max(2,Math.round(K/3.5)), upper=[room('second',0,0,K,CORE,'Møterom','Møterom')];
    let x=0;
    for(let i=0;i<n;i++) {
      const w=i===n-1?K-x:r1(K/n);
      upper.push(room('second',x,CORE,w,D,'Kontor','Kontor'));x=r1(x+w);
    }
    return {ground,upper};
  }
  const withIds=rooms=>rooms.map((r,i)=>({id:i+1,...r}));
  const modelOf=(o,rooms,floor2)=>({length:o.length,width:o.width,height:o.height,roof:o.roof || 'gable',openings:Array.isArray(o.openings)?o.openings:[],parts:{},rooms,...(floor2!==undefined?{floor2}:{})});
  // The stair up to the room over the core: round a lift if it fits, else an L stair, else a straight one; each found by
  // letting the stair module look for the nearest place inside the floor of the room, over the free core.
  function officeStair(model,roomId,K) {
    if(typeof ferroStairs==='undefined') return null;
    const at=[K-CORE/2,CORE/2];
    for(const form of [{type:'wrap',core:'lift',turn:'left'},{type:'wrap',core:'lift',turn:'right'},{type:'L',turn:'left'},{type:'L',turn:'right'},{type:'straight'}]) {
      const found=ferroStairs.nearest(model,roomId,0,at,{only:{inside:true},type:form.type,turn:form.turn || null,core:form.core || null});
      const spec=found.ok?.spec;
      if(spec && ferroStairs.test(model,roomId,0,spec)) return {spec,type:form.type};
    }
    return null;
  }
  function buildOffice(o,withDeck) {
    const {length:L,width:W,height:H}=o, K=officeLength(L), f2=floor2For(H), blocks=office(L,W,K);
    let rooms=withIds([...blocks.ground,...blocks.upper]);
    const meeting=rooms.find(r=>r.level==='second' && r.name==='Møterom');
    if(typeof ferroStairs!=='undefined') {
      const found=officeStair(modelOf(o,rooms,f2),meeting.id,K);
      // Without a place for any stair the meeting room keeps the automatic stair, which the sketch then names in its checks.
      if(found) {meeting.stairs=[found.spec];meeting.stairType=found.type;}
    }
    if(withDeck) {
      const model=modelOf(o,rooms,f2), z=ferroRooms.floorHeight(model,'second'), run=typeof ferroStairs!=='undefined'?ferroStairs.run(z,1):8;
      const d=W>=14?3:2.5, len=clamp(Math.round(.4*L),Math.ceil(run+2),30);
      const deck={id:rooms.length+1,...room('deck',K,0,Math.min(len,L-K-6),d,'Mesanin','Lager',{height:r1(z)})};
      rooms.push(deck);
      if(typeof ferroStairs!=='undefined') {
        // A long straight stair outside the deck, along its edge into the hall, climbing towards the office block.
        const m2=modelOf(o,rooms,f2), first={edge:'y1',inside:false,up:'x-',offset:0,width:ferroStairs.WIDTH};
        const found=ferroStairs.nearest(m2,deck.id,0,[K+deck.w/2,d+.5],{only:{edge:'y1',inside:false},type:'straight'});
        const spec=ferroStairs.test(m2,deck.id,0,first)?first:found.ok?.spec;
        if(spec && ferroStairs.test(m2,deck.id,0,spec)) deck.stairs=[spec];
      }
    }
    return {rooms,floor2:f2};
  }
  function buildMezzanine(o) {
    const {length:L,width:W,height:H}=o, D=mezzDepth(L);
    const h=r1(clamp(Math.round(H/2*10)/10,2.5,H-2.2));
    return {rooms:withIds([room('deck',L-D,0,D,W,'Mesanin','Lager',{height:h})])};
  }
  function build(id,o={}) {
    if(why(id,o)) return null;
    const known=list.some(p=>p.id===id);
    if(!known) return null;
    let out;
    if(id==='none') out={rooms:[]};
    else if(id==='office') out=buildOffice(o,false);
    else if(id==='mezzanine') out=buildMezzanine(o);
    else out=buildOffice(o,true);
    // The stair type is only for tests and notes: it is not part of a saved room.
    const rooms=out.rooms.map(({stairType,...r})=>r);
    const types=out.rooms.filter(r=>r.stairType).map(r=>r.stairType);
    return {rooms,...(out.floor2!==undefined?{floor2:out.floor2}:{}),stairTypes:types};
  }
  return {list,why,build,officeLength,floor2For};
})();
