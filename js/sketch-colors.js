// Cladding colours offered in the sketch. Each entry is [name, hex]; the hex only tints the 3D picture.
// The roof is always drawn in the dark anthracite; only the walls have a choice.
const ferroColors=(()=>{
  const wall={lysgra:['Lys grå','#d3d8de'],solv:['Sølvgrå','#a9afb7'],antrasitt:['Antrasitt','#4b515a'],sort:['Sort','#2e3136'],rod:['Rød','#7d2f27'],hvit:['Hvit','#eceeef']};
  const roof={antrasitt:['Antrasitt','#474d57']};
  const defaults={wall:'lysgra',roof:'antrasitt'};
  const kinds={wall,roof};
  const valid=(kind,id)=>Object.hasOwn(kinds,kind) && typeof id==='string' && Object.hasOwn(kinds[kind],id);
  const pick=(kind,id)=>kinds[kind][valid(kind,id)?id:defaults[kind]];
  return {wall,roof,defaults,valid,hex:(kind,id)=>pick(kind,id)[1],name:(kind,id)=>pick(kind,id)[0]};
})();
