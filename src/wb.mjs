import {stageFiles,parseReply} from './stage.mjs';
import {summarize} from './stats.mjs';
// Use only the explicitly selected WorkBuddy profile.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { extractStructuredJson } from '../vendor/cospan/schema.mjs';
import { validateReport } from './report.mjs';

import { flash, models, refresh, choose, overlay, confirmRoute } from './models.mjs';

import { root, home, profile, verify, checkConfig } from './environment.mjs';
const stateCli = path.join(import.meta.dirname,'collab.mjs');
const [cmd, id, role, file, requested] = process.argv.slice(2);
const read = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const sha = data => createHash('sha256').update(data).digest('hex');
const check = (ok, msg) => { if (!ok) throw Error(msg); };
const print = value => console.log(JSON.stringify(value));
const route = { provider: 'acp-codebuddy', model: flash, account: 'local-workbuddy' };

function environment(paths) {
  const env = { DSH_HOME: home, CODEBUDDY_CONFIG_DIR: paths.config, DSH_TELEMETRY_DISABLED:'1',
    PATH:path.dirname(process.execPath)+';C:\\Windows\\System32;C:\\Windows;C:\\Program Files\\Git\\cmd;C:\\Windows\\System32\\WindowsPowerShell\\v1.0' };
  for (const key of 'SYSTEMROOT WINDIR TEMP TMP ProgramData ProgramFiles LOCALAPPDATA APPDATA USERPROFILE USERNAME COMSPEC PATHEXT HOMEDRIVE HOMEPATH'.split(' '))
    env[key] = process.env[key];
  return env;
}

function preflight(paths,cwd,patch='',model=flash,native=false) {
  const line='""'+paths.cli+'" headless'+patch+' --dump-config"';
  const r=spawnSync('C:\\Windows\\System32\\cmd.exe',['/d','/s','/c',line],
    {cwd,env:environment(paths),windowsHide:true,windowsVerbatimArguments:true,encoding:'utf8'});
  check(r.status===0 && !r.stderr?.trim(),'DSH 配置检查失败，未发送');
  checkConfig(r.stdout,model,native);
  verify();
}

function control(...args) {
  const r = spawnSync(process.execPath, [stateCli, ...args], { maxBuffer:64*1024*1024, encoding: 'utf8', windowsHide: true });
  check(r.status === 0, r.stderr?.trim() || '状态服务失败');
  return JSON.parse(r.stdout);
}

