import fs from 'node:fs';
import { win32 } from 'node:path';

const BAD = /[\x00-\x1f\x7f%$"'`&|<>^;,!()]/;

function dir(name, value) {
  if (typeof value !== 'string' || value === '') throw new Error(`${name} 不能为空`);
  if (BAD.test(value)) throw new Error(`${name} 含危险字符`);
  if (/^[\\/]{2}/.test(value)) throw new Error(`${name} 不能是 UNC 路径`);
  if (!win32.isAbsolute(value) || !/^[A-Za-z]:[\\/]/.test(value)) throw new Error(`${name} 不是本地盘符绝对路径`);
  if (value.split(/[\\/]/).includes('..')) throw new Error(`${name} 不能包含上级引用`);
  const p = win32.normalize(value);
  return p.length > 3 ? p.replace(/\\+$/, '') : p;
}

export function layout(local, shared, account) {
  const l = dir('local', local);
  const s = dir('shared', shared);
  const a = dir('account', account);
  return {
    state: win32.join(l, 'CodexHarnessKit'),
    cli: win32.join(s, 'harness', 'node_modules', '.bin', 'dsh.cmd'),
    binary: win32.join(s, 'cli', 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy'),
    config: win32.join(a, 'codebuddy'),
    adapter: win32.join(a, 'home', 'profiles', 'web', 'node_modules', '@zaimokuza', 'dsh-acp-adapter'),
    packages: win32.join(s, 'harness', 'node_modules', '@deepseek-ai'),
  };
}

const VERSIONS = {
  '@zaimokuza/dsh-acp-adapter': '0.2.2-rc.5.7',
  '@tencent-ai/codebuddy-code': '2.191.0',
  dsh: '0.2.2-rc.5',
  'dsh-headless': '0.2.2-rc.5',
  'dsh-base': '0.2.2-rc.5',
};

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

function version(root, name) {
  let raw;
  try { raw = fs.readFileSync(win32.join(root, 'package.json'), 'utf8'); }
  catch { throw new Error(`缺失 ${name} 的 package.json`); }
  let v;
  try { v = JSON.parse(raw).version; } catch { throw new Error(`${name} 的 package.json 无法解析`); }
  if (v !== VERSIONS[name]) throw new Error(`${name} 版本不符`);
  return v;
}

export function inspect(paths) {
  if (!isFile(paths.cli)) throw new Error('缺失 cli：dsh.cmd');
  if (!isFile(paths.binary)) throw new Error('缺失 binary：codebuddy');
  if (!isDir(paths.config)) throw new Error('缺失 config 目录');
  for (const bad of ['.env', 'models.json'])
    if (fs.existsSync(win32.join(paths.config, bad))) throw new Error(`config 冲突：存在 ${bad}`);
  const out = {};
  out['@zaimokuza/dsh-acp-adapter'] = version(paths.adapter, '@zaimokuza/dsh-acp-adapter');
  out['@tencent-ai/codebuddy-code'] = version(win32.dirname(win32.dirname(paths.binary)), '@tencent-ai/codebuddy-code');
  for (const name of ['dsh', 'dsh-headless', 'dsh-base'])
    out[name] = version(win32.join(paths.packages, name), name);
  return out;
}

