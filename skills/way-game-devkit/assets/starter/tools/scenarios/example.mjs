// peek 场景样例：node <devkit>/scripts/peek.mjs tools/scenarios/example.mjs --dist dist-debug --query 'debug=1&seed=7&save=0'
// 约定 window.__game 提供：info() 返回当前状态；toScreen(x, y) 把游戏坐标换成 CSS 像素，场景里就不用重抄布局公式。
export default async (t) => {
  await t.shot('01-menu');
  await t.tap(195, 420); // 开局
  let info = await t.until((i) => i && i.phase === 'playing', 600);
  // 点游戏里的一个目标：坐标从 info 里取，换算交给游戏
  // const at = await t.js(`window.__game.toScreen(${info.targets[0].x}, ${info.targets[0].y})`);
  // await t.tap(at.x, at.y);
  info = await t.step(60);
  await t.shot('02-playing');
  info = await t.until((i) => i && i.phase === 'over', 3600);
  await t.shot('03-over');
};
