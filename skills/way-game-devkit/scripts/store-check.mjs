#!/usr/bin/env node
// 小红书存档模块的故障测试：在模拟容器里让读写报错、没回执、迟到落盘，看继续玩、重进后能不能读回新进度。
//   node store-check.mjs [xhs-store.js 路径] [--rounds 300] [--seed 1]
// 默认测 devkit 的模板；传项目里的副本路径就测那一份（前缀自动读）。有失败退出码非 0。
// 时间是虚拟的，几百局几秒跑完，同一个种子每次结果一样。模拟容器不能代替真机。
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i < 0 ? def : Number(args.splice(i, 2)[1]);
};
const rounds = opt('--rounds', 300);
const firstSeed = opt('--seed', 1);
const file = args[0] ? resolve(args[0]) : join(dirname(fileURLToPath(import.meta.url)), '../assets/platform/xhs-store.js');
const source = readFileSync(file, 'utf8');
const PREFIX = (source.match(/const PREFIX = '([^']+)'/) || [])[1];
if (!PREFIX) throw new Error('没找到 PREFIX：' + file);
const SAVE = PREFIX + 'save';
const SIDE = PREFIX + 'side';

// 每次「重进」都要一份全新的模块状态：把 export 去掉包成函数，免得反复读盘。
const names = [...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]);
const instantiate = new Function(source.replace(/^export /gm, '') + `\nreturn { ${names.join(', ')} };`);

// 虚拟时钟：没有别的事可做时直接跳到下一个定时器，结果不受机器快慢影响。
let clock = 1e6;
let order = 0;
const timers = new Map();
globalThis.setTimeout = (fn, ms = 0) => { timers.set(++order, { at: clock + Math.max(0, ms), fn }); return order; };
globalThis.clearTimeout = (id) => { timers.delete(id); };
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
(function pump() {
  let next = 0;
  timers.forEach((t, id) => { if (!next || t.at < timers.get(next).at) next = id; });
  if (next) {
    const { at, fn } = timers.get(next);
    timers.delete(next);
    clock = at;
    fn();
  }
  queueMicrotask(() => process.nextTick(pump)); // 等微任务全部跑完再走下一步；不回事件循环，机器忙时也快
})();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// fault(op, key, data) 返回 undefined 正常 | 'error' 报错 | 'hang' 没回执也没写 | 毫秒数 迟到这么久才落盘和回执
function createHost(disk, local = {}) {
  const host = { disk, fault: () => undefined, dead: false, onLanded: () => {}, writes: 0 };
  const call = (op, key, data, act) => {
    if (host.dead) return new Promise(() => {});
    const f = host.fault(op, key, data);
    if (f === 'error') return Promise.reject({ errCode: 2001, errMsg: op + ':fail' });
    if (f === 'hang') return new Promise(() => {});
    return new Promise((ok) => {
      const run = () => { if (!host.dead) ok(act()); };
      if (f) setTimeout(run, f); else queueMicrotask(run);
    });
  };
  host.window = {
    xhs: {
      launchOptions: { miniToolEnv: { buildVersion: 9510001 } },
      miniTool: {
        getStorageInfo: () => call('info', '', '', () => ({ keys: [...disk.keys()], errMsg: 'getStorageInfo:ok' })),
        getStorage: ({ key }) => call('get', key, '', () => ({ data: disk.has(key) ? disk.get(key) : '', errMsg: 'getStorage:ok' })),
        setStorage: ({ key, data }) => {
          host.writes++;
          return call('set', key, data, () => {
            disk.set(key, data);
            host.onLanded(key, data);
            return { errMsg: 'setStorage:ok' };
          });
        },
      },
    },
  };
  const keys = Object.keys(local);
  host.localStorage = { get length() { return keys.length; }, key: (i) => keys[i], getItem: (k) => (k in local ? local[k] : null), setItem: (k, v) => { local[k] = v; } };
  return host;
}

async function open(host, options) {
  const s = instantiate();
  globalThis.window = host.window;
  globalThis.localStorage = host.localStorage;
  const game = { s, told: 0 };
  s.onUnsaved(() => { game.told++; });
  await s.initStore(options);
  return game;
}

