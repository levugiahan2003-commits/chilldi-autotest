/* =====================================================================
 * index.js – Trang chủ prototype: chọn phân hệ và mô phỏng quét QR bàn
 * ===================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { $, $$, ICON } = A;

  $('#brand').innerHTML = A.logoSVG(44, true);
  $$('[data-icon]').forEach(el => { el.innerHTML = ICON[el.dataset.icon] || ''; });

  const db = A.readDB();
  $('#heroCups').innerHTML = ['MON11', 'MON15', 'MON06', 'MON17'].map((id, i) => A.cupSVG(db.menu.find(m => m.id === id) || db.menu[i], i === 1 || i === 2 ? 132 : 108)).join('');
  $('#miniQR').innerHTML = `${A.qrSVG('customer.html?ban=B05', 92, { logo: true })}<div style="margin-top:4px">Bàn B05</div>`;

  /* Mã QR của 20 bàn: đường dẫn tương đối tới customer.html?ban=Bxx */
  const tables = [];
  for (let i = 1; i <= A.RULES.TABLE_COUNT; i++) tables.push('B' + String(i).padStart(2, '0'));
  $('#qrTables').innerHTML = tables.map(t => `
      <a class="qr-table" href="customer.html?ban=${t}">${A.qrSVG(new URL('customer.html?ban=' + t, location.href).href, 110)}<b>Bàn ${t}</b></a>`).join('') + `
      <a class="qr-table bad" href="customer.html?ban=B21">${A.qrSVG('customer.html?ban=B21', 110, { color: '#8E2A20' })}<b>B21 (sai)</b><span class="xs muted">Ngoài B01–B20</span></a>
      <a class="qr-table bad" href="customer.html?ban=XYZ">${A.qrSVG('customer.html?ban=XYZ', 110, { color: '#8E2A20' })}<b>XYZ (sai)</b><span class="xs muted">Sai định dạng</span></a>`;

  A.mountTestTools();
})();
