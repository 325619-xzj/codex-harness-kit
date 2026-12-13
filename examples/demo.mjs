// Isolated simulation. No model, network, repository or existing account needed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const cwd=path.join(import.meta.dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kit-demo-'));
const run=(...args)=>JSON.parse(execFileSync(process.execPath,['src/collab.mjs',...args],{
  cwd,env:{...process.env,LOCALAPPDATA:tmp},encoding:'utf8',windowsHide:true
}));
try {
  const {id}=run('new','delegate','公开闰年判断示例');
  const report=path.join(tmp,'mock.json');
  function submit(role,summary,verdict='pass'){
    fs.writeFileSync(report,JSON.stringify({verdict,summary,files:[],tests:[],risks:[]}));
    const result=run('submit',id,role,report,'--compact');
    console.log('[模拟]',role,summary,'→',result.pending.join(',')||result.status);
    return result;
  }
  submit('author','第一版只判断能否被 4 整除');
  assert.equal(submit('lead','1900 年不是闰年，请修正世纪年规则','revise').round,2);
  submit('author','整百年需被 400 整除');
  const leap=y=>y%4===0 && (y%100!==0 || y%400===0);
  assert.deepEqual([1900,2000,2100,2024].map(leap),[false,true,false,true]);
  assert.equal(submit('lead','本地 4 个公开用例通过').status,'done');
  console.log('离线演示完成，模型调用 0 次。');
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
