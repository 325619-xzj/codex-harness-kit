import {setup} from './environment.mjs';
try {
  if(process.argv.length!==4) throw Error('用法 node src/setup.mjs "工具根目录" "已登录的账号根目录"');
  setup(process.argv[2],process.argv[3]);
  console.log('独立配置已建立。下一步 node src/wb.mjs refresh 查询模型目录，不发送模型提示。');
} catch(e) {
  console.error(e.code || e.message);
  process.exitCode=2;
}
