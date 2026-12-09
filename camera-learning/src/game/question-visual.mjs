import {renderDiagram} from '../../scripts/curriculum-diagrams.mjs';
const SOURCE_IMAGE=/^\/question-images\/[1-5]_[0-3]_(?:medium|hard|very-hard)\/\d+\.(?:png|jpe?g|webp)$/;
const BUILT_IMAGE=/^\/question-bank-assets\/images\/[a-f0-9]{64}\.(?:png|jpe?g|webp)$/;
export function diagramDataUrl(visual){
 if(visual?.format==='image-v1'){
  if(typeof visual.src!=='string'||!(SOURCE_IMAGE.test(visual.src)||BUILT_IMAGE.test(visual.src))||typeof visual.alt!=='string'||!visual.alt.trim()||visual.alt.length>250)throw Error('MM_STUDY_IMAGE_INVALID');
  return visual.src;
 }
 if(!visual||visual.format!=='diagram-v1'||!Array.isArray(visual.primitives)||visual.primitives.length>500)throw Error('BANK_DIAGRAM_FORMAT');
 for(const p of visual.primitives)if(!p||(p.points&&(!Array.isArray(p.points)||p.points.length>500))||(p.type==='text'&&String(p.value).length>200))throw Error('BANK_DIAGRAM_COMPLEXITY');
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderDiagram(visual));
}