const save = (n, who = 'a') => JSON.stringify({ n, who });
const num = (text) => (text ? JSON.parse(text).n : 0);
const ahead = (key, temp, main) => num(temp) > num(main);
const fresh = (extra = {}) => new Map(Object.entries({ [SAVE]: save(100), [SIDE]: 'x', [PREFIX + 'migrated']: '1', ...extra }));

let failed = 0;
async function test(name, fn) {
  const problems = [];
  const eq = (what, got, want) => { if (got !== want) problems.push(`${what}：得到 ${got}，应为 ${want}`); };
  try { await fn(eq); } catch (e) { problems.push('抛错 ' + (e && e.stack || JSON.stringify(e))); }
  if (problems.length) failed++;
  console.log((problems.length ? 'FAIL ' : 'ok   ') + name + problems.map((p) => '\n       ' + p).join(''));
}
// 关掉当前这一场，没有故障地重进
async function reopen(host, options) {
  host.dead = true;
  return open(createHost(host.disk), options);
}

await test('正常：存了重进读得回', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  g.s.setItem(SAVE, save(101));
  await g.s.flushStore();
  eq('重进', num((await reopen(h)).s.getItem(SAVE)), 101);
  eq('提示', g.told, 0);
});

await test('新玩家：空存储能存', async (eq) => {
  const h = createHost(new Map());
  const g = await open(h);
  eq('开局', g.s.getItem(SAVE), null);
  g.s.setItem(SAVE, save(1));
  await g.s.flushStore();
  eq('重进', num((await reopen(h)).s.getItem(SAVE)), 1);
});

await test('键在但读到空串：当没有记录，能存', async (eq) => {
  const h = createHost(fresh({ [SAVE]: '' }));
  const g = await open(h);
  eq('开局', g.s.getItem(SAVE), null);
  g.s.setItem(SAVE, save(1));
  await g.s.flushStore();
  eq('重进', num((await reopen(h)).s.getItem(SAVE)), 1);
});

await test('取不到客户端版本：只放内存、提示、原档不动', async (eq) => {
  const h = createHost(fresh());
  h.window.xhs.launchOptions = {};
  const g = await open(h);
  g.s.setItem(SAVE, save(1));
  await wait(1000);
  eq('盘上', num(h.disk.get(SAVE)), 100);
  eq('写调用', h.writes, 0);
  eq('提示', g.told, 1);
});

await test('一次写入没回执：后面照样能存，并提示', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  let n = 0;
  h.fault = (op) => (op === 'set' && n++ === 0 ? 'hang' : undefined);
  g.s.setItem(SAVE, save(101));
  await wait(100);
  g.s.setItem(SAVE, save(102));
  await wait(8000);
  eq('提示', g.told >= 1 || num(h.disk.get(SAVE)) === 102, true);
  eq('重进', num((await reopen(h)).s.getItem(SAVE)), 102);
});

await test('写入一直没回执：flush 会结束，并提示', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  h.fault = (op) => (op === 'set' ? 'hang' : undefined);
  g.s.setItem(SAVE, save(101));
  eq('flush', await Promise.race([g.s.flushStore().then(() => '结束'), wait(15000).then(() => '卡住')]), '结束');
  eq('提示', g.told, 1);
});

await test('写失败后玩家不再操作：自己补写', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  h.fault = (op) => (op === 'set' ? 'error' : undefined);
  g.s.setItem(SAVE, save(101));
  await wait(1000);
  h.fault = () => undefined;
  await wait(20000);
  eq('盘上', num(h.disk.get(SAVE)), 101);
});

await test('旧值写失败、新值写成：离开时不会把旧值写回去', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  h.fault = (op, key, data) => (op === 'set' && num(data) === 101 ? 'error' : undefined);
  g.s.setItem(SAVE, save(101));
  await Promise.resolve();
  g.s.setItem(SAVE, save(102));
  await wait(500);
  h.fault = () => undefined;
  await g.s.flushStore();
  eq('盘上', num(h.disk.get(SAVE)), 102);
});

