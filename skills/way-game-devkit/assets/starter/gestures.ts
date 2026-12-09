// 长按菜单、选中、拖图、iOS 双指缩放一律拦掉。main 启动时调一次。
export function blockGestures(): void {
  for (const type of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault());
  }
}
