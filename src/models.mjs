import fs from 'node:fs';
import path from 'node:path';
import {zstdDecompressSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

import {root} from './environment.mjs';
export const flash = 'deepseek-v4.1-flash';
const allowed = new Set([flash,'deepseek-v4-pro','minimax-m4','minimax-m3.1-flash','kimi-k3.1-pro',
  'kimi-k3-1','kimi-k2.8-preview','glm-5.4','glm-5.3','glm-5.3-flash','glm-5.2','mimo-v2.6-pro',
  'hy4std','hy4flash-free','hy4flash','space-bunny','step-5']);
const catalog = path.join(root,'catalog.json');
export function models() {
  const {checkedAt, entries} = JSON.parse(fs.readFileSync(catalog,'utf8'));
  if (!entries.length || entries.some(e=>!allowed.has(e.id) || !Number.isFinite(e.multiplier) || e.multiplier<0))
    throw Error('目录格式异常，停止选型');
  return {checkedAt,entries};
}

// Metadata only. Do not send a session/prompt or save the ACP session identifier.
export async function refresh(env, binary) {
  const child=spawn(process.execPath,[binary,'--acp','--permission-mode','default','--tools','','--strict-mcp-config','--setting-sources','user','--max-turns','1'],
    {env,cwd:path.join(root,'probe'),windowsHide:true});
  child.stderr.resume();
  const timer=setTimeout(()=>child.kill(),25000);
  const rpc=(id,method,params)=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  child.stdin.on('error',()=>child.kill());
  try {
    rpc(1,'initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'catalog-check',version:'1'}});
    for await (const line of createInterface({input:child.stdout})) {
      if (!line.startsWith('{')) continue;
      const m=JSON.parse(line);
      if (!m.id || m.method) continue;
      if (m.error) throw Error('ACP 目录查询失败，错误码 '+m.error.code);
      if (m.id===1) rpc(2,'session/new',{cwd:path.join(root,'probe'),mcpServers:[]});
      if (m.id!==2) continue;
      const entries=m.result.models.availableModels.filter(m=>allowed.has(m.modelId)).map(m=>{
        const rate=m.description?.match(/x(\d+(?:\.\d+)?)/i)?.[1];
        if (!rate) throw Error('无法核实倍率 '+m.modelId);
        return {id:m.modelId,multiplier:Number(rate)};
      });
      if (!entries.length || new Set(entries.map(e=>e.id)).size!==entries.length) throw Error('ACP 模型目录异常');
      const data={checkedAt:new Date().toISOString(),entries};
      fs.writeFileSync(catalog+'.tmp',JSON.stringify(data,null,2));
      fs.renameSync(catalog+'.tmp',catalog);
      return data;
    }
    throw Error('未取得 WorkBuddy 模型目录');
  } finally {clearTimeout(timer);child.kill();}
}

export function choose(request,job,role,previous) {
  const {checkedAt,entries}=models();
  let model=request || previous?.model || flash;
  let reason=request?'指定模型':'兼容原调用';
  if (previous && (!request || request==='auto')) {
    model=previous.model; reason='续接原模型';
  } else if (model==='auto') {
    const goal=job.goal;
    if (job.mode==='review' && role==='b') [model,reason]=['minimax-m4','并行实现'];
    else if (role==='reviewA' || /审查|互审|审计|code review/i.test(goal)) [model,reason]=['glm-5.4','代码复核'];
    else if (/资料|长文|文献|阅读摘要|research/i.test(goal)) [model,reason]=['kimi-k3.1-pro','资料分析'];
    else if (/复杂|疑难|攻关|困难算法|hard problem/i.test(goal)) [model,reason]=['deepseek-v4-pro','复杂推理'];
    else if (job.mode==='joint' || /架构|方案设计/.test(goal)) [model,reason]=['mimo-v2.6-pro','独立方案'];
    else if (job.mode==='parallel') [model,reason]=['minimax-m4','并行实现'];
    else [model,reason]=[flash,'常规编程'];
  } else if (model==='economy') {
    const small=entries.filter(e=>['hy4flash-free','hy4flash','glm-5.3-flash',flash].includes(e.id));
    model=small.sort((a,b)=>a.multiplier-b.multiplier)[0]?.id;
    reason='轻量候选中目录倍率最低';
  }
  const row=entries.find(e=>e.id===model);
  if (!row || !allowed.has(model)) throw Error('模型不在本地账号的已核对列表，停止派发');
  if (previous && model!==previous.model) throw Error('同一角色禁止中途换模型，请保持原会话');
  return {model,reason,multiplier:row.multiplier,checkedAt};
}

export function overlay(template,model) {
  if (!allowed.has(model) || template.split(flash).length!==3) throw Error('模型或路由模板不符');
  return template.split('- id: llm-deepseek')[0].replaceAll(flash,model);
}

// Only inspect model origin fields from the just-completed private DSH home.
export function confirmRoute(home,session,expected) {
  if (!/^session-[a-f0-9-]{36}$/.test(session)) throw Error('未知会话标识');
  const sessions=path.join(home,'sessions');
  const files=fs.readdirSync(sessions).map(d=>path.join(sessions,d,session,'session.v4.jsonl.zstd')).filter(f=>fs.existsSync(f));
  if (files.length!==1) throw Error('找不到唯一的会话证据');
  const buf=fs.readFileSync(files[0]);
  let count=0;
  for(let offset=0;offset<buf.length;) {
    const frame=zstdDecompressSync(buf.subarray(offset),{info:true});
    if (!frame.engine.bytesWritten) throw Error('会话记录不完整');
    offset+=frame.engine.bytesWritten;
    for(const line of frame.buffer.toString().split('\n').filter(Boolean)) {
      let event;
      try { event=JSON.parse(line); } catch { throw Error('DSH 会话记录格式异常'); }
      if(event.type!=='assistant/message') continue;
      const source=event.data.message.source;
      if(source?.kind!=='model') continue;
      if(source.provider!=='acp-codebuddy' || source.model!==expected) throw Error('DSH 模型记录与请求不一致，拒绝登记');
      count++;
    }
  }
  if (!count) throw Error('未找到 DSH 回复来源，拒绝登记');
  return expected;
}
