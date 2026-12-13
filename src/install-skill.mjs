import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const base=path.resolve(import.meta.dirname,'..');
const parent=path.join(process.env.CODEX_HOME || path.join(os.homedir(),'.codex'),'skills');
const dir=path.join(parent,'codex-harness-kit');
if(process.platform!=='win32'||/[\r\n]/.test(base)) throw Error('需要 Windows 和有效的安装路径');
const text=fs.readFileSync(path.join(base,'skill','SKILL.md'),'utf8')
  .replace('@KIT_ROOT@',()=>base.replaceAll("'","''"));
if(fs.existsSync(dir)) throw Error('已存在同名技能，拒绝覆盖。');
fs.mkdirSync(parent,{recursive:true});
fs.mkdirSync(dir);
fs.writeFileSync(path.join(dir,'SKILL.md'),text,{flag:'wx'});
console.log('已安装 codex-harness-kit。新开会话后使用，移动仓库需重装。');
