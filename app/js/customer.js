/* =====================================================================
 * customer.js – Phân hệ khách hàng (mobile-first, SPA điều hướng bằng hash)
 *
 * Màn hình:  SCR-QR-01 lỗi QR/phiên · Chào mừng · SCR-QR-02 Menu
 *            SCR-DM-01 Chi tiết món · SCR-DM-02 Giỏ hàng
 *            SCR-TT-01 Thanh toán · SCR-TT-02 VietQR · SCR-TT-03 Tại quầy
 *            SCR-TT-04 Thất bại · SCR-TT-05 Thành công/hóa đơn
 *            SCR-TD-01 Theo dõi đơn · SCR-TV-01/02/03 Thành viên
 * Route:     #/  #/menu  #/cart  #/orders  #/pay/DH0001  #/qr/DH0001
 *            #/cash/DH0001  #/fail/DH0001  #/done/DH0001  #/track/DH0001
 *            #/member
 * ===================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { $, $$, esc, fmtMoney, ICON, MSG, RULES } = A;

  const app = $('#app'), topEl = $('#cTop'), navEl = $('#cNav');

  /* Trạng thái giao diện (không lưu) */
  const ui = {
    entryError: null,      // lỗi khi quét QR (SCR-QR-01)
    menuCat: 'ALL',
    menuQuery: '',
    otpPhone: null,        // đang ở bước nhập OTP cho số này
    otpCode: null,         // mã OTP mô phỏng (hiện trong "hộp tin nhắn giả lập")
    lastTxId: null,
    notifOpen: false
  };

  /* ------------------------------------------------------------------
   * 1. KHỞI TẠO PHIÊN BÀN TỪ THAM SỐ QR (?ban=B05)
   * ------------------------------------------------------------------ */
  (function initSession() {
    const params = new URLSearchParams(location.search);
    if (params.has('ban')) {
      const res = A.scanTable((params.get('ban') || '').trim().toUpperCase());
      if (!res.ok) ui.entryError = res.msg;
    } else if (!A.getSession()) {
      ui.entryError = MSG.QR_INVALID;
    }
  })();

  /* ------------------------------------------------------------------
   * 2. ĐỊNH TUYẾN
   * ------------------------------------------------------------------ */
  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, arg] = h.split('/');
    return { name: name || 'home', arg: arg ? decodeURIComponent(arg).toUpperCase() : null };
  }
  function go(path) {
    if (location.hash === '#/' + path) render(); else location.hash = '/' + path;
  }

  /* Các màn hình cần phiên bàn còn hiệu lực để đặt món */
  const NEED_ACTIVE_SESSION = ['home', 'menu', 'cart'];

  const VIEWS = {
    home: viewHome, menu: viewMenu, cart: viewCart, orders: viewOrders,
    pay: viewPay, qr: viewQR, cash: viewCash, fail: viewFail, done: viewDone,
    track: viewTrack, member: viewMember
  };

  /* Các màn hình tự vẽ lại khi dữ liệu thay đổi (trạng thái đơn, tồn kho…) */
  const LIVE = ['home', 'cart', 'orders', 'pay', 'qr', 'cash', 'fail', 'done', 'track'];

  let currentRoute = null;
  function render() {
    const r = parseRoute();
    currentRoute = r;
    const s = A.getSession();
    closeNotif();
    if (ui.entryError) return renderEntryError(ui.entryError);
    if (!s) return renderEntryError(MSG.QR_INVALID);
    if (NEED_ACTIVE_SESSION.includes(r.name) && A.sessionExpired(s)) return renderEntryError(MSG.SESSION_EXPIRED, true);
    const fn = VIEWS[r.name] || viewHome;
    fn(r.arg);
    if (currentRoute.name !== 'error') renderNav(r.name);
    updateTimers();
  }
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

  /* Vẽ lại khi dữ liệu đổi (cùng tab hoặc tab khác) */
  A.onChange(() => {
    checkNotifications();
    if (!currentRoute) return;
    if (currentRoute.name === 'menu') { renderMenuList(); renderTop('menu'); return; }
    if (currentRoute.name === 'member' && A.currentMember()) { render(); return; }
    if (LIVE.includes(currentRoute.name)) {
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
    } else {
      renderTopOnly();
    }
  });

  /* Đồng hồ giao diện: cập nhật các bộ đếm ngược mỗi giây */
  function updateTimers() {
    $$('[data-deadline]').forEach(el => {
      const remain = Number(el.dataset.deadline) - A.now();
      const sec = Math.max(0, Math.ceil(remain / 1000));
      el.querySelector('[data-cd-text]').textContent = A.fmtCountdown(sec * 1000);
      const total = Number(el.dataset.total || 600000);
      el.classList.toggle('warn', sec * 1000 <= total * 0.3 && sec > 60);
      el.classList.toggle('danger', sec <= 60);
    });
    $$('[data-since]').forEach(el => { el.textContent = A.fmtDuration(Math.max(0, A.now() - Number(el.dataset.since))); });
    updateOtpTimers();
    const s = A.getSession();
    const sessEl = $('[data-session-left]');
    if (sessEl && s) sessEl.textContent = A.fmtTime(s.startedAt + RULES.SESSION_MS);
  }
  setInterval(() => {
    updateTimers();
    // Phát hiện đơn vượt 15 phút pha chế (cờ chậm trễ) dù dữ liệu không đổi
    checkNotifications();
  }, 1000);

  /* ------------------------------------------------------------------
   * 3. KHUNG CHUNG: thanh trên, điều hướng dưới, thông báo
   * ------------------------------------------------------------------ */
  function cartCount() { const s = A.getSession(); return s ? A.cupCount(s.cart) : 0; }
  function unreadCount() { const s = A.getSession(); return s ? (s.notifications || []).filter(n => !n.read).length : 0; }

  const TITLES = {
    menu: 'Thực đơn', cart: 'Giỏ hàng', orders: 'Đơn của tôi', pay: 'Thanh toán', qr: 'Chuyển khoản VietQR',
    cash: 'Thanh toán tại quầy', fail: 'Thanh toán', done: 'Hóa đơn', track: 'Trạng thái đơn hàng', member: 'Thành viên'
  };
  const BACK = { menu: '', cart: 'menu', pay: 'orders', qr: '', cash: '', fail: 'orders', done: 'orders', track: 'orders', orders: '', member: '' };

  function renderTop(name) {
    const s = A.getSession();
    const table = s ? `<span class="table-pill">${ICON.table}${esc(s.table)}</span>` : '';
    const bell = `<button class="icon-btn" data-act="notif" aria-label="Thông báo">${ICON.bell}${unreadCount() ? `<span class="dot-count">${unreadCount()}</span>` : ''}</button>`;
    let left;
    if (name === 'home' || !TITLES[name]) left = `<a href="#/" aria-label="CHILL ĐI">${A.logoSVG(38, true)}</a>`;
    else if (BACK[name] !== undefined && BACK[name] !== '') left = `<a class="icon-btn" href="#/${BACK[name]}" aria-label="Quay lại">${ICON.back}</a>`;
    else left = `<a href="#/" aria-label="Trang chủ">${A.logoSVG(34)}</a>`;
    const right = name === 'menu'
      ? `${table}<a class="icon-btn" href="#/cart" aria-label="Giỏ hàng">${ICON.cart}${cartCount() ? `<span class="dot-count">${cartCount()}</span>` : ''}</a>${bell}`
      : `${table}${bell}`;
    topEl.innerHTML = `${left}${TITLES[name] && name !== 'home' ? `<h2>${TITLES[name]}</h2>` : '<span class="grow"></span>'}<div class="row" style="gap:2px">${right}</div>`;
  }
  function renderTopOnly() { if (currentRoute) renderTop(currentRoute.name); }

  function renderNav(name) {
    const s = A.getSession();
    const active = (n) => (n === name || (n === 'orders' && ['pay', 'qr', 'cash', 'fail', 'done', 'track'].includes(name)) || (n === 'menu' && name === 'cart')) ? 'active' : '';
    const activeOrders = s ? s.orders.length : 0;
    navEl.innerHTML = `
      <a href="#/" class="${active('home')}">${ICON.home}Trang chủ</a>
      <a href="#/menu" class="${active('menu')}">${ICON.cup}Thực đơn</a>
      <a href="#/orders" class="${active('orders')}">${ICON.receipt}Đơn của tôi${activeOrders ? `<span class="dot-count" style="background:var(--green-2)">${activeOrders}</span>` : ''}</a>
      <a href="#/member" class="${active('member')}">${ICON.user}Thành viên</a>`;
    navEl.hidden = false;
    renderTop(name);
  }

  window.addEventListener('scroll', () => topEl.classList.toggle('scrolled', window.scrollY > 4));

  /* Thông báo khi trạng thái đơn thay đổi (khách không cần tải lại trang) */
  function notifyText(o) {
    switch (o.status) {
      case 'CHO_PHA_CHE': return `Đơn ${o.code}: ${MSG.PAY_OK}. Quán đã nhận đơn của bạn`;
      case 'DANG_PHA_CHE': return `Đơn ${o.code} đang được pha chế`;
      case 'HOAN_THANH': return `Đơn ${o.code}: ${MSG.READY}`;
      case 'DA_NHAN': return `Đơn ${o.code}: Đã nhận món. Chúc bạn ngon miệng!`;
      case 'TT_THAT_BAI': return `Đơn ${o.code}: ${o.failReason === 'UNDERPAID' ? MSG.UNDERPAID : MSG.QR_EXPIRED}`;
      case 'DA_HUY':
        if (o.cancelKind === 'INGREDIENT') return `Đơn ${o.code}: ${MSG.CANCEL_INGREDIENT}`;
        if (o.cancelKind === 'TIMEOUT') return `Đơn ${o.code}: ${MSG.CASH_TIMEOUT}`;
        return `Đơn ${o.code}: ${MSG.CANCEL_OK}`;
      default: return null;
    }
  }
  function checkNotifications() {
    const s = A.getSession();
    if (!s || !s.orders.length) return;
    const db = A.readDB();
    let changed = false;
    s.orders.forEach(code => {
      const o = db.orders.find(x => x.code === code);
      if (!o) return;
      const key = o.status + (A.isDelayed(o) ? '|D' : '');
      const prev = s.seen[code];
      if (prev === key) return;
      s.seen[code] = key;
      changed = true;
      if (!prev) return;
      let text = null, type = 'info';
      if (key.endsWith('|D') && prev === 'DANG_PHA_CHE') { text = `Đơn ${o.code}: ${MSG.DELAYED}`; type = 'warn'; }
      else if (prev.split('|')[0] !== o.status) {
        text = notifyText(o);
        type = o.status === 'HOAN_THANH' || o.status === 'CHO_PHA_CHE' ? 'success' : (o.status === 'DA_HUY' || o.status === 'TT_THAT_BAI') ? 'error' : 'info';
      }
      if (text) {
        s.notifications.unshift({ id: Date.now() + Math.random(), text, at: A.now(), read: false, code });
        s.notifications = s.notifications.slice(0, 30);
        A.toast(text, type);
        if (navigator.vibrate && o.status === 'HOAN_THANH') navigator.vibrate([120, 60, 120]);
      }
    });
    if (changed) A.saveSession(s);
  }

  function openNotif() {
    const s = A.getSession();
    const list = (s && s.notifications) || [];
    const panel = document.createElement('div');
    panel.className = 'notif-panel';
    panel.id = 'notifPanel';
    panel.innerHTML = `
      <div class="row-between" style="padding:14px 14px 8px"><b>Thông báo</b><span class="xs muted">${list.length} thông báo</span></div>
      ${list.length ? list.map(n => `
        <a class="notif-item ${n.read ? '' : 'unread'}" href="#/track/${esc(n.code)}" style="color:inherit;text-decoration:none">
          <span class="notif-dot" style="${n.read ? 'background:transparent' : ''}"></span>
          <span>${esc(n.text)}<time>${A.fmtDateTime(n.at)}</time></span>
        </a>`).join('') : '<div class="empty small">Chưa có thông báo nào.<br>Bạn sẽ nhận thông báo khi đơn đổi trạng thái.</div>'}`;
    $('#phone').appendChild(panel);
    ui.notifOpen = true;
    if (s && list.some(n => !n.read)) { s.notifications.forEach(n => { n.read = true; }); localStorage.setItem(A.KEYS.SESSION, JSON.stringify(s)); renderTopOnly(); }
  }
  function closeNotif() { const p = $('#notifPanel'); if (p) p.remove(); ui.notifOpen = false; }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="notif"]');
    if (b) { e.stopPropagation(); ui.notifOpen ? closeNotif() : openNotif(); return; }
    if (ui.notifOpen && !e.target.closest('#notifPanel')) closeNotif();
  });

  /* ------------------------------------------------------------------
   * 4. SCR-QR-01 – Lỗi QR / phiên hết hạn
   * ------------------------------------------------------------------ */
  function renderEntryError(msg, expired) {
    currentRoute = { name: 'error' };
    topEl.innerHTML = `<a href="index.html">${A.logoSVG(38, true)}</a>`;
    navEl.hidden = true;
    const s = A.getSession();
    app.innerHTML = `
      <section class="view" style="text-align:center;padding-top:30px">
        <div class="result-icon fail">${ICON.qr}</div>
        <h2 style="font-size:20px;margin-bottom:10px">${expired ? 'Phiên đặt món đã hết hạn' : 'Không nhận diện được bàn'}</h2>
        <div class="alert alert-error" style="text-align:left" role="alert">${esc(msg)}</div>
        <div class="card card-pad" style="margin-top:16px;text-align:left">
          <div class="card-title">Hướng dẫn</div>
          <ol class="small" style="margin:0;padding-left:18px;color:var(--ink-2)">
            <li>Mở camera điện thoại và quét lại mã QR dán trên bàn của bạn.</li>
            <li>Mã QR hợp lệ có dạng <b>…/customer.html?ban=B05</b> (bàn B01–B20).</li>
            <li>Mỗi phiên đặt món có hiệu lực <b>120 phút</b> kể từ khi quét.</li>
            <li>Nếu vẫn lỗi, vui lòng liên hệ nhân viên tại quầy.</li>
          </ol>
        </div>
        <a class="btn btn-primary btn-block btn-lg" href="index.html#tables" style="margin-top:18px">${ICON.qr} Quét lại mã QR (mô phỏng)</a>
        ${s && s.orders.length ? `<a class="btn btn-ghost btn-block" href="#/orders" style="margin-top:8px">Xem các đơn đã đặt</a>` : ''}
      </section>`;
    if (s && s.orders.length) {
      // Cho phép xem đơn cũ: bỏ lỗi để route #/orders hoạt động
      $('a[href="#/orders"]', app).addEventListener('click', () => { ui.entryError = null; });
    }
  }

  /* ------------------------------------------------------------------
   * 5. MÀN HÌNH CHÀO MỪNG
   * ------------------------------------------------------------------ */
  function viewHome() {
    const s = A.getSession();
    const db = A.readDB();
    const phone = A.currentMember();
    const mem = phone ? db.members[phone] : null;
    const picks = ['MON11', 'MON15', 'MON06'].map(id => db.menu.find(m => m.id === id)).filter(Boolean);
    app.innerHTML = `
      <section class="view welcome">
        <div style="display:flex;justify-content:center;margin-top:8px">${A.logoSVG(64)}</div>
        <p class="welcome-hello">Xin chào, chào mừng bạn đến CHILL ĐI</p>
        <div class="welcome-table"><span class="leaf"></span>Bàn ${esc(s.table)}<span class="leaf r"></span></div>
        <p class="small muted">Bàn được nhận diện từ mã QR · Phiên còn hiệu lực đến <b data-session-left>${A.fmtTime(s.startedAt + RULES.SESSION_MS)}</b></p>

        <div class="hero">
          <span class="hero-tag">Thành viên</span>
          <h3>Mua 8 ly, tặng 1 ly bất kỳ</h3>
          <p>Mỗi ly bạn nhận tại quầy được tích 1 lượt. Đủ 8 lượt nhận ngay phiếu đổi 1 ly miễn phí.</p>
          <div class="hero-cups">${picks.map((m, i) => A.cupSVG(m, i === 1 ? 82 : 66)).join('')}</div>
          <div style="height:26px"></div>
        </div>

        <div class="welcome-steps">
          <div><b>1</b>Chọn món & size</div>
          <div><b>2</b>Thanh toán VietQR / tại quầy</div>
          <div><b>3</b>Nhận món tại quầy</div>
        </div>

        <a class="btn btn-primary btn-block btn-lg" href="#/menu">${ICON.cup} Xem thực đơn</a>

        <button class="loyal-banner" style="width:100%;font:inherit" data-go="member">
          <span class="v-ic" style="width:42px;height:42px;border-radius:12px;background:var(--green-50);color:var(--green);display:grid;place-items:center">${ICON.gift}</span>
          <span class="grow">
            ${mem ? `<b>Thẻ của bạn: ${mem.cups}/8 ly</b><br><span class="xs muted">Thành viên ${esc(A.maskPhone(phone))} · bấm để xem phiếu quà</span>`
          : `<b>Đăng nhập thành viên</b><br><span class="xs muted">Đăng nhập trước khi xác nhận đặt món để đơn được tích ly</span>`}
          </span>
          <span style="transform:rotate(180deg);color:var(--muted)">${ICON.back}</span>
        </button>
      </section>`;
    $('[data-go="member"]', app).addEventListener('click', () => go('member'));
  }

  /* ------------------------------------------------------------------
   * 6. SCR-QR-02 – Menu
   * ------------------------------------------------------------------ */
  function viewMenu() {
    const db = A.readDB();
    app.innerHTML = `
      <section class="view">
        <label class="search" style="margin-top:4px">${ICON.search}
          <input id="menuSearch" type="search" placeholder="Tìm món: bạc xỉu, matcha…" value="${esc(ui.menuQuery)}" aria-label="Tìm kiếm món">
        </label>
        <div class="cat-bar" role="tablist">
          <button class="chip ${ui.menuCat === 'ALL' ? 'active' : ''}" data-cat="ALL">Tất cả</button>
          ${db.categories.map(c => `<button class="chip ${ui.menuCat === c.id ? 'active' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
        </div>
        <div id="menuList"></div>
      </section>
      <div id="cartBarSlot"></div>`;
    $('#menuSearch').addEventListener('input', (e) => { ui.menuQuery = e.target.value; renderMenuList(); });
    $$('[data-cat]', app).forEach(b => b.addEventListener('click', () => {
      ui.menuCat = b.dataset.cat;
      $$('[data-cat]', app).forEach(x => x.classList.toggle('active', x === b));
      renderMenuList();
    }));
    renderMenuList();
  }

  function renderMenuList() {
    const list = $('#menuList');
    if (!list) return;
    // Giả lập lỗi tải menu (bật trong bảng công cụ kiểm thử)
    if (A.getFlags().menuFail) {
      list.innerHTML = `
        <div class="empty">
          <div class="empty-icon">${ICON.refresh}</div>
          <div class="alert alert-error" role="alert" style="text-align:left">${MSG.MENU_LOAD_FAIL}</div>
          <button class="btn btn-outline" id="retryMenu" style="margin-top:14px">${ICON.refresh} Thử lại</button>
        </div>`;
      $('#retryMenu').addEventListener('click', () => {
        list.innerHTML = '<div class="empty">Đang tải menu…</div>';
        setTimeout(renderMenuList, 500);
      });
      renderCartBar();
      return;
    }
    const db = A.readDB();
    const q = ui.menuQuery.trim().toLowerCase();
    const norm = (str) => str.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
    const nq = norm(q);
    const cats = db.categories.filter(c => ui.menuCat === 'ALL' || c.id === ui.menuCat);
    let html = '', total = 0;
    cats.forEach(c => {
      const items = db.menu.filter(m => m.cat === c.id && (!nq || norm(m.name).includes(nq) || norm(m.desc).includes(nq)));
      if (!items.length) return;
      total += items.length;
      html += `<div class="menu-sec-title"><span>${esc(c.name)}</span><small>${items.length} món</small></div>
        <div class="menu-list">${items.map(cardHTML).join('')}</div>`;
    });
    list.innerHTML = total ? html : `<div class="empty"><div class="empty-icon">${ICON.search}</div>Không tìm thấy món phù hợp với “${esc(ui.menuQuery)}”.</div>`;
    $$('.m-card', list).forEach(c => c.addEventListener('click', () => {
      if (c.classList.contains('soldout')) { A.toast(`${c.dataset.name} đang hết hàng`, 'warn'); return; }
      openDetail(c.dataset.id);
    }));
    renderCartBar();
  }

  function cardHTML(m) {
    return `
      <button class="m-card ${m.available ? '' : 'soldout'}" data-id="${m.id}" data-name="${esc(m.name)}" ${m.available ? '' : 'aria-disabled="true"'}>
        <div class="m-thumb">${A.cupSVG(m, 66)}</div>
        <div style="min-width:0;padding-right:36px">
          <div class="m-name" title="${esc(m.name)}">${esc(m.name)}</div>
          <div class="m-desc">${esc(m.desc)}</div>
          <div class="m-prices">${['S', 'M', 'L'].map(sz => `<span><i>${sz}</i>${fmtMoney(m.prices[sz])}</span>`).join('')}</div>
        </div>
        ${m.available ? '<span class="m-add" aria-hidden="true">+</span>' : '<span class="badge badge-soldout">Hết hàng</span>'}
      </button>`;
  }

  function cartTotal() {
    const s = A.getSession(); const db = A.readDB();
    return s.cart.reduce((sum, l) => { const it = A.menuItem(db, l.itemId); return sum + (it ? it.prices[l.size] * l.qty : 0); }, 0);
  }

  function renderCartBar() {
    const slot = $('#cartBarSlot');
    if (!slot) return;
    const n = cartCount();
    slot.innerHTML = n ? `
      <button class="cart-bar" id="cartBar" aria-label="Xem giỏ hàng">
        <span class="cart-ic">${ICON.cart}<span class="dot-count">${n}</span></span>
        <span><b>${n} ly</b><small>${fmtMoney(cartTotal())}</small></span>
        <span class="go">Xem giỏ hàng →</span>
      </button>` : '';
    if (n) $('#cartBar').addEventListener('click', () => go('cart'));
  }

  /* ------------------------------------------------------------------
   * 7. SCR-DM-01 – Chi tiết món (bottom sheet)
   * ------------------------------------------------------------------ */
  function openDetail(itemId) {
    const db = A.readDB();
    const m = A.menuItem(db, itemId);
    if (!m) return;
    const back = document.createElement('div');
    back.className = 'sheet-back';
    back.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(m.name)}">
        <div class="sheet-hero"><span class="sheet-grab"></span>${A.cupSVG(m, 130)}
          <button class="icon-btn sheet-close" data-close aria-label="Đóng">${ICON.x}</button></div>
        <div class="sheet-body">
          <div>
            <h3>${esc(m.name)}</h3>
            <p class="muted small" style="margin-top:4px">${esc(m.desc)}</p>
          </div>
          <div class="field">
            <span class="label">Chọn size</span>
            <div class="size-group">
              ${['S', 'M', 'L'].map(sz => `
                <label class="size-opt"><input type="radio" name="size" value="${sz}" ${sz === 'M' ? 'checked' : ''}>
                  <span><b>${sz}</b><small>${fmtMoney(m.prices[sz])}</small></span></label>`).join('')}
            </div>
          </div>
          <div class="row-between">
            <div class="field">
              <label for="qtyInput">Số lượng</label>
              <span class="hint">Từ 1 đến 10 ly</span>
            </div>
            <div class="stepper">
              <button type="button" data-step="-1" aria-label="Giảm">−</button>
              <input id="qtyInput" type="number" inputmode="numeric" value="1" aria-label="Số lượng">
              <button type="button" data-step="1" aria-label="Tăng">+</button>
            </div>
          </div>
          <div class="field">
            <label for="noteInput">Ghi chú <span class="muted" style="font-weight:400">(không bắt buộc)</span></label>
            <textarea id="noteInput" class="textarea" rows="2" placeholder="Ví dụ: ít đá, ít ngọt…"></textarea>
            <div class="hint-row"><span>Tối đa ${RULES.NOTE_MAX} ký tự</span><span class="counter" id="noteCounter">0/${RULES.NOTE_MAX}</span></div>
          </div>
          <div class="hint">Giỏ hàng hiện có <b>${cartCount()}/${RULES.ORDER_MAX_CUPS}</b> ly (tối đa ${RULES.ORDER_MAX_CUPS} ly mỗi đơn)</div>
          <div class="err" id="detailErr" role="alert"></div>
        </div>
        <div class="sheet-foot"><button class="btn btn-primary btn-block btn-lg" id="addBtn">Thêm vào giỏ</button></div>
      </div>`;
    document.body.appendChild(back);
    document.body.style.overflow = 'hidden';

    const qty = $('#qtyInput', back), note = $('#noteInput', back), err = $('#detailErr', back), addBtn = $('#addBtn', back);
    const size = () => $('input[name="size"]:checked', back).value;
    function refresh() {
      const q = Number(qty.value);
      const len = note.value.length;
      const counter = $('#noteCounter', back);
      counter.textContent = `${len}/${RULES.NOTE_MAX}`;
      counter.classList.toggle('over', len > RULES.NOTE_MAX);
      note.classList.toggle('invalid', len > RULES.NOTE_MAX);
      const qtyOk = Number.isInteger(q) && q >= RULES.QTY_MIN && q <= RULES.QTY_MAX;
      qty.parentElement.style.borderColor = qtyOk || qty.value === '' ? '' : 'var(--red)';
      $('[data-step="-1"]', back).disabled = q <= RULES.QTY_MIN;
      $('[data-step="1"]', back).disabled = q >= RULES.QTY_MAX;
      addBtn.innerHTML = `Thêm vào giỏ${qtyOk ? ' · ' + fmtMoney(q * m.prices[size()]) : ''}`;
    }
    const close = () => { back.remove(); document.body.style.overflow = ''; };
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    $$('[data-step]', back).forEach(b => b.addEventListener('click', () => {
      const v = (parseInt(qty.value, 10) || 0) + Number(b.dataset.step);
      qty.value = Math.min(RULES.QTY_MAX, Math.max(RULES.QTY_MIN, v));
      err.textContent = ''; refresh();
    }));
    qty.addEventListener('input', () => { err.textContent = ''; refresh(); });
    note.addEventListener('input', () => { err.textContent = ''; refresh(); });
    $$('input[name="size"]', back).forEach(r => r.addEventListener('change', refresh));
    addBtn.addEventListener('click', () => {
      // Số lượng phải là số nguyên; nhập "abc", "1.5", "0", "11" đều báo lỗi giới hạn
      const raw = qty.value.trim();
      const q = /^-?\d+$/.test(raw) ? Number(raw) : NaN;
      const res = A.addToCart(m.id, size(), q, note.value);
      if (!res.ok) {
        err.textContent = res.msg;
        A.toast(res.msg, 'error');
        if (res.sessionExpired) { close(); render(); }
        return;
      }
      close();
      A.toast(`Đã thêm ${q} ${m.name} (${size()}) vào giỏ`, 'success');
      renderCartBar(); renderTopOnly();
    });
    refresh();
  }

  /* ------------------------------------------------------------------
   * 8. SCR-DM-02 – Giỏ hàng
   * ------------------------------------------------------------------ */
  function viewCart() {
    const s = A.getSession();
    const db = A.readDB();
    if (!s.cart.length) {
      app.innerHTML = `<section class="view empty" style="padding-top:60px">
        <div class="empty-icon">${ICON.cart}</div><h3 style="color:var(--ink)">Giỏ hàng trống</h3>
        <p class="small" style="margin:6px 0 18px">Hãy chọn vài món bạn thích nhé.</p>
        <a class="btn btn-primary" href="#/menu">Xem thực đơn</a></section>`;
      return;
    }
    const cups = A.cupCount(s.cart);
    const lines = s.cart.map(l => ({ l, it: A.menuItem(db, l.itemId) }));
    const bad = lines.filter(x => !x.it || !x.it.available);
    const member = A.currentMember();
    const subtotal = cartTotal();
    app.innerHTML = `
      <section class="view stack">
        ${bad.length ? `<div class="alert alert-error" role="alert">${MSG.CART_HAS_SOLD_OUT}</div>` : ''}
        ${lines.map(({ l, it }) => {
      const soldOut = !it || !it.available;
      return `
          <div class="cart-line ${soldOut ? 'bad' : ''}" data-key="${l.key}">
            <div class="m-thumb">${it ? A.cupSVG(it, 44) : ''}</div>
            <div style="min-width:0">
              <div class="row-between" style="align-items:flex-start">
                <div class="cart-line-name">${esc(it ? it.name : l.itemId)}</div>
                <b class="mono" style="white-space:nowrap">${it ? fmtMoney(it.prices[l.size] * l.qty) : ''}</b>
              </div>
              ${soldOut ? '<span class="badge badge-red" style="margin-top:4px">Hết hàng</span>' : ''}
              <div class="cart-line-note">${l.note ? '“' + esc(l.note) + '”' : 'Không có ghi chú'}</div>
              <div class="line-actions">
                <div class="mini-size" role="group" aria-label="Size">
                  ${['S', 'M', 'L'].map(sz => `<button class="${l.size === sz ? 'on' : ''}" data-size="${sz}" title="${it ? fmtMoney(it.prices[sz]) : ''}">${sz}</button>`).join('')}
                </div>
                <div class="stepper sm">
                  <button data-q="-1" ${l.qty <= 1 ? 'disabled' : ''} aria-label="Giảm">−</button>
                  <input value="${l.qty}" inputmode="numeric" data-qinput aria-label="Số lượng">
                  <button data-q="1" ${l.qty >= RULES.QTY_MAX ? 'disabled' : ''} aria-label="Tăng">+</button>
                </div>
              </div>
              <div class="row" style="gap:4px;margin-top:6px">
                <button class="link-btn" data-note>${ICON.edit} Ghi chú</button>
                <button class="link-btn danger" data-del>${ICON.trash} Xóa</button>
              </div>
            </div>
          </div>`;
    }).join('')}

        <a class="btn btn-ghost btn-block" href="#/menu">+ Thêm món khác</a>

        <div class="card card-pad">
          <div class="card-title">Kiểm tra lại đơn</div>
          <div class="sum-row"><span>Bàn</span><b>${esc(s.table)}</b></div>
          <div class="sum-row"><span>Số ly</span><b class="mono">${cups}/${RULES.ORDER_MAX_CUPS} ly</b></div>
          <div class="cup-meter ${cups >= RULES.ORDER_MAX_CUPS ? 'full' : ''}"><i style="width:${Math.min(100, cups / RULES.ORDER_MAX_CUPS * 100)}%"></i></div>
          <div class="hint" style="margin:4px 0 6px">Mỗi món 1–10 ly · Tối đa ${RULES.ORDER_MAX_CUPS} ly mỗi đơn</div>
          <div class="sum-row"><span>Khách hàng</span><b>${member ? 'Thành viên ' + esc(A.maskPhone(member)) : 'Khách vãng lai'}</b></div>
          ${member ? '' : `<p class="xs muted">Muốn tích ly Mua 8 tặng 1? <a href="#/member">Đăng nhập</a> trước khi xác nhận đặt món.</p>`}
          <div class="divider"></div>
          <div class="sum-row total"><span>Tạm tính</span><span>${fmtMoney(subtotal)}</span></div>
        </div>
        <div class="sticky-foot">
          <button class="btn btn-primary btn-block btn-lg" id="placeBtn">Xác nhận đặt món · ${fmtMoney(subtotal)}</button>
        </div>
      </section>`;

    $$('.cart-line', app).forEach(row => {
      const key = row.dataset.key;
      const line = s.cart.find(l => l.key === key);
      const apply = (patch) => { const r = A.updateCartLine(key, patch); if (!r.ok) { A.toast(r.msg, 'error'); viewCart(); } };
      $$('[data-size]', row).forEach(b => b.addEventListener('click', () => apply({ size: b.dataset.size })));
      $$('[data-q]', row).forEach(b => b.addEventListener('click', () => apply({ qty: line.qty + Number(b.dataset.q) })));
      $('[data-qinput]', row).addEventListener('change', (e) => {
        const raw = e.target.value.trim();
        apply({ qty: /^-?\d+$/.test(raw) ? Number(raw) : NaN });
      });
      $('[data-del]', row).addEventListener('click', async () => {
        if (await A.confirmDialog(`Xóa “${line ? (A.menuItem(db, line.itemId) || {}).name : ''}” khỏi giỏ hàng?`, { danger: true, okText: 'Xóa' })) {
          A.removeCartLine(key);
          if (!A.getSession().cart.length) A.toast('Giỏ hàng trống', 'info');
        }
      });
      $('[data-note]', row).addEventListener('click', () => editNote(line));
    });
    $('#placeBtn').addEventListener('click', reviewAndPlace);
  }

  function editNote(line) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal modal-sm"><div class="modal-head"><h3>Ghi chú cho món</h3></div>
      <div class="modal-body"><textarea class="textarea" id="noteEdit" rows="3" placeholder="Ví dụ: ít đá">${esc(line.note || '')}</textarea>
      <div class="hint-row" style="margin-top:6px"><span>Tối đa ${RULES.NOTE_MAX} ký tự</span><span class="counter" id="ncount"></span></div>
      <div class="err" id="nerr"></div></div>
      <div class="modal-foot"><button class="btn btn-outline" data-x>Hủy</button><button class="btn btn-primary" data-ok>Lưu</button></div></div>`;
    document.body.appendChild(back);
    const ta = $('#noteEdit', back), cnt = $('#ncount', back);
    const upd = () => { cnt.textContent = `${ta.value.length}/${RULES.NOTE_MAX}`; cnt.classList.toggle('over', ta.value.length > RULES.NOTE_MAX); };
    ta.addEventListener('input', upd); upd(); ta.focus();
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-x]')) back.remove();
      if (e.target.closest('[data-ok]')) {
        const r = A.updateCartLine(line.key, { note: ta.value.trim() });
        if (!r.ok) { $('#nerr', back).textContent = r.msg; return; }
        back.remove();
      }
    });
  }

  /* Kiểm tra lại đơn trước khi xác nhận */
  function reviewAndPlace() {
    const s = A.getSession(); const db = A.readDB();
    const bad = s.cart.filter(l => { const it = A.menuItem(db, l.itemId); return !it || !it.available; });
    if (bad.length > 1) { A.toast(MSG.CART_HAS_SOLD_OUT, 'error'); viewCart(); return; }
    if (bad.length === 1) { A.toast(MSG.ITEM_SOLD_OUT((A.menuItem(db, bad[0].itemId) || {}).name || ''), 'error'); viewCart(); return; }
    const member = A.currentMember();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal"><div class="modal-head"><h3>Xác nhận đặt món – Bàn ${esc(s.table)}</h3>
      <button class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
      <div class="modal-body">
        <ul class="o-items">${s.cart.map(l => { const it = A.menuItem(db, l.itemId); return `<li><span>${esc(it.name)} · ${l.size}${l.note ? `<br><span class="xs muted">${esc(l.note)}</span>` : ''}</span><span class="q">×${l.qty}</span></li>`; }).join('')}</ul>
        <div class="sum-row total"><span>Tổng tiền</span><span>${fmtMoney(cartTotal())}</span></div>
        <div class="alert ${member ? '' : 'alert-info'}" style="margin-top:10px">${member
        ? `Đơn được ghi nhận cho thành viên <b>${esc(A.maskPhone(member))}</b>: được tích ly và dùng phiếu quà.`
        : 'Bạn đang đặt với tư cách <b>khách vãng lai</b>. Đăng nhập sau khi đặt sẽ không tích ly cho đơn này.'}</div>
        <p class="xs muted" style="margin-top:8px">Sau khi xác nhận, đơn ở trạng thái <b>Chờ thanh toán</b>. Quán chỉ pha chế khi đã nhận được tiền.</p>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" data-x>Sửa đơn</button><button class="btn btn-primary" data-ok>Xác nhận đặt món</button></div></div>`;
    document.body.appendChild(back);
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-x]')) back.remove();
      if (e.target.closest('[data-ok]')) {
        back.remove();
        const res = A.placeOrder();
        if (!res.ok) { A.toast(res.msg, 'error'); render(); return; }
        A.toast(`Đã tạo đơn ${res.order.code}`, 'success');
        go('pay/' + res.order.code);
      }
    });
  }

  /* ------------------------------------------------------------------
   * 9. Đơn của tôi + tra cứu
   * ------------------------------------------------------------------ */
  function viewOrders() {
    const s = A.getSession(); const db = A.readDB();
    const orders = s.orders.map(c => db.orders.find(o => o.code === c)).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
    app.innerHTML = `
      <section class="view stack">
        <form class="lookup row" id="lookupForm" style="gap:8px">
          <label class="search grow">${ICON.search}<input id="lookupCode" placeholder="Tra cứu mã đơn, ví dụ DH0123" aria-label="Mã đơn"></label>
          <button class="btn btn-outline">Xem</button>
        </form>
        ${orders.length ? orders.map(o => `
          <a class="card card-pad" href="#/${routeFor(o)}/${o.code}" style="color:inherit;text-decoration:none;display:block">
            <div class="row-between"><b style="font-size:17px;color:var(--green-900)">${o.code}</b>${A.statusBadge(o.status)}</div>
            <div class="o-meta"><span>${ICON.clock}${A.fmtDateTime(o.createdAt)}</span><span>${ICON.table}Bàn ${esc(o.table)}</span>${A.isDelayed(o) ? `<span class="flag-delay">${ICON.flag}Chậm hơn dự kiến</span>` : ''}</div>
            <div class="row-between small"><span class="muted">${A.cupCount(o.lines)} ly · ${o.lines.map(l => esc(l.name)).slice(0, 2).join(', ')}${o.lines.length > 2 ? '…' : ''}</span><b>${fmtMoney(o.total)}</b></div>
            <div class="xs" style="margin-top:6px">${o.memberPhone ? `<span class="badge badge-green">${ICON.gift} Thành viên ${esc(A.maskPhone(o.memberPhone))}${o.loyaltyCredited ? ' · đã cộng ' + o.cupsEarned + ' ly' : ''}</span>` : '<span class="badge badge-gray">Khách vãng lai · không tích ly</span>'}</div>
          </a>`).join('')
        : `<div class="empty"><div class="empty-icon">${ICON.receipt}</div>Bạn chưa có đơn nào trong phiên này.<br><a class="btn btn-primary" style="margin-top:14px" href="#/menu">Đặt món ngay</a></div>`}
      </section>`;
    $('#lookupForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('#lookupCode').value.trim().toUpperCase();
      if (code) go('track/' + code);
    });
  }

  /* Màn hình phù hợp với trạng thái đơn */
  function routeFor(o) {
    if (o.status === 'CHO_THANH_TOAN') return o.method === 'CHUYEN_KHOAN' ? 'qr' : o.method === 'TIEN_MAT' ? 'cash' : 'pay';
    if (o.status === 'TT_THAT_BAI') return 'fail';
    return 'track';
  }

  function notFound() {
    app.innerHTML = `<section class="view" style="padding-top:30px;text-align:center">
      <div class="result-icon fail">${ICON.x}</div>
      <div class="alert alert-error" role="alert" style="text-align:left">${MSG.ORDER_NOT_FOUND}</div>
      <a class="btn btn-outline btn-block" style="margin-top:16px" href="#/orders">Về danh sách đơn của tôi</a></section>`;
  }

  function orderSummary(o, open) {
    return `<details class="card card-pad" ${open ? 'open' : ''}>
      <summary class="row-between" style="cursor:pointer;list-style:none"><b>${A.cupCount(o.lines)} ly · ${o.lines.length} món</b><span class="link-btn">Chi tiết</span></summary>
      <ul class="o-items" style="margin-top:10px">${o.lines.map((l, i) => `<li><span>${esc(l.name)} · ${l.size}${l.note ? `<br><span class="xs muted">${esc(l.note)}</span>` : ''}${l.isGift ? `<br><span class="badge badge-amber">${ICON.gift} Ly tặng · phiếu ${esc(l.voucherId)}</span>` : ''}</span><span><span class="q">×${l.qty}</span><br><span class="xs muted">${l.isGift ? '<s>' + fmtMoney(l.listPrice) + '</s> 0đ' : fmtMoney(l.unitPrice * l.qty)}</span></span></li>`).join('')}</ul>
      <div class="sum-row"><span>Tạm tính</span><span>${fmtMoney(o.subtotal)}</span></div>
      ${o.gift ? `<div class="sum-row" style="color:var(--amber)"><span>Tặng 1 ${esc(o.gift.name)} ${o.gift.size} (phiếu ${esc(o.gift.voucherId)})</span><span>0đ</span></div>` : ''}
    </details>`;
  }

  async function cancelFlow(o) {
    if (!['CHO_THANH_TOAN', 'TT_THAT_BAI'].includes(o.status)) {
      A.toast(o.status === 'DA_HUY' ? 'Đơn hàng đã bị hủy trước đó' : MSG.CANCEL_PAID, 'error');
      return;
    }
    if (!(await A.confirmDialog(MSG.CANCEL_CONFIRM(o.code), { danger: true, okText: 'Hủy đơn', cancelText: 'Không' }))) return;
    const r = A.customerCancel(o.code);
    if (!r.ok) { A.toast(r.msg, 'error'); return; }
    A.toast(MSG.CANCEL_OK, 'success');
    go('track/' + o.code);
  }

  /* Bộ chọn ly tặng: món bất kỳ còn hàng + size (khách tự chọn) */
  function giftPickerHTML(disabled) {
    const db = A.readDB();
    const first = db.menu.find(m => m.available);
    return `
      <div class="field" style="margin-top:10px">
        <label for="giftItem">Chọn ly được tặng (món bất kỳ)</label>
        <select class="select" id="giftItem" ${disabled ? 'disabled' : ''}>
          ${db.categories.map(c => {
      const items = db.menu.filter(m => m.cat === c.id);
      return items.length ? `<optgroup label="${esc(c.name)}">${items.map(m => `<option value="${m.id}" ${m.available ? '' : 'disabled'}>${esc(m.name)}${m.available ? '' : ' (hết hàng)'}</option>`).join('')}</optgroup>` : '';
    }).join('')}
        </select>
      </div>
      <div class="field" style="margin-top:8px">
        <span class="label">Size ly tặng</span>
        <div class="size-group" id="giftSizes">${['S', 'M', 'L'].map(sz => `<label class="size-opt"><input type="radio" name="giftSize" value="${sz}" ${sz === 'M' ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span><b>${sz}</b><small data-gp="${sz}">${first ? fmtMoney(first.prices[sz]) : ''}</small></span></label>`).join('')}</div>
        <span class="hint">Giá hiển thị là trị giá ly tặng – bạn không phải trả.</span>
      </div>`;
  }
  function bindGiftPicker(root) {
    const sel = $('#giftItem', root);
    if (!sel) return;
    const upd = () => {
      const m = A.menuItem(A.readDB(), sel.value);
      if (m) ['S', 'M', 'L'].forEach(sz => { const el = $(`[data-gp="${sz}"]`, root); if (el) el.textContent = fmtMoney(m.prices[sz]); });
    };
    sel.addEventListener('change', upd); upd();
  }
  function readGiftPicker(root) {
    const sz = $('input[name="giftSize"]:checked', root);
    return { itemId: $('#giftItem', root).value, size: sz ? sz.value : null };
  }

  /* ------------------------------------------------------------------
   * 10. SCR-TT-01 – Thanh toán (phiếu quà + chọn phương thức)
   * ------------------------------------------------------------------ */
  function viewPay(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    if (A.isPaid(o)) return go('done/' + code);
    if (o.status === 'DA_HUY') return go('track/' + code);
    const member = A.currentMember();
    const locked = !!o.methodLocked;
    const zero = o.total === 0;

    let voucherBlock = '';
    if (o.memberPhone) {
      const vs = A.memberVouchers(o.memberPhone).filter(v => v.status !== 'DA_SU_DUNG');
      if (o.gift) {
        voucherBlock = `<div class="v-ticket held"><span class="v-ic">${ICON.gift}</span>
            <div><div class="v-code">${esc(o.gift.voucherId)}</div><div class="xs muted">Tặng thêm 1 ${esc(o.gift.name)} (${o.gift.size}) · trị giá ${fmtMoney(o.gift.value)}</div>${A.voucherBadge('DANG_GIU')}</div>
            ${locked ? '' : '<button class="btn btn-sm btn-danger-outline" id="removeV">Gỡ phiếu</button>'}</div>`;
      } else if (!vs.length) {
        voucherBlock = `<p class="small muted">Bạn chưa có phiếu quà. Tích đủ 8 ly để nhận phiếu đổi 1 ly bất kỳ.</p>`;
      } else {
        voucherBlock = `<div class="voucher-pick">${vs.map(v => `
            <label class="v-ticket ${v.status === 'KHA_DUNG' ? '' : 'off'}">
              <span class="v-ic">${ICON.gift}</span>
              <div><div class="row" style="gap:6px"><input type="radio" name="voucher" value="${v.id}" ${locked ? 'disabled' : ''}><span class="v-code">${esc(v.id)}</span></div>
                <div class="xs muted">HSD: ${A.fmtDate(v.expiresAt)}</div></div>
              ${A.voucherBadge(v.status)}
            </label>`).join('')}</div>
          ${giftPickerHTML(locked)}
          <button class="btn btn-secondary btn-block" id="applyV" style="margin-top:10px" ${locked ? 'disabled' : ''}>${ICON.gift} Thêm ly tặng vào đơn</button>
          <p class="xs muted" style="margin-top:6px">Phiếu tặng <b>thêm 1 ly bất kỳ</b> (miễn phí), không trừ vào các ly bạn đang mua. Mỗi đơn dùng tối đa 1 phiếu, chỉ áp/gỡ trước khi chọn phương thức thanh toán.</p>`;
      }
      if (locked) voucherBlock += `<div class="alert alert-warn" style="margin-top:10px">Đã chọn phương thức thanh toán nên không thể áp hoặc gỡ phiếu quà.</div>`;
      if (o.releasedGift) voucherBlock += `<div class="alert alert-info" style="margin-top:10px">Phiếu ${esc(o.releasedGift.voucherId)} đã được trả về thẻ thành viên do thanh toán chưa thành công.</div>`;
    } else if (member) {
      voucherBlock = `<div class="alert alert-info">${MSG.VOUCHER_MEMBER_ONLY}</div>`;
    }

    app.innerHTML = `
      <section class="view stack">
        <div class="card order-head">
          <div class="xs muted">MÃ ĐƠN HÀNG</div>
          <div class="order-code-lg">${o.code}</div>
          <div class="row" style="justify-content:center;gap:8px;margin:4px 0 10px">${A.statusBadge(o.status)}<span class="xs muted">${A.fmtDateTime(o.createdAt)} · Bàn ${esc(o.table)}</span></div>
          <div class="xs muted">Tổng tiền cần thanh toán</div>
          <div class="amount-lg">${fmtMoney(o.total)}</div>
          ${o.gift ? `<div class="xs" style="color:var(--amber)">+ 1 ly tặng ${esc(o.gift.name)} ${o.gift.size} (0đ)</div>` : ''}
        </div>
        ${o.status === 'TT_THAT_BAI' ? `<div class="alert alert-error">${MSG.PAY_FAIL}</div>` : ''}
        ${orderSummary(o)}
        ${voucherBlock ? `<div class="card card-pad"><div class="card-title row" style="gap:6px">${ICON.gift} Phiếu quà Mua 8 tặng 1</div>${voucherBlock}</div>` : ''}
        ${zero ? `
          <div class="alert">Đơn chỉ gồm ly tặng nên tổng tiền là <b>0đ</b> – không cần chọn phương thức thanh toán.</div>
          <button class="btn btn-primary btn-block btn-lg" id="zeroBtn">Xác nhận đơn</button>`
        : `
          <div class="card-title" style="margin:6px 2px 0">Chọn phương thức thanh toán</div>
          <button class="pay-opt" data-method="CK">
            <span class="ic">${ICON.qr}</span>
            <span><b>Chuyển khoản VietQR</b><small>Quét mã bằng app ngân hàng · hiệu lực 10 phút</small></span>
            <span class="chev">${ICON.back}</span>
          </button>
          <button class="pay-opt" data-method="TM">
            <span class="ic">${ICON.cash}</span>
            <span><b>Tiền mặt tại quầy</b><small>Đọc mã đơn cho thu ngân trong 10 phút</small></span>
            <span class="chev">${ICON.back}</span>
          </button>`}
        <button class="btn btn-danger-outline btn-block" id="cancelBtn">Hủy đơn</button>
      </section>`;

    const applyBtn = $('#applyV');
    if (applyBtn) applyBtn.addEventListener('click', () => {
      const v = $('input[name="voucher"]:checked');
      if (!v) { A.toast('Vui lòng chọn một phiếu quà', 'warn'); return; }
      const pick = readGiftPicker(app);
      const r = A.applyVoucher(o.code, v.value, pick.itemId, pick.size);
      A.toast(r.ok ? 'Đã thêm 1 ly tặng vào đơn' : r.msg, r.ok ? 'success' : 'error');
    });
    bindGiftPicker(app);
    const rm = $('#removeV');
    if (rm) rm.addEventListener('click', () => { const r = A.removeVoucher(o.code); if (!r.ok && r.msg) A.toast(r.msg, 'error'); });
    const zb = $('#zeroBtn');
    if (zb) zb.addEventListener('click', () => {
      const r = A.confirmZeroOrder(o.code);
      if (!r.ok) { A.toast(r.msg, 'error'); return; }
      A.toast(MSG.PAY_OK, 'success'); go('done/' + o.code);
    });
    $$('[data-method]', app).forEach(b => b.addEventListener('click', () => {
      const r = b.dataset.method === 'CK' ? A.chooseVietQR(o.code) : A.chooseCash(o.code);
      if (!r.ok) { A.toast(r.msg, 'error'); return; }
      go((b.dataset.method === 'CK' ? 'qr/' : 'cash/') + o.code);
    }));
    $('#cancelBtn').addEventListener('click', () => cancelFlow(o));
  }

  /* ------------------------------------------------------------------
   * 11. SCR-TT-02 – Chuyển khoản VietQR (mô phỏng)
   * ------------------------------------------------------------------ */
  function viewQR(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    if (A.isPaid(o)) return go('done/' + code);
    if (o.status === 'TT_THAT_BAI') return go('fail/' + code);
    if (o.status === 'DA_HUY') return go('track/' + code);
    if (o.method !== 'CHUYEN_KHOAN' || !o.qrShownAt) return go('pay/' + code);
    const deadline = o.qrShownAt + RULES.QR_WINDOW_MS;
    // Có tài khoản thật (quản lý cấu hình) → mã VietQR chuẩn NAPAS chứa sẵn số tiền + nội dung
    const cfg = A.paymentConfig();
    const payload = cfg
      ? A.buildVietQR({ bin: cfg.bin, accountNo: cfg.accountNo, amount: o.total, content: o.code })
      : `CHILLDI-DEMO|CHUA-CAU-HINH-TAI-KHOAN|${o.code}|${o.total}|QR${o.qrNo}`;
    app.innerHTML = `
      <section class="view stack">
        <div class="qr-box">
          <div class="xs muted" style="font-weight:700;letter-spacing:.08em">QUÉT MÃ BẰNG APP NGÂN HÀNG</div>
          <div style="margin:10px 0 12px"><span class="countdown" data-deadline="${deadline}" data-total="${RULES.QR_WINDOW_MS}">${ICON.clock}<span data-cd-text>10:00</span></span></div>
          <div class="qr-frame">${A.qrSVG(payload, 210, { logo: true })}</div>
          ${cfg
        ? `<div class="alert" style="margin-top:12px;text-align:left">Mã đã có sẵn <b>số tiền ${fmtMoney(o.total)}</b> và <b>nội dung ${o.code}</b>. Bạn chỉ cần quét và bấm xác nhận chuyển, <b>không sửa số tiền hay nội dung</b>.</div>`
        : `<div class="demo-note" style="margin-top:12px">Quán chưa cấu hình tài khoản nhận tiền nên đây là mã QR mô phỏng, không dùng để chuyển tiền. Quản lý vào <b>Cài đặt thanh toán</b> để tạo VietQR có sẵn số tiền và nội dung.</div>`}
          <dl class="kv" style="margin-top:14px">
            <dt>Ngân hàng</dt><dd>${esc(cfg ? cfg.bankName : A.BANK_SAMPLE.bank)}</dd>
            <dt>Số tài khoản</dt><dd class="mono">${esc(cfg ? cfg.accountNo : A.BANK_SAMPLE.accountNo)}</dd>
            <dt>Chủ tài khoản</dt><dd>${esc(cfg ? cfg.accountName : A.BANK_SAMPLE.accountName)}</dd>
            <dt>Số tiền</dt><dd style="color:var(--green);font-size:18px">${fmtMoney(o.total)}</dd>
            <dt>Nội dung CK</dt><dd><span class="mono" style="font-size:17px;letter-spacing:.06em">${o.code}</span> <button class="link-btn" id="copyCode">Sao chép</button></dd>
          </dl>
          <p class="xs muted" style="margin-top:10px">Mã có hiệu lực 10 phút kể từ khi hiển thị.</p>
          ${cfg ? '<p class="demo-note" style="margin-top:10px;text-align:left">Prototype chưa kết nối ngân hàng: tiền chuyển thật sẽ vào tài khoản trên nhưng hệ thống <b>không tự nhận biết</b>. Trạng thái chỉ đổi khi gửi webhook giả lập (bên dưới hoặc ở màn hình Đối soát).</p>' : ''}
        </div>
        <div class="alert"><span class="spinner"></span> Đang chờ thanh toán… Trạng thái sẽ tự cập nhật khi quán nhận được tiền. Vui lòng giữ nguyên nội dung chuyển khoản là <b>${o.code}</b>.</div>
        <div class="row"><button class="btn btn-outline grow" id="changeBtn">Đổi phương thức</button><button class="btn btn-danger-outline grow" id="cancelBtn">Hủy đơn</button></div>
        ${bankSimHTML(o)}
      </section>`;
    $('#copyCode').addEventListener('click', () => {
      (navigator.clipboard ? navigator.clipboard.writeText(o.code) : Promise.reject()).then(() => A.toast('Đã sao chép ' + o.code, 'success')).catch(() => A.toast('Nội dung chuyển khoản: ' + o.code, 'info'));
    });
    $('#changeBtn').addEventListener('click', () => go('pay/' + o.code));
    $('#cancelBtn').addEventListener('click', () => cancelFlow(o));
    bindBankSim(o);
  }

  /* Khối mô phỏng webhook ngân hàng – dùng khi chạy test case thanh toán */
  function bankSimHTML(o) {
    return `
      <details class="sim-panel">
        <summary style="cursor:pointer;font-weight:700;color:var(--green);font-size:13px">🧪 Mô phỏng ngân hàng gửi kết quả (webhook giả lập)</summary>
        <p class="xs muted" style="margin:8px 0">Không thuộc giao diện khách. Dùng để tạo các tình huống BR-TT-02 → 06 khi kiểm thử.</p>
        <div class="sim-grid">
          <div class="field"><label class="xs">Số tiền</label><input class="input" id="simAmount" inputmode="numeric" value="${o.total}"></div>
          <div class="field"><label class="xs">Nội dung</label><input class="input" id="simContent" value="${o.code}"></div>
        </div>
        <button class="btn btn-primary btn-block btn-sm" style="margin-top:8px" data-sim="custom">Gửi giao dịch</button>
        <div class="sim-grid" style="margin-top:8px">
          <button class="btn btn-secondary btn-sm" data-sim="exact">Đủ tiền</button>
          <button class="btn btn-secondary btn-sm" data-sim="under">Thiếu 5.000đ</button>
          <button class="btn btn-secondary btn-sm" data-sim="over">Thừa 5.000đ</button>
          <button class="btn btn-secondary btn-sm" data-sim="nocode">Sai nội dung</button>
        </div>
        <button class="btn btn-ghost btn-block btn-sm" style="margin-top:6px" data-sim="dup">Gửi lại giao dịch vừa rồi (báo trùng)</button>
        <div class="xs" id="simResult" style="margin-top:8px"></div>
      </details>`;
  }
  function bindBankSim(o) {
    $$('[data-sim]', app).forEach(b => b.addEventListener('click', () => {
      const kind = b.dataset.sim;
      let payload;
      if (kind === 'custom') payload = { amount: $('#simAmount').value, content: $('#simContent').value };
      if (kind === 'exact') payload = { amount: o.total, content: `${o.code} thanh toan` };
      if (kind === 'under') payload = { amount: o.total - 5000, content: o.code };
      if (kind === 'over') payload = { amount: o.total + 5000, content: o.code };
      if (kind === 'nocode') payload = { amount: o.total, content: 'cafe' };
      if (kind === 'dup') {
        if (!ui.lastTxId) { A.toast('Chưa có giao dịch nào để gửi trùng', 'warn'); return; }
        payload = { amount: o.total, content: o.code, txId: ui.lastTxId };
      }
      const r = A.receiveBankTransfer(payload);
      if (r.rec) ui.lastTxId = r.rec.id;
      const text = r.rec ? `${r.rec.id}: ${r.rec.note}` : r.msg;
      const el = $('#simResult'); if (el) el.textContent = text;
      A.toast(text, r.result === 'DUPLICATE' ? 'warn' : 'info');
      if (r.rec && r.rec.result === 'UNDERPAID') A.toast(MSG.UNDERPAID, 'error');
      if (r.rec && (r.rec.result === 'MATCHED' || r.rec.result === 'OVERPAID')) A.toast(MSG.PAY_OK, 'success');
    }));
  }

  /* ------------------------------------------------------------------
   * 12. SCR-TT-03 – Thanh toán tiền mặt tại quầy
   * ------------------------------------------------------------------ */
  function viewCash(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    if (A.isPaid(o)) return go('done/' + code);
    if (o.status === 'DA_HUY') return go('track/' + code);
    if (o.status === 'TT_THAT_BAI') return go('fail/' + code);
    if (o.method !== 'TIEN_MAT') return go('pay/' + code);
    const deadline = o.cashChosenAt + RULES.CASH_WINDOW_MS;
    app.innerHTML = `
      <section class="view stack">
        <div class="card order-head" style="padding:26px 16px">
          <div class="xs muted" style="font-weight:700;letter-spacing:.1em">ĐỌC MÃ NÀY CHO THU NGÂN</div>
          <div class="order-code-xl">${o.code}</div>
          <div class="amount-lg" style="margin-top:6px">${fmtMoney(o.total)}</div>
          <div style="margin-top:14px"><span class="countdown" data-deadline="${deadline}" data-total="${RULES.CASH_WINDOW_MS}">${ICON.clock}<span data-cd-text>10:00</span></span></div>
          <p class="xs muted" style="margin-top:8px">Vui lòng thanh toán trong 10 phút. Quá thời gian, đơn sẽ tự hủy.</p>
        </div>
        <div class="card card-pad">
          <div class="card-title">Hướng dẫn</div>
          <ol class="small" style="margin:0;padding-left:18px;color:var(--ink-2)">
            <li>Mang điện thoại đến quầy thu ngân.</li>
            <li>Đọc mã đơn <b>${o.code}</b> và thanh toán <b>${fmtMoney(o.total)}</b>.</li>
            <li>Khi thu ngân xác nhận, màn hình tự chuyển sang hóa đơn – quán bắt đầu pha chế.</li>
          </ol>
        </div>
        ${orderSummary(o)}
        <div class="alert"><span class="spinner"></span> Đang chờ thu ngân xác nhận đã thu tiền…</div>
        <div class="row"><button class="btn btn-outline grow" id="toQR">Đổi sang chuyển khoản</button><button class="btn btn-danger-outline grow" id="cancelBtn">Hủy đơn</button></div>
        <p class="demo-note">Kiểm thử: mở <a href="staff.html#cashier/${o.code}" target="_blank" rel="noopener">màn hình thu ngân</a> ở tab khác và bấm “Xác nhận đã thu tiền mặt”.</p>
      </section>`;
    $('#toQR').addEventListener('click', () => {
      const r = A.chooseVietQR(o.code);
      if (!r.ok) { A.toast(r.msg, 'error'); return; }
      go('qr/' + o.code);
    });
    $('#cancelBtn').addEventListener('click', () => cancelFlow(o));
  }

  /* ------------------------------------------------------------------
   * 13. SCR-TT-04 – Thanh toán thất bại
   * ------------------------------------------------------------------ */
  function viewFail(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    if (A.isPaid(o)) return go('done/' + code);
    if (o.status !== 'TT_THAT_BAI') return go(routeFor(o) + '/' + code);
    const reason = o.failReason === 'UNDERPAID' ? MSG.UNDERPAID : MSG.QR_EXPIRED;
    app.innerHTML = `
      <section class="view stack" style="text-align:center">
        <div class="result-icon fail">${ICON.x}</div>
        <h2 style="font-size:20px">${MSG.PAY_FAIL}</h2>
        <div class="alert alert-error" style="text-align:left"><span><b>Lý do:</b> ${esc(reason)}</span></div>
        <div class="card card-pad" style="text-align:left">
          <div class="row-between"><span class="muted">Mã đơn</span><b>${o.code}</b></div>
          <div class="row-between" style="margin-top:4px"><span class="muted">Số tiền</span><b>${fmtMoney(o.total)}</b></div>
          ${o.releasedGift ? `<p class="xs muted" style="margin-top:8px">Phiếu quà ${esc(o.releasedGift.voucherId)} đã được trả về thẻ thành viên.</p>` : ''}
        </div>
        <button class="btn btn-primary btn-block btn-lg" id="retry">${ICON.refresh} Thanh toán lại</button>
        <button class="btn btn-outline btn-block" id="change">Đổi phương thức</button>
        <button class="btn btn-danger-outline btn-block" id="cancelBtn">Hủy đơn</button>
      </section>`;
    $('#retry').addEventListener('click', () => {
      const r = A.chooseVietQR(o.code);
      if (!r.ok) { A.toast(r.msg, 'error'); return; }
      go('qr/' + o.code);
    });
    $('#change').addEventListener('click', () => go('pay/' + o.code));
    $('#cancelBtn').addEventListener('click', () => cancelFlow(o));
  }

  /* ------------------------------------------------------------------
   * 14. SCR-TT-05 – Thanh toán thành công + hóa đơn điện tử
   * ------------------------------------------------------------------ */
  function viewDone(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    if (!A.isPaid(o)) return go(routeFor(o) + '/' + code);
    app.innerHTML = `
      <section class="view stack">
        <div style="text-align:center">
          <div class="result-icon ok">${ICON.check}</div>
          <h2 style="font-size:22px;color:var(--green-900)">${MSG.PAY_OK}</h2>
          <p class="small muted">Quán đã nhận đơn và sẽ pha chế ngay.</p>
        </div>
        <a class="btn btn-primary btn-block btn-lg" href="#/track/${o.code}">Theo dõi đơn</a>
        ${A.invoiceHTML(o)}
        <a class="btn btn-outline btn-block" href="invoice.html?code=${o.code}" target="_blank" rel="noopener" style="margin-top:14px">${ICON.print} Xem / in hóa đơn</a>
      </section>`;
  }

  /* ------------------------------------------------------------------
   * 15. SCR-TD-01 – Theo dõi trạng thái đơn
   * ------------------------------------------------------------------ */
  const STEP4 = [
    { st: 'CHO_PHA_CHE', label: 'Đã nhận đơn', icon: ICON.receipt },
    { st: 'DANG_PHA_CHE', label: 'Đang pha chế', icon: ICON.cup },
    { st: 'HOAN_THANH', label: 'Món đã sẵn sàng', icon: ICON.bell },
    { st: 'DA_NHAN', label: 'Đã nhận món', icon: ICON.check }
  ];

  function viewTrack(code) {
    const o = A.getOwnOrder(code);
    if (!o) return notFound();
    const idx = STEP4.findIndex(x => x.st === o.status);
    const delayed = A.isDelayed(o);
    const cancelled = o.status === 'DA_HUY';
    const prePay = ['CHO_THANH_TOAN', 'TT_THAT_BAI'].includes(o.status);
    const earned = A.cupCount(o.lines) - (o.gift ? 1 : 0);
    const progressWidth = idx <= 0 ? 0 : (idx / 3) * 75;

    let banner = '';
    if (prePay) banner = `<div class="alert alert-warn"><span>Đơn đang <b>${A.ORDER_STATUS[o.status].label.toLowerCase()}</b>. Quán chỉ pha chế sau khi nhận được tiền.</span></div>
      <a class="btn btn-primary btn-block" href="#/${routeFor(o)}/${o.code}">Tiếp tục thanh toán</a>`;
    if (o.status === 'HOAN_THANH') banner = `<div class="alert" style="font-weight:600">${ICON.bell} ${MSG.READY}</div>`;
    if (delayed) banner = `<div class="alert alert-warn">${MSG.DELAYED}</div>`;
    if (cancelled) {
      const reason = o.cancelKind === 'INGREDIENT' ? MSG.CANCEL_INGREDIENT : (o.cancelReason || MSG.CANCEL_OK);
      banner = `<div class="alert alert-error"><span><b>Đơn đã hủy.</b> ${esc(reason)}</span></div>`;
      if (o.cancelKind === 'INGREDIENT' && o.gift) banner += `<div class="alert alert-info">Phiếu quà ${esc(o.gift.voucherId)} đã được trả lại kèm hạn mới 15 ngày.</div>`;
    }

    app.innerHTML = `
      <section class="view stack">
        <div class="card status-hero">
          <div class="xs muted" style="letter-spacing:.1em;font-weight:700">MÃ ĐƠN HÀNG</div>
          <div class="order-code-lg">${o.code}</div>
          <div class="row small muted" style="justify-content:center;gap:12px">${ICON.clock}${A.fmtDateTime(o.createdAt)} <span>·</span> Bàn ${esc(o.table)}</div>
          <div class="big">${A.ORDER_STATUS[o.status].label}</div>
          <div class="row" style="justify-content:center;gap:6px;margin-top:6px">${A.statusBadge(o.status)}${delayed ? `<span class="flag-delay">${ICON.flag}Chậm hơn dự kiến</span>` : ''}</div>
          ${o.status === 'DANG_PHA_CHE' ? `<p class="xs muted" style="margin-top:8px">Đã pha <b class="mono" data-since="${o.startedAt}">0:00</b> phút · dự kiến ≤ 15 phút</p>` : ''}
          ${!prePay && !cancelled ? `
          <div class="progress4" aria-label="Tiến trình đơn hàng">
            <span class="bar" style="width:${progressWidth}%"></span>
            ${STEP4.map((x, i) => `<div class="step4 ${i < idx || o.status === 'DA_NHAN' ? 'done' : ''} ${i === idx && o.status !== 'DA_NHAN' ? 'current' : ''}"><div class="node">${x.icon}</div>${x.label}</div>`).join('')}
          </div>` : ''}
        </div>
        ${banner}
        ${orderSummary(o, true)}
        <div class="card card-pad">
          <div class="sum-row total" style="padding-top:0"><span>Tổng tiền</span><span>${fmtMoney(o.total)}</span></div>
          <div class="sum-row small"><span class="muted">Phương thức</span><span>${o.method ? A.METHOD[o.method] : 'Chưa chọn'}</span></div>
          <div class="sum-row small"><span class="muted">Khách hàng</span><span>${o.memberPhone ? 'Thành viên ' + esc(A.maskPhone(o.memberPhone)) : 'Khách vãng lai'}</span></div>
          <div class="sum-row small"><span class="muted">Tích lũy Mua 8 tặng 1</span><span>${!o.memberPhone ? '<b style="color:var(--amber)">Không tích</b>' : cancelled ? 'Không tích (đơn hủy)' : o.loyaltyCredited ? `Đã cộng ${o.cupsEarned} ly` : `+${earned} ly khi nhận món`}</span></div>
          ${!o.memberPhone ? `<p class="xs muted" style="margin-top:4px">Đơn này được đặt khi chưa đăng nhập thành viên nên không được tích ly. Hãy đăng nhập <b>trước khi xác nhận đặt món</b> ở đơn sau.</p>` : ''}
        </div>
        <div class="card card-pad">
          <div class="card-title">Lịch sử trạng thái</div>
          <ul class="timeline">${o.history.slice().reverse().map(h => `<li class="${h.status === 'DA_HUY' || h.status === 'TT_THAT_BAI' ? 'red' : h.status === 'CHO_THANH_TOAN' ? 'amber' : ''}"><b>${A.ORDER_STATUS[h.status].label}</b><time>${A.fmtTime(h.at, true)}</time>${h.note ? `<div class="xs muted">${esc(h.note)}</div>` : ''}</li>`).join('')}</ul>
        </div>
        ${o.invoiceCode ? `<a class="btn btn-outline btn-block" href="invoice.html?code=${o.code}" target="_blank" rel="noopener">${ICON.receipt} Xem hóa đơn ${esc(o.invoiceCode)}</a>` : ''}
        ${!['DA_NHAN', 'DA_HUY'].includes(o.status) ? '<button class="btn btn-danger-outline btn-block" id="cancelBtn">Hủy đơn</button>' : ''}
        <a class="btn btn-ghost btn-block" href="#/menu">Đặt thêm món</a>
      </section>`;
    const cb = $('#cancelBtn');
    if (cb) cb.addEventListener('click', () => cancelFlow(o));
  }

  /* ------------------------------------------------------------------
   * 16. SCR-TV-01/02/03 – Thành viên
   * ------------------------------------------------------------------ */
  function viewMember() {
    const phone = A.currentMember();
    if (phone) return viewMemberCard(phone);
    if (ui.otpPhone) return viewOtp();
    viewPhone();
  }

  /* SCR-TV-01 – Nhập số điện thoại */
  function viewPhone(prefill) {
    app.innerHTML = `
      <section class="view stack">
        <div style="text-align:center;padding:10px 0 4px">
          <div class="empty-icon" style="width:72px;height:72px">${ICON.user}</div>
          <h2 style="font-size:21px;color:var(--green-900)">Đăng nhập / Đăng ký thành viên</h2>
          <p class="small muted" style="margin-top:4px">Chỉ cần số điện thoại. Số chưa đăng ký sẽ được tạo tài khoản tự động.</p>
        </div>
        <form class="card card-pad stack" id="phoneForm" novalidate>
          <div class="field">
            <label for="phoneInput">Số điện thoại</label>
            <input class="input" id="phoneInput" type="tel" inputmode="numeric" autocomplete="tel" placeholder="0901234567" value="${esc(prefill || '')}">
            <span class="hint">Gồm 10 chữ số, bắt đầu bằng 0</span>
            <span class="err" id="phoneErr" role="alert"></span>
          </div>
          <button class="btn btn-primary btn-block btn-lg">Gửi mã</button>
          <p class="xs muted">Mã OTP gồm 6 chữ số, hiệu lực 180 giây. Đây là bản mô phỏng – không gửi SMS thật.</p>
        </form>
        <div class="card card-pad">
          <div class="card-title">Quyền lợi Mua 8 tặng 1</div>
          <ul class="small" style="margin:0;padding-left:18px;color:var(--ink-2)">
            <li>Mỗi ly (mọi món, mọi size) = 1 ly tích lũy, cộng khi bạn <b>nhận món</b>.</li>
            <li>Đủ 8 ly nhận 1 phiếu đổi <b>1 ly bất kỳ</b>; ly dư được giữ lại.</li>
            <li>Phiếu có hạn đến 23:59:59 ngày tạo + 15 ngày. Mỗi đơn dùng tối đa 1 phiếu.</li>
            <li>Ly được tặng, đơn hủy và đơn hoàn tiền không được tích lũy.</li>
            <li>Cần đăng nhập <b>trước khi xác nhận đặt món</b> để đơn được tích ly.</li>
          </ul>
        </div>
        <p class="xs muted" style="text-align:center">Tài khoản mẫu: 0901234567 (thẻ 7/8) · 0912345678 (có phiếu quà)</p>
      </section>`;
    $('#phoneForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const p = $('#phoneInput').value.trim();
      const r = A.requestOtp(p);
      if (!r.ok) { $('#phoneErr').textContent = r.msg; $('#phoneInput').classList.add('invalid'); A.toast(r.msg, 'error'); return; }
      ui.otpPhone = p; ui.otpCode = r.code;
      A.toast('Đã gửi mã OTP (mô phỏng)', 'success');
      viewOtp();
    });
    $('#phoneInput').addEventListener('input', () => { $('#phoneErr').textContent = ''; $('#phoneInput').classList.remove('invalid'); });
  }

  /* SCR-TV-02 – Nhập OTP */
  function viewOtp() {
    const phone = ui.otpPhone;
    const st = A.otpState(phone) || {};
    app.innerHTML = `
      <section class="view stack">
        <div style="text-align:center;padding:6px 0">
          <h2 style="font-size:21px;color:var(--green-900)">Nhập mã xác thực</h2>
          <p class="small muted">Mã 6 chữ số đã gửi tới <b>${esc(phone)}</b> · <button class="link-btn" id="changePhone">Đổi số</button></p>
        </div>
        <div class="sms-sim" aria-live="polite">
          <span style="font-size:22px">💬</span>
          <span class="grow"><span class="xs" style="opacity:.7">Tin nhắn mô phỏng (không phải SMS thật)</span><br>
          ${ui.otpCode ? `Mã OTP CHILL ĐI của bạn: <b>${esc(ui.otpCode)}</b>` : 'Chưa có mã hợp lệ – hãy gửi lại mã mới'}</span>
        </div>
        <form class="card card-pad stack" id="otpForm" novalidate>
          <div class="otp-boxes" id="otpBoxes">${Array.from({ length: RULES.OTP_LEN }, (_, i) => `<input inputmode="numeric" maxlength="1" aria-label="Chữ số ${i + 1}" autocomplete="${i === 0 ? 'one-time-code' : 'off'}">`).join('')}</div>
          <div class="row-between small">
            <span>Mã hết hạn sau <b class="mono" id="otpExpire">03:00</b></span>
            <span id="otpAttempts" class="muted">Còn ${st.attemptsLeft != null ? st.attemptsLeft : RULES.OTP_MAX_ATTEMPTS} lần thử</span>
          </div>
          <span class="err" id="otpErr" role="alert"></span>
          <button class="btn btn-primary btn-block btn-lg" id="verifyBtn" disabled>Xác nhận</button>
          <button type="button" class="btn btn-ghost btn-block" id="resendBtn" disabled>Gửi lại mã</button>
          <p class="xs muted" style="text-align:center">Gửi lại sau 60 giây · Sai tối đa 3 lần · Gửi quá 3 lần trong 15 phút sẽ bị khóa 15 phút</p>
        </form>
      </section>`;
    const boxes = $$('#otpBoxes input');
    const value = () => boxes.map(b => b.value).join('');
    const sync = () => { $('#verifyBtn').disabled = !/^\d{6}$/.test(value()); };
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        b.value = b.value.replace(/\D/g, '').slice(-1);
        if (b.value && boxes[i + 1]) boxes[i + 1].focus();
        $('#otpErr').textContent = ''; sync();
      });
      b.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
      b.addEventListener('paste', (e) => {
        const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        if (!t) return;
        e.preventDefault();
        t.split('').forEach((ch, k) => { if (boxes[k]) boxes[k].value = ch; });
        (boxes[t.length] || boxes[5]).focus(); sync();
      });
    });
    boxes[0].focus();
    $('#changePhone').addEventListener('click', () => { ui.otpPhone = null; ui.otpCode = null; viewPhone(phone); });
    $('#otpForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const r = A.verifyOtp(phone, value());
      if (r.ok) {
        ui.otpPhone = null; ui.otpCode = null;
        A.toast(r.created ? 'Đăng ký thành viên thành công' : 'Đăng nhập thành công', 'success');
        render();
        return;
      }
      $('#otpErr').textContent = r.msg;
      A.toast(r.msg, 'error');
      $('#otpBoxes').classList.remove('shake'); void $('#otpBoxes').offsetWidth; $('#otpBoxes').classList.add('shake');
      boxes.forEach(b => { b.value = ''; }); boxes[0].focus(); sync();
      if (r.attemptsLeft != null) $('#otpAttempts').textContent = `Còn ${r.attemptsLeft} lần thử`;
      if (r.dead) { ui.otpCode = null; $('#otpAttempts').textContent = 'Mã đã bị hủy'; boxes.forEach(b => { b.disabled = true; }); }
    });
    $('#resendBtn').addEventListener('click', () => {
      const r = A.requestOtp(phone);
      if (!r.ok) { $('#otpErr').textContent = r.msg; A.toast(r.msg, 'error'); return; }
      ui.otpCode = r.code;
      A.toast('Đã gửi lại mã OTP mới (mô phỏng)', 'success');
      viewOtp();
    });
    updateOtpTimers();
  }

  function updateOtpTimers() {
    const exp = $('#otpExpire'), resend = $('#resendBtn');
    if (!exp || !ui.otpPhone) return;
    const st = A.otpState(ui.otpPhone);
    if (!st) return;
    const t = A.now();
    const left = st.code ? Math.max(0, st.expiresAt - t) : 0;
    exp.textContent = A.fmtCountdown(Math.ceil(left / 1000) * 1000);
    exp.style.color = left <= 30000 ? 'var(--red)' : '';
    const waitMs = st.sentAt ? RULES.OTP_RESEND_MS - (t - st.sentAt) : 0;
    const locked = st.lockedUntil && t < st.lockedUntil;
    if (locked) { resend.disabled = true; resend.textContent = `Tạm khóa đến ${A.fmtTime(st.lockedUntil)}`; }
    else if (waitMs > 0 && st.code) { resend.disabled = true; resend.textContent = `Gửi lại mã (${A.fmtCountdown(Math.ceil(waitMs / 1000) * 1000)})`; }
    else { resend.disabled = false; resend.textContent = 'Gửi lại mã'; }
    if (st.code && left === 0 && !exp.dataset.expired) {
      exp.dataset.expired = '1';
      $('#otpErr').textContent = MSG.OTP_EXPIRED;
    }
  }

  /* SCR-TV-03 – Thẻ thành viên */
  function viewMemberCard(phone) {
    const db = A.readDB();
    const mem = db.members[phone] || { cups: 0 };
    const vs = A.memberVouchers(phone);
    const usable = vs.filter(v => v.status === 'KHA_DUNG').length;
    const sess = A.getSession();
    const notCounted = (sess ? sess.orders : []).map(c => db.orders.find(o => o.code === c))
      .filter(o => o && o.memberPhone !== phone && o.status !== 'DA_HUY');
    const credited = db.orders.filter(o => o.memberPhone === phone && o.loyaltyCredited).sort((a, b) => b.receivedAt - a.receivedAt).slice(0, 5);
    app.innerHTML = `
      <section class="view stack">
        <div class="member-card">
          <div class="mc-top">${A.logoSVG(36, false)}<span class="badge" style="background:rgba(255,255,255,.16);color:#fff">Thành viên CHILL ĐI</span></div>
          <div class="mc-phone">${esc(phone)}</div>
          <div class="xs" style="opacity:.8">Thẻ tích lũy Mua 8 tặng 1</div>
          <div class="cups8" aria-label="${mem.cups} trên 8 ly">${Array.from({ length: 8 }, (_, i) => `<span class="c ${i < mem.cups ? 'on' : ''}">${ICON.cup}</span>`).join('')}</div>
          <div class="row-between"><span class="mc-count">${mem.cups}<small>/8 ly</small></span><span class="small" style="opacity:.9">Còn ${8 - mem.cups} ly nữa để nhận phiếu</span></div>
        </div>
        ${notCounted.length ? `<div class="alert alert-warn small">
          <b>${notCounted.length} đơn trên điện thoại này không được tích ly:</b>
          <ul style="margin:6px 0 0;padding-left:18px">${notCounted.map(o => `<li>${o.code} · ${A.cupCount(o.lines)} ly – ${o.memberPhone ? 'đặt bằng tài khoản ' + esc(A.maskPhone(o.memberPhone)) : 'đặt khi <b>chưa đăng nhập</b>'}</li>`).join('')}</ul>
          <div style="margin-top:6px">Theo quy định, thành viên được xác định tại thời điểm <b>xác nhận đặt món</b>; đăng nhập sau đó sẽ không tích ly cho đơn đã đặt.</div></div>` : ''}
        ${credited.length ? `<div class="card card-pad small"><div class="card-title">Ly đã được cộng gần đây</div>${credited.map(o => `<div class="row-between" style="padding:3px 0"><span>${o.code} · ${A.fmtDate(o.receivedAt)}</span><b>+${o.cupsEarned} ly${o.vouchersCreated && o.vouchersCreated.length ? ' · ' + o.vouchersCreated.length + ' phiếu' : ''}</b></div>`).join('')}</div>` : ''}
        <div class="card card-pad">
          <div class="row-between" style="margin-bottom:10px"><div class="card-title" style="margin:0">Phiếu quà của tôi</div><span class="badge badge-green">${usable} có thể dùng</span></div>
          ${vs.length ? `<div class="voucher-pick">${vs.map(v => `
            <div class="v-ticket ${v.status === 'KHA_DUNG' ? '' : v.status === 'DANG_GIU' ? 'held' : 'off'}">
              <span class="v-ic">${ICON.gift}</span>
              <div><div class="v-code">${esc(v.id)}</div><div class="xs muted">Tặng 1 ly bất kỳ · HSD: ${A.fmtDate(v.expiresAt)}</div>
              ${v.status === 'KHA_DUNG' ? `<button class="link-btn" data-redeem="${esc(v.id)}" style="padding-left:0">Chỉ đổi lấy 1 ly (đơn 0đ) →</button>` : ''}
              ${v.heldBy ? `<div class="xs muted">Đang giữ cho đơn ${esc(v.heldBy)}</div>` : ''}${v.usedBy ? `<div class="xs muted">Đã dùng cho đơn ${esc(v.usedBy)}</div>` : ''}</div>
              ${A.voucherBadge(v.status)}
            </div>`).join('')}</div>` : '<p class="small muted">Chưa có phiếu quà. Tích đủ 8 ly để nhận phiếu đầu tiên.</p>'}
          <p class="xs muted" style="margin-top:10px">Đang đặt món? Dùng phiếu ở <b>màn hình thanh toán</b> (trước khi chọn phương thức) để được <b>tặng thêm 1 ly bất kỳ</b>. Chỉ muốn lấy ly tặng? Bấm “Chỉ đổi lấy 1 ly”.</p>
        </div>
        <div class="card card-pad small">
          <div class="card-title">Cách tích ly</div>
          <ul style="margin:0;padding-left:18px;color:var(--ink-2)">
            <li>Ly chỉ được cộng khi đơn chuyển sang <b>Đã nhận món</b>.</li>
            <li>Đủ 8 ly tạo 1 phiếu, thẻ trừ 8 ly, ly dư giữ lại. Một đơn có thể tạo nhiều phiếu.</li>
            <li>Ly được tặng, đơn hủy và đơn hoàn tiền không được tích lũy.</li>
          </ul>
        </div>
        <button class="btn btn-outline btn-block" id="logoutBtn">Đăng xuất</button>
      </section>`;
    $$('[data-redeem]', app).forEach(b => b.addEventListener('click', () => redeemOnly(b.dataset.redeem)));
    $('#logoutBtn').addEventListener('click', async () => {
      if (await A.confirmDialog('Đăng xuất khỏi tài khoản thành viên?', { okText: 'Đăng xuất' })) { A.logout(); A.toast('Đã đăng xuất', 'info'); render(); }
    });
  }

  /* Đổi phiếu lấy 1 ly mà không mua thêm → tạo đơn 0đ (T12) */
  function redeemOnly(voucherId) {
    const s = A.getSession();
    if (A.sessionExpired(s)) { A.toast(MSG.SESSION_EXPIRED, 'error'); return; }
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal modal-sm"><div class="modal-head"><h3>Đổi phiếu ${esc(voucherId)}</h3><button class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
      <div class="modal-body">${giftPickerHTML(false)}<p class="xs muted" style="margin-top:8px">Đơn chỉ gồm 1 ly tặng, tổng tiền 0đ, giao tại bàn ${esc(s.table)}.</p><div class="err" id="rdErr"></div></div>
      <div class="modal-foot"><button class="btn btn-outline" data-x>Hủy</button><button class="btn btn-primary" data-ok>Tạo đơn 0đ</button></div></div>`;
    document.body.appendChild(back);
    bindGiftPicker(back);
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-x]')) back.remove();
      if (e.target.closest('[data-ok]')) {
        const pick = readGiftPicker(back);
        const r = A.createGiftOnlyOrder(voucherId, pick.itemId, pick.size);
        if (!r.ok) { $('#rdErr', back).textContent = r.msg; return; }
        back.remove();
        A.toast(`Đã tạo đơn ${r.order.code} (0đ)`, 'success');
        go('pay/' + r.order.code);
      }
    });
  }

  /* ------------------------------------------------------------------
   * 17. KHỞI ĐỘNG
   * ------------------------------------------------------------------ */
  A.mountTestTools(`
    <div class="tt-sec">
      <div class="tt-label">Phiên bàn (120 phút)</div>
      <button class="tt-wide" data-expire-session>Làm phiên hết hạn ngay</button>
    </div>`, (e, b) => {
    if (b.hasAttribute('data-expire-session')) {
      const s = A.getSession();
      if (s) { s.startedAt = A.now() - RULES.SESSION_MS - 1000; A.saveSession(s); A.toast('Phiên đã được đặt về trạng thái hết hạn', 'warn'); render(); }
    }
  });
  checkNotifications();
  render();
})();
