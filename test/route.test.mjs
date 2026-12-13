import test from 'node:test';
import assert from 'node:assert/strict';
import {checkConfig} from '../src/environment.mjs';
import {overlay,flash} from '../src/models.mjs';
import fs from 'node:fs';
const template=fs.readFileSync(new URL('../src/profile.yml.in',import.meta.url),'utf8');
const expected=template.replace('- --model',"- '--model'").replace('- --tools',"- '--tools'");
test('拒绝空配置、模型不一致、工具放开和直连通道开启',()=>{
  checkConfig(expected,flash);
  for(const bad of ['',expected.replace(flash,'other'),expected.replace('acp-codebuddy','other'),
    expected.replace('disabled: true','disabled: false'),expected.replace("- ''","- 'shell'")]){
    assert.throws(()=>checkConfig(bad,flash));
  }
});
test('覆盖模型时必须同时锁定两处，拒绝其他 ID',()=>{
  const result=overlay(template,'glm-5.4');
  assert.equal(result.split('glm-5.4').length,3);
  assert.ok(!result.includes(flash));
  assert.throws(()=>overlay(template,'not-allowed'));
});
