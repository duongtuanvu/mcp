import {renderDiagram} from '../../scripts/curriculum-diagrams.mjs';
export function diagramDataUrl(visual){
 if(!visual||visual.format!=='diagram-v1'||!Array.isArray(visual.primitives)||visual.primitives.length>500)throw Error('BANK_DIAGRAM_FORMAT');
 for(const p of visual.primitives)if(!p||(p.points&&(!Array.isArray(p.points)||p.points.length>500))||(p.type==='text'&&String(p.value).length>200))throw Error('BANK_DIAGRAM_COMPLEXITY');
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderDiagram(visual));
}
