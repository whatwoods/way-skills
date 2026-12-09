# 跨端 H5 适配

> 小工具同一份 H5 同时跑在 PC 模拟器与真机 WebView。以下是保证两端一致体验的适配要点。

CSS 的最低语法与布局能力以 [css-compatibility.md](./css-compatibility.md) 为准；本文件只说明触摸、滚动、安全区和设备形态差异。

---

## 1. 触摸

必须屏蔽浏览器默认手势：长按菜单、选字、拖图、双指 / 双击缩放、整页回弹。

```css
* { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-user-drag: none; }
html, body { touch-action: pan-x pan-y; overscroll-behavior: none; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.scroll-container { touch-action: pan-y; }        /* 弹层、列表仍可滑 */
.playfield, canvas { touch-action: none; }        /* 自己处理拖拽 / 滑动的区域 */
input, textarea, .selectable { -webkit-user-select: text; user-select: text; }
.touchable:active { opacity: 0.7; }
```

```js
var editable = function (e) { return e.target.closest && e.target.closest('input,textarea,[contenteditable],.selectable'); };
['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
  document.addEventListener(type, function (e) { if (!editable(e)) e.preventDefault(); }, { passive: false });
});
document.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
```

- viewport 必须带 `maximum-scale=1.0, user-scalable=no`；iOS 不认它，靠 `gesturestart` 拦双指缩放。
- `touch-action: manipulation` 只关双击缩放，双指缩放仍在，不能代替上面的写法。
- 左边缘侧滑关闭由容器处理，H5 拦不住；9.55+ 胶囊容器默认禁用该手势（`getWindowInfo` 的 `gestureArea` 全 0），无需预留左侧空间。

交互优先用 Pointer Events（`pointerdown/move/up`）统一处理鼠标与触摸；纯触摸场景用 `touchstart/touchmove/touchend`。

---

## 2. 滚动

```css
.scroll-container {
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;
}
```

纵向回弹由容器控制，HTML 无需额外配置。

---

## 3. 安全区

```css
.custom-nav { padding-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px)); }
.bottom-bar { padding-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)); }
```

需配合 `<meta name="viewport" ... viewport-fit=cover>`。PC 模拟器不产生真实 `env()`，而是注入 `--safe-area-inset-*` 变量模拟安全区；真机 `env()` 为真实值。用 `var(--safe-area-inset-*, env(...))` 组合，两端都生效。

### 宿主按钮避让（本地补充）

优先按 [js-api.md](./js-api.md) 的版本判断使用客户端 9.49+ `getWindowInfo`，读取 safeArea 与 menuButtons：9.55+ 胶囊容器优先用 `capsule`，否则用 back / me / share；按钮为 null 或宽高为 0 时不预留其空间，胶囊容器左侧无需为侧滑手势留白。窗口尺寸或形态变化后重新获取，处理异步失败，避免旧请求结果覆盖新布局。

- API 返回逻辑像素（Android dp / iOS pt），按钮和安全区矩形以容器左上角为原点；screenTop 则相对屏幕或承载窗口。不要把 screenTop、statusBarHeight 或顶部安全区重复加到矩形坐标上，也不要直接乘 DPR。
- 布局采用与容器视口一致的坐标。若 H5 因缩放与 API 逻辑尺寸不一致，先按实际视口比例映射到 CSS 坐标，再计算相交；截图物理像素也须换算，不能直接当 CSS px。
- 顶栏能放在可见宿主按钮之间时使用同一行，检查视觉和点击区域。放不下时下移到相关按钮底边后 8–12px；内容起点取安全区底边加间距与按钮底边加间距的较大值，不把两者高度相加。宿主已下移 H5 时只补实际需要的间距。
- Chrome 61 不支持 CSS max()，可在 JS 中用 Math.max 计算，或用普通流高度与 min-height 组合；Flex 占位禁止收缩，父级不要重复添加安全区。
- 仅在版本不支持、方法缺失或调用失败且没有真机测量时，暂按左 48px、右 90px 留白、业务按钮中心视口 y=70px ±4px 校准。这是待实测的降级参考，不是所有设备的固定 padding；实测配置优先。
- 首页、局内顶栏、顶部弹窗及横屏分别核对；避让后检查首行内容上方没有多余整行空白。无真机证据标记“宿主避让未实测”，单张截图不代表全机型通过。

Canvas / 游戏互动区按下、拖拽、松手后不应残留大范围焦点描边；区分触摸与键盘焦点，同时保留键盘焦点提示，不全局删除 outline。

---

## 4. 布局与媒体

- 页面级容器用 `%` / `flex` / `vw`，勿写死 `width: 375px`
- 图片 `max-width: 100%`
- 用系统字体栈，避免非必要 `.woff2`

---

## 5. PC 模拟器 vs 真机

| 特性 | PC 模拟器 | 真机 | 建议 |
| --- | --- | --- | --- |
| 触摸 | 鼠标 → touch 模拟 | 原生 touch | 用 pointer events 统一 |
| 安全区 | 注入 `--safe-area-inset-*` 变量模拟 | `env()` 真实值 | 用 `var(--safe-area-inset-*, env(safe-area-inset-*, 0px))` 组合 |
| 软键盘 | 无 | 遮挡输入框 | 监听 `visualViewport` 处理 |

---

## 6. 自检

- [ ] 交互用 pointer / touch events，未依赖鼠标 hover 才能触发的关键操作
- [ ] 已按 §1 屏蔽默认手势；弹层能滑、输入框能选字，自定义拖拽区 `touch-action: none`
- [ ] 布局自适应，无写死像素宽度
- [ ] 安全区用 `var(--safe-area-inset-*, env(safe-area-inset-*, 0px))` 组合，配合 `viewport-fit=cover`
- [ ] 图片自适应且体积受控

- [ ] 优先用 getWindowInfo 实际矩形避让；坐标与单位一致，安全区未重复累加，隐藏按钮不占位
- [ ] 获取失败有可用布局，窗口变化重新读取，视觉和点击区均无相交
- [ ] 触摸后无大范围残留描边，键盘焦点仍可见
