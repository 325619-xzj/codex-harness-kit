import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {layout,inspect} from './layout.mjs';

if (!process.env.LOCALAPPDATA) throw Error('需要 Windows LOCALAPPDATA');
export const root=path.join(process.env.LOCALAPPDATA,'CodexHarnessKit');
export const home=path.join(root,'dsh-home');
export const profile=path.join(home,'profiles','headless');
const link=path.join(profile,'node_modules','@zaimokuza','dsh-acp-adapter');
const settings=path.join(root,'installation.json');

function render(p){
  const template=fs.readFileSync(new URL('./profile.yml.in',import.meta.url),'utf8').replaceAll('\r\n','\n');
  if(createHash('sha256').update(template).digest('hex')!=='2865c63987f97c747541e61c8a114093e22f495329d3852f038b114d643cd78d') throw Error('路由模板变化，请复核');
  const args={NODE:process.execPath,BINARY:p.binary,CONFIG:p.config};
  const yaml=template.replace(/@(NODE|BINARY|CONFIG)@/g,(_,key)=>args[key].replaceAll('\\','/').replaceAll("'","''"));
  const pkg={name:'codex-harness-kit-headless',private:true,
    dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-headless','@zaimokuza/dsh-acp-adapter']}},
    dependencies:{'@zaimokuza/dsh-acp-adapter':'0.2.2-rc.5.7'}};
  return {'cordis.yml':'[]\n','cordis.patch.yml':yaml,'package.json':JSON.stringify(pkg,null,2)};
}

function resolve(shared,account){
  if (process.platform!=='win32' || Number(process.versions.node.split('.')[0])!==24)
    throw Error('本预览版限定 Windows 和 Node 24');
  const p=layout(process.env.LOCALAPPDATA,shared,account);
  inspect(p);
  return p;
}

export function setup(shared,account){
  const p=resolve(shared,account);
  const files=render(p);
  if(fs.existsSync(root)) throw Error('已有 CodexHarnessKit 数据，拒绝覆盖。请运行 check 或先备份移出。');
  fs.mkdirSync(root);
  for(const dir of ['probe','tasks',path.dirname(link)]) fs.mkdirSync(path.resolve(root,dir),{recursive:true});
  for(const [name,body] of Object.entries(files)) fs.writeFileSync(path.join(profile,name),body,{flag:'wx'});
  fs.symlinkSync(p.adapter,link,'junction');
  fs.writeFileSync(settings,JSON.stringify({shared,account}),{flag:'wx'});
  verify();
}

export function verify(){
  if(!fs.existsSync(settings)) throw Error('请先运行 node src/setup.mjs 并指定安装与账号目录');
  const {shared,account}=JSON.parse(fs.readFileSync(settings,'utf8'));
  const p=resolve(shared,account);
  if(fs.realpathSync(link)!==fs.realpathSync(p.adapter)) throw Error('插件位置变化');
  for(const [name,body] of Object.entries(render(p))){
    const data=fs.readFileSync(path.join(profile,name),'utf8');
    // DSH adds explanatory comments to the empty profile on first launch.
    const same=name==='cordis.yml' ? data.replace(/^#.*$/gm,'').trim()==='[]' : data===body;
    if(!same) throw Error('专用配置变化，停止调用');
  }
  for(const f of ['cordis.patch.yml','.env','profiles/headless/.env']){
    if(fs.existsSync(path.join(home,f))) throw Error('额外环境配置，停止调用');
  }
  return p;
}

// A successful process exit alone does not prove that DSH applied the profile.
export function checkConfig(stdout,model,native=false) {
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const cfg=(stdout||'').replaceAll('\r','');
  check(
    cfg.match(/provider: acp-codebuddy\n\s+model: (\S+)/)?.[1]===model &&
    cfg.match(/- '--model'\n\s+- (\S+)/)?.[1]===model &&
    (native ? cfg.includes("- '--tools'\n          - default") &&
      cfg.includes("- '--permission-mode'\n          - auto") && !cfg.includes("'--max-turns'") :
      cfg.includes("- '--tools'\n          - ''")),'DSH 实际路由或工具不符，未发送');
  const blocks=cfg.split(/^- id: /m);
  for (const name of ['llm-deepseek','llm-deepseek-account','llm-pi-ai','llm-retry','tool-fs','tool-bash','tool-pwsh','tool-web']) {
    const item=blocks.find(b=>b.startsWith(name+'\n'));
    check(item && /^  disabled: true$/m.test(item),'未禁用 '+name+'，停止调用');
  }
}
