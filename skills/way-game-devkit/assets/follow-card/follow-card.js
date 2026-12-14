/* 关注说明卡：为关注拉起小红书分享面板（share card）时，在另外半屏放一张卡，说明「关注后重进游戏才查得到」。
 * 面板从手机下边升起：竖屏时卡在上半、箭头朝下；整页转 90 度的横屏游戏传 turned，卡在左半、箭头朝右。不挡点击。
 * 抄进项目后改样式（CSS 变量）和文案；头像用作者页同步来的 vendor/author-page/img/avatar.webp。ES2017 / Chrome 61。
 *
 *   const hide = showFollowCard({ root, avatar, title, note, turned });
 *   try { await platform.social.follow(); } finally { hide(); toast('关注了的话，退出游戏重进就能解锁'); }
 *
 * 只在为关注拉面板时显示，普通分享不显示。
 */
var ARROW = '<svg viewBox="0 0 60 40" aria-hidden="true"><path d="M4 22C18 14 32 13 46 19" /><path d="M36 8L49 20L35 31" /></svg>';

export function showFollowCard(options) {
  var o = options || {};
  var root = o.root || document.body;
  var card = document.createElement('div');
  card.className = 'follow-card' + (o.turned ? ' is-turned' : '');
  var body = document.createElement('div');
  body.className = 'follow-card-body';
  if (o.avatar) {
    var img = document.createElement('img');
    img.src = o.avatar;
    img.alt = '';
    body.appendChild(img);
  }
  var title = document.createElement('b');
  title.textContent = o.title || '谢谢你愿意关注';
  body.appendChild(title);
  var note = document.createElement('p');
  note.textContent = o.note || '关注后退出游戏重进，才能检测到';
  body.appendChild(note);
  var arrow = document.createElement('i');
  arrow.className = 'follow-card-arrow';
  arrow.innerHTML = ARROW;
  card.appendChild(body);
  card.appendChild(arrow);
  root.appendChild(card);
  return function hide() { if (card.parentNode) card.parentNode.removeChild(card); };
}
