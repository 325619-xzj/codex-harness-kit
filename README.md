# Codex Harness Kit

**在 Windows 上让 Codex 指导，WorkBuddy 里的模型执行。** 把一份经过审核的简报交给 DeepSeek Harness（DSH），收回实现和测试文件，再由 Codex 验收。需要返工时可以继续同一会话。

Windows 11 · Node.js 24 · v0.2.0 · MIT · 无须 npm install

> 这个项目适合已有兼容 DSH、WorkBuddy Code 和 ACP 适配器的用户。它不会安装这些软件、代为登录或提供免费模型。真实委派会使用所选 WorkBuddy 账号的权益。Codex 处理需求和验证结果仍消耗自身额度。尚无实测节省比例。

## 选择工作方式

| 模式 | WorkBuddy 的工作 | 适合的任务 |
|---|---|---|
| `work` | 阅读获准简报，返回候选源码和测试，不启用本地工具 | 审查、方案、生成代码 |
| `native` | 在独立任务目录中编辑文件、执行命令和调试，再交付文件清单 | 可信公开样例、独立模块 |
| 离线演示 | 只运行本仓库附带的模拟报告与断言 | 先了解交接流程，不需要账号 |

`native` 使用官方 auto 权限。**独立目录不等于系统沙箱**，原生工具具备本机执行能力。只处理可信输入，建议在隔离环境试用。默认示例使用 `work`。本项目没有提供、转售或绕过任何平台额度。

## 先运行离线演示

解压后在仓库根目录打开 PowerShell。下面两条命令只用本地示例和临时目录，模型调用为零。

```powershell
node examples/demo.mjs
node --test
```

```text
[模拟] author 第一版只判断能否被 4 整除 → lead
[模拟] lead 1900 年不是闰年，请修正世纪年规则 → author
[模拟] author 整百年需被 400 整除 → lead
[模拟] lead 本地 4 个公开用例通过 → done
```

模拟演示使用写好的角色报告和实际运行的 JavaScript 断言。[开发过程与验证范围](VALIDATION.md)单独列出真实模型贡献、模拟测试和仍需复现的项目。

## 接入已有环境

| 组件 | 本版校验条件 |
|---|---|
| Windows / Node.js | Windows 11 实测，Node 24.x，需支持 zstd |
| DSH、dsh-base、dsh-headless | 0.2.2-rc.5 |
| WorkBuddy Code | 2.191.0，已登录目标账号 |
| @zaimokuza/dsh-acp-adapter | 0.2.2-rc.5.7，已装在对应账号的 web profile 中 |

先核对两个目录。工具根目录下必须有 `harness\node_modules\.bin\dsh.cmd` 和 `cli\node_modules\@tencent-ai\codebuddy-code`。账号根目录下必须有 `codebuddy` 和 `home\profiles\web\node_modules\@zaimokuza\dsh-acp-adapter`。只使用可信安装，不要填写令牌或密码。没有这套目录布局时请仅试用离线演示。

```powershell
$shared = Read-Host '输入工具根目录的盘符绝对路径'
$account = Read-Host '输入已授权的账号根目录的盘符绝对路径'
node src/setup.mjs $shared $account
if ($LASTEXITCODE) { throw '初始化失败，停止' }
node src/wb.mjs check
if ($LASTEXITCODE) { throw '配置未通过，停止' }
node src/wb.mjs refresh
if ($LASTEXITCODE) { throw '模型目录不可用，停止' }
node src/install-skill.mjs
```

- `setup` 只在本地应用数据目录创建独立配置与适配器目录联接，已有目录拒绝覆盖。`check` 调用真实 DSH 的 `--dump-config`，核对最终生效的路由与工具限制，不发送提示。
- `refresh` 使用现有 WorkBuddy CLI 读取 ACP 模型目录，可能联网并创建空会话。只采纳内置清单中的 ID。`models` 读取本地快照。倍率可变，不能据此保证单次费用。
- 安装技能后保持仓库位置不变，新开 Codex 会话输入下面这句话。安装器默认使用 .codex 下的 skills，设置了 CODEX_HOME 时以该目录为准。

> $codex-harness-kit 用公开示例实现闰年判断，主要实现和单测交给 DeepSeek Flash。你先预览模型，等我确认后再执行，最后用 1900、2000、2100 验收。

## 也可以直接使用命令行

下面先建任务、选型和预览，尚未发送简报。