async function run() {
  if (cmd === 'check') { preflight(verify(),path.join(root,'probe')); return print({ ...route, configVerified: true, inference: false }); }
  if (cmd === 'models') { verify(); return print(models()); }
  if (cmd === 'refresh') {
    const paths=verify();
    const lock = path.join(root, 'tasks', '.active');
    fs.mkdirSync(lock);
    try {
      check(!fs.readdirSync(path.join(root,'probe')).length, '目录查询工作区非空');
      return print(await refresh(environment(paths),paths.binary));
    } finally { fs.rmdirSync(lock); }
  }
  check(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id), '需要已有任务 UUID');
  const job = cmd === 'status' ? control('status', id) : control('status', id, '--compact');
  const dir = path.join(root, 'tasks', id);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^attempt-[1-9]\d*$/.test(f))
    .sort((a,b) => Number(a.slice(8)) - Number(b.slice(8))) : [];
  const attemptNo = names.length ? Number(names.at(-1).slice(8)) + 1 : 1;
  const history = names.map(f => read(path.join(dir, f, 'run.json')));
  if (cmd === 'status') return print({ job, history });
  if (cmd === 'usage') return print({...summarize(history),measured:history.filter(h=>h.outputBytes!=null).length,
    dshEvents:history.reduce((n,h)=>n+(h.tools||0),0),nativeToolCount:null,points:null,codexTokens:null});
  if (cmd === 'summary') {
    const last = history.at(-1);
    return print({id,status:job.status,round:job.round,pending:job.pending,deadline:job.deadline,
      attempts:history.length,last:last && {attempt:names.at(-1),role:last.role,status:last.status,
        model:last.model,verifiedModel:last.verifiedModel,error:last.error}});
  }
  const native = cmd === 'native';
  const work = cmd === 'work' || native;
  check((((cmd === 'send' || work) && ([6,7].includes(process.argv.length) || (native && process.argv.length>7))) || (cmd === 'plan' && [5,6].includes(process.argv.length))) && job.status === 'waiting' &&
    job.pending.includes(role) && ['author','b','reviewA'].includes(role), '仅允许向当前待办的 author、b 或 reviewA 委派');
  const paths=verify();
  check(!history.some(h => h.role === role && h.round === job.round && ['received','unsubmitted','running'].includes(h.status)), '本轮已有结果或上一次运行未收尾');
  const previous = history.findLast(h => h.role === role && h.status === 'received');
  const selection = choose(cmd==='plan' ? file : requested,job,role,previous);
  if (cmd==='plan') return print({...route,...selection,id,role,attempts:history.length,attemptsLeft:null,deadline:job.deadline,inference:false});
  check(/\.txt$/i.test(file) && fs.lstatSync(file).isFile() && fs.statSync(file).size <= 16000, '只接收经授权的 UTF-8 文本简报，最多 16000 字节');
  const brief = fs.readFileSync(file,'utf8').trim();
  check(brief && !/-----BEGIN .+PRIVATE KEY|(?:api[_-]?key|password|authorization|token|secret)\s*[:=]\s*\S|sk-[a-z0-9_-]{16,}/i.test(brief), '空简报或疑似敏感信息');
  const inputs=process.argv.slice(7);
  check(!inputs.length || (native && !previous),'仅原生首轮支持输入文件');
  const session = previous?.session;
  if (previous) check(/^session-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(session), '会话 ID 无效');
  if(previous) check(Boolean(previous.native)===native,'同角色不可切换工具权限');
  const cwd = path.join(dir,(native?'workspace-':'empty-') + role);
  fs.mkdirSync(cwd, { recursive: true });
  check(((native && previous) || !fs.readdirSync(cwd).length) && !fs.lstatSync(cwd).isSymbolicLink(), '工作区不为空或是链接');
  const lock = path.join(root, 'tasks', '.active');
  fs.mkdirSync(lock);
  try {
    const current = control('status',id,'--compact');
    check(current.status === 'waiting' && current.round === job.round && current.pending.includes(role), '任务状态已变化');
    const attempt = path.join(dir, 'attempt-' + attemptNo);
    fs.mkdirSync(attempt);
    const record = { ...route, ...selection, role, round: job.round, started: new Date().toISOString(), briefSha256: sha(brief), native, inputBytes: Buffer.byteLength(brief),
      resume: session ?? null, status:'running', ownerPid:process.pid };
    const log = () => {
      const f = path.join(attempt, 'run.json');
      fs.writeFileSync(f+'.tmp',JSON.stringify(record,null,2)); fs.renameSync(f+'.tmp',f);
    };
    log();
    try {
      const env = environment(paths);
      const patch = !native && selection.model === flash ? '' : ' --patch ../attempt-' + attemptNo + '/route.yml';
      if (patch) {
        let yaml=overlay(fs.readFileSync(profile+'/cordis.patch.yml','utf8'),selection.model);
        if(native){
          yaml=yaml.replace(/- --permission-mode\r?\n          - default/,'- --permission-mode\n          - auto')
            .replace(/- --tools\r?\n          - ''/,'- --tools\n          - default')
            .replace(/          - --max-turns\r?\n          - '1'\r?\n/,'');
          check(yaml.includes('- auto') && yaml.includes('- --tools\n          - default') && !yaml.includes('--max-turns'),'工具配置异常');
        }
        fs.writeFileSync(path.join(attempt,'route.yml'),yaml);
      }
      preflight(paths,cwd,patch,selection.model,native);
      if(native){
        record.seedFiles=stageFiles(cwd,inputs);
        log();
      }
      const ready=control('status',id,'--compact');
      check(ready.status==='waiting' && ready.round===job.round && ready.pending.includes(role),'任务已中断');
      const resume = session ? ' --session-id ' + session : '';
      const line = '""' + paths.cli + '" headless' + patch + ' --json --permission-mode '+(native?'workspace-write':'read-only')+' --approval-policy never' + resume + ' -"';
      const child = spawn('C:\\Windows\\System32\\cmd.exe',['/d','/s','/c',line],
        { cwd, env, windowsVerbatimArguments:true, windowsHide:true });
      let failure, final, stderr = '', tools = 0;
      const stop = why => {
        if (failure) return;
        failure = why;
        if (child.exitCode !== null || !child.pid) return;
        const killed = spawnSync('C:\\Windows\\System32\\taskkill.exe',['/PID',String(child.pid),'/T','/F'],{ windowsHide:true,timeout:6000 });
        if (killed.status !== 0 && child.exitCode === null) child.kill();
      };
      const interrupted = () => stop('operator interrupt');
      process.once('SIGINT', interrupted);
      const done = new Promise((resolve,reject) => {child.once('error',reject);child.once('close',resolve);});
      child.stdin.on('error', () => stop('stdin failure'));
      child.stderr.setEncoding('utf8').on('data', data => { stderr = (stderr+data).slice(-3000); });
      const poll = setInterval(() => {
        try {
          const state = read(path.join(root, 'runs',id,'state.json'));
          if (state.status !== 'waiting' || !state.pending.includes(role) || state.round !== job.round) stop('stopped by task state');
          if (state.deadline !== null && Date.now() >= state.deadline) stop('timeout');
        } catch { stop('task state unavailable'); }
      }, 400);
      const lines = createInterface({input:child.stdout,crlfDelay:Infinity});
      lines.on('line', str => {
        try {
          const e = JSON.parse(str);
          if (final || e.type === 'error') return stop('DSH stream error');
          if (e.type === 'session') {
            if (record.session || (session && e.sessionId !== session)) return stop('session mismatch');
            record.session = e.sessionId; log();
          }
          if (e.type === 'tool_call') { tools++; if(!native) stop('unexpected tool call'); }
          if (e.type === 'final') final = e;
        } catch { stop('invalid stream'); }
      });
      const delivery = work
        ? 'Do the requested work in full, including implementation, matching tests and self-review for coding tasks. Fix issues before handing off. Keep summary and risks short. Return code as an array of complete file contents (strings), matching files in order. For advice use empty arrays for files and code and give the answer in summary. '
        : 'Return code as one complete source file as a JSON string, empty for advice. ';
      if(native) child.stdin.end('Use your native file and command tools only inside the current task directory. Implement the entire task, create tests, run them and fix errors until verified. No external services, network, secrets, system changes, package installs or accessing parent paths. Stop if permissions or inputs are missing. Return exactly one JSON object with verdict pass or blocked, summary (short), files (relative filenames), tests (real results), risks (strings), code (empty array). Do not repeat file contents. Task:\n'+brief);
      else child.stdin.end('Work only with the text below. Never use tools. Reply with exactly one JSON object. ' +
        'Use verdict pass, revise or blocked. Include summary (nonempty string), files, tests, risks (string arrays), and code. ' + delivery +
        'Do not claim to run tests. No markdown fences. Task:\n' + brief);
      try { record.exit = await done; } finally { clearInterval(poll); process.off('SIGINT',interrupted); }
      record.tools = tools;
      record.end = final?.reason?.kind;
      const code = stderr.match(/dsh: ([A-Z_]{3,60}):/)?.[1];
      check(!failure && record.exit === 0 && record.session && record.session === final?.sessionId &&
        record.end === 'completed' && !final.truncated, code || failure || 'DSH failed or incomplete');
      record.outputBytes=Buffer.byteLength(final.text);
      record.verifiedModel=confirmRoute(home,record.session,selection.model);
      fs.writeFileSync(path.join(attempt,'answer.txt'),final.text);
      const value = parseReply(final.text,extractStructuredJson);
      check(value && (work ? Array.isArray(value.code) : typeof value.code === 'string'),'报告格式错误，保留原回答供人工复核');
      const {code:source,...report} = value;
      validateReport(report);
      if(native) {
        check(source.length===0,'原生任务请只返回文件清单');
        for(const f of report.files){
          check(f && !path.isAbsolute(f) && !f.includes(':') && !f.split(/[\\/]/).includes('..'),'交付路径越界');
          const target=path.resolve(cwd,f);
          check(fs.realpathSync(target).startsWith(fs.realpathSync(cwd)+path.sep) && fs.statSync(target).isFile(),'未找到工作区文件');
        }
        check(report.verdict!=='pass'||report.files.length>0,'没有实际文件');
      } else if (work) {
        check(source.length === report.files.length && source.every(s => typeof s === 'string'),
          '候选内容与文件清单不一致，停止登记');
        // Model-supplied filenames are labels only, never filesystem paths.
        source.forEach((s,i) => fs.writeFileSync(path.join(attempt,'candidate-'+(i+1)+'.txt'),s,{flag:'wx'}));
      } else if (source) fs.writeFileSync(path.join(attempt,'candidate.txt'),source);
      const target = path.join(attempt,'report.json');
      fs.writeFileSync(target, JSON.stringify(report,null,2));
      record.status='unsubmitted';
      const next = control('submit-dsh',id,role,target,'--compact');
      record.status='received';
      if (work) print({id,attempt,model:record.verifiedModel,status:next.status,pending:next.pending,
        verdict:report.verdict,summary:report.summary.slice(0,400),candidates:source.length,...(native?{workspace:cwd,files:report.files.length,dshEvents:tools}:{}),risks:report.risks.length});
      else print({id,attempt,...selection,report,pending:next.pending,session:record.session});
    } catch (err) {
      if (record.status === 'running') record.status='failed';
      record.error = String(err.message).slice(0,240); throw err;
    } finally {record.finished = new Date().toISOString(); log();}
  } finally { fs.rmdirSync(lock); }
}
run().catch(err => {console.error(err.message); process.exitCode=2;});