await test('超时的旧写入迟到落盘：不会盖掉新进度', async (eq) => {
  const h = createHost(fresh());
  const g = await open(h);
  let n = 0;
  h.fault = (op) => (op === 'set' && n++ === 0 ? 12000 : undefined);
  g.s.setItem(SAVE, save(101));
  await wait(6000);
  g.s.setItem(SAVE, save(102));
  await wait(20000);
  eq('盘上', num(h.disk.get(SAVE)), 102);
});

await test('读取偶发报错：自动重试，原档读得到', async (eq) => {
  const h = createHost(fresh());
  const seen = {};
  h.fault = (op, key) => (op !== 'set' && !seen[op + key] && (seen[op + key] = 1) ? 'error' : undefined);
  const g = await open(h);
  eq('开局', num(g.s.getItem(SAVE)), 100);
});

await test('次要键读不出：主档照常存，坏的那个键原样留着', async (eq) => {
  const h = createHost(fresh());
  h.fault = (op, key) => (op === 'get' && key === SIDE ? 'error' : undefined);
  const g = await open(h);
  eq('开局', num(g.s.getItem(SAVE)), 100);
  g.s.setItem(SAVE, save(101));
  await g.s.flushStore();
  const again = await reopen(h);
  eq('重进', num(again.s.getItem(SAVE)), 101);
  eq('次要键', again.s.getItem(SIDE), 'x');
});

for (const kind of ['error', 'hang']) {
  await test(`主档读不出（${kind}）：临时进度留得住，原档不被覆盖，恢复后取靠前的`, async (eq) => {
    const h = createHost(fresh());
    const bad = (op, key) => (op === 'get' && key === SAVE ? kind : undefined);
    h.fault = bad;
    const g = await open(h, { ahead });
    eq('报告读不出的键', g.s.unreadKeys().join(), SAVE);
    g.s.setItem(SAVE, save(1, 'temp'));
    await g.s.flushStore();
    eq('原档', num(h.disk.get(SAVE)), 100);
    // 还是读不出：接着临时进度玩
    h.dead = true;
    const h2 = createHost(h.disk);
    h2.fault = bad;
    const g2 = await open(h2, { ahead });
    eq('接着临时进度', num(g2.s.getItem(SAVE)), 1);
    g2.s.setItem(SAVE, save(2, 'temp'));
    await g2.s.flushStore();
    const g3 = await reopen(h2, { ahead });
    eq('恢复后', num(g3.s.getItem(SAVE)), 100);
    eq('落选的能找回', num(g3.s.lostItem(SAVE)), 2);
  });
}

await test('临时进度更靠前：接回主档，换下的原档能找回', async (eq) => {
  const h = createHost(fresh());
  h.fault = (op, key) => (op === 'get' && key === SAVE ? 'error' : undefined);
  const g = await open(h, { ahead });
  g.s.setItem(SAVE, save(150));
  await g.s.flushStore();
  const h2 = createHost(h.disk);
  h.dead = true;
  const g2 = await open(h2, { ahead });
  eq('开局', num(g2.s.getItem(SAVE)), 150);
  await wait(1000);
  const g3 = await reopen(h2, { ahead });
  eq('再重进', num(g3.s.getItem(SAVE)), 150);
  eq('盘上主档', num(h.disk.get(SAVE)), 150);
  eq('原档能找回', num(g3.s.lostItem(SAVE)), 100);
});

await test('原档和临时键都读不出：两份都不动，并提示', async (eq) => {
  const h = createHost(fresh({ [PREFIX + '~temp.' + SAVE]: save(150) }));
  h.fault = (op, key) => (op === 'get' && key !== SIDE ? 'error' : undefined);
  const g = await open(h, { ahead });
  g.s.setItem(SAVE, save(1));
  await wait(1000);
  eq('提示', g.told, 1);
  eq('恢复后', num((await reopen(h, { ahead })).s.getItem(SAVE)), 150);
});

