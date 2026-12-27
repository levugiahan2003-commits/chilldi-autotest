/* =====================================================================
 * invoice.js – Hóa đơn điện tử (SCR-TT-05 / mục 3.6.3 SDD)
 * Mở bằng: invoice.html?code=DH0123
 * Hóa đơn chỉ tồn tại sau khi thanh toán được xác nhận (BR-TT-08).
 * ===================================================================== */
(function () {
  'use strict';
  const A = window.App;
  const { $, esc, ICON } = A;
  const code = (new URLSearchParams(location.search).get('code') || '').trim().toUpperCase();

  function render() {
    const o = code ? A.getOrder(code) : null;
    const actions = $('#actions');
    const root = $('#invoiceRoot');
    if (!o || !o.invoiceCode) {
      actions.innerHTML = `<a class="btn btn-outline" href="index.html">${ICON.home} Trang chủ</a>`;
      root.innerHTML = `
        <div class="invoice" style="text-align:center">
          ${A.logoSVG(52, true)}
          <div class="result-icon fail" style="margin-top:20px">${ICON.receipt}</div>
          <h2 style="font-size:19px">${!code ? 'Thiếu mã đơn hàng' : !o ? 'Không tìm thấy đơn ' + esc(code) : 'Hóa đơn chưa được tạo'}</h2>
          <p class="small muted" style="margin-top:6px">${o ? `Đơn ${esc(o.code)} đang ở trạng thái “${A.ORDER_STATUS[o.status].label}”. Hóa đơn điện tử chỉ được tạo sau khi thanh toán được xác nhận.` : 'Vui lòng mở hóa đơn từ màn hình thanh toán thành công hoặc theo dõi đơn.'}</p>
        </div>`;
      return;
    }
    document.title = `Hóa đơn ${o.invoiceCode} – CHILL ĐI`;
    actions.innerHTML = `
      <button class="btn btn-primary" id="printBtn">${ICON.print} In hóa đơn</button>
      <button class="btn btn-outline" id="pdfBtn">${ICON.download} Tải hóa đơn PDF</button>
      <a class="btn btn-ghost" href="customer.html#/track/${esc(o.code)}">Theo dõi đơn</a>`;
    root.innerHTML = A.invoiceHTML(o);
    $('#printBtn').addEventListener('click', () => window.print());
    // Không dùng thư viện ngoài: dùng hộp thoại in của trình duyệt với đích "Lưu dưới dạng PDF"
    $('#pdfBtn').addEventListener('click', () => {
      A.toast('Chọn máy in “Lưu dưới dạng PDF / Save as PDF” để tải hóa đơn', 'info');
      setTimeout(() => window.print(), 600);
    });
  }

  A.onChange(render);
  render();
})();