```powershell
$id = (node src/collab.mjs new delegate '公开闰年示例' | ConvertFrom-Json).id
node src/wb.mjs plan $id author auto
```

确认账号、目录倍率和[公开简报](examples/brief.txt)后，下一条 work 命令会发起一次真实委派。不要把私有项目或会话原文直接当成简报。

```powershell
node src/wb.mjs work $id author (Resolve-Path .\examples\brief.txt).Path auto
node src/wb.mjs summary $id
```

`auto` 按任务目标和角色选型。常规实现倾向 DeepSeek Flash，审查倾向 GLM，联合设计倾向 MiMo。也可直接填 `models` 返回的准确 ID。`economy` 在轻量候选中选择低倍率。已成功交付的同一角色会复用先前会话与模型。

`work` 只在控制台输出短摘要，完整内容保存在返回的 attempt 目录。`report.json` 的 files 依次对应 `candidate-1.txt`、`candidate-2.txt` 等文件。请把内容视作未经验证的外部输入，不直接使用模型生成的路径和命令。先审查，再把选中的代码放进隔离副本，在本机运行测试。旧入口 `send` 只交付单文件或建议。

### 可选的原生执行

针对可信公开样例，另建独立任务。下面的 native 命令会消耗 WorkBuddy 权益。它与 work 是两种选择，无需对同一个任务各跑一次。

```powershell
$id = (node src/collab.mjs new delegate '实现闰年判断并运行测试' | ConvertFrom-Json).id
node src/wb.mjs plan $id author auto
node src/wb.mjs native $id author (Resolve-Path .\examples\native.txt).Path auto
node src/wb.mjs usage $id
```

首轮可在 auto 后按空格追加已经逐份确认可共享的绝对文件路径。仅支持普通文件，每个最多 256000 字节，复制到同一目录，不保留子目录层次。拒收同名、链接和疑似敏感输入。不要复制密钥、未审日志、个人文件或整个仓库。

在返回的 workspace 中核对相对文件和实际差异。必要时提交 revise，再使用同一角色、同一命令发送反馈，省略追加文件。禁止在同一角色的成功会话中途切换工具模式。usage 展示尝试次数、模型分布、简报和最终文本的 UTF-8 字节数。measured 表示有回复字节记录的次数。内部工具动作可能不透传，不能从 dshEvents 推断实际命令数。points 和 codexTokens 未知时为 null。

### 提交验收结论

验收报告用 UTF-8 JSON 保存到仓库外。以下为填写格式，必须改成实测证据。

```json
{"verdict":"revise","summary":"1900 年应返回 false，请修正并补测。","files":[],"tests":["世纪年断言未通过"],"risks":[]}
```

```powershell
$report = Read-Host '输入本地验收报告绝对路径'
node src/collab.mjs submit $id lead $report --compact
```

`revise` 允许再次给 author 发送脱敏反馈，`pass` 表示通过，`blocked` 表示受阻。不会自动重发。用 `node src/collab.mjs pause $id` 暂停，把 pause 换为 resume、cancel、takeover 可恢复、取消或转人工。等待原进程退出后再恢复。默认无本地单次时长和实时返工次数上限，可在 new 命令末尾加任务总秒数。上游仍可能超时或限流。单份安装同时只运行一个外部请求。

## 数据和故障处理

- work 和 send 不开放原生工具，native 单独启用。简报最多 16000 字节，关键词拦截不能代替人工脱敏。进程隔离不等于系统沙箱。使用公开样例或明确获准的数据。
- 配置、会话、简报哈希、候选内容和日志放在 `%LOCALAPPDATA%\CodexHarnessKit`。不要上传它，也不要把仓库放进这个目录。浏览器无须保持打开。
- 发现额外配置、版本变化、模型不匹配、认证或额度错误时停下核对。避免修改版本检查或改用 API。格式不符时检查本机 answer.txt，不要自动重试。
- 任务停住时先用 `summary` 或 `status` 查看。先确认原进程已经结束再处理残留锁。需要反馈问题时只附组件版本和脱敏的错误摘要。
- 更新前暂停任务，备份旧目录。停用时将 codex-harness-kit 从技能目录移出。完整退出后可把整个独立状态目录改名保留，再初始化新版。恢复时移开新版后还原旧名及对应代码。适配器是目录联接，切勿递归删除它指向的原插件。

第三方代码与许可见 [THIRD_PARTY.md](THIRD_PARTY.md)。项目采用 [MIT 许可](LICENSE)。
