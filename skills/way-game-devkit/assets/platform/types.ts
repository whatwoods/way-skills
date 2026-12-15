// 平台适配层的接口。游戏代码只通过它碰因平台而异的能力；每个目标平台一份实现，构建时选一个。
// 抄进项目的 src/platform/ 后按需删减：用不到的能力连字段一起删，不要留空实现给界面误用。

export type Target = 'web' | 'xhs' | 'tap' | 'bili';

export interface Platform {
  readonly target: Target;
  /** 进游戏前要等的事：读出存档、量好宿主按钮位置、初始化广告 */
  init(): Promise<void>;

  // ---- 存档：读是同步的（init 时全量读进内存），写在后台排队 ----
  /** null 是没有存档 */
  load(key: string): string | null;
  /** 存储整个用不了：这一场只放内存、不写回，免得盖掉原来的存档 */
  readonly readFailed: boolean;
  /** 有存档没读出来，这一场照常 save（自动写进临时键）。界面说一句「存档暂时没读出来，原来的进度还在，重进再试」 */
  readonly tempSave?: boolean;
  save(key: string, value: string): void;
  /** 这次没存上：界面给一句轻提示 */
  onUnsaved: () => void;
  /** 离开前把排队的写完 */
  flush(): Promise<void>;

  // ---- 设备 ----
  vibrate(kind: 'light' | 'medium' | 'heavy'): void;
  keepScreenOn(on: boolean): void;
  /** 顶部要让开的高度（状态栏 + 宿主按钮），CSS 像素；init 之后才准 */
  readonly topInset: number;
  /** 宿主右上角按钮的矩形，没有就是 null；贴右上角放控件前先看它 */
  readonly capsule: { left: number; top: number; right: number; bottom: number } | null;
  /** 单调时钟，毫秒。不要直接用 performance.now()：有的运行时没有，有的单位不是毫秒 */
  now(): number;

  // ---- 能力：can* 在 init 之后才准；为 false 的入口界面上不出现 ----
  readonly social: Social;
  readonly rank: Rank | null;
  readonly ads: Ads | null;
}

export interface Social {
  canSaveImage: boolean; canShare: boolean; canReward: boolean;
  /** 把画好的图交给用户：网页是下载，端内是存相册 */
  saveImage(canvas: HTMLCanvasElement, name: string): Promise<boolean>;
  /** 分享 / 发笔记。true 是拉起来了或用户自己取消了，false 是这里用不了 */
  share(opts: { title: string; text?: string; canvas?: HTMLCanvasElement }): Promise<boolean>;
  /** 赞赏作者（目前只有小红书） */
  reward(): Promise<boolean>;
  /** 关注作者（目前只有小红书）。没有这三项的平台界面上不出关注入口 */
  canFollow?: boolean;
  /** 启动时查一次：1 已关注、2 作者本人、0 未关注、-1 查不到（-1 不能当已关注） */
  followStatus?(): Promise<-1 | 0 | 1 | 2>;
  /** 拉起关注，面板关掉后 resolve。小红书是分享面板，关注后要重进游戏才查得到，所以拿不到结果 */
  follow?(): Promise<void>;
}

export interface Rank {
  submit(board: string, score: number): Promise<boolean>;
  /** 拉起平台自己的榜单页；平台没有这种页面时由游戏自己用 top() 画 */
  open?(board: string): Promise<void>;
  top?(board: string, n: number): Promise<{ name: string; avatar?: string; score: number; me?: boolean }[]>;
}

export interface Ads {
  rewardedReady(): boolean;
  /** true = 完整看完，才发奖励 */
  showRewarded(): Promise<boolean>;
  interstitialReady(): boolean;
  /** 不放或放完都会 resolve */
  showInterstitial(): Promise<void>;
}

/** 实现内部用：init 时要回填 topInset、ads 等只读字段 */
export type Mutable<T> = { -readonly [K in keyof T]: T[K] };
