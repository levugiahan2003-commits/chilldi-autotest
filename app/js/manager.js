/* =====================================================================
 * manager.js – Phân hệ quản lý (SCR-QL)
 *  · Tổng quan: doanh thu, số đơn, số ly, biểu đồ theo thời gian,
 *    món bán chạy, giao dịch gần nhất
 *  · Quản lý menu: thêm / sửa / xóa món, bật tắt Còn hàng – Hết hàng
 *  · Danh mục: thêm / đổi tên / xóa (chặn xóa khi còn món)
 *  · Đơn hàng: tra cứu toàn bộ đơn và lịch sử trạng thái
 *  · Nhân viên: thêm / sửa / xóa · Xuất báo cáo doanh thu Excel / PDF
 * ===================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { $, $$, esc, fmtMoney, ICON } = A;
  const view = $('#view');
  const state = { range: 7, from: '', to: '', selBucket: null, menuCat: 'ALL', menuQuery: '', orderStatus: 'ALL', orderQuery: '', empRole: 'ALL', empQuery: '' };

  $('#sideBrand').innerHTML = A.logoSVG(38, true);
  $$('[data-icon]').forEach(el => { el.outerHTML = ICON[el.dataset.icon] || ''; });
  $('#menuToggle').addEventListener('click', () => $('#side').classList.toggle('open'));

  const PAGES = {
    overview: { title: 'Quản lý doanh thu', sub: 'Doanh thu theo kỳ · bấm vào biểu đồ để xem đơn · xuất báo cáo Excel/PDF', fn: viewOverview },
    menu: { title: 'Quản lý menu', sub: 'Thêm, sửa, xóa món và cập nhật tình trạng còn hàng', fn: viewMenu },
    categories: { title: 'Danh mục sản phẩm', sub: 'Nhóm món hiển thị trên thực đơn của khách', fn: viewCategories },
    orders: { title: 'Đơn hàng', sub: 'Tra cứu đơn và lịch sử trạng thái', fn: viewOrders },
    employees: { title: 'Quản lý nhân viên', sub: 'Thêm, sửa, xóa hồ sơ nhân viên, vai trò và ca làm', fn: viewEmployees },
    payment: { title: 'Cài đặt thanh toán', sub: 'Tài khoản nhận tiền dùng để tạo mã VietQR cho từng đơn', fn: viewPayment }
  };
  function routeName() { const n = location.hash.replace(/^#/, '').split('/')[0]; return PAGES[n] ? n : 'overview'; }

  function render() {
    const n = routeName();
    const active = document.activeElement, focusId = active && active.id, caret = active && active.selectionStart;
    $('#pageTitle').textContent = PAGES[n].title;
    $('#pageSub').textContent = PAGES[n].sub;
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === n));
    PAGES[n].fn();
    if (focusId && $('#' + focusId)) { const el = $('#' + focusId); el.focus(); try { el.setSelectionRange(caret, caret); } catch (e) { /* bỏ qua */ } }
  }
  window.addEventListener('hashchange', () => { $('#side').classList.remove('open'); render(); });
  A.onChange(() => { if (!document.querySelector('.modal-back')) render(); });
  const updateClock = () => { $('#clock').innerHTML = `${ICON.clock} ${A.fmtDate(A.now())} · ${A.fmtTime(A.now(), true)}`; };
  updateClock();
  setInterval(updateClock, 1000);

  /* Đơn được tính doanh thu: đã thanh toán và không bị hủy (đơn hủy đã hoàn tiền) */
  const revenueOrders = (db) => db.orders.filter(o => o.paidAt && o.status !== 'DA_HUY');

  /* ------------------------------------------------------------------
   * QUẢN LÝ DOANH THU
   *  · Chọn kỳ: hôm nay / 7 ngày / 30 ngày / tùy chọn (từ ngày – đến ngày)
   *  · Bấm vào một cột của biểu đồ → xem danh sách đơn trong ngày/giờ đó
   *  · Xuất báo cáo: Excel (.xlsx) hoặc PDF (in)
   * ------------------------------------------------------------------ */
  const DAY = 86400000;
  const toInputDate = (ms) => { const d = A.fmtDate(ms).split('/'); return `${d[2]}-${d[1]}-${d[0]}`; };
  const fromInputDate = (str) => { const [y, m, d] = str.split('-').map(Number); return Date.UTC(y, m - 1, d) - 7 * 3600000; };

  /* Tính toàn bộ số liệu của kỳ đang chọn – dùng chung cho màn hình và báo cáo */
  function computeReport() {
    const db = A.readDB();
    const t = A.now();
    const today0 = A.startOfDayVN(t);
    let from, to, label;
    if (state.range === 'custom') {
      from = state.from ? fromInputDate(state.from) : today0 - 6 * DAY;
      to = (state.to ? fromInputDate(state.to) : today0) + DAY;
      if (to <= from) to = from + DAY;
      label = 'Tùy chọn';
    } else {
      from = state.range === 1 ? today0 : today0 - (state.range - 1) * DAY;
      to = today0 + DAY;
      label = state.range === 1 ? 'Hôm nay' : state.range + ' ngày gần nhất';
    }
    const days = Math.round((to - from) / DAY);
    const span = to - from;
    const paid = revenueOrders(db);
    const cur = paid.filter(o => o.paidAt >= from && o.paidAt < to && o.paidAt <= t).sort((a, b) => a.paidAt - b.paidAt);
    const prev = paid.filter(o => o.paidAt >= from - span && o.paidAt < from);
    const cancelled = db.orders.filter(o => o.status === 'DA_HUY' && o.createdAt >= from && o.createdAt < to);
    const sum = (arr) => arr.reduce((s, o) => s + o.total, 0);
    const cups = (arr) => arr.reduce((s, o) => s + A.cupCount(o.lines), 0);

    // Nhóm theo giờ khi xem 1 ngày, theo ngày khi xem nhiều ngày
    const buckets = [];
    if (days === 1) {
      for (let h = 6; h <= 22; h++) buckets.push({ label: h + 'h', full: `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00 ngày ${A.fmtDate(from)}`, from: from + h * 3600000, to: from + (h + 1) * 3600000 });
    } else {
      for (let i = 0; i < days; i++) { const d0 = from + i * DAY; buckets.push({ label: A.fmtDate(d0).slice(0, 5), full: 'ngày ' + A.fmtDate(d0), from: d0, to: d0 + DAY }); }
    }
    buckets.forEach(b => { b.orders = cur.filter(o => o.paidAt >= b.from && o.paidAt < b.to); b.value = sum(b.orders); b.count = b.orders.length; b.cups = cups(b.orders); });

    const byItem = {};
    cur.forEach(o => o.lines.forEach(l => {
      const k = l.name;
      byItem[k] = byItem[k] || { name: k, qty: 0, revenue: 0, gift: 0 };
      if (l.isGift) byItem[k].gift += l.qty; else { byItem[k].qty += l.qty; byItem[k].revenue += l.qty * l.unitPrice; }
    }));
    const items = Object.values(byItem).sort((a, b) => b.qty - a.qty);
    const byMethod = {};
    cur.forEach(o => { byMethod[o.method] = byMethod[o.method] || { count: 0, total: 0 }; byMethod[o.method].count++; byMethod[o.method].total += o.total; });
    const refunds = db.refunds.filter(r => r.createdAt >= from && r.createdAt < to);
    return {
      db, from, to, days, label, cur, prev, cancelled, buckets, items, byMethod, refunds,
      revenue: sum(cur), prevRevenue: sum(prev), orders: cur.length, prevOrders: prev.length,
      cups: cups(cur), prevCups: cups(prev), gifts: cur.reduce((s, o) => s + o.lines.filter(l => l.isGift).length, 0)
    };
  }

  function viewOverview() {
    const R = computeReport();
    const pct = (a, b) => b ? ((a - b) / b * 100) : null;
    const delta = (a, b) => { const p = pct(a, b); if (p == null) return '<span class="muted">chưa có dữ liệu kỳ trước</span>'; return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '↑' : '↓'} ${Math.abs(p).toFixed(1)}%</span> so với kỳ trước`; };
    const ck = (R.byMethod.CHUYEN_KHOAN || {}).count || 0;
    const topMax = R.items.length ? R.items[0].qty : 1;
    if (state.selBucket != null && !R.buckets[state.selBucket]) state.selBucket = null;
    const sel = state.selBucket != null ? R.buckets[state.selBucket] : null;
    const recent = revenueOrders(R.db).sort((a, b) => b.paidAt - a.paidAt).slice(0, 8);

    view.innerHTML = `
      <div class="toolbar" style="justify-content:space-between">
        <div class="row" style="flex-wrap:wrap">
          <div class="seg" role="tablist">
            ${[[1, 'Hôm nay'], [7, '7 ngày'], [30, '30 ngày'], ['custom', 'Tùy chọn']].map(([v, l]) => `<button class="${state.range === v ? 'on' : ''}" data-range="${v}">${l}</button>`).join('')}
          </div>
          ${state.range === 'custom' ? `
            <label class="row small" style="gap:6px">Từ <input type="date" class="input" id="rFrom" style="height:38px;width:auto" value="${toInputDate(R.from)}" max="${toInputDate(A.now())}"></label>
            <label class="row small" style="gap:6px">đến <input type="date" class="input" id="rTo" style="height:38px;width:auto" value="${toInputDate(R.to - DAY)}" max="${toInputDate(A.now())}"></label>` : ''}
        </div>
        <div class="row">
          <span class="small muted">${A.fmtDate(R.from)} – ${A.fmtDate(R.to - DAY)}</span>
          <button class="btn btn-primary btn-sm" id="exportBtn">${ICON.download} Xuất báo cáo</button>
        </div>
      </div>
      <div class="kpis">
        ${kpi(ICON.cash, 'Tổng doanh thu', fmtMoney(R.revenue), delta(R.revenue, R.prevRevenue))}
        ${kpi(ICON.receipt, 'Tổng số đơn', R.orders.toLocaleString('vi-VN'), delta(R.orders, R.prevOrders) + (R.cancelled.length ? ` · ${R.cancelled.length} đơn hủy` : ''))}
        ${kpi(ICON.cup, 'Số ly đã bán', R.cups.toLocaleString('vi-VN'), delta(R.cups, R.prevCups) + (R.gifts ? ` · gồm ${R.gifts} ly tặng` : ''))}
        ${kpi(ICON.chart, 'Giá trị TB / đơn', fmtMoney(R.orders ? R.revenue / R.orders : 0), `VietQR ${R.orders ? Math.round(ck / R.orders * 100) : 0}% · Tiền mặt ${R.orders ? Math.round(((R.byMethod.TIEN_MAT || {}).count || 0) / R.orders * 100) : 0}%`)}
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="panel-head"><h3>Biểu đồ doanh thu ${R.days === 1 ? 'theo giờ' : 'theo ngày'}</h3><span class="xs muted">Bấm vào một cột để xem các đơn · đơn vị: nghìn đồng</span></div>
          <div class="panel-body" style="position:relative">${chartSVG(R.buckets, state.selBucket)}<div class="chart-tip" id="chartTip"></div></div>
        </div>
        <div class="card">
          <div class="panel-head"><h3>Món bán chạy</h3></div>
          <div class="panel-body">
            ${R.items.length ? `<ol class="top-items" style="list-style:none;margin:0;padding:0">${R.items.slice(0, 6).map((it, i) => `
              <li><span class="rank">${i + 1}</span><div style="min-width:0"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</div><div class="tbar"><i style="width:${it.qty / topMax * 100}%"></i></div></div><b class="mono">${it.qty} ly</b></li>`).join('')}</ol>`
        : '<p class="small muted">Chưa có dữ liệu trong khoảng thời gian này.</p>'}
          </div>
        </div>
      </div>
      <div class="card" style="margin-top:16px" id="bucketDetail">
        ${sel ? `
          <div class="panel-head"><h3>Chi tiết đơn hàng – ${esc(sel.full)}</h3>
            <div class="row"><span class="badge badge-green">${sel.count} đơn · ${sel.cups} ly · ${fmtMoney(sel.value)}</span><button class="btn btn-sm btn-ghost" id="clearSel">${ICON.x} Đóng</button></div></div>
          <div class="panel-body tbl-wrap">
            ${sel.count ? `<table class="tbl"><thead><tr><th>Mã đơn</th><th>Thanh toán lúc</th><th>Bàn</th><th>Món</th><th class="num">Số ly</th><th class="num">Tổng tiền</th><th>Phương thức</th><th>Trạng thái</th><th></th></tr></thead><tbody>
              ${sel.orders.map(o => `<tr><td><b>${o.code}</b></td><td>${A.fmtTime(o.paidAt)}</td><td>${esc(o.table)}</td>
                <td class="small" style="max-width:320px">${o.lines.map(l => `${esc(l.name)} ${l.size}×${l.qty}${l.isGift ? ' (tặng)' : ''}`).join(', ')}</td>
                <td class="num">${A.cupCount(o.lines)}</td><td class="num">${fmtMoney(o.total)}</td><td>${A.METHOD[o.method]}</td><td>${A.statusBadge(o.status)}</td>
                <td><button class="btn btn-sm btn-outline" data-view="${o.code}">Xem</button></td></tr>`).join('')}
              <tr><td colspan="4"><b>Cộng</b></td><td class="num"><b>${sel.cups}</b></td><td class="num"><b>${fmtMoney(sel.value)}</b></td><td colspan="3"></td></tr>
            </tbody></table>` : '<p class="small muted">Không có đơn nào được thanh toán trong khoảng này.</p>'}
          </div>`
        : `<div class="panel-head"><h3>Giao dịch gần nhất</h3><a class="btn btn-sm btn-outline" href="#orders">Xem tất cả đơn</a></div>
          <div class="panel-body tbl-wrap">
            <p class="xs muted" style="margin-bottom:8px">Mẹo: bấm vào một cột trên biểu đồ để xem toàn bộ đơn của ngày (hoặc giờ) đó.</p>
            <table class="tbl"><thead><tr><th>Mã đơn</th><th>Thời gian</th><th>Bàn</th><th>Khách hàng</th><th class="num">Số tiền</th><th>Phương thức</th><th>Trạng thái</th><th></th></tr></thead><tbody>
            ${recent.map(o => `<tr><td><b>${o.code}</b></td><td>${A.fmtDateTime(o.paidAt)}</td><td>${esc(o.table)}</td><td>${o.memberPhone ? 'Thành viên ' + esc(A.maskPhone(o.memberPhone)) : 'Khách vãng lai'}</td><td class="num">${fmtMoney(o.total)}</td><td>${A.METHOD[o.method]}</td><td>${A.statusBadge(o.status)}</td><td><button class="btn btn-sm btn-outline" data-view="${o.code}">Xem</button></td></tr>`).join('')}
            </tbody></table>
          </div>`}
      </div>`;

    $$('[data-range]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.range;
      state.range = v === 'custom' ? 'custom' : Number(v);
      state.selBucket = null;
      if (v === 'custom' && !state.from) { state.from = toInputDate(A.now() - 6 * DAY); state.to = toInputDate(A.now()); }
      render();
    }));
    ['#rFrom', '#rTo'].forEach(id => { const el = $(id); if (el) el.addEventListener('change', () => {
      const f = $('#rFrom').value, t = $('#rTo').value;
      if (f && t && f > t) { A.toast('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc', 'error'); return; }
      if (f && t && (fromInputDate(t) - fromInputDate(f)) / DAY > 92) { A.toast('Chỉ xem tối đa 93 ngày mỗi lần', 'error'); return; }
      state.from = f; state.to = t; state.selBucket = null; render();
    }); });
    const tip = $('#chartTip');
    $$('.chart [data-idx]').forEach(r => {
      r.addEventListener('mouseenter', () => { tip.textContent = r.dataset.tip; tip.style.opacity = 1; });
      r.addEventListener('mousemove', (e) => { const box = r.closest('.panel-body').getBoundingClientRect(); tip.style.left = (e.clientX - box.left) + 'px'; tip.style.top = (e.clientY - box.top) + 'px'; });
      r.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
      r.addEventListener('click', () => {
        const i = Number(r.dataset.idx);
        state.selBucket = state.selBucket === i ? null : i;
        render();
        const d = $('#bucketDetail'); if (d && state.selBucket != null) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    const cs = $('#clearSel'); if (cs) cs.addEventListener('click', () => { state.selBucket = null; render(); });
    $$('[data-view]').forEach(b => b.addEventListener('click', () => orderModal(b.dataset.view)));
    $('#exportBtn').addEventListener('click', exportDialog);
  }

  function kpi(icon, label, val, sub) {
    return `<div class="card kpi"><span class="k-ic">${icon}</span><div style="min-width:0"><div class="k-label">${label}</div><div class="k-val">${val}</div><div class="k-sub">${sub}</div></div></div>`;
  }

  /* Biểu đồ cột + đường doanh thu (SVG tự vẽ). Mỗi cột bấm được để xem chi tiết. */
  function chartSVG(buckets, selected) {
    const W = 720, H = 280, L = 46, R = 12, T = 16, B = 34;
    const max = Math.max(100000, ...buckets.map(b => b.value));
    const nice = Math.ceil(max / 100000) * 100000;
    const iw = W - L - R, ih = H - T - B;
    const bw = iw / buckets.length;
    const y = (v) => T + ih - (v / nice) * ih;
    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const v = nice / 4 * i;
      grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#ECEEE2"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v / 1000).toLocaleString('vi-VN')}</text>`;
    }
    const step = Math.ceil(buckets.length / 12);
    const bars = buckets.map((b, i) => {
      const x = L + i * bw;
      return `<g class="hit" data-idx="${i}" data-tip="${b.label}: ${fmtMoney(b.value)} · ${b.count} đơn – bấm để xem">
          <rect x="${x}" y="${T}" width="${bw}" height="${ih}" fill="transparent"/>
          <rect class="bar ${selected === i ? 'sel' : ''}" x="${x + bw * 0.18}" y="${y(b.value)}" width="${bw * 0.64}" height="${Math.max(0, T + ih - y(b.value))}" rx="4"/>
        </g>
        ${i % step === 0 ? `<text x="${x + bw / 2}" y="${H - 12}" text-anchor="middle" ${selected === i ? 'style="fill:#286B32;font-weight:700"' : ''}>${b.label}</text>` : ''}`;
    }).join('');
    const pts = buckets.map((b, i) => `${L + i * bw + bw / 2},${y(b.value)}`);
    const area = `M${L + bw / 2},${T + ih} L${pts.join(' L')} L${L + (buckets.length - 1) * bw + bw / 2},${T + ih} Z`;
    const dots = buckets.length <= 31 ? buckets.map((b, i) => `<circle pointer-events="none" cx="${L + i * bw + bw / 2}" cy="${y(b.value)}" r="${selected === i ? 5 : 3.5}" fill="${selected === i ? '#286B32' : '#fff'}" stroke="#286B32" stroke-width="2"/>`).join('') : '';
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ doanh thu">
      <defs><linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A8C45" stop-opacity=".22"/><stop offset="1" stop-color="#4A8C45" stop-opacity="0"/></linearGradient></defs>
      ${grid}${bars}<path d="${area}" fill="url(#areaG)" pointer-events="none"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="#286B32" stroke-width="2.5" stroke-linejoin="round" pointer-events="none"/>${dots}
    </svg>`;
  }

  /* ---------- XUẤT BÁO CÁO ---------- */
  function exportDialog() {
    const R = computeReport();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal modal-sm"><div class="modal-head"><h3>Xuất báo cáo doanh thu</h3><button class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
      <div class="modal-body stack">
        <div class="alert small">Kỳ báo cáo: <b>${A.fmtDate(R.from)} – ${A.fmtDate(R.to - DAY)}</b> (${esc(R.label)})<br>${R.orders} đơn · ${R.cups} ly · ${fmtMoney(R.revenue)}</div>
        <button class="pay-opt" data-fmt="xlsx"><span class="ic">${ICON.list}</span><span><b>Excel (.xlsx)</b><small>4 sheet: Tổng quan · Theo ngày · Chi tiết đơn · Theo món</small></span></button>
        <button class="pay-opt" data-fmt="pdf"><span class="ic">${ICON.print}</span><span><b>PDF / In báo cáo</b><small>Khổ A4 – chọn “Lưu dưới dạng PDF” để tải</small></span></button>
        <p class="xs muted">Muốn đổi kỳ báo cáo? Đóng hộp thoại và chọn lại Hôm nay / 7 ngày / 30 ngày / Tùy chọn.</p>
      </div></div>`;
    document.body.appendChild(back);
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-x]')) { back.remove(); return; }
      const b = e.target.closest('[data-fmt]');
      if (!b) return;
      back.remove();
      if (b.dataset.fmt === 'xlsx') exportXlsx(R); else exportPdf(R);
    });
  }

  function reportFileName(R, ext) {
    const d = (ms) => A.fmtDate(ms).split('/').reverse().join('');
    return `BaoCao_DoanhThu_CHILLDI_${d(R.from)}-${d(R.to - DAY)}.${ext}`;
  }

  function exportXlsx(R) {
    const H = (v) => ({ v, s: 'head' });
    const created = A.fmtDateTime(A.now());
    const overview = [
      [{ v: 'BÁO CÁO DOANH THU – QUÁN CÀ PHÊ CHILL ĐI', s: 'title' }],
      ['Kỳ báo cáo', `${A.fmtDate(R.from)} – ${A.fmtDate(R.to - DAY)}`],
      ['Ngày lập', created],
      [],
      [H('Chỉ tiêu'), H('Giá trị')],
      ['Tổng doanh thu (đ)', { v: R.revenue, s: 'boldMoney' }],
      ['Tổng số đơn đã thanh toán', R.orders],
      ['Số ly đã bán (gồm ly tặng)', R.cups],
      ['Số ly tặng (Mua 8 tặng 1)', R.gifts],
      ['Giá trị trung bình / đơn (đ)', Math.round(R.orders ? R.revenue / R.orders : 0)],
      ['Số đơn bị hủy', R.cancelled.length],
      ['Doanh thu kỳ trước (đ)', R.prevRevenue],
      [],
      [H('Phương thức thanh toán'), H('Số đơn'), H('Doanh thu (đ)')],
      ...Object.entries(R.byMethod).map(([k, v]) => [A.METHOD[k] || k, v.count, v.total]),
      [],
      [H('Hoàn tiền phát sinh'), H('Đơn'), H('Số tiền (đ)'), H('Trạng thái')],
      ...R.refunds.map(r => [r.reason, r.orderCode || '', r.amount, r.done ? 'Đã hoàn' : 'Chưa hoàn']),
      [],
      ['Ghi chú: doanh thu chỉ tính đơn đã thanh toán và không bị hủy. Dữ liệu từ prototype (mô phỏng).']
    ];
    const byDay = [
      [H(R.days === 1 ? 'Khung giờ' : 'Ngày'), H('Số đơn'), H('Số ly'), H('Doanh thu (đ)')],
      ...R.buckets.map(b => [R.days === 1 ? b.full : A.fmtDate(b.from), b.count, b.cups, b.value]),
      [{ v: 'Tổng cộng', s: 'bold' }, { v: R.orders, s: 'bold' }, { v: R.cups, s: 'bold' }, { v: R.revenue, s: 'boldMoney' }]
    ];
    const detail = [
      [H('Mã đơn'), H('Mã hóa đơn'), H('Đặt lúc'), H('Thanh toán lúc'), H('Bàn'), H('Khách hàng'), H('Món'), H('Số ly'), H('Tổng tiền (đ)'), H('Phương thức'), H('Trạng thái')],
      ...R.cur.map(o => [o.code, o.invoiceCode || '', A.fmtDateTime(o.createdAt), A.fmtDateTime(o.paidAt), o.table,
        o.memberPhone ? 'Thành viên ' + A.maskPhone(o.memberPhone) : 'Khách vãng lai',
        o.lines.map(l => `${l.name} ${l.size}x${l.qty}${l.isGift ? ' (tặng)' : ''}`).join('; '),
        A.cupCount(o.lines), o.total, A.METHOD[o.method] || '', A.ORDER_STATUS[o.status].label])
    ];
    const byItem = [
      [H('Món'), H('Số ly bán'), H('Ly tặng'), H('Doanh thu (đ)')],
      ...R.items.map(it => [it.name, it.qty, it.gift, it.revenue])
    ];
    const blob = window.XlsxLite.build([
      { name: 'Tong quan', cols: [36, 22, 18, 14], rows: overview },
      { name: 'Theo ngay', cols: [34, 12, 12, 18], rows: byDay },
      { name: 'Chi tiet don', cols: [10, 10, 18, 18, 7, 22, 60, 8, 14, 22, 18], rows: detail },
      { name: 'Theo mon', cols: [52, 12, 10, 16], rows: byItem }
    ]);
    window.XlsxLite.download(blob, reportFileName(R, 'xlsx'));
    A.toast('Đã tải file Excel ' + reportFileName(R, 'xlsx'), 'success');
  }

  function exportPdf(R) {
    let box = $('#reportPrint');
    if (!box) { box = document.createElement('div'); box.id = 'reportPrint'; document.body.appendChild(box); }
    const tr = (cells, tag) => `<tr>${cells.map(c => `<${tag || 'td'}>${c}</${tag || 'td'}>`).join('')}</tr>`;
    box.innerHTML = `
      <div class="rp-head">${A.logoSVG(46, true)}<div style="text-align:right"><h1>BÁO CÁO DOANH THU</h1><div>Kỳ: ${A.fmtDate(R.from)} – ${A.fmtDate(R.to - DAY)}</div><div class="muted">Ngày lập: ${A.fmtDateTime(A.now())}</div></div></div>
      <div class="rp-kpis">
        <div><span>Tổng doanh thu</span><b>${fmtMoney(R.revenue)}</b></div>
        <div><span>Số đơn</span><b>${R.orders}</b></div>
        <div><span>Số ly bán</span><b>${R.cups}</b></div>
        <div><span>TB / đơn</span><b>${fmtMoney(R.orders ? R.revenue / R.orders : 0)}</b></div>
      </div>
      <h2>Biểu đồ doanh thu</h2>${chartSVG(R.buckets, null)}
      <h2>Doanh thu ${R.days === 1 ? 'theo giờ' : 'theo ngày'}</h2>
      <table>${tr([R.days === 1 ? 'Khung giờ' : 'Ngày', 'Số đơn', 'Số ly', 'Doanh thu'], 'th')}
        ${R.buckets.filter(b => R.days > 1 || b.count).map(b => tr([R.days === 1 ? b.label : A.fmtDate(b.from), b.count, b.cups, fmtMoney(b.value)])).join('')}
        ${tr(['<b>Tổng cộng</b>', `<b>${R.orders}</b>`, `<b>${R.cups}</b>`, `<b>${fmtMoney(R.revenue)}</b>`])}</table>
      <h2>Phương thức thanh toán</h2>
      <table>${tr(['Phương thức', 'Số đơn', 'Doanh thu'], 'th')}${Object.entries(R.byMethod).map(([k, v]) => tr([A.METHOD[k] || k, v.count, fmtMoney(v.total)])).join('')}</table>
      <h2>Món bán chạy</h2>
      <table>${tr(['#', 'Món', 'Số ly bán', 'Ly tặng', 'Doanh thu'], 'th')}${R.items.slice(0, 10).map((it, i) => tr([i + 1, esc(it.name), it.qty, it.gift, fmtMoney(it.revenue)])).join('')}</table>
      <h2>Chi tiết đơn hàng (${R.cur.length} đơn)</h2>
      <table class="rp-small">${tr(['Mã đơn', 'Thanh toán', 'Bàn', 'Món', 'Số ly', 'Tổng tiền', 'Phương thức'], 'th')}
        ${R.cur.map(o => tr([o.code, A.fmtDateTime(o.paidAt), o.table, o.lines.map(l => `${esc(l.name)} ${l.size}×${l.qty}${l.isGift ? ' (tặng)' : ''}`).join(', '), A.cupCount(o.lines), fmtMoney(o.total), A.METHOD[o.method]])).join('')}</table>
      <p class="muted" style="margin-top:14px">Doanh thu chỉ tính đơn đã thanh toán và không bị hủy · ${R.cancelled.length} đơn hủy trong kỳ · Dữ liệu từ prototype CHILL ĐI (mô phỏng).</p>`;
    document.body.classList.add('printing-report');
    const done = () => { document.body.classList.remove('printing-report'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    A.toast('Chọn “Lưu dưới dạng PDF / Save as PDF” để tải báo cáo', 'info');
    setTimeout(() => window.print(), 400);
  }

  /* ------------------------------------------------------------------
   * QUẢN LÝ NHÂN VIÊN – thêm / sửa / xóa
   * ------------------------------------------------------------------ */
  function viewEmployees() {
    const db = A.readDB();
    const list = db.employees || [];
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const q = norm(state.empQuery.trim());
    const shown = list.filter(e => (state.empRole === 'ALL' || e.role === state.empRole) && (!q || norm(e.name).includes(q) || e.phone.includes(q) || e.id.toLowerCase().includes(q)));
    const cnt = (f) => list.filter(f).length;
    view.innerHTML = `
      <div class="kpis">
        ${kpi(ICON.user, 'Tổng nhân viên', list.length, `${cnt(e => e.status === 'DANG_LAM')} đang làm · ${cnt(e => e.status !== 'DANG_LAM')} tạm nghỉ`)}
        ${kpi(ICON.cash, 'Phục vụ / Thu ngân', cnt(e => e.role === 'PHUC_VU' || e.role === 'THU_NGAN'), 'Thu tiền mặt, giao món, đối soát')}
        ${kpi(ICON.cup, 'Pha chế', cnt(e => e.role === 'PHA_CHE'), 'Tiếp nhận và pha chế đơn')}
        ${kpi(ICON.chart, 'Quản lý', cnt(e => e.role === 'QUAN_LY'), 'Menu, nhân viên, doanh thu')}
      </div>
      <div class="card"><div class="panel-body">
        <div class="toolbar">
          <label class="search">${ICON.search}<input id="eSearch" placeholder="Tìm theo tên, SĐT hoặc mã NV…" value="${esc(state.empQuery)}"></label>
          <button class="chip ${state.empRole === 'ALL' ? 'active' : ''}" data-erole="ALL">Tất cả</button>
          ${Object.entries(A.ROLES).map(([k, v]) => `<button class="chip ${state.empRole === k ? 'active' : ''}" data-erole="${k}">${v}</button>`).join('')}
          <button class="btn btn-primary" id="addEmp" style="margin-left:auto">+ Thêm nhân viên</button>
        </div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã NV</th><th>Họ tên</th><th>Số điện thoại</th><th>Vai trò</th><th>Ca làm</th><th>Ngày vào làm</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
          ${shown.map(e => `<tr>
            <td class="mono">${e.id}</td><td><b>${esc(e.name)}</b></td><td class="mono">${esc(e.phone)}</td>
            <td><span class="badge ${e.role === 'QUAN_LY' ? 'badge-dark' : (e.role === 'THU_NGAN' || e.role === 'PHUC_VU') ? 'badge-blue' : 'badge-green'}">${A.ROLES[e.role]}</span></td>
            <td>${A.SHIFTS[e.shift] || ''}</td><td>${A.fmtDate(e.startDate)}</td>
            <td><span class="badge ${e.status === 'DANG_LAM' ? 'badge-teal' : 'badge-gray'}">${e.status === 'DANG_LAM' ? 'Đang làm' : 'Tạm nghỉ'}</span></td>
            <td><div class="row" style="gap:4px"><button class="icon-btn" data-eedit="${e.id}" title="Sửa">${ICON.edit}</button><button class="icon-btn" style="color:var(--red)" data-edel="${e.id}" title="Xóa">${ICON.trash}</button></div></td>
          </tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">Không có nhân viên phù hợp.</td></tr>'}
        </tbody></table></div>
        <p class="xs muted" style="margin-top:10px">Prototype chưa có đăng nhập cho nhân viên. Danh sách này phục vụ quản lý hồ sơ, vai trò và ca làm.</p>
      </div></div>`;
    $('#eSearch').addEventListener('input', (e) => { state.empQuery = e.target.value; render(); });
    $$('[data-erole]').forEach(b => b.addEventListener('click', () => { state.empRole = b.dataset.erole; render(); }));
    $('#addEmp').addEventListener('click', () => employeeForm(null));
    $$('[data-eedit]').forEach(b => b.addEventListener('click', () => employeeForm(b.dataset.eedit)));
    $$('[data-edel]').forEach(b => b.addEventListener('click', async () => {
      const d = A.readDB();
      const e = d.employees.find(x => x.id === b.dataset.edel);
      if (e.role === 'QUAN_LY' && d.employees.filter(x => x.role === 'QUAN_LY').length === 1) { A.toast('Không thể xóa quản lý cuối cùng của quán', 'error'); return; }
      if (!(await A.confirmDialog(`Xóa nhân viên ${e.name} (${e.id})?`, { danger: true, okText: 'Xóa' }))) return;
      A.tx(d2 => { d2.employees = d2.employees.filter(x => x.id !== e.id); return { ok: true }; });
      A.toast(`Đã xóa nhân viên ${e.name}`, 'success');
    }));
  }

  function employeeForm(id) {
    const db = A.readDB();
    const e = id ? db.employees.find(x => x.id === id) : { name: '', phone: '', role: 'PHA_CHE', shift: 'SANG', status: 'DANG_LAM', startDate: A.startOfDayVN(A.now()) };
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <form class="modal" novalidate>
        <div class="modal-head"><h3>${id ? 'Sửa nhân viên ' + esc(e.id) : 'Thêm nhân viên'}</h3><button type="button" class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
        <div class="modal-body stack">
          <div class="field"><label for="eName">Họ và tên *</label><input class="input" id="eName" maxlength="50" value="${esc(e.name)}" placeholder="Nguyễn Văn A"></div>
          <div class="field"><label for="ePhone">Số điện thoại *</label><input class="input" id="ePhone" inputmode="numeric" value="${esc(e.phone)}" placeholder="0901234567"><span class="hint">10 chữ số, bắt đầu bằng 0, không trùng nhân viên khác</span></div>
          <div class="size-group" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div class="field"><label for="eRole">Vai trò *</label><select class="select" id="eRole">${Object.entries(A.ROLES).map(([k, v]) => `<option value="${k}" ${k === e.role ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            <div class="field"><label for="eShift">Ca làm</label><select class="select" id="eShift">${Object.entries(A.SHIFTS).map(([k, v]) => `<option value="${k}" ${k === e.shift ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            <div class="field"><label for="eStart">Ngày vào làm</label><input type="date" class="input" id="eStart" value="${toInputDate(e.startDate)}" max="${toInputDate(A.now())}"></div>
            <div class="field"><label for="eStatus">Trạng thái</label><select class="select" id="eStatus"><option value="DANG_LAM" ${e.status === 'DANG_LAM' ? 'selected' : ''}>Đang làm</option><option value="TAM_NGHI" ${e.status !== 'DANG_LAM' ? 'selected' : ''}>Tạm nghỉ</option></select></div>
          </div>
          <div class="err" id="eErr" role="alert"></div>
        </div>
        <div class="modal-foot"><button type="button" class="btn btn-outline" data-x>Hủy</button><button class="btn btn-primary">${id ? 'Lưu thay đổi' : 'Thêm nhân viên'}</button></div>
      </form>`;
    document.body.appendChild(back);
    const close = () => { back.remove(); render(); };
    back.addEventListener('click', (ev) => { if (ev.target === back || ev.target.closest('[data-x]')) close(); });
    $('form', back).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = $('#eName', back).value.trim().replace(/\s+/g, ' ');
      const phone = $('#ePhone', back).value.trim();
      const role = $('#eRole', back).value;
      const start = $('#eStart', back).value;
      const all = A.readDB().employees;
      let err = '';
      if (name.length < 2) err = 'Vui lòng nhập họ tên (ít nhất 2 ký tự)';
      else if (/[0-9!@#$%^&*()_+=\[\]{};:"\\|<>\/?~]/.test(name)) err = 'Họ tên không được chứa số hoặc ký tự đặc biệt';
      else if (!A.validPhone(phone)) err = 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0';
      else if (all.some(x => x.phone === phone && x.id !== e.id)) err = 'Số điện thoại đã được dùng cho nhân viên khác';
      else if (!start) err = 'Vui lòng chọn ngày vào làm';
      else if (id && e.role === 'QUAN_LY' && role !== 'QUAN_LY' && all.filter(x => x.role === 'QUAN_LY').length === 1) err = 'Quán cần ít nhất 1 quản lý – không thể đổi vai trò của quản lý cuối cùng';
      if (err) { $('#eErr', back).textContent = err; return; }
      const data = { name, phone, role, shift: $('#eShift', back).value, status: $('#eStatus', back).value, startDate: fromInputDate(start) };
      let newId = e.id;
      A.tx(d => {
        if (id) Object.assign(d.employees.find(x => x.id === id), data);
        else {
          const maxN = d.employees.reduce((mx, x) => Math.max(mx, Number(x.id.replace(/\D/g, '')) || 0), 0);
          newId = 'NV' + String(maxN + 1).padStart(2, '0');
          d.employees.push(Object.assign({ id: newId }, data));
        }
        return { ok: true };
      });
      A.toast(id ? `Đã cập nhật nhân viên ${name}` : `Đã thêm nhân viên ${newId} – ${name}`, 'success');
      close();
    });
    $('#eName', back).focus();
  }

  /* ------------------------------------------------------------------
   * QUẢN LÝ MENU
   * ------------------------------------------------------------------ */
  function viewMenu() {
    const db = A.readDB();
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
    const q = norm(state.menuQuery.trim());
    const items = db.menu.filter(m => (state.menuCat === 'ALL' || m.cat === state.menuCat) && (!q || norm(m.name).includes(q) || m.id.toLowerCase().includes(q)));
    const catName = (id) => (db.categories.find(c => c.id === id) || { name: '—' }).name;
    view.innerHTML = `
      <div class="kpis">
        ${kpi(ICON.cup, 'Tổng món', db.menu.length, 'Tất cả món trong menu')}
        ${kpi(ICON.check, 'Còn hàng', db.menu.filter(m => m.available).length, 'Khách đặt được')}
        ${kpi(ICON.x, 'Hết hàng', db.menu.filter(m => !m.available).length, 'Vẫn hiển thị, không chọn được')}
        ${kpi(ICON.tag, 'Danh mục', db.categories.length, '<a href="#categories">Quản lý danh mục →</a>')}
      </div>
      <div class="card">
        <div class="panel-body">
          <div class="toolbar">
            <label class="search">${ICON.search}<input id="mSearch" placeholder="Tìm theo tên hoặc mã món…" value="${esc(state.menuQuery)}"></label>
            <button class="chip ${state.menuCat === 'ALL' ? 'active' : ''}" data-mcat="ALL">Tất cả</button>
            ${db.categories.map(c => `<button class="chip ${state.menuCat === c.id ? 'active' : ''}" data-mcat="${c.id}">${esc(c.name)}</button>`).join('')}
            <button class="btn btn-primary" id="addItem" style="margin-left:auto">+ Thêm món mới</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl"><thead><tr><th></th><th>Mã</th><th>Tên món</th><th>Danh mục</th><th class="num">Size S</th><th class="num">Size M</th><th class="num">Size L</th><th>Tình trạng</th><th>Thao tác</th></tr></thead><tbody>
            ${items.map(m => `<tr>
              <td><div class="thumb">${A.cupSVG(m, 34)}</div></td>
              <td class="mono">${m.id}</td>
              <td class="name-cell">${esc(m.name)}<div class="xs muted" style="font-weight:400">${esc(m.desc)}</div></td>
              <td>${esc(catName(m.cat))}</td>
              <td class="num">${fmtMoney(m.prices.S)}</td><td class="num">${fmtMoney(m.prices.M)}</td><td class="num">${fmtMoney(m.prices.L)}</td>
              <td><label class="row" style="gap:8px;cursor:pointer"><span class="switch"><input type="checkbox" data-avail="${m.id}" ${m.available ? 'checked' : ''}><span></span></span>
                <span class="badge ${m.available ? 'badge-green' : 'badge-soldout'}">${m.available ? 'Còn hàng' : 'Hết hàng'}</span></label></td>
              <td><div class="row" style="gap:4px"><button class="icon-btn" data-edit="${m.id}" title="Sửa">${ICON.edit}</button><button class="icon-btn" style="color:var(--red)" data-del="${m.id}" title="Xóa">${ICON.trash}</button></div></td>
            </tr>`).join('') || '<tr><td colspan="9" class="muted" style="text-align:center;padding:30px">Không có món phù hợp.</td></tr>'}
            </tbody></table>
          </div>
          <p class="xs muted" style="margin-top:10px">Hiển thị ${items.length}/${db.menu.length} món. Đổi tình trạng tại đây sẽ cập nhật ngay trên menu và giỏ hàng của khách (mở customer.html ở tab khác để kiểm tra).</p>
        </div>
      </div>`;
    $('#mSearch').addEventListener('input', (e) => { state.menuQuery = e.target.value; render(); });
    $$('[data-mcat]').forEach(b => b.addEventListener('click', () => { state.menuCat = b.dataset.mcat; render(); }));
    $$('[data-avail]').forEach(cb => cb.addEventListener('change', () => {
      const id = cb.dataset.avail;
      A.tx(db2 => { const m = db2.menu.find(x => x.id === id); m.available = cb.checked; return { ok: true }; });
      const m = A.readDB().menu.find(x => x.id === id);
      A.toast(`${m.name}: ${cb.checked ? 'Còn hàng' : 'Hết hàng'}`, cb.checked ? 'success' : 'warn');
    }));
    $('#addItem').addEventListener('click', () => itemForm(null));
    $$('[data-edit]').forEach(b => b.addEventListener('click', () => itemForm(b.dataset.edit)));
    $$('[data-del]').forEach(b => b.addEventListener('click', async () => {
      const m = A.readDB().menu.find(x => x.id === b.dataset.del);
      if (!(await A.confirmDialog(`Xóa món “${m.name}” (${m.id}) khỏi menu? Các đơn đã đặt vẫn giữ nguyên thông tin món.`, { danger: true, okText: 'Xóa món' }))) return;
      A.tx(db2 => { db2.menu = db2.menu.filter(x => x.id !== m.id); return { ok: true }; });
      A.toast(`Đã xóa ${m.name}`, 'success');
    }));
  }

  const STYLES = [['coffee', 'Cà phê'], ['layer', 'Phân tầng sữa'], ['cream', 'Phủ kem'], ['fruit', 'Trà trái cây'], ['pearl', 'Trà sữa trân châu'], ['blend', 'Đá xay / sinh tố'], ['juice', 'Nước ép']];

  /* Biểu mẫu thêm / sửa món */
  function itemForm(id) {
    const db = A.readDB();
    const m = id ? db.menu.find(x => x.id === id) : { id: '', cat: db.categories[0] ? db.categories[0].id : '', name: '', desc: '', prices: { S: '', M: '', L: '' }, available: true, style: 'fruit', c1: '#4A8C45', c2: '#A9CF6B' };
    if (!db.categories.length) { A.toast('Vui lòng tạo danh mục trước khi thêm món', 'warn'); location.hash = 'categories'; return; }
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <form class="modal" novalidate>
        <div class="modal-head"><h3>${id ? 'Sửa món ' + esc(m.id) : 'Thêm món mới'}</h3><button type="button" class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
        <div class="modal-body stack">
          <div class="row" style="align-items:flex-start;gap:16px">
            <div class="thumb" id="pv" style="width:90px;height:110px;border-radius:16px;background:var(--green-25);display:grid;place-items:center;flex:none"></div>
            <div class="stack grow">
              <div class="field"><label for="fName">Tên món *</label><input class="input" id="fName" value="${esc(m.name)}" maxlength="80"></div>
              <div class="field"><label for="fCat">Danh mục *</label><select class="select" id="fCat">${db.categories.map(c => `<option value="${c.id}" ${c.id === m.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
            </div>
          </div>
          <div class="field"><label for="fDesc">Mô tả</label><input class="input" id="fDesc" value="${esc(m.desc)}" maxlength="120"></div>
          <div class="field"><span class="label">Giá theo size (đồng) *</span>
            <div class="size-group">${['S', 'M', 'L'].map(sz => `<div class="field"><label class="xs" for="fP${sz}">Size ${sz}</label><input class="input" id="fP${sz}" inputmode="numeric" value="${m.prices[sz]}"></div>`).join('')}</div>
            <span class="hint">Mỗi size một giá cố định, bội số của 1.000đ, giá S ≤ M ≤ L. Không có topping.</span>
          </div>
          <div class="size-group">
            <div class="field"><label class="xs" for="fStyle">Kiểu minh họa</label><select class="select" id="fStyle">${STYLES.map(([v, l]) => `<option value="${v}" ${v === m.style ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            <div class="field"><label class="xs" for="fC1">Màu chính</label><input class="input" type="color" id="fC1" value="${m.c1}" style="padding:4px"></div>
            <div class="field"><label class="xs" for="fC2">Màu phụ</label><input class="input" type="color" id="fC2" value="${m.c2}" style="padding:4px"></div>
          </div>
          <label class="row" style="gap:10px"><span class="switch"><input type="checkbox" id="fAvail" ${m.available ? 'checked' : ''}><span></span></span>Còn hàng</label>
          <div class="err" id="fErr" role="alert"></div>
        </div>
        <div class="modal-foot"><button type="button" class="btn btn-outline" data-x>Hủy</button><button class="btn btn-primary">${id ? 'Lưu thay đổi' : 'Thêm món'}</button></div>
      </form>`;
    document.body.appendChild(back);
    const f = $('form', back);
    const preview = () => { $('#pv', back).innerHTML = A.cupSVG({ style: $('#fStyle', back).value, c1: $('#fC1', back).value, c2: $('#fC2', back).value }, 70); };
    ['#fStyle', '#fC1', '#fC2'].forEach(s => $(s, back).addEventListener('input', preview));
    preview();
    const close = () => { back.remove(); render(); };
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-x]')) close(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#fName', back).value.trim();
      const prices = {}; let err = '';
      ['S', 'M', 'L'].forEach(sz => { const raw = $('#fP' + sz, back).value.replace(/[.\s]/g, ''); prices[sz] = /^\d+$/.test(raw) ? Number(raw) : NaN; });
      if (!name) err = 'Vui lòng nhập tên món';
      else if (A.readDB().menu.some(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== m.id)) err = 'Tên món đã tồn tại trong menu';
      else if (['S', 'M', 'L'].some(sz => !prices[sz] || prices[sz] < 1000 || prices[sz] % 1000)) err = 'Giá mỗi size phải là số dương, bội số của 1.000đ';
      else if (!(prices.S <= prices.M && prices.M <= prices.L)) err = 'Giá phải tăng dần theo size: S ≤ M ≤ L';
      if (err) { $('#fErr', back).textContent = err; return; }
      const data = { name, cat: $('#fCat', back).value, desc: $('#fDesc', back).value.trim(), prices, available: $('#fAvail', back).checked, style: $('#fStyle', back).value, c1: $('#fC1', back).value, c2: $('#fC2', back).value };
      let newId = m.id;
      A.tx(db2 => {
        if (id) Object.assign(db2.menu.find(x => x.id === id), data);
        else {
          const maxN = db2.menu.reduce((mx, x) => Math.max(mx, Number(x.id.replace(/\D/g, '')) || 0), 0);
          newId = 'MON' + String(maxN + 1).padStart(2, '0');
          db2.menu.push(Object.assign({ id: newId }, data));
        }
        return { ok: true };
      });
      A.toast(id ? `Đã cập nhật ${name}` : `Đã thêm món ${newId} – ${name}`, 'success');
      close();
    });
    $('#fName', back).focus();
  }

  /* ------------------------------------------------------------------
   * DANH MỤC
   * ------------------------------------------------------------------ */
  function viewCategories() {
    const db = A.readDB();
    view.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="panel-head"><h3>Danh sách danh mục</h3><span class="badge badge-green">${db.categories.length} danh mục</span></div>
          <div class="panel-body tbl-wrap">
            <table class="tbl"><thead><tr><th>Mã</th><th>Tên danh mục</th><th class="num">Số món</th><th class="num">Còn hàng</th><th>Thao tác</th></tr></thead><tbody>
            ${db.categories.map(c => { const items = db.menu.filter(m => m.cat === c.id); return `<tr>
              <td class="mono">${c.id}</td><td><b>${esc(c.name)}</b></td><td class="num">${items.length}</td><td class="num">${items.filter(m => m.available).length}</td>
              <td><div class="row" style="gap:4px"><button class="icon-btn" data-rename="${c.id}" title="Đổi tên">${ICON.edit}</button><button class="icon-btn" style="color:var(--red)" data-cdel="${c.id}" title="Xóa">${ICON.trash}</button></div></td></tr>`; }).join('')}
            </tbody></table>
          </div>
        </div>
        <div class="card" style="align-self:start">
          <div class="panel-head"><h3>Thêm danh mục</h3></div>
          <form class="panel-body stack" id="catForm">
            <div class="field"><label for="catName">Tên danh mục</label><input class="input" id="catName" maxlength="40" placeholder="Ví dụ: Bánh ngọt"></div>
            <div class="err" id="catErr"></div>
            <button class="btn btn-primary">+ Thêm danh mục</button>
            <p class="xs muted">Không thể xóa danh mục đang có món. Hãy chuyển hoặc xóa món trước.</p>
          </form>
        </div>
      </div>`;
    const validName = (name, exceptId) => {
      if (!name) return 'Vui lòng nhập tên danh mục';
      if (A.readDB().categories.some(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== exceptId)) return 'Tên danh mục đã tồn tại';
      return '';
    };
    $('#catForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#catName').value.trim();
      const err = validName(name);
      if (err) { $('#catErr').textContent = err; return; }
      A.tx(db2 => {
        const maxN = db2.categories.reduce((mx, c) => Math.max(mx, Number(c.id.replace(/\D/g, '')) || 0), 0);
        db2.categories.push({ id: 'DM' + String(maxN + 1).padStart(2, '0'), name });
        return { ok: true };
      });
      A.toast(`Đã thêm danh mục ${name}`, 'success');
    });
    $$('[data-rename]').forEach(b => b.addEventListener('click', () => {
      const c = A.readDB().categories.find(x => x.id === b.dataset.rename);
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<form class="modal modal-sm"><div class="modal-head"><h3>Đổi tên ${c.id}</h3></div>
        <div class="modal-body"><input class="input" id="rnName" value="${esc(c.name)}" maxlength="40"><div class="err" id="rnErr" style="margin-top:6px"></div></div>
        <div class="modal-foot"><button type="button" class="btn btn-outline" data-x>Hủy</button><button class="btn btn-primary">Lưu</button></div></form>`;
      document.body.appendChild(back);
      $('#rnName', back).focus();
      back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-x]')) { back.remove(); render(); } });
      $('form', back).addEventListener('submit', (e) => {
        e.preventDefault();
        const name = $('#rnName', back).value.trim();
        const err = validName(name, c.id);
        if (err) { $('#rnErr', back).textContent = err; return; }
        A.tx(db2 => { db2.categories.find(x => x.id === c.id).name = name; return { ok: true }; });
        back.remove(); render(); A.toast('Đã đổi tên danh mục', 'success');
      });
    }));
    $$('[data-cdel]').forEach(b => b.addEventListener('click', async () => {
      const db2 = A.readDB();
      const c = db2.categories.find(x => x.id === b.dataset.cdel);
      const n = db2.menu.filter(m => m.cat === c.id).length;
      if (n) { A.toast(`Không thể xóa “${c.name}” vì còn ${n} món`, 'error'); return; }
      if (!(await A.confirmDialog(`Xóa danh mục “${c.name}”?`, { danger: true, okText: 'Xóa' }))) return;
      A.tx(d => { d.categories = d.categories.filter(x => x.id !== c.id); return { ok: true }; });
      A.toast('Đã xóa danh mục', 'success');
    }));
  }

  /* ------------------------------------------------------------------
   * ĐƠN HÀNG
   * ------------------------------------------------------------------ */
  function viewOrders() {
    const db = A.readDB();
    const q = state.orderQuery.trim().toUpperCase();
    const list = db.orders.filter(o => (state.orderStatus === 'ALL' || o.status === state.orderStatus) && (!q || o.code.includes(q) || o.table.includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt);
    const shown = list.slice(0, 100);
    view.innerHTML = `
      <div class="card"><div class="panel-body">
        <div class="toolbar">
          <label class="search">${ICON.search}<input id="oSearch" placeholder="Tìm mã đơn hoặc bàn (DH0123, B05)" value="${esc(state.orderQuery)}"></label>
          <select class="select" id="oStatus" style="width:auto;height:42px">
            <option value="ALL">Tất cả trạng thái</option>
            ${Object.entries(A.ORDER_STATUS).map(([k, v]) => `<option value="${k}" ${state.orderStatus === k ? 'selected' : ''}>${v.label} (${db.orders.filter(o => o.status === k).length})</option>`).join('')}
          </select>
          <span class="small muted" style="margin-left:auto">${list.length} đơn${list.length > 100 ? ' · hiển thị 100 đơn mới nhất' : ''}</span>
        </div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã đơn</th><th>Tạo lúc</th><th>Bàn</th><th class="num">Số ly</th><th class="num">Tổng tiền</th><th>Phương thức</th><th>Trạng thái</th><th></th></tr></thead><tbody>
          ${shown.map(o => `<tr><td><b>${o.code}</b></td><td>${A.fmtDateTime(o.createdAt)}</td><td>${esc(o.table)}</td><td class="num">${A.cupCount(o.lines)}</td><td class="num">${fmtMoney(o.total)}</td><td>${o.method ? A.METHOD[o.method] : '—'}</td><td>${A.statusBadge(o.status)}${A.isDelayed(o) ? ' <span class="flag-delay">Chậm</span>' : ''}</td>
            <td><button class="btn btn-sm btn-outline" data-view="${o.code}">Chi tiết</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">Không có đơn phù hợp.</td></tr>'}
        </tbody></table></div>
      </div></div>`;
    $('#oSearch').addEventListener('input', (e) => { state.orderQuery = e.target.value; render(); });
    $('#oStatus').addEventListener('change', (e) => { state.orderStatus = e.target.value; render(); });
    $$('[data-view]').forEach(b => b.addEventListener('click', () => orderModal(b.dataset.view)));
  }

  function orderModal(code) {
    const o = A.getOrder(code);
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal"><div class="modal-head"><h3>Đơn ${o.code}</h3><button class="icon-btn" data-x aria-label="Đóng">${ICON.x}</button></div>
      <div class="modal-body stack">
        <div class="row" style="gap:8px;flex-wrap:wrap">${A.statusBadge(o.status)}<span class="small muted">Bàn ${esc(o.table)} · ${A.fmtDateTime(o.createdAt)} · ${o.memberPhone ? 'Thành viên ' + esc(A.maskPhone(o.memberPhone)) : 'Khách vãng lai'}</span></div>
        <ul class="o-items">${o.lines.map(l => `<li><span>${esc(l.name)} · ${l.size}${l.isGift ? ' <span class="badge badge-amber">Ly tặng</span>' : ''}${l.note ? `<br><span class="xs muted">${esc(l.note)}</span>` : ''}</span><span class="q">×${l.qty} · ${fmtMoney(l.qty * l.unitPrice)}</span></li>`).join('')}</ul>
        ${o.gift ? `<div class="sum-row" style="color:var(--amber)"><span>Ly tặng (phiếu ${esc(o.gift.voucherId)})</span><span>0đ</span></div>` : ''}
        <div class="sum-row total"><span>Tổng tiền</span><span>${fmtMoney(o.total)}</span></div>
        <div><div class="card-title">Lịch sử trạng thái</div><ul class="timeline">${o.history.map(h => `<li class="${['DA_HUY', 'TT_THAT_BAI'].includes(h.status) ? 'red' : ''}"><b>${A.ORDER_STATUS[h.status].label}</b> <span class="xs muted">(${h.status})</span><time>${A.fmtDateTime(h.at, true)}</time>${h.note ? `<div class="xs muted">${esc(h.note)}</div>` : ''}</li>`).join('')}</ul></div>
      </div>
      <div class="modal-foot">${o.invoiceCode ? `<a class="btn btn-outline" href="invoice.html?code=${o.code}" target="_blank" rel="noopener">${ICON.receipt} Hóa đơn ${o.invoiceCode}</a>` : ''}<button class="btn btn-primary" data-x>Đóng</button></div></div>`;
    document.body.appendChild(back);
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-x]')) back.remove(); });
  }

  /* ------------------------------------------------------------------
   * CÀI ĐẶT THANH TOÁN – tài khoản nhận tiền cho VietQR
   * ------------------------------------------------------------------ */
  function viewPayment() {
    const cfg = (A.readDB().settings || {}).payment || {};
    view.innerHTML = `
      <div class="grid-2">
        <form class="card" id="payForm" novalidate>
          <div class="panel-head"><h3>Tài khoản nhận chuyển khoản</h3>${cfg.accountNo ? '<span class="badge badge-green">Đã cấu hình</span>' : '<span class="badge badge-amber">Chưa cấu hình</span>'}</div>
          <div class="panel-body stack">
            <div class="field"><label for="pBank">Ngân hàng</label>
              <select class="select" id="pBank">${A.BANKS.map(b => `<option value="${b.bin}" ${b.bin === cfg.bin ? 'selected' : ''}>${esc(b.name)} (BIN ${b.bin})</option>`).join('')}</select></div>
            <div class="field"><label for="pAcc">Số tài khoản</label><input class="input mono" id="pAcc" inputmode="numeric" value="${esc(cfg.accountNo || '')}" placeholder="Chỉ gồm chữ số"><span class="hint">6–19 chữ số</span></div>
            <div class="field"><label for="pName">Tên chủ tài khoản</label><input class="input" id="pName" value="${esc(cfg.accountName || '')}" placeholder="NGUYEN VAN A"><span class="hint">Viết in hoa, không dấu – chỉ để hiển thị cho khách đối chiếu</span></div>
            <div class="err" id="pErr" role="alert"></div>
            <div class="row"><button class="btn btn-primary grow">Lưu cài đặt</button>${cfg.accountNo ? '<button type="button" class="btn btn-danger-outline" id="pClear">Xóa cấu hình</button>' : ''}</div>
            <div class="alert alert-warn small">Hãy nhập tài khoản <b>của quán hoặc của nhóm</b>. Mỗi đơn sẽ có mã VietQR chứa sẵn số tiền và nội dung là mã đơn. Prototype không nhận được báo có từ ngân hàng, nên trạng thái đơn vẫn được xác nhận qua webhook giả lập.</div>
          </div>
        </form>
        <div class="card" style="align-self:start">
          <div class="panel-head"><h3>Xem trước mã của một đơn</h3></div>
          <div class="panel-body" style="text-align:center" id="pPreview"></div>
        </div>
      </div>`;
    const preview = () => {
      const acc = $('#pAcc').value.replace(/\D/g, '');
      const box = $('#pPreview');
      if (!/^\d{6,19}$/.test(acc)) { box.innerHTML = '<p class="small muted">Nhập số tài khoản hợp lệ để xem trước mã.</p>'; return; }
      const payload = A.buildVietQR({ bin: $('#pBank').value, accountNo: acc, amount: 70000, content: 'DH0123' });
      box.innerHTML = `<div class="qr-frame">${A.qrSVG(payload, 200, { logo: true })}</div>
        <dl class="kv" style="margin-top:12px"><dt>Số tiền</dt><dd>70.000đ</dd><dt>Nội dung</dt><dd class="mono">DH0123</dd></dl>
        <p class="xs muted" style="margin-top:10px;word-break:break-all;text-align:left">Chuỗi VietQR: <span class="mono">${esc(payload)}</span></p>
        <p class="xs muted" style="margin-top:6px;text-align:left">Quét thử bằng app ngân hàng: app sẽ tự điền tài khoản, 70.000đ và nội dung DH0123. Không cần bấm chuyển.</p>`;
    };
    ['#pBank', '#pAcc'].forEach(s2 => $(s2).addEventListener('input', preview));
    preview();
    $('#payForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const acc = $('#pAcc').value.replace(/\D/g, '');
      const name = A.asciiOnly($('#pName').value).toUpperCase();
      if (!/^\d{6,19}$/.test(acc)) { $('#pErr').textContent = 'Số tài khoản phải gồm 6–19 chữ số'; return; }
      if (!name) { $('#pErr').textContent = 'Vui lòng nhập tên chủ tài khoản'; return; }
      A.tx(db => { db.settings = db.settings || {}; db.settings.payment = { bin: $('#pBank').value, accountNo: acc, accountName: name }; return { ok: true }; });
      A.toast('Đã lưu tài khoản nhận tiền. Mã VietQR của đơn mới sẽ dùng tài khoản này', 'success');
    });
    const clr = $('#pClear');
    if (clr) clr.addEventListener('click', async () => {
      if (!(await A.confirmDialog('Xóa tài khoản nhận tiền? Màn hình khách sẽ quay về mã QR mô phỏng.', { danger: true, okText: 'Xóa' }))) return;
      A.tx(db => { if (db.settings) delete db.settings.payment; return { ok: true }; });
    });
  }

  A.mountTestTools();
  render();
})();
