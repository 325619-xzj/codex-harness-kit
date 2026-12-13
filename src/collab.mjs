import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { extractStructuredJson } from '../vendor/cospan/schema.mjs';

import { root } from './environment.mjs';
import { validateReport } from './report.mjs';
const stages = {
  simple: [['solo']],
  delegate: [['author'], ['lead']],
  parallel: [['a', 'b'], ['lead']],
  review: [['a', 'b'], ['reviewA', 'reviewB'], ['lead']],
  joint: [['a', 'b'], ['lead']],
};
const [action, key, arg, param] = process.argv.slice(2);
const id = action === 'new' ? randomUUID() : key;
const check = (ok, message) => { if (!ok) throw new Error(message); };

function submit(job) {
  check(job.status === 'waiting' && job.pending.includes(arg), '当前不能提交此角色');
  const { value } = extractStructuredJson(fs.readFileSync(param, 'utf8').replace(/^\uFEFF/, ''));
  validateReport(value);
  const live = action === 'submit-dsh';
  if (live) {
    const base = path.join(root, 'tasks', id);
    const attempt = path.basename(path.dirname(param));
    check(/^attempt-[1-9]\d*$/.test(attempt) && path.resolve(param) === path.join(base, attempt, 'report.json'), '需要本次积分通道记录');
    job.offline = false;
  }
  job.results.push({ round: job.round, role: arg, ...value, ...(live ? {source:'DSH / WorkBuddy'} : {}) });
  job.pending = job.pending.filter(role => role !== arg);
  if (value.verdict === 'blocked') job.status = 'blocked';
  else if (job.pending.length) return;
  else if (value.verdict === 'revise' && ['solo','lead'].includes(arg)) {
    if (job.offline && job.round === 3) job.status = 'exhausted';
    else { job.round++; job.stage = 0; }
  } else if (++job.stage === stages[job.mode].length) job.status = 'done';
  if (job.status === 'waiting') job.pending = stages[job.mode][job.stage];
}

function run() {
  check(action !== 'live', 'LOCKED: 禁止默认直连。WorkBuddy 入口为 src/wb.mjs。');
  check(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id), '需要有效的任务 ID');
  const dir = path.join(root, 'runs', id);
  const file = path.join(dir, 'state.json');
  const now = Date.now();
  let job;
  if (action === 'new') {
    const seconds = param === undefined ? null : Number(param);
    check(seconds === null || (Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400 * 365), '省略超时表示不限时，指定时为 1 秒至一年');
    check(Object.hasOwn(stages, key) && arg?.trim(), 'new simple|delegate|parallel|review|joint "脱敏目标" [超时秒数]');
    job = { id, offline: true, mode: key, goal: arg, round: 1, stage: 0, status: 'waiting',
      seconds, deadline: seconds === null ? null : now + seconds * 1000, pending: stages[key][0], results: [], events: [] };
    fs.mkdirSync(dir, { recursive: true });
  }
  const lock = path.join(dir, '.lock');
  fs.mkdirSync(lock);
  try {
    job ??= JSON.parse(fs.readFileSync(file, 'utf8'));
    const record = event => job.events.push({ at: new Date(now).toISOString(), event, status: job.status, round: job.round });
    const expired = job.status === 'waiting' && job.deadline !== null && now >= job.deadline;
    if (expired) { job.status = 'timeout'; record('timeout'); }
    if (action === 'status' && !expired) return job;
    if (action === 'pause' && job.status === 'waiting') {
      if (job.deadline !== null) job.remaining = job.deadline - now;
      job.status = 'paused';
    } else if (action === 'resume' && ['paused','timeout'].includes(job.status)) {
      job.status = 'waiting';
      job.deadline = job.seconds === null ? null : now + (job.remaining ?? job.seconds * 1000);
      delete job.remaining;
    } else if (['takeover','cancel'].includes(action) && !['done','cancelled','taken_over'].includes(job.status)) {
      job.status = action === 'cancel' ? 'cancelled' : 'taken_over';
    } else if (['submit','submit-dsh'].includes(action) && !expired) submit(job);
    else check(expired || action === 'new', '操作或任务状态不允许');
    if (job.status !== 'timeout') record(action.startsWith('submit') ? action + ' ' + arg : action);
    fs.writeFileSync(file + '.tmp', JSON.stringify(job, null, 2));
    // A concurrent reader on Windows can transiently block replacement.
    for (let retry = 0; ; retry++) {
      try { fs.renameSync(file + '.tmp', file); break; }
      catch (err) {
        if (retry === 4 || !['EPERM','EACCES','EBUSY'].includes(err.code)) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
    }
    check(action === 'status' || job.status !== 'timeout', '超时，提交未接受，可 resume 或 takeover');
    return job;
  } finally { fs.rmdirSync(lock); }
}
try {
  const job = run();
  if (process.argv.at(-1) === '--compact' && ['status','submit-dsh','submit'].includes(action)) {
    delete job.results;
    delete job.events;
  }
  console.log(JSON.stringify(job));
}
catch (err) { console.error(err.message); process.exitCode = 2; }

