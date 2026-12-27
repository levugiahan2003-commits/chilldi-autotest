"""Nhóm TT – thanh toán VietQR và tiền mặt (FR-TT-01 – 05; EP, BVA, ST, DT)."""
import pytest
from pages.customer import CustomerApp
from pages.staff import StaffApp
from data.test_data import TT_QR_DEADLINE, TT_CASH_DEADLINE

MIN = 60000


@pytest.fixture
def shop(sim):
    cus = CustomerApp(sim).scan_table()
    staff = StaffApp(sim)
    return cus, staff


@pytest.mark.smoke
@pytest.mark.tc('TC-TT-001')
def test_vietqr_shows_amount_and_content(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    cus.choose('CK')
    o, body = sim.order(code), cus.text()
    actual(f'Đơn {code}: màn hình VietQR hiện 55.000đ, nội dung {code}, đếm ngược 10:00; trạng thái {o["status"]}', cus.page)
    assert '55.000đ' in body and code in body and '10:00' in body
    assert o['status'] == 'CHO_THANH_TOAN' and o['method'] == 'CHUYEN_KHOAN'


@pytest.mark.smoke
@pytest.mark.tc('TC-TT-003')
def test_vietqr_exact_amount_success(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 3 * MIN, hold=False)
    r = cus.bank_transfer('exact')
    o = sim.order(code)
    actual(f'Chuyển đủ 55.000đ ở phút 3: "{r}"; đơn {o["status"]}, hóa đơn {o.get("invoiceCode")}', cus.page)
    assert o['status'] == 'CHO_PHA_CHE' and o.get('invoiceCode')


@pytest.mark.tc('TC-TT-005')
def test_mismatched_amount_not_confirmed(sim, shop, actual):
    """Quy tắc nhóm chốt ngày 18/12: mọi giao dịch lệch số tiền đều không được xác nhận, chờ đối soát."""
    cus, _ = shop
    c1 = cus.new_order(); cus.choose('CK'); r1 = cus.bank_transfer('over'); s1 = sim.order(c1)['status']
    c2 = cus.new_order(); cus.choose('CK'); r2 = cus.bank_transfer('under'); s2 = sim.order(c2)['status']
    actual(f'Chuyển thừa (đơn {c1}): "{r1}" → {s1}. Chuyển thiếu (đơn {c2}): "{r2}" → {s2}', cus.page)
    assert s1 != 'CHO_PHA_CHE', 'Chuyển thừa tiền không được xác nhận đơn (BUG-TT-01)'
    assert s2 != 'CHO_PHA_CHE'


@pytest.mark.tc('TC-TT-006')
def test_wrong_content_goes_to_reconciliation(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    r = cus.bank_transfer('nocode')
    o = sim.order(code)
    actual(f'Chuyển đủ tiền nhưng sai nội dung: "{r}"; đơn {o["status"]}', cus.page)
    assert o['status'] == 'CHO_THANH_TOAN' and 'chờ đối soát' in r


@pytest.mark.tc('TC-TT-017')
def test_duplicate_transaction_ignored(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('CK'); cus.bank_transfer('exact')
    tx = sim.order(code)['payments'][0]['txId']
    r = staff.webhook(tx, 55000, code)
    o = sim.order(code)
    actual(f'Gửi lại giao dịch {tx}: "{r}"; đơn {o["status"]}, {len(o["payments"])} lần thanh toán', staff.page)
    assert o['status'] == 'CHO_PHA_CHE' and len(o['payments']) == 1


@pytest.mark.parametrize('elapsed_s, paid', TT_QR_DEADLINE)
def test_vietqr_deadline(sim, shop, actual, elapsed_s, paid):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    shown = sim.order(code)['qrShownAt']
    if paid:
        sim.set_time(shown + elapsed_s * 1000)                  # giữ đúng mốc rồi chuyển khoản
        r = cus.bank_transfer('exact')
        o = sim.order(code); sim.release()
        actual(f'Chuyển đủ tiền tại {elapsed_s // 60}:{elapsed_s % 60:02d}: "{r}" → {o["status"]}', cus.page)
        assert o['status'] == 'CHO_PHA_CHE'
    else:
        sim.set_time(shown + elapsed_s * 1000, hold=False)
        cus.go(f'qr/{code}')
        o, body = sim.order(code), cus.text()
        actual(f'Không chuyển khoản, tại {elapsed_s // 60}:{elapsed_s % 60:02d}: đơn {o["status"]}; '
               f'{"hiện" if "Mã QR đã hết hạn" in body else "không hiện"} "Mã QR đã hết hạn"', cus.page)
        assert o['status'] == 'TT_THAT_BAI' and 'Mã QR đã hết hạn' in body and not o.get('invoiceCode')


@pytest.mark.parametrize('elapsed_s, paid', TT_CASH_DEADLINE)
def test_cash_deadline(sim, shop, actual, elapsed_s, paid):
    cus, staff = shop
    code = cus.new_order(); cus.choose('TM')
    chosen = sim.order(code)['cashChosenAt']
    if paid:
        staff.open_order(code)
        sim.set_time(chosen + elapsed_s * 1000)
        staff.confirm_cash()
        o = sim.order(code); sim.release()
        actual(f'Thu ngân xác nhận đã thu tiền tại {elapsed_s // 60}:{elapsed_s % 60:02d}: đơn {o["status"]}', staff.page)
        assert o['status'] == 'CHO_PHA_CHE'
    else:
        sim.set_time(chosen + elapsed_s * 1000, hold=False)
        cus.go(f'track/{code}')
        o, body = sim.order(code), cus.text()
        actual(f'Không thanh toán, tại {elapsed_s // 60}:{elapsed_s % 60:02d}: đơn {o["status"]}', cus.page)
        assert o['status'] == 'DA_HUY' and 'Đơn đã hủy do quá thời gian thanh toán' in body


@pytest.mark.tc('TC-TT-013')
def test_switch_to_cash_keeps_original_deadline(sim, shop, actual):
    """Quy tắc nhóm: hạn tiền mặt tính từ lúc xác nhận đơn, không đếm lại khi đổi phương thức."""
    cus, _ = shop
    code = cus.new_order()
    created = sim.order(code)['createdAt']
    cus.choose('CK')
    sim.set_time(created + 5 * MIN, hold=False)
    cus.page.click('#changeBtn'); sim.settle(400)
    cus.choose('TM')
    sim.set_time(created + 10 * MIN + 1000, hold=False)
    o = sim.order(code)
    actual(f'Chọn VietQR, phút 5 đổi sang tiền mặt; tại 10:01 kể từ xác nhận đơn: đơn {o["status"]}', cus.page)
    assert o['status'] == 'DA_HUY', 'Đơn phải bị hủy khi quá 10 phút kể từ xác nhận đơn (BUG-TT-02)'


@pytest.mark.tc('TC-TT-015')
def test_cancel_unpaid_order(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    cus.page.click('#cancelBtn'); sim.settle(300)
    cus.confirm_dialog()
    o = sim.order(code)
    actual(f'Khách hủy đơn {code} đang chờ thanh toán: {o["status"]}', cus.page)
    assert o['status'] == 'DA_HUY'


@pytest.mark.smoke
@pytest.mark.tc('TC-TT-036')
def test_cash_confirmed_by_cashier(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('TM')
    staff.open_order(code)
    staff.confirm_cash()
    cus.go(f'cash/{code}')
    o = sim.order(code)
    actual(f'Thu ngân xác nhận đã thu tiền: đơn {o["status"]}; màn hình khách {cus.page.evaluate("location.hash")}', cus.page)
    assert o['status'] == 'CHO_PHA_CHE' and o['method'] == 'TIEN_MAT'
    assert cus.page.evaluate('location.hash').startswith('#/done/')


# ---------------------------------------------------------------------------
# Các test case TT còn lại
# ---------------------------------------------------------------------------

@pytest.mark.parametrize('tc_note', [
    pytest.param('amount', id='TC-TT-002'),
    pytest.param('content', id='TC-TT-034'),
])
def test_vietqr_fields_not_editable(sim, shop, actual, tc_note):
    """Số tiền và nội dung chuyển khoản do hệ thống điền sẵn, không có ô nhập cho khách sửa."""
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    inputs = cus.page.evaluate("[...document.querySelectorAll('#app input, #app textarea')].filter(i => !i.closest('details')).length")
    body = cus.text()
    actual(f'Màn hình VietQR: {inputs} ô nhập ngoài bảng mô phỏng ngân hàng; số tiền 55.000đ và nội dung {code} hiển thị dạng chữ', cus.page)
    assert inputs == 0 and '55.000đ' in body and code in body


@pytest.mark.tc('TC-TT-004')
def test_bank_reports_failure():
    pytest.skip('Bị chặn: bảng mô phỏng ngân hàng không có lựa chọn "giao dịch thất bại"')


@pytest.mark.tc('TC-TT-011')
def test_cash_not_expired_at_5_minutes(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('TM')
    sim.set_time(sim.order(code)['cashChosenAt'] + 5 * MIN, hold=False)
    o = sim.order(code)
    actual(f'Phút 5:00 sau khi chọn tiền mặt: đơn {o["status"]}', cus.page)
    assert o['status'] == 'CHO_THANH_TOAN'


@pytest.mark.tc('TC-TT-012')
def test_retry_after_failure(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 10 * MIN + 1000, hold=False)
    cus.go(f'fail/{code}')
    cus.page.click('#retry'); sim.settle(500)
    o = sim.order(code)
    sim.set_time(o['qrShownAt'] + MIN, hold=False)
    r = cus.bank_transfer('exact')
    o = sim.order(code)
    actual(f'QR hết hạn → "Thanh toán lại" tạo mã QR #{o["qrNo"]} → chuyển đủ tiền: "{r}" → {o["status"]}', cus.page)
    assert o['qrNo'] == 2 and o['status'] == 'CHO_PHA_CHE'


@pytest.mark.tc('TC-TT-014')
def test_switch_to_cash_after_failure(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 2 * MIN, hold=False)
    cus.bank_transfer('under')
    cus.go(f'fail/{code}')
    cus.page.click('#change'); sim.settle(400)
    cus.choose('TM')
    o = sim.order(code)
    actual(f'Thất bại (chuyển thiếu) → Đổi phương thức → Tiền mặt: đơn {o["status"]}, phương thức {o["method"]}', cus.page)
    assert o['status'] == 'CHO_THANH_TOAN' and o['method'] == 'TIEN_MAT' and cus.page.evaluate('location.hash').startswith('#/cash/')


@pytest.mark.tc('TC-TT-016')
def test_cancel_failed_payment(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 10 * MIN + 1000, hold=False)
    cus.go(f'fail/{code}')
    cus.page.click('#cancelBtn'); sim.settle(300)
    cus.confirm_dialog()
    o = sim.order(code)
    actual(f'Hủy đơn đang thanh toán không thành công: {o["status"]}', cus.page)
    assert o['status'] == 'DA_HUY'


@pytest.mark.tc('TC-TT-018')
def test_second_payment_recorded_for_refund(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('CK'); cus.bank_transfer('exact')
    r = staff.webhook('', 55000, code)
    o = sim.order(code)
    refunds = [x for x in sim.db()['refunds'] if x['orderCode'] == code]
    actual(f'Giao dịch thứ hai 55.000đ: "{r}"; đơn {o["status"]}, {len(o["payments"])} lần thanh toán, {len(refunds)} khoản cần hoàn', staff.page)
    assert o['status'] == 'CHO_PHA_CHE' and len(o['payments']) == 1 and len(refunds) == 1


@pytest.mark.parametrize('route', [
    pytest.param('pay', id='TC-TT-019'),
    pytest.param('qr', id='TC-TT-023'),
    pytest.param('fail', id='TC-TT-037'),
])
def test_paid_order_cannot_pay_again(sim, shop, actual, route):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK'); cus.bank_transfer('exact')
    cus.go(f'{route}/{code}')
    h = cus.page.evaluate('location.hash')
    controls = cus.page.locator('[data-method], #retry, .qr-frame').count()
    actual(f'Mở lại màn hình "{route}" của đơn đã thanh toán → chuyển tới {h}; {controls} nút đổi phương thức/thanh toán lại/mã QR', cus.page)
    assert h.startswith('#/done/') and controls == 0


@pytest.mark.tc('TC-TT-020')
def test_cancel_paid_order_refused(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK'); cus.bank_transfer('exact')
    cus.go(f'track/{code}')
    cus.page.click('#cancelBtn'); sim.settle(300)
    t = cus.toasts(); o = sim.order(code)
    actual(f'Bấm "Hủy đơn" khi đơn đã thanh toán: "{"; ".join(t)}"; đơn {o["status"]}', cus.page)
    assert o['status'] == 'CHO_PHA_CHE' and any('không thể tự hủy' in x for x in t)


@pytest.mark.tc('TC-TT-021')
def test_cash_waiting_for_cashier(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('TM')
    sim.set_time(sim.order(code)['cashChosenAt'] + 2 * MIN, hold=False)
    staff.open_order(code)
    o = sim.order(code); st = staff.page.inner_text('#view')
    actual(f'Sau 2 phút chưa thu tiền: đơn {o["status"]}; thu ngân thấy nút "Xác nhận đã thu tiền mặt"', staff.page)
    assert o['status'] == 'CHO_THANH_TOAN' and 'Xác nhận đã thu tiền mặt' in st


@pytest.mark.parametrize('method, label', [
    pytest.param('TM', 'Tiền mặt', id='TC-TT-022'),
    pytest.param('CK', 'Chuyển khoản', id='TC-TT-035'),
])
def test_invoice_created(sim, shop, actual, method, label):
    cus, staff = shop
    code = cus.new_order(); cus.choose(method)
    if method == 'TM':
        staff.open_order(code); staff.confirm_cash()
    else:
        cus.bank_transfer('exact')
    o = sim.order(code)
    inv = sim.new_page(); inv.goto(f'{sim.base_url}/invoice.html?code={code}'); sim.settle(500)
    it = inv.inner_text('#invoiceRoot')
    actual(f'Hóa đơn {o.get("invoiceCode")}: {"có" if label in it else "không có"} phương thức "{label}", tổng 55.000đ', inv)
    assert o.get('invoiceCode') and o['invoiceCode'] in it and '55.000đ' in it and label in it


@pytest.mark.tc('TC-TT-024')
def test_switch_cash_to_vietqr(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('TM')
    cus.page.click('#toQR'); sim.settle(500)
    o = sim.order(code)
    actual(f'Đang chờ tiền mặt → "Đổi sang chuyển khoản": phương thức {o["method"]}, màn hình {cus.page.evaluate("location.hash")}', cus.page)
    assert o['method'] == 'CHUYEN_KHOAN' and cus.page.evaluate('location.hash').startswith('#/qr/') and o.get('qrShownAt')


@pytest.mark.tc('TC-TT-025')
def test_switch_to_cash_after_deadline(sim, shop, actual):
    """Quy tắc nhóm: đã quá 10 phút kể từ khi xác nhận đơn thì không được cấp thêm thời gian tiền mặt."""
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 10 * MIN + 1000, hold=False)
    cus.go(f'qr/{code}')
    cus.page.click('#change'); sim.settle(400)
    cus.choose('TM')
    o = sim.order(code)
    actual(f'Đơn quá 10 phút (TT_THAT_BAI) đổi sang tiền mặt: đơn {o["status"]}', cus.page)
    assert o['status'] == 'DA_HUY', 'Đơn quá hạn không được đổi sang tiền mặt để kéo dài thời gian (BUG-TT-02)'


@pytest.mark.tc('TC-TT-026')
def test_cash_underpaid():
    pytest.skip('Bị chặn: màn hình thu ngân không có ô nhập số tiền khách đưa')


@pytest.mark.tc('TC-TT-027')
def test_confirm_cash_for_cancelled_order(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('TM')
    sim.set_time(sim.order(code)['cashChosenAt'] + 10 * MIN + 1000, hold=False)
    staff.open_order(code)
    n = staff.page.locator('#confirmCash').count(); st = staff.page.inner_text('#view')
    actual(f'Thu ngân mở đơn đã hủy do quá hạn: {n} nút xác nhận thu tiền; {"có" if "Đơn đã hủy" in st else "không có"} dòng "Đơn đã hủy"', staff.page)
    assert n == 0 and 'Đơn đã hủy' in st


@pytest.mark.tc('TC-TT-028')
def test_invoice_before_payment(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    inv = sim.new_page(); inv.goto(f'{sim.base_url}/invoice.html?code={code}'); sim.settle(500)
    it = inv.inner_text('#invoiceRoot')
    actual(f'Mở hóa đơn đơn chưa thanh toán {code}: "{it[:80]}"', inv)
    assert 'Hóa đơn chưa được tạo' in it


@pytest.mark.tc('TC-TT-029')
def test_webhook_bad_signature():
    pytest.skip('Bị chặn: prototype không có máy chủ nhận webhook để kiểm tra chữ ký')


@pytest.mark.tc('TC-TT-030')
def test_webhook_missing_fields(sim, shop, actual):
    cus, staff = shop
    code = cus.new_order(); cus.choose('CK')
    staff.page.goto(f'{sim.base_url}/staff.html#recon'); sim.settle(400)
    staff.page.evaluate("document.querySelector('#hookAmount').removeAttribute('required')")
    staff.page.fill('#hookTx', ''); staff.page.fill('#hookAmount', ''); staff.page.fill('#hookContent', code)
    staff.page.click('#hookForm button.btn-primary'); sim.settle(400)
    r1 = '; '.join(sim.toasts(staff.page)); ok1 = sim.order(code)['status'] == 'CHO_THANH_TOAN'
    r2 = staff.webhook('', 55000, '')
    o = sim.order(code)
    actual(f'Webhook thiếu số tiền: "{r1}"; thiếu nội dung: "{r2}"; đơn {o["status"]}', staff.page)
    assert ok1 and o['status'] == 'CHO_THANH_TOAN' and not o.get('paidAt')


@pytest.mark.tc('TC-TT-031')
def test_connection_lost():
    pytest.skip('Bị chặn: prototype chạy trên trình duyệt, không có kết nối máy chủ để giả lập mất kết nối')
