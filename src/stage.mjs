import fs from 'node:fs';
import path from 'node:path';

export function stageFiles(cwd,inputs){
  if(fs.lstatSync(cwd).isSymbolicLink()) throw Error('拒绝工作区链接');
  const seen=new Set();
  const files=inputs.map(input=>{
    const name=path.basename(input);
    const key=name.toLowerCase();
    if(!path.isAbsolute(input)||!fs.lstatSync(input).isFile()||seen.has(key)||
       !/^[\p{L}\p{N}_-][\p{L}\p{N} _.-]*\.(mjs|cjs|js|ts|tsx|jsx|py|java|cpp|c|h|css|html|md|txt|json|go|rs)$/iu.test(name)||
       /^(agents|claude|gemini|skill)\.md$|^(package|settings|credentials|auth|secrets|models)\.json$/.test(key)||
       fs.statSync(input).size>256000) throw Error('仅首轮传入已审核的绝对文件路径，单文件最多 256000 字节，文件名不能重复');
    seen.add(key);
    const data=fs.readFileSync(input);
    if(data.includes(0)||/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:api[_-]?key|password|authorization|token|secret)\s*[:=]\s*\S|sk-[a-z0-9_-]{16,}/i.test(data.toString())) throw Error('疑似敏感或二进制文件');
    return {name,data};
  });
  for(const {name,data} of files) fs.writeFileSync(path.join(cwd,name),data,{flag:'wx'});
  return files.length;
}

export function parseReply(text,extract){
  const parsed=extract(text).value;
  if(parsed) return parsed;
  // Only accept a single complete trailing report after plain commentary.
  const i=text.indexOf('{');
  if(i>0) try {return JSON.parse(text.slice(i));}catch{}
  return null;
}
