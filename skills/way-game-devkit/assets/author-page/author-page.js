/* 作者页：账号介绍 + 关注提示 + 按分类分区的封面墙 + 许愿按钮。
 * 由 way-game-devkit 的 sync-author-page.mjs 复制进项目，不要在项目里改；改 devkit 里的源再同步。
 * 只用 DOM，不直接调用平台 API：关注、许愿动作和胶囊位置由游戏传入。ES2017 / Chrome 61 基线。
 * 关注主推 follow（小红书里 run 拉起分享面板）；拉不起面板的旧版本才不传 follow、传 anchor，画箭头指胶囊「···」。
 *
 * AuthorPage.open({
 *   base: 'vendor/author-page/',  // 本目录在包里的路径，默认同上
 *   appId: '…',                   // 当前游戏的 appId，列表里排除自己
 *   anchor: { left, top, right, bottom } | null,  // 胶囊「···」矩形（CSS px）；只在没传 follow 时画箭头，备选
 *   top: 0,                       // 宿主按钮下沿（CSS px）；不传则用安全区
 *   wide: false,                  // 横屏排法：左栏头部和按钮、右边作品墙（横屏游戏传 true；整页转 90 度的游戏还要自己给 .ap-list 接拖动滚动）
 *   wish: function () {}          // 点「许愿新游戏」时调用，返回 Promise；默认要接（小红书拉评论区带草稿「想玩的新游戏：」），平台没有评论区才不传
 *   open: function (work) {}      // 点作品卡片时调用（work 是 works.json 的一项），返回 Promise；
 *                                 // resolve(false) 表示当前端跳不了，卡片全部退回只能看；不传则卡片不可点
 *   follow: {                     // 能拉起关注（分享面板）就传；不传则显示 followHint 文字（配 anchor 画箭头）
 *     status: function () {},     // 返回 Promise<-1|0|1|2>（未知 / 未关注 / 已关注 / 作者本人）
 *     run: function () {},        // 拉起分享面板，返回 Promise<boolean>（是否已关注；小红书要重进才知道，返回 false）
 *     note: '…'                   // 未关注时按钮下面的一行；只在关注真有奖励、且这里说得清时写，默认不写
 *   },
 *   onClose: function () {}
 * });
 * AuthorPage.close();
 */
