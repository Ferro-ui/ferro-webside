// Pulling a measurement on the model: how far the pointer has gone along the measurement's line on the sheet, in metres,
// snapped to a step and kept inside the field's limits and the rules for building parts (js/sketch-bodies.js). No DOM.
const ferroResize=(()=>{
  const EPS=1e-6;
  const round=n=>Math.round(n*1000)/1000;
  // The step a pull snaps to: half metres for length and width, a tenth for the height. fine (Shift): a tenth for all.
  const step=(key,fine=false)=>fine || key==='height'?.1:.5;
  // Sheet units per metre along a measurement line, pointing the way the measurement grows.
  // a and b are the projected ends of the line at 0 and at value metres; sign is -1 when the part grows from the a end.
  function axis(a,b,value,sign=1) {
    const k=sign/(value>EPS?value:1);
    return [(b[0]-a[0])*k,(b[1]-a[1])*k];
  }
  // Metres the pointer has gone along the axis: only the part of its travel in the axis direction counts.
  function metres(dir,[dx,dy]) {
    const n=dir[0]*dir[0]+dir[1]*dir[1];
    return n<EPS?0:(dx*dir[0]+dy*dir[1])/n;
  }
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  // A value on the step grid inside the limits. A limit off the grid (a minimum of 2.25 m) is kept as it is.
  function snap(value,size,min,max) {return round(clamp(Math.round(value/size)*size,min,max));}
  // The new value for a pull: from the value when the pull began, by the pointer's travel delta (sheet units).
  function pull({from,axis:dir,delta,step:size,min,max}) {return snap(from+metres(dir,delta),size,min,max);}
  // One step up (dir 1) or down (dir -1) from value, to the next point on the grid, inside the limits.
  function nudge(value,dir,size,min,max) {
    const next=dir>0?Math.floor(value/size+EPS)*size+size:Math.ceil(value/size-EPS)*size-size;
    return round(clamp(next,min,max));
  }
  // The last value that fits on the way from a value that fits (from) to the wanted one (to).
  // fits(v) says whether the building takes v. The pull stops there instead of jumping back.
  function reach(from,to,size,fits) {
    if(Math.abs(to-from)<EPS || fits(to)) return to;
    const dir=Math.sign(to-from);
    let best=from;
    for(let v=nudge(from,dir,size,-Infinity,Infinity);dir>0?v<to-EPS:v>to+EPS;v=round(v+dir*size)) {
      if(!fits(v)) break;
      best=v;
    }
    return best;
  }
  // Which end of part i's own length or width moves when it grows: 1 the far end (its own corner (0, 0) stays where it is),
  // -1 the near end (the part grows from its own (0, 0), as a part standing on Langside B grows towards -y).
  function grows(bodies,i,key) {
    if(key==='height') return 1;
    const before=ferroBodies.layout(bodies)[i];
    const after=ferroBodies.layout(bodies.map((b,k)=>k===i?{...b,[key]:b[key]+1}:b))[i];
    if(!before || !after) return 1;
    const turn=bodies[i].turn || 0, [x0,y0]=ferroBodies.origin(before,turn), [x1,y1]=ferroBodies.origin(after,turn);
    return Math.hypot(x1-x0,y1-y0)<EPS?1:-1;
  }
  // True when part i can take value for key: every part still stands against its wall (offsets drawn back as needed)
  // and no part goes into another. The list is not changed.
  function fits(bodies,i,key,value) {
    if(key==='height') return true;
    const list=bodies.map((b,k)=>({...b,attach:b.attach && {...b.attach},...(k===i?{[key]:value}:{})}));
    return !ferroBodies.settle(list).some(p=>p.kind==='overlap');
  }
  // Fits a drawing (its box in sheet units at scale 1: left, right, high, low) into the free area of the 720 × 440 sheet,
  // keeping margins for the dimension lines and chips. The area is what the popover and the level buttons leave free.
  // Returns {scale, ox, oy}: a point (u, v) of the drawing lands at (ox + u·scale, oy + v·scale).
  function frameIn(box,area={x0:0,x1:720,y0:0,y1:440},{mx=85,my=88,max=Infinity}={}) {
    const aw=area.x1-area.x0, ah=area.y1-area.y0;
    const w=Math.max(40,aw-2*Math.min(mx,aw*.16)), h=Math.max(40,ah-2*my);
    const scale=Math.min(max,w/Math.max(box.right-box.left,1e-6),h/Math.max(box.low-box.high,1e-6));
    return {scale,ox:(area.x0+area.x1)/2-(box.left+box.right)*scale/2,oy:(area.y0+area.y1)/2-(box.high+box.low)*scale/2};
  }
  return {step,axis,metres,snap,pull,nudge,reach,grows,fits,frameIn};
})();
