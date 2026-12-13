import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { win32 } from 'node:path';
import { layout, inspect } from '../src/layout.mjs';

function temp(t) {
  const base = fs.mkdtempSync(win32.join(os.tmpdir(), 'layout-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return base;
}

function build(base, v = {}) {
  const paths = layout(win32.join(base, '本地 应用'), win32.join(base, '工具 目录'), win32.join(base, '账号 产品'));
  const write = (file, body) => { fs.mkdirSync(win32.dirname(file), { recursive: true }); fs.writeFileSync(file, body); };
  write(paths.cli, '@echo off');
  write(paths.binary, 'bin');
  fs.mkdirSync(paths.config, { recursive: true });
  write(win32.join(paths.adapter, 'package.json'), JSON.stringify({ version: v.adapter ?? '0.2.2-rc.5.7' }));
  write(win32.join(win32.dirname(win32.dirname(paths.binary)), 'package.json'), JSON.stringify({ version: v.core ?? '2.191.0' }));
  for (const name of ['dsh', 'dsh-headless', 'dsh-base'])
    write(win32.join(paths.packages, name, 'package.json'), JSON.stringify({ version: v[name] ?? '0.2.2-rc.5' }));
  return paths;
}

test('layout 映射为反斜杠绝对路径', () => {
  const p = layout('C:\\Users\\张三\\AppData\\Local', 'D:\\Program Files\\工具', 'E:\\账号 数据');
  assert.equal(p.state, 'C:\\Users\\张三\\AppData\\Local\\CodexHarnessKit');
  assert.equal(p.cli, 'D:\\Program Files\\工具\\harness\\node_modules\\.bin\\dsh.cmd');
  assert.equal(p.binary, 'D:\\Program Files\\工具\\cli\\node_modules\\@tencent-ai\\codebuddy-code\\bin\\codebuddy');
  assert.equal(p.config, 'E:\\账号 数据\\codebuddy');
  assert.equal(p.adapter, 'E:\\账号 数据\\home\\profiles\\web\\node_modules\\@zaimokuza\\dsh-acp-adapter');
  assert.equal(p.packages, 'D:\\Program Files\\工具\\harness\\node_modules\\@deepseek-ai');
  assert.ok(Object.values(p).every((x) => win32.isAbsolute(x) && !x.includes('/')));
});

test('拒绝危险与非法参数', () => {
  const ok = 'C:\\ok';
  for (const bad of ['\\\\server\\share', '//server/share', 'relative\\dir', 'C:\\a\\..\\b', '%TEMP%\\x', 'C:\\a&b', 'C:\\a"b', 'C:\\a\u0001b'])
    assert.throws(() => layout(bad, ok, ok), /local/, bad);
  assert.throws(() => layout(ok, ok, undefined), /account/);
});

test('inspect 返回包版本', (t) => {
  const paths = build(temp(t));
  assert.deepEqual(inspect(paths), {
    '@zaimokuza/dsh-acp-adapter': '0.2.2-rc.5.7',
    '@tencent-ai/codebuddy-code': '2.191.0',
    dsh: '0.2.2-rc.5',
    'dsh-headless': '0.2.2-rc.5',
    'dsh-base': '0.2.2-rc.5',
  });
});

test('inspect 捕获配置冲突与版本异常', (t) => {
  const paths = build(temp(t));
  fs.writeFileSync(win32.join(paths.config, '.env'), 'X=1');
  assert.throws(() => inspect(paths), /config/);
  fs.rmSync(win32.join(paths.config, '.env'));
  fs.writeFileSync(win32.join(paths.config, 'models.json'), '{}');
  assert.throws(() => inspect(paths), /config/);
  fs.rmSync(win32.join(paths.config, 'models.json'));
  assert.throws(() => inspect(build(temp(t), { dsh: '0.0.0' })), /dsh 版本/);
  assert.throws(() => inspect(build(temp(t), { core: '2.0.0' })), /codebuddy-code 版本/);
  const miss = build(temp(t));
  fs.rmSync(win32.join(miss.packages, 'dsh-base'), { recursive: true });
  assert.throws(() => inspect(miss), /dsh-base/);
  const gone = build(temp(t));
  fs.rmSync(gone.cli);
  assert.throws(() => inspect(gone), /cli/);
});