(function (root) {
  'use strict';
  var current = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function works(data, appId) {
    return (data.works || []).filter(function (work) { return work.appId !== appId; });
  }
  /* 分区：按分类分组，当前游戏的分类排第一，其余按 data.categories 的顺序，没配分类的归「其他」放最后；
   * 组内新上线的在前。 */
  function sections(data, appId) {
    var self = (data.works || []).filter(function (work) { return work.appId === appId; })[0];
    var order = (data.categories || []).slice();
    if (self && self.category) order = [self.category].concat(order.filter(function (name) { return name !== self.category; }));
    var groups = {};
    works(data, appId).forEach(function (work) {
      var name = work.category || '其他';
      if (!groups[name]) { groups[name] = []; if (order.indexOf(name) < 0) order.push(name); }
      groups[name].push(work);
    });
    if (order.indexOf('其他') >= 0) order = order.filter(function (name) { return name !== '其他'; }).concat('其他');
    return order.filter(function (name) { return groups[name]; }).map(function (name) {
      return { name: name, works: groups[name].slice().sort(function (a, b) { return (b.created || '') > (a.created || '') ? 1 : (b.created || '') < (a.created || '') ? -1 : 0; }) };
    });
  }
  /* 「新作」角标给列表里最新上线的一款。 */
  function newest(list) {
    var best = null;
    list.forEach(function (work) { if (work.created && (!best || work.created > best.created)) best = work; });
    return best;
  }

  /* 关注按钮：先查状态，已关注显示「已关注」；未关注显示「+ 关注」和 note。状态未知时也给按钮，以 run 的结果为准。 */
  function followButton(follow, head) {
    var box = el('div', 'ap-follow-box');
    var button = el('button', 'ap-follow-btn', '+ 关注');
    button.type = 'button';
    var note = follow.note ? el('p', 'ap-follow', follow.note) : null;
    function show(followed) {
      button.disabled = followed;
      button.textContent = followed ? '已关注' : '+ 关注';
      button.classList.toggle('ap-followed', followed);
      if (note) note.hidden = followed;
    }
    button.addEventListener('click', function () {
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = '…';
      Promise.resolve().then(follow.run).then(function (ok) { show(!!ok); }, function () { show(false); });
    });
    box.appendChild(button);
    head.appendChild(box);
    if (typeof follow.status === 'function') {
      Promise.resolve().then(follow.status).then(function (status) { show(status === 1 || status === 2); }, function () {});
    }
    return note || el('span');
  }

  function close() {
    if (!current) return;
    var view = current;
    current = null;
    document.removeEventListener('keydown', view.onKey);
    view.root.classList.add('ap-leaving');
    setTimeout(function () { if (view.root.parentNode) view.root.parentNode.removeChild(view.root); }, 180);
    if (typeof view.options.onClose === 'function') view.options.onClose();
  }

  function open(options) {
    options = options || {};
    var data = root.AuthorPageData;
    if (!data) throw new Error('缺少 author-data.js');
    if (current) close();
    var base = options.base === undefined ? 'vendor/author-page/' : options.base;

    var overlay = el('div', options.wide ? 'ap-root ap-wide' : 'ap-root');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', data.name);
    var panel = el('div', 'ap-panel');
    overlay.appendChild(panel);

    var head = el('div', 'ap-head');
    var banner = el('div', 'ap-banner');
    banner.style.backgroundImage = 'url("' + base + 'img/banner.webp")';
    head.appendChild(banner);
    var avatar = el('img', 'ap-avatar');
    avatar.src = base + 'img/avatar.webp';
    avatar.alt = '';
    head.appendChild(avatar);
    var info = el('div', 'ap-info');
    info.appendChild(el('b', 'ap-name', data.name));
    if (data.xhsId) info.appendChild(el('span', 'ap-id', '小红书号：' + data.xhsId));
    head.appendChild(info);
    if (data.bio) head.appendChild(el('p', 'ap-bio', data.bio));
    var follow = options.follow && typeof options.follow.run === 'function' ? options.follow : null;
    if (follow) head.appendChild(followButton(follow, head));
    else if (data.followHint) head.appendChild(el('p', 'ap-follow ap-follow-hint', data.followHint));
    panel.appendChild(head);

    var list = el('div', 'ap-list');
    list.setAttribute('role', 'region');
    list.setAttribute('aria-label', '作品');
    list.tabIndex = 0;
    var groups = sections(data, options.appId), fresh = newest(works(data, options.appId));
    var opening = false;
    /* 点作品：同一时间只跳一个，等结果回来再放开；resolve(false) 说明跳不了，卡片全部改回只能看。 */
    var jump = typeof options.open === 'function' ? function (work, card) {
      if (opening || !card.classList.contains('ap-card-link')) return;
      opening = true;
      card.classList.add('ap-opening');
      Promise.resolve(work).then(options.open).then(function (ok) {
        if (ok === false) Array.prototype.forEach.call(list.querySelectorAll('.ap-card-link'), function (node) {
          node.classList.remove('ap-card-link');
          node.disabled = true;
        });
      }, function () {}).then(function () { opening = false; card.classList.remove('ap-opening'); });
    } : null;
    groups.forEach(function (group) {
      var heading = el('div', 'ap-shelf-head');
      heading.appendChild(el('b', 'ap-shelf-name', group.name));
      heading.appendChild(el('span', 'ap-shelf-count', String(group.works.length)));
      list.appendChild(heading);
      var grid = el('div', 'ap-grid');
      group.works.forEach(function (work) {
        var card = el(jump ? 'button' : 'div', jump ? 'ap-card ap-card-link' : 'ap-card');
        if (jump) {
          card.type = 'button';
          card.setAttribute('aria-label', work.name);
          card.addEventListener('click', function () { jump(work, card); });
        }
        var box = el('div', 'ap-cover');
        var image = el('img', work.cover ? 'ap-cover-img' : 'ap-cover-img ap-cover-icon');
        image.src = base + 'img/' + (work.cover || work.icon);
        image.alt = '';
        box.appendChild(image);
        if (work === fresh) box.appendChild(el('span', 'ap-new', '新作'));
        card.appendChild(box);
        card.appendChild(el('b', 'ap-card-name', work.name));
        if (work.intro) card.appendChild(el('span', 'ap-card-intro', work.intro));
        grid.appendChild(card);
      });
      list.appendChild(grid);
    });
    panel.appendChild(list);

    var actions = el('div', 'ap-actions');
    if (typeof options.wish === 'function') {
      var wish = el('button', 'ap-btn ap-btn-primary', data.wishLabel || '许愿新游戏');
      wish.type = 'button';
      wish.addEventListener('click', function () {
        if (wish.disabled) return;
        var label = wish.textContent;
        wish.disabled = true;
        wish.textContent = '打开中…';
        Promise.resolve().then(options.wish).catch(function () {}).then(function () {
          wish.disabled = false;
          wish.textContent = label;
        });
      });
      actions.appendChild(wish);
    }
    var back = el('button', 'ap-btn', '返回');
    back.type = 'button';
    back.addEventListener('click', close);
    actions.appendChild(back);
    panel.appendChild(actions);

    var anchor = follow ? null : options.anchor; // 有关注按钮就不再指胶囊，免得两套引导
    if (anchor && anchor.right > anchor.left && anchor.bottom > anchor.top) {
      // 箭头放在宿主按钮正下方，指向它；提示文字跟在箭头下面。
      var arrow = el('div', 'ap-arrow');
      arrow.style.top = (anchor.bottom + 4) + 'px';
      arrow.style.left = Math.round((anchor.left + anchor.right) / 2) + 'px';
      var hint = options.hint || data.followHint;
      if (hint) arrow.appendChild(el('span', 'ap-arrow-text', hint));
      overlay.appendChild(arrow);
      overlay.classList.add('ap-has-arrow');
    }

    // 传了宿主按钮下沿时以它为准（已含状态栏），否则用 CSS 里的安全区。
    if (options.top > 0) overlay.style.paddingTop = (options.top + (overlay.classList.contains('ap-has-arrow') ? 64 : 12)) + 'px';
    overlay.addEventListener('click', function (event) { if (event.target === overlay) close(); });
    var onKey = function (event) { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    current = { root: overlay, options: options, onKey: onKey };
    back.focus();
    return overlay;
  }

  root.AuthorPage = {
    open: open,
    close: close,
    isOpen: function () { return !!current; },
    count: function (appId) { return root.AuthorPageData ? works(root.AuthorPageData, appId).length : 0; }
  };
})(window);
