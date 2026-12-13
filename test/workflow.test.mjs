import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const cwd=path.join(import.meta.dirname,'..');
function fixture(t){
  const local=fs.mkdtempSync(path.join(os.tmpdir(),'kit-tests-'));
  t.after(()=>fs.rmSync(local,{recursive:true,force:true}));
  function run(script,...args){
    return spawnSync(process.execPath,[script,...args],{cwd,windowsHide:true,encoding:'utf8',
      env:{...process.env,LOCALAPPDATA:local}});
  }
  function ctl(...args){
    const r=run('src/collab.mjs',...args);
    assert.equal(r.status,0,r.stderr);
    return JSON.parse(r.stdout);
  }
  return {local,run,ctl};
}
test('离线示例的返工与验收',t=>{
  const r=fixture(t).run('examples/demo.mjs');
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/模型调用 0 次/);
});
test('无配置时拒绝派发，控制指令仍可用',t=>{
  const {run,ctl}=fixture(t);
  const {id,deadline}=ctl('new','delegate','未配置示例');
  assert.equal(deadline,null);
  assert.equal(run('src/wb.mjs','work',id,'author','examples/brief.txt','auto').status,2);
  assert.equal(ctl('pause',id).status,'paused');
  assert.equal(ctl('resume',id).deadline,null);
  assert.equal(ctl('cancel',id).status,'cancelled');
  assert.equal(run('src/collab.mjs','resume',id).status,2);
});
test('模拟 11 轮，验证续接与两位数目录',t=>{
  const {run,ctl,local}=fixture(t);
  const {id}=ctl('new','delegate','模拟示例');
  for(let i=1;i<=11;i++){
    const dir=path.join(local,'CodexHarnessKit','tasks',id,'attempt-'+i);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify({role:'author',status:'received',round:i}));
    function submit(role,verdict){
      const file=path.join(dir,role==='author'?'report.json':'lead.json');
      fs.writeFileSync(file,JSON.stringify({verdict,summary:'模拟',files:[],tests:[],risks:[]}));
      return ctl(role==='author'?'submit-dsh':'submit',id,role,file,'--compact');
    }
    assert.deepEqual(submit('author','pass').pending,['lead']);
    submit('lead',i===11?'pass':'revise');
  }
  const summary=JSON.parse(run('src/wb.mjs','summary',id).stdout);
  assert.equal(summary.attempts,11);
  assert.equal(summary.last.attempt,'attempt-11');
  assert.equal(summary.status,'done');
  assert.equal(summary.history,undefined);
});
