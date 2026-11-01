// Only explicitly generated job outputs are eligible for upload.
// Never traverse conversation-wide input files or arbitrary PC locations.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {noLinks} from './safe-files.mjs';

export const OUTPUT_MAX_BYTES=20*1024*1024;
export const OUTPUT_MAX_FILES=5;
export const OUTPUT_MAX_TOTAL_BYTES=50*1024*1024;
const ext=/\.(?:pdf|xlsx|docx|pptx|csv|txt|md|json|png|jpe?g|webp|gif)$/i;
export function jobOutputDir(workspace,jobId){
 if(!/^[0-9a-f-]{36}$/i.test(jobId))throw Error('INVALID_JOB_ID');
 return path.join(workspace,'outputs',jobId);
}
export function outputInstruction(directory){
 return '\n\nLinSuMi output delivery: If the user requests new or edited downloadable files, save ONLY the finished deliverable files into '+JSON.stringify(directory)+'. Create the directory if needed. Use supported formats (xlsx, docx, pptx, pdf, csv, txt, md, json, png, jpg, webp). Files there will automatically be delivered to the user in Chat; do not put intermediate, private, or unrelated files there. Do not delete the source files.';
}
export async function collectJobOutputs(workspace,jobId){
 const dir=jobOutputDir(workspace,jobId);
 await noLinks(dir);
 const rootStat=await fs.lstat(dir).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(!rootStat)return [];
 if(!rootStat.isDirectory())throw Error('OUTPUT_DIRECTORY_INVALID');
 const names=(await fs.readdir(dir)).sort();
 if(names.length>OUTPUT_MAX_FILES)throw Error('OUTPUT_FILE_LIMIT');
 let total=0;const files=[];
 for(const name of names){
  if(name.length>120||!name||/[/\\\x00-\x1f\x7f]/.test(name)||!ext.test(name)||name.startsWith('.'))throw Error('OUTPUT_FILENAME_INVALID');
  const filename=path.join(dir,name);
  const st=await fs.lstat(filename);
  if(!st.isFile()||st.isSymbolicLink()||st.size<1||st.size>OUTPUT_MAX_BYTES)throw Error('OUTPUT_FILE_INVALID');
  total+=st.size;if(total>OUTPUT_MAX_TOTAL_BYTES)throw Error('OUTPUT_TOTAL_LIMIT');
  const bytes=await fs.readFile(filename);
  if(bytes.length!==st.size)throw Error('OUTPUT_CHANGED_DURING_READ');
  files.push({name,size:st.size,sha256:createHash('sha256').update(bytes).digest('hex'),bytes});
 }
 return files;
}
