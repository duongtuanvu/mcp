// Small, deterministic diagram DSL. Only fixed SVG primitives, no scripts or external resources.
// This is a preview asset format, not yet wired into the runtime question surfaces.
const ink='#24374b', blue='#1463a3', warm='#dd7d35', green='#367f62';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const round=n=>{if(!Number.isFinite(n)||Math.abs(n)>10000)throw Error('BANK_DIAGRAM_COORDINATE');return Math.round(n*1000)/1000;};
const colors=new Set(['none','white',ink,blue,warm,green,'#d9eaf9','#fce8d3','#dcefe5','#edf1f5','#92a5b9']);
const color=c=>{if(!colors.has(c))throw Error('BANK_DIAGRAM_COLOR');return c;};
export const palette={ink,blue,warm,green,lightBlue:'#d9eaf9',lightOrange:'#fce8d3',lightGreen:'#dcefe5',muted:'#92a5b9'};
export const line=(x1,y1,x2,y2,stroke=ink,width=2)=>({type:'line',x1,y1,x2,y2,stroke,width});
export const poly=(points,fill='none',stroke=ink,width=2)=>({type:'polygon',points,fill,stroke,width});
export const rect=(x,y,w,h,fill='none',stroke=ink,width=2)=>({type:'rect',x,y,w,h,fill,stroke,width});
export const circle=(x,y,r,fill='none',stroke=ink,width=2)=>({type:'circle',x,y,r,fill,stroke,width});
export const ellipse=(x,y,rx,ry,fill='none',stroke=ink,width=2)=>({type:'ellipse',x,y,rx,ry,fill,stroke,width});
export const text=(x,y,value,size=14,fill=ink)=>({type:'text',x,y,value,size,fill});
export const curve=(points,stroke=ink,width=2)=>({type:'polyline',points,stroke,width});
export function renderDiagram({width,height,primitives}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<80||height<60||width>800||height>600||!Array.isArray(primitives)||primitives.length>500)throw Error('BANK_DIAGRAM_SIZE');
 const p=primitives.map(o=>{const n=round,pts=()=>o.points.map(([x,y])=>`${n(x)},${n(y)}`).join(' '),style=`stroke="${color(o.stroke??'none')}" stroke-width="${n(o.width??1)}" stroke-linecap="round" stroke-linejoin="round" fill="${color(o.fill??'none')}"`;
  switch(o.type){case 'line':return `<line x1="${n(o.x1)}" y1="${n(o.y1)}" x2="${n(o.x2)}" y2="${n(o.y2)}" ${style}/>`;case 'rect':return `<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" ${style}/>`;case 'circle':return `<circle cx="${n(o.x)}" cy="${n(o.y)}" r="${n(o.r)}" ${style}/>`;case 'ellipse':return `<ellipse cx="${n(o.x)}" cy="${n(o.y)}" rx="${n(o.rx)}" ry="${n(o.ry)}" ${style}/>`;case 'polygon':case 'polyline':return `<${o.type} points="${pts()}" ${style}/>`;case 'text':return `<text x="${n(o.x)}" y="${n(o.y)}" font-size="${n(o.size)}" text-anchor="middle" font-family="sans-serif" fill="${color(o.fill)}">${escape(o.value)}</text>`;default:throw Error('BANK_DIAGRAM_PRIMITIVE: '+o.type);}}).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="white"/>${p}</svg>`;
}
export function diagram(primitives,width=520,height=160){const model={width,height,primitives};return {...model,format:'diagram-v1'};}
export function diagramKey(q){return q.visual?JSON.stringify(q.visual):'';}
