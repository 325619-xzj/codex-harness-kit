import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import {stageFiles,parseReply} from '../src/stage.mjs';
import {extractStructuredJson} from '../vendor/cospan/schema.mjs';
import {summarize} from '../src/stats.mjs';
import {checkConfig} from '../src/environment.mjs';

test('stages actual bytes, rejects duplicates and sensitive inputs before copying',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kit-stage-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const src=path.resolve(import.meta.dirname,'../src/wb.mjs');
  const dst=path.join(tmp,'workspace');
  fs.mkdirSync(dst);
  const secret=path.join(tmp,'example.txt');
  fs.writeFileSync(secret,'password = fake');
  for(const invalid of [src,secret,'relative.js']) assert.throws(()=>stageFiles(dst,[src,invalid]));
  assert.deepEqual(fs.readdirSync(dst),[]);
  assert.equal(stageFiles(dst,[src]),1);
  assert.deepEqual(fs.readFileSync(path.join(dst,'wb.mjs')),fs.readFileSync(src));
  assert.throws(()=>stageFiles(dst,[src]));
});
test('preserves blocked reports following plain commentary',()=>{
  assert.equal(parseReply('Checking inputs.{"verdict":"blocked"}',extractStructuredJson).verdict,'blocked');
  assert.ok(!parseReply('missing',extractStructuredJson));
});
test('usage handles missing byte counters and model keys',()=>{
  const u=summarize([{status:'failed',model:'constructor'},{status:'received',model:'constructor',inputBytes:7}]);
  assert.deepEqual([u.attempts,u.received,u.failed,u.inputBytes,u.models.constructor],[2,1,1,7,2]);
});
test('native tool profile must be explicit',()=>{
  const cfg=fs.readFileSync(new URL('../src/profile.yml.in',import.meta.url),'utf8')
    .replace('- --model',"- '--model'").replace('- --tools',"- '--tools'").replace("- ''","- default")
    .replace('- --permission-mode\n          - default',"- '--permission-mode'\n          - auto")
    .replace(/          - --max-turns\n          - '1'\n/,'');
  checkConfig(cfg,'deepseek-v4.1-flash',true);
  assert.throws(()=>checkConfig(cfg,'deepseek-v4.1-flash'));
  assert.throws(()=>checkConfig(cfg.replace('- auto','- default'),'deepseek-v4.1-flash',true));
});