await test('临时进度接回主档时写失败：临时键不清，下次再接', async (eq) => {
  const h = createHost(fresh({ [PREFIX + '~temp.' + SAVE]: save(150) }));
  h.fault = (op, key) => (op === 'set' && key === SAVE ? 'error' : undefined);
  await open(h, { ahead });
  await wait(3000);
  eq('恢复后', num((await reopen(h, { ahead })).s.getItem(SAVE)), 150);
});

await test('没给比较规则：原档优先，临时进度能找回', async (eq) => {
  const h = createHost(fresh());
  h.fault = (op, key) => (op === 'get' && key === SAVE ? 'error' : undefined);
  const g = await open(h);
  g.s.setItem(SAVE, save(150));
  await g.s.flushStore();
  const g2 = await reopen(h);
  eq('开局', num(g2.s.getItem(SAVE)), 100);
  eq('临时的', num(g2.s.lostItem(SAVE)), 150);
});

await test('主档读不出时，浏览器存储里的旧档不会盖过去', async (eq) => {
  const disk = fresh();
  disk.delete(PREFIX + 'migrated');
  const h = createHost(disk, { [SAVE]: save(7) });
  h.fault = (op, key) => (op === 'get' && key === SAVE ? 'error' : undefined);
  await open(h);
  await wait(1000);
  eq('盘上', num(disk.get(SAVE)), 100);
});

await test('浏览器存储的旧档搬进来一次', async (eq) => {
  const h = createHost(new Map(), { [SAVE]: save(7) });
  const g = await open(h);
  await wait(1000);
  eq('盘上', num(h.disk.get(SAVE)), 7);
  eq('标记', h.disk.get(PREFIX + 'migrated'), '1');
  eq('内存', num(g.s.getItem(SAVE)), 7);
});

// 随机：反复 开 → 玩 → 关（或杀页），读写随机出错。每场之后无故障重进，进度不能少于已经确认写成的。
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function chaos(seed) {
  const rnd = random(seed);
  const disk = new Map();
  let confirmed = 0;
  for (let session = 0; session < 6; session++) {
    const h = createHost(disk);
    const rate = rnd() < 0.3 ? 0 : rnd() * 0.5;
    const badKey = rnd() < 0.3 ? SAVE : null; // 这一场主档一直读不出
    let late = false;
    h.fault = (op, key) => {
      if (op === 'get' && key === badKey) return 'error';
      if (rnd() >= rate) return undefined;
      const r = rnd();
      if (r < 0.6) return 'error';
      if (r < 0.75) return 'hang';
      if (op === 'set') late = true;
      return 1000 + rnd() * 9000;
    };
    h.onLanded = (key, data) => { if (data && data[0] === '{') confirmed = Math.max(confirmed, num(data)); };
    const g = await open(h, { ahead });
    let n = num(g.s.getItem(SAVE));
    for (let i = 0; i < 6; i++) {
      n++;
      g.s.setItem(SAVE, save(n));
      await wait(rnd() * 3000);
    }
    // 有迟到写入的场次等它补写完再关：落盘和补写之间被杀页是已知限制
    if (late || rnd() < 0.5) {
      h.fault = () => undefined;
      await wait(12000);
      await g.s.flushStore();
      await wait(200);
    }
    h.dead = true;
    const check = createHost(new Map(disk));
    const got = num((await open(check, { ahead })).s.getItem(SAVE));
    check.dead = true;
    if (got < confirmed) return `seed ${seed} 第 ${session + 1} 场：确认写成过 ${confirmed}，重进只有 ${got}`;
  }
  return '';
}

await test(`随机故障 ${rounds} 局`, async (eq) => {
  const bad = [];
  for (let s = firstSeed; s < firstSeed + rounds && bad.length < 5; s++) {
    timers.clear(); // 上一局留下的补写定时器
    const r = await chaos(s);
    if (r) bad.push(r);
  }
  eq('出事的局', bad.join('；'), '');
});

console.log(failed ? `${failed} 项没过` : '全过');
process.exit(failed ? 1 : 0);
