// 构建时定死一个目标：__TARGET__ 由构建脚本用 define 注入（'web' | 'xhs' | 'tap' | 'bili'）。
// 各实现只导出工厂函数、顶层无副作用，所以没选中的整份不会进产物。出包后可以验一下：
//   grep -c "miniTool" dist-tap/main.js   应为 0
import type { Platform } from './types';
import { createWeb } from './web';
import { createXhs } from './xhs';
import { createTap } from './tap';
import { createBili } from './bili';

declare const __TARGET__: 'web' | 'xhs' | 'tap' | 'bili';

export const platform: Platform =
  __TARGET__ === 'xhs' ? createXhs() : __TARGET__ === 'tap' ? createTap() : __TARGET__ === 'bili' ? createBili() : createWeb();
export type { Platform };
