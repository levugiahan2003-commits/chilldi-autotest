/* =====================================================================
 * staff.js – Phân hệ nhân viên (SCR-PC)
 *  · Thu ngân: tìm mã đơn, xác nhận đã thu tiền mặt (T3), "Đã giao" (T11)
 *  · Pha chế: bảng 3 cột Chờ / Đang pha / Hoàn thành, cờ chậm trễ > 15 phút,
 *             hủy do hết nguyên liệu (T9)
 *  · Đối soát: giao dịch không tự xác nhận được, danh sách hoàn tiền,
 *             webhook ngân hàng giả lập
 * Ghi chú: phân hệ này chỉ dùng làm TIỀN ĐIỀU KIỆN cho test case khách hàng.
 * ===================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { $, $$, esc, fmtMoney, ICON, RULES } = A;

  const view = $('#view');
  const state = { lookup: '', lastTxId: null, hDay: 'today', hStatus: 'ALL', hQuery: '' };

  /* Gắn icon & thương hiệu cho khung tĩnh */
  $('#sideBrand').innerHTML = A.logoSVG(38, true);
  $$('[data-icon]').forEach(el => { el.outerHTML = ICON[el.dataset.icon] || ''; });
  $('#menuToggle').addEventListener('click', () => $('#side').classList.toggle('open'));

  const PAGES = {
    cashier: { title: 'Thu ngân', sub: 'Xác nhận thu tiền mặt và giao món cho khách', fn: viewCashier },
    barista: { title: 'Pha chế', sub: 'Bảng đơn theo trạng thái · cờ chậm trễ khi pha quá 15 phút', fn: viewBarista },
    recon: { title: 'Đối soát & hoàn tiền', sub: 'Giao dịch chuyển khoản cần xử lý thủ công và các khoản cần hoàn', fn: viewRecon },
    history: { title: 'Lịch sử đơn', sub: 'Xem lại mọi đơn, kể cả đơn đã giao và đã hủy', fn: viewHistory }
  };

  function route() {
    const [name, arg] = location.hash.replace(/^#/, '').split('/');
    return { name: PAGES[name] ? name : 'cashier', arg: arg ? arg.toUpperCase() : null };
  }

  /* Vẽ lại, giữ nguyên ô đang nhập (nếu có) */
  function render() {
    const r = route();
    if (r.arg && r.name === 'cashier') { state.lookup = r.arg; }
    const active = document.activeElement;
    const focusId = active && active.id;
    const caret = active && active.selectionStart;
    const p = PAGES[r.name];
    $('#pageTitle').textContent = p.title;
    $('#pageSub').textContent = p.sub;
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === r.name));
    p.fn();
    updateCounts();
    updateTimers();
    if (focusId && $('#' + focusId)) {
      const el = $('#' + focusId); el.focus();
      if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch (e) { /* bỏ qua */ }
    }
  }
  window.addEventListener('hashchange', () => { $('#side').classList.remove('open'); render(); });
  A.onChange(render);

  /* Đồng hồ + bộ đếm trên thẻ đơn */
  function updateTimers() {
    $('#clock').innerHTML = `${ICON.clock} ${A.fmtDateTime(A.now(), true)}`;
    $$('[data-since]').forEach(el => { el.textContent = A.fmtDuration(Math.max(0, A.now() - Number(el.dataset.since))); });
    $$('[data-deadline]').forEach(el => {
      const ms = Number(el.dataset.deadline) - A.now();
      el.textContent = A.fmtCountdown(Math.ceil(Math.max(0, ms) / 1000) * 1000);
    });
    // Bật cờ chậm trễ ngay khi vượt 15 phút mà không cần thay đổi dữ liệu
    $$('[data-delay-start]').forEach(el => {
      const late = A.now() - Number(el.dataset.delayStart) > RULES.DELAY_MS;
      if (late && !el.classList.contains('delayed')) render();
    });
  }
  setInterval(updateTimers, 1000);

  function updateCounts() {
    const db = A.readDB();
    const c = {
      cashier: db.orders.filter(o => (o.status === 'CHO_THANH_TOAN' && o.method === 'TIEN_MAT') || o.status === 'HOAN_THANH').length,
      barista: db.orders.filter(o => o.status === 'CHO_PHA_CHE').length,
      recon: db.transactions.filter(t => ['NO_CODE', 'NO_ORDER', 'LATE'].includes(t.result) && !t.handled).length + db.refunds.filter(r => !r.done).length
    };
    $$('[data-count]').forEach(el => { const n = c[el.dataset.count]; el.textContent = n; el.hidden = !n; });
  }

  function itemsHTML(o) {
    return `<ul class="o-items">${o.lines.map((l, i) => `<li><span>${esc(l.name)} <b>· ${l.size}</b>${l.isGift ? ' <span class="badge badge-amber">Ly tặng</span>' : ''}</span><span class="q">×${l.qty}</span></li>`).join('')}</ul>
      ${o.lines.filter(l => l.note).map(l => `<div class="o-note"><b>${esc(l.name)}:</b> ${esc(l.note)}</div>`).join('')}`;
  }

  /* ------------------------------------------------------------------
   * THU NGÂN
   * ------------------------------------------------------------------ */
  function viewCashier() {
    const db = A.readDB();
    const cashWaiting = db.orders.filter(o => o.status === 'CHO_THANH_TOAN' && o.method === 'TIEN_MAT').sort((a, b) => a.cashChosenAt - b.cashChosenAt);
    const ready = db.orders.filter(o => o.status === 'HOAN_THANH').sort((a, b) => a.doneAt - b.doneAt);
    const found = state.lookup ? db.orders.find(o => o.code === state.lookup) : null;

    view.innerHTML = `
      <div class="cashier-grid">
        <div class="stack">
          <div class="card card-pad">
            <div class="card-title">Tìm đơn theo mã</div>
            <form class="lookup" id="lookupForm">
              <input class="input" id="lookupInput" placeholder="DH0123" value="${esc(state.lookup)}" autocomplete="off" aria-label="Mã đơn">
              <button class="btn btn-primary">${ICON.search} Tìm đơn</button>
            </form>
            <p class="hint" style="margin-top:6px">Khách đọc mã đơn trên điện thoại (màn hình “Thanh toán tại quầy”).</p>
          </div>
          ${state.lookup ? (found ? detailCard(found) : `<div class="alert alert-error">Không tìm thấy đơn ${esc(state.lookup)}</div>`) : `
            <div class="card card-pad empty"><div class="empty-icon">${ICON.receipt}</div>Nhập mã đơn để xem chi tiết và xử lý.</div>`}
        </div>
        <div class="stack">
          <div class="card">
            <div class="panel-head"><h3>Chờ thu tiền mặt</h3><span class="badge badge-amber">${cashWaiting.length} đơn</span></div>
            <div class="panel-body">
              ${cashWaiting.length ? cashWaiting.map(o => `
                <div class="list-row">
                  <div class="lr-main"><b>${o.code}</b> · Bàn ${esc(o.table)}<div class="xs muted">${A.cupCount(o.lines)} ly · còn <b class="mono" data-deadline="${o.cashChosenAt + RULES.CASH_WINDOW_MS}">--:--</b> để thanh toán</div></div>
                  <b class="mono">${fmtMoney(o.total)}</b>
                  <button class="btn btn-sm btn-outline" data-open="${o.code}">Mở</button>
                </div>`).join('') : '<p class="small muted">Không có đơn nào chờ thu tiền mặt.</p>'}
            </div>
          </div>
          <div class="card">
            <div class="panel-head"><h3>Món đã sẵn sàng · chờ giao</h3><span class="badge badge-teal">${ready.length} đơn</span></div>
            <div class="panel-body">
              ${ready.length ? ready.map(o => `
                <div class="list-row">
                  <div class="lr-main"><b>${o.code}</b> · Bàn ${esc(o.table)}${o.memberPhone ? ' · <span class="badge badge-green">Thành viên</span>' : ''}<div class="xs muted">${o.lines.map(l => `${esc(l.name)} ${l.size}×${l.qty}`).join(', ')}</div></div>
                  <button class="btn btn-sm btn-primary" data-handover="${o.code}">${ICON.check} Đã giao</button>
                </div>`).join('') : '<p class="small muted">Chưa có món nào chờ giao.</p>'}
            </div>
          </div>
        </div>
      </div>`;

    $('#lookupForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.lookup = $('#lookupInput').value.trim().toUpperCase();
      history.replaceState(null, '', '#cashier' + (state.lookup ? '/' + state.lookup : ''));
      render();
    });
    $$('[data-open]').forEach(b => b.addEventListener('click', () => { state.lookup = b.dataset.open; history.replaceState(null, '', '#cashier/' + state.lookup); render(); }));
    $$('[data-handover]').forEach(b => b.addEventListener('click', () => handOver(b.dataset.handover)));
    const cc = $('#confirmCash');
    if (cc) cc.addEventListener('click', async () => {
      const o = A.getOrder(cc.dataset.code);
      if (!(await A.confirmDialog(`Xác nhận đã thu ${fmtMoney(o.total)} tiền mặt cho đơn ${o.code}?`, { okText: 'Đã thu tiền' }))) return;
      const r = A.staffConfirmCash(o.code);
      A.toast(r.ok ? `Đơn ${o.code} đã thanh toán – chuyển cho pha chế` : r.msg, r.ok ? 'success' : 'error');
    });
    const ho = $('#handoverBtn');
    if (ho) ho.addEventListener('click', () => handOver(ho.dataset.code));
  }

  async function handOver(code) {
    if (!(await A.confirmDialog(`Xác nhận đã giao món cho đơn ${code}?`, { okText: 'Đã giao' }))) return;
    const r = A.cashierHandOver(code);
    A.toast(r.ok ? `Đơn ${code}: Đã nhận món${r.info ? ' · ' + r.info : ''} – xem lại ở mục Lịch sử đơn` : r.msg, r.ok ? 'success' : 'error');
  }

  function detailCard(o) {
    let action = '';
    if (o.status === 'CHO_THANH_TOAN' && o.method === 'TIEN_MAT') {
      action = `<div class="alert alert-warn">Khách chọn tiền mặt · còn <b class="mono" data-deadline="${o.cashChosenAt + RULES.CASH_WINDOW_MS}">--:--</b> trước khi đơn tự hủy</div>
        <button class="btn btn-primary btn-block btn-lg" id="confirmCash" data-code="${o.code}">${ICON.cash} Xác nhận đã thu tiền mặt · ${fmtMoney(o.total)}</button>`;
    } else if (o.status === 'HOAN_THANH') {
      action = `<button class="btn btn-primary btn-block btn-lg" id="handoverBtn" data-code="${o.code}">${ICON.check} Đã giao món</button>`;
    } else if (o.status === 'CHO_THANH_TOAN') {
      action = `<div class="alert alert-info">Đơn đang chờ ${o.method === 'CHUYEN_KHOAN' ? 'chuyển khoản VietQR – hệ thống tự xác nhận khi nhận webhook' : 'khách chọn phương thức thanh toán'}.</div>`;
    } else if (o.status === 'TT_THAT_BAI') {
      action = `<div class="alert alert-error">Thanh toán không thành công${o.failReason === 'UNDERPAID' ? ' (chuyển thiếu tiền – xem mục Đối soát & hoàn tiền)' : ''}.</div>`;
    } else if (['CHO_PHA_CHE', 'DANG_PHA_CHE'].includes(o.status)) {
      action = `<div class="alert">Đơn đã thanh toán và đang ở khu pha chế.</div>`;
    } else if (o.status === 'DA_HUY') {
      action = `<div class="alert alert-error">Đơn đã hủy: ${esc(o.cancelReason || '')}</div>`;
    } else {
      action = `<div class="alert">Đơn đã hoàn tất lúc ${A.fmtDateTime(o.receivedAt)}.</div>`;
    }
    return `
      <div class="card card-pad order-detail-card stack">
        <div class="row-between"><span class="od-code">${o.code}</span>${A.statusBadge(o.status)}</div>
        <div class="o-meta" style="margin:0"><span>${ICON.table}Bàn ${esc(o.table)}</span><span>${ICON.clock}${A.fmtDateTime(o.createdAt)}</span><span>${o.memberPhone ? 'Thành viên ' + esc(A.maskPhone(o.memberPhone)) : 'Khách vãng lai'}</span></div>
        ${itemsHTML(o)}
        <div class="sum-row"><span>Tạm tính</span><span>${fmtMoney(o.subtotal)}</span></div>
        ${o.gift ? `<div class="sum-row" style="color:var(--amber)"><span>Ly tặng (phiếu ${esc(o.gift.voucherId)})</span><span>0đ</span></div>` : ''}
        <div class="sum-row total"><span>Tổng tiền</span><span>${fmtMoney(o.total)}</span></div>
        <div class="small muted">Phương thức: ${o.method ? A.METHOD[o.method] : 'chưa chọn'}${o.invoiceCode ? ` · Hóa đơn <a href="invoice.html?code=${o.code}" target="_blank" rel="noopener">${o.invoiceCode}</a>` : ''}</div>
        ${action}
      </div>`;
  }

  /* ------------------------------------------------------------------
   * PHA CHẾ – bảng 3 cột
   * ------------------------------------------------------------------ */
  function viewBarista() {
    const db = A.readDB();
    const cols = [
      { st: 'CHO_PHA_CHE', title: 'Chờ', cls: 'c1', sort: (a, b) => a.paidAt - b.paidAt },
      { st: 'DANG_PHA_CHE', title: 'Đang pha', cls: 'c2', sort: (a, b) => a.startedAt - b.startedAt },
      { st: 'HOAN_THANH', title: 'Hoàn thành', cls: 'c3', sort: (a, b) => b.doneAt - a.doneAt }
    ];
    view.innerHTML = `
      <div class="kanban">
        ${cols.map(c => {
      const list = db.orders.filter(o => o.status === c.st).sort(c.sort);
      return `<section class="k-col ${c.cls}">
            <div class="k-col-head"><span>${c.title}</span><span class="n">${list.length}</span></div>
            ${list.length ? list.map(o => baristaCard(o)).join('') : '<p class="small muted" style="padding:0 6px">Không có đơn.</p>'}
            ${c.st === 'HOAN_THANH' ? '<a class="small" href="#history" style="display:block;padding:4px 6px">Đơn đã giao cho khách → xem ở Lịch sử đơn</a>' : ''}
          </section>`;
    }).join('')}
      </div>`;
    $$('[data-start]').forEach(b => b.addEventListener('click', () => {
      const r = A.baristaStart(b.dataset.start); A.toast(r.ok ? `Bắt đầu pha đơn ${b.dataset.start}` : r.msg, r.ok ? 'success' : 'error');
    }));
    $$('[data-done]').forEach(b => b.addEventListener('click', () => {
      const r = A.baristaDone(b.dataset.done); A.toast(r.ok ? `Đơn ${b.dataset.done} đã hoàn thành – đã báo khách đến quầy` : r.msg, r.ok ? 'success' : 'error');
    }));
    $$('[data-cancel]').forEach(b => b.addEventListener('click', async () => {
      const code = b.dataset.cancel;
      if (!(await A.confirmDialog(`Hủy đơn ${code} do hết nguyên liệu? Khách sẽ được hoàn tiền tại quầy.`, { danger: true, okText: 'Hủy đơn' }))) return;
      const r = A.baristaCancelIngredient(code); A.toast(r.ok ? `Đã hủy đơn ${code} – thêm vào danh sách hoàn tiền` : r.msg, r.ok ? 'warn' : 'error');
    }));
  }

  function baristaCard(o) {
    const delayed = A.isDelayed(o);
    let timer = '';
    if (o.status === 'CHO_PHA_CHE') timer = `<span>${ICON.clock}Chờ <b class="elapsed" data-since="${o.paidAt}">0:00</b></span>`;
    if (o.status === 'DANG_PHA_CHE') timer = `<span>${ICON.clock}Đang pha <b class="elapsed" data-since="${o.startedAt}">0:00</b> / 15:00</span>`;
    if (o.status === 'HOAN_THANH') timer = `<span>${ICON.check}Xong lúc ${A.fmtTime(o.doneAt)}</span>`;
    let actions = '';
    if (o.status === 'CHO_PHA_CHE') actions = `<button class="btn btn-sm btn-primary" data-start="${o.code}">Bắt đầu</button><button class="btn btn-sm btn-danger-outline" data-cancel="${o.code}" title="Hủy do hết nguyên liệu">Hết nguyên liệu</button>`;
    if (o.status === 'DANG_PHA_CHE') actions = `<button class="btn btn-sm btn-primary" data-done="${o.code}">${ICON.check} Hoàn thành</button>`;
    if (o.status === 'HOAN_THANH') actions = `<span class="xs muted">Chờ khách đến quầy · thu ngân bấm “Đã giao”</span>`;
    return `
      <article class="o-card st-${o.status} ${delayed ? 'delayed' : ''}" ${o.status === 'DANG_PHA_CHE' ? `data-delay-start="${o.startedAt}"` : ''}>
        <div class="row-between"><span class="o-code">${o.code}</span>${delayed ? `<span class="flag-delay">${ICON.flag}Chậm hơn dự kiến</span>` : `<span class="badge badge-gray">Bàn ${esc(o.table)}</span>`}</div>
        <div class="o-meta">${delayed ? `<span>Bàn ${esc(o.table)}</span>` : ''}<span>Đặt ${A.fmtTime(o.createdAt)}</span>${timer}</div>
        ${itemsHTML(o)}
        <div class="o-actions">${actions}</div>
      </article>`;
  }

  /* ------------------------------------------------------------------
   * ĐỐI SOÁT & HOÀN TIỀN + WEBHOOK GIẢ LẬP
   * ------------------------------------------------------------------ */
  const TX_LABEL = {
    MATCHED: ['Khớp – đã xác nhận', 'green'], OVERPAID: ['Thừa tiền – đã xác nhận', 'teal'], UNDERPAID: ['Thiếu tiền', 'red'],
    NO_CODE: ['Sai nội dung', 'amber'], NO_ORDER: ['Không tìm thấy đơn', 'amber'], LATE: ['Tiền về sau hạn', 'amber'], ALREADY_PAID: ['Đơn đã thanh toán', 'blue']
  };

  function viewRecon() {
    const db = A.readDB();
    const pend = db.transactions.filter(t => ['NO_CODE', 'NO_ORDER', 'LATE'].includes(t.result) && !t.handled).sort((a, b) => b.at - a.at);
    const refunds = db.refunds.filter(r => !r.done).sort((a, b) => b.createdAt - a.createdAt);
    const log = db.transactions.slice().sort((a, b) => b.at - a.at).slice(0, 25);
    view.innerHTML = `
      <div class="grid-2">
        <div class="stack">
          <div class="card">
            <div class="panel-head"><h3>Giao dịch cần đối soát</h3><span class="badge badge-amber">${pend.length}</span></div>
            <div class="panel-body tbl-wrap">
              ${pend.length ? `<table class="tbl"><thead><tr><th>Mã GD</th><th>Thời điểm</th><th>Nội dung</th><th class="num">Số tiền</th><th>Lý do</th><th></th></tr></thead><tbody>
                ${pend.map(t => `<tr><td class="mono">${esc(t.id)}</td><td>${A.fmtDateTime(t.at)}</td><td>“${esc(t.content)}”</td><td class="num">${fmtMoney(t.amount)}</td><td>${txBadge(t.result)}</td>
                  <td><button class="btn btn-sm btn-outline" data-tx="${esc(t.id)}">Đã xử lý</button></td></tr>`).join('')}</tbody></table>`
        : '<p class="small muted">Không có giao dịch nào cần đối soát.</p>'}
            </div>
          </div>
          <div class="card">
            <div class="panel-head"><h3>Cần hoàn tiền tại quầy</h3><span class="badge badge-red">${refunds.length}</span></div>
            <div class="panel-body tbl-wrap">
              ${refunds.length ? `<table class="tbl"><thead><tr><th>Mã</th><th>Đơn</th><th>Lý do</th><th class="num">Số tiền</th><th></th></tr></thead><tbody>
                ${refunds.map(r => `<tr><td class="mono">${r.id}</td><td><b>${esc(r.orderCode || '—')}</b></td><td>${esc(r.reason)}</td><td class="num">${fmtMoney(r.amount)}</td>
                  <td><button class="btn btn-sm btn-primary" data-refund="${r.id}">Đã hoàn tiền</button></td></tr>`).join('')}</tbody></table>`
        : '<p class="small muted">Không có khoản nào cần hoàn.</p>'}
            </div>
          </div>
          <div class="card">
            <div class="panel-head"><h3>Nhật ký webhook ngân hàng</h3><span class="xs muted">25 giao dịch gần nhất</span></div>
            <div class="panel-body tbl-wrap">
              <table class="tbl"><thead><tr><th>Mã GD</th><th>Thời điểm</th><th>Đơn</th><th class="num">Số tiền</th><th>Kết quả</th></tr></thead><tbody>
              ${log.map(t => `<tr><td class="mono">${esc(t.id)}</td><td>${A.fmtDateTime(t.at, true)}</td><td>${esc(t.orderCode || '—')}</td><td class="num">${fmtMoney(t.amount)}</td><td>${txBadge(t.result)}<div class="xs muted">${esc(t.note)}</div></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa có giao dịch.</td></tr>'}
              </tbody></table>
            </div>
          </div>
        </div>
        <div class="card" style="align-self:start">
          <div class="panel-head"><h3>🧪 Webhook ngân hàng giả lập</h3></div>
          <form class="panel-body stack" id="hookForm">
            <p class="demo-note">Mô phỏng endpoint <b>POST /api/payments/webhook</b> nhận 4 trường: mã giao dịch, số tiền, nội dung, thời điểm (= giờ hệ thống mô phỏng). Không kết nối ngân hàng thật.</p>
            <div class="field"><label for="hookTx">Mã giao dịch (để trống = tự sinh)</label><input class="input" id="hookTx" placeholder="FT000123"></div>
            <div class="field"><label for="hookAmount">Số tiền (đ)</label><input class="input" id="hookAmount" inputmode="numeric" placeholder="70000" required></div>
            <div class="field"><label for="hookContent">Nội dung chuyển khoản</label><input class="input" id="hookContent" placeholder="DH0123"></div>
            <button class="btn btn-primary">Gửi webhook</button>
            <button type="button" class="btn btn-ghost" id="hookDup">Gửi lại giao dịch vừa rồi (báo trùng)</button>
            <div class="small" id="hookResult"></div>
          </form>
        </div>
      </div>`;
    $$('[data-tx]').forEach(b => b.addEventListener('click', () => { A.markTxHandled(b.dataset.tx); A.toast('Đã đánh dấu xử lý giao dịch', 'success'); }));
    $$('[data-refund]').forEach(b => b.addEventListener('click', async () => {
      if (await A.confirmDialog('Xác nhận đã hoàn tiền cho khách tại quầy?', { okText: 'Đã hoàn' })) { A.markRefundDone(b.dataset.refund); A.toast('Đã ghi nhận hoàn tiền', 'success'); }
    }));
    const send = (payload) => {
      const r = A.receiveBankTransfer(payload);
      if (r.rec) state.lastTxId = r.rec.id;
      const text = r.rec ? `${r.rec.id} → ${TX_LABEL[r.rec.result][0]}: ${r.rec.note}` : r.msg;
      A.toast(text, r.result === 'DUPLICATE' ? 'warn' : 'info');
      const el = $('#hookResult'); if (el) el.textContent = text;
    };
    $('#hookForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = $('#hookAmount').value.replace(/\D/g, '');
      if (!amount) { A.toast('Vui lòng nhập số tiền', 'warn'); return; }
      send({ txId: $('#hookTx').value, amount, content: $('#hookContent').value });
    });
    $('#hookDup').addEventListener('click', () => {
      if (!state.lastTxId) { A.toast('Chưa có giao dịch nào để gửi trùng', 'warn'); return; }
      const t = A.readDB().transactions.find(x => x.id === state.lastTxId);
      send({ txId: t.id, amount: t.amount, content: t.content });
    });
  }

  /* ------------------------------------------------------------------
   * LỊCH SỬ ĐƠN – xem lại mọi đơn, kể cả đơn đã giao / đã hủy
   * ------------------------------------------------------------------ */
  function viewHistory() {
    const db = A.readDB();
    const t = A.now(), day0 = A.startOfDayVN(t);
    const from = state.hDay === 'today' ? day0 : state.hDay === '7' ? day0 - 6 * 86400000 : 0;
    const q = state.hQuery.trim().toUpperCase();
    const list = db.orders.filter(o => o.createdAt >= from
      && (state.hStatus === 'ALL' || o.status === state.hStatus)
      && (!q || o.code.includes(q) || o.table.includes(q) || (o.memberPhone || '').includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt);
    const shown = list.slice(0, 150);
    const dayOrders = db.orders.filter(o => o.createdAt >= day0);
    const cnt = (st) => dayOrders.filter(o => o.status === st).length;
    view.innerHTML = `
      <div class="kpis">
        <div class="card kpi"><span class="k-ic">${ICON.receipt}</span><div><div class="k-label">Đơn hôm nay</div><div class="k-val">${dayOrders.length}</div></div></div>
        <div class="card kpi"><span class="k-ic">${ICON.check}</span><div><div class="k-label">Đã nhận món</div><div class="k-val">${cnt('DA_NHAN')}</div></div></div>
        <div class="card kpi"><span class="k-ic">${ICON.cup}</span><div><div class="k-label">Đang xử lý</div><div class="k-val">${cnt('CHO_PHA_CHE') + cnt('DANG_PHA_CHE') + cnt('HOAN_THANH')}</div></div></div>
        <div class="card kpi"><span class="k-ic">${ICON.x}</span><div><div class="k-label">Đã hủy</div><div class="k-val">${cnt('DA_HUY')}</div></div></div>
      </div>
      <div class="card"><div class="panel-body">
        <div class="toolbar">
          <label class="search">${ICON.search}<input id="hSearch" placeholder="Mã đơn, bàn hoặc SĐT thành viên" value="${esc(state.hQuery)}"></label>
          <div class="seg">${[['today', 'Hôm nay'], ['7', '7 ngày'], ['all', 'Tất cả']].map(([v, l]) => `<button class="${state.hDay === v ? 'on' : ''}" data-hday="${v}">${l}</button>`).join('')}</div>
          <select class="select" id="hStatus" style="width:auto;height:42px">
            <option value="ALL">Tất cả trạng thái</option>
            ${Object.entries(A.ORDER_STATUS).map(([k, v]) => `<option value="${k}" ${state.hStatus === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
          <span class="small muted" style="margin-left:auto">${list.length} đơn${list.length > 150 ? ' · hiển thị 150 đơn mới nhất' : ''}</span>
        </div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã đơn</th><th>Đặt lúc</th><th>Bàn</th><th>Món</th><th class="num">Tổng tiền</th><th>Khách hàng</th><th>Trạng thái</th><th></th></tr></thead><tbody>
          ${shown.map(o => `<tr>
            <td><b>${o.code}</b></td><td>${A.fmtDateTime(o.createdAt)}</td><td>${esc(o.table)}</td>
            <td class="small" style="max-width:280px">${o.lines.map(l => `${esc(l.name)} ${l.size}×${l.qty}${l.isGift ? ' (tặng)' : ''}`).join(', ')}</td>
            <td class="num">${fmtMoney(o.total)}</td>
            <td class="small">${o.memberPhone ? `Thành viên ${esc(A.maskPhone(o.memberPhone))}${o.loyaltyCredited ? `<div class="xs" style="color:var(--green)">+${o.cupsEarned} ly</div>` : ''}` : '<span class="muted">Khách vãng lai</span>'}</td>
            <td>${A.statusBadge(o.status)}${A.isDelayed(o) ? ' <span class="flag-delay">Chậm</span>' : ''}</td>
            <td><button class="btn btn-sm btn-outline" data-hview="${o.code}">Chi tiết</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">Không có đơn phù hợp.</td></tr>'}
        </tbody></table></div>
      </div></div>`;
    $('#hSearch').addEventListener('input', (e) => { state.hQuery = e.target.value; render(); });
    $('#hStatus').addEventListener('change', (e) => { state.hStatus = e.target.value; render(); });
    $$('[data-hday]').forEach(b => b.addEventListener('click', () => { state.hDay = b.dataset.hday; render(); }));
    $$('[data-hview]').forEach(b => b.addEventListener('click', () => historyModal(b.dataset.hview)));
  }

  function historyModal(code) {
    const o = A.getOrder(code);
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal"><div class="modal-head"><h3>Đơn ${o.code}</h3><button class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
      <div class="modal-body stack">
        <div class="row" style="gap:8px;flex-wrap:wrap">${A.statusBadge(o.status)}<span class="small muted">Bàn ${esc(o.table)} · ${A.fmtDateTime(o.createdAt)} · ${o.memberPhone ? 'Thành viên ' + esc(A.maskPhone(o.memberPhone)) + (o.loyaltyCredited ? ` (đã cộng ${o.cupsEarned} ly)` : '') : 'Khách vãng lai – không tích ly'}</span></div>
        ${itemsHTML(o)}
        <div class="sum-row total"><span>Tổng tiền</span><span>${fmtMoney(o.total)}</span></div>
        <div class="small muted">Phương thức: ${o.method ? A.METHOD[o.method] : 'chưa chọn'}${o.cancelReason ? ' · Lý do hủy: ' + esc(o.cancelReason) : ''}</div>
        <div><div class="card-title">Lịch sử trạng thái</div><ul class="timeline">${o.history.map(h => `<li class="${['DA_HUY', 'TT_THAT_BAI'].includes(h.status) ? 'red' : ''}"><b>${A.ORDER_STATUS[h.status].label}</b><time>${A.fmtDateTime(h.at, true)}</time>${h.note ? `<div class="xs muted">${esc(h.note)}</div>` : ''}</li>`).join('')}</ul></div>
      </div>
      <div class="modal-foot">${o.invoiceCode ? `<a class="btn btn-outline" href="invoice.html?code=${o.code}" target="_blank" rel="noopener">${ICON.receipt} Hóa đơn ${o.invoiceCode}</a>` : ''}<button class="btn btn-primary" data-x>Đóng</button></div></div>`;
    document.body.appendChild(back);
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-x]')) back.remove(); });
  }

  function txBadge(result) {
    const [label, tone] = TX_LABEL[result] || [result, 'gray'];
    return `<span class="badge badge-${tone}">${label}</span>`;
  }

  A.mountTestTools();
  render();
})();
