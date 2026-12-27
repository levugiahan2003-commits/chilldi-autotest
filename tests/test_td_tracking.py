"""Nhóm TD – tra cứu, cập nhật trạng thái theo thời gian thực, hủy đơn (FR-TD-01 – 04; ST, DT, UC, EP)."""
import pytest
from pages.customer import CustomerApp
from pages.staff import StaffApp

MIN = 60000
CANCEL_PAID = 'Đơn hàng đã được thanh toán, không thể tự hủy. Vui lòng liên hệ quầy'
NOT_FOUND = 'Đơn hàng không tồn tại hoặc không thuộc phiên của bạn'


@pytest.fixture
def shop(sim):
    return CustomerApp(sim).scan_table('B05'), StaffApp(sim)


def paid_order(cus, item='MON01', size='M'):
    code = cus.new_order(item, size)
    cus.choose('CK'); cus.bank_transfer('exact')
    return code


def wait_toast(cus, text, tries=10):
    seen = []
    for _ in range(tries):
        seen += cus.page.evaluate('window.__toasts.splice(0)')
        if any(text in x for x in seen):
            break
        cus.sim.settle(200)
    return seen


@pytest.mark.smoke
@pytest.mark.tc('TC-TD-001')
def test_track_brewing_order(sim, shop, actual):
    cus, staff = shop
    code = paid_order(cus)
    staff.barista_start_done(code, done=False)
    cus.go(f'track/{code}')
    body = cus.text()
    checks = {'mã đơn': code in body, 'bàn B05': 'Bàn B05' in body, 'món': 'Cà phê đen' in body and '25.000đ' in body,
              'phương thức': 'Chuyển khoản VietQR' in body, 'trạng thái': 'Đang pha chế' in body,
              'tiến trình': cus.page.locator('.progress4').count() == 1, 'thời gian pha': 'dự kiến ≤ 15 phút' in body}
    actual('Màn hình theo dõi đơn: ' + ', '.join(f'{k} {"✓" if v else "✗"}' for k, v in checks.items()), cus.page)
    assert all(checks.values())


@pytest.mark.tc('TC-TD-002')
def test_track_unpaid_order(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order('MON03', 'M')
    cus.go(f'track/{code}')
    body = cus.text()
    actual(f'Đơn {code} vừa tạo: {"Chờ thanh toán" if "Chờ thanh toán" in body else "?"}, tổng 31.000đ, 1 ly', cus.page)
    assert code in body and 'Chờ thanh toán' in body and '31.000đ' in body and 'Bàn B05' in body


@pytest.mark.parametrize('step, label, toast', [
    pytest.param('pay', 'Đã nhận đơn', 'Thanh toán thành công. Quán đã nhận đơn của bạn', id='TC-TD-004'),
    pytest.param('start', 'Đang pha chế', 'đang được pha chế', id='TC-TD-003'),
    pytest.param('done', 'Món đã sẵn sàng', 'Món của bạn đã sẵn sàng', id='TC-TD-005'),
    pytest.param('handover', 'Đã nhận món', 'Đã nhận món', id='TC-TD-006'),
])
def test_realtime_status_update(sim, shop, actual, step, label, toast):
    """Khách giữ nguyên màn hình theo dõi (không tải lại); nhân viên thao tác ở trang khác."""
    cus, staff = shop
    code = cus.new_order('MON01', 'M'); cus.choose('CK')
    order = ['pay', 'start', 'done', 'handover']
    for s in order[:order.index(step)]:                      # đưa đơn tới trạng thái trước bước cần kiểm tra
        if s == 'pay': cus.bank_transfer('exact')
        if s == 'start': staff.barista_start_done(code, done=False)
        if s == 'done': staff.page.click(f'[data-done="{code}"]'); sim.settle(300)
    cus.go(f'track/{code}')
    cus.page.evaluate('window.__toasts.splice(0)')
    if step == 'pay':
        staff.webhook('', 55000 if False else sim.order(code)['total'], code)
    elif step == 'start':
        staff.barista_start_done(code, done=False)
    elif step == 'done':
        staff.page.click(f'[data-done="{code}"]'); sim.settle(300)
    else:
        staff.hand_over(code)
    seen = wait_toast(cus, toast)
    big = cus.page.inner_text('.status-hero .big') if cus.page.locator('.status-hero .big').count() else ''
    actual(f'Không tải lại trang: nhãn trạng thái "{big}"; thông báo "{"; ".join(x for x in seen if code in x or toast in x)}"', cus.page)
    assert big == label and any(toast in x for x in seen)


@pytest.mark.tc('TC-TD-010')
def test_customer_cancel_unpaid(sim, shop, actual):
    cus, _ = shop
    cus.login('0901112233')
    code = cus.new_order('MON03', 'M')
    cus.go(f'track/{code}')
    cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    o = sim.order(code); body = cus.text()
    hist = [h['status'] for h in o['history']]
    actual(f'Hủy đơn {code}: {o["status"]}; lịch sử {hist}; "{"Không tích (đơn hủy)" if "Không tích (đơn hủy)" in body else "?"}"', cus.page)
    assert o['status'] == 'DA_HUY' and 'Khách tự hủy đơn' in body and hist == ['CHO_THANH_TOAN', 'DA_HUY']
    assert 'Không tích (đơn hủy)' in body


@pytest.mark.tc('TC-TD-011')
def test_cancel_releases_held_voucher(sim, shop, actual):
    cus, _ = shop
    phone = '0901112233'
    cus.login(phone)
    now = sim.now()
    sim.patch_db(f"db.vouchers.push({{id: 'VC001', phone: '{phone}', status: 'KHA_DUNG', createdAt: {now - 86400000}, "
                 f"expiresAt: {now + 10 * 86400000}, source: 'Dữ liệu kiểm thử', heldBy: null, usedBy: null}})")
    code = cus.new_order('MON03', 'M')
    cus.apply_voucher('VC001', 'MON06', 'M')
    held = next(v for v in sim.db()['vouchers'] if v['id'] == 'VC001')
    cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    t = cus.toasts()
    v = next(v for v in sim.db()['vouchers'] if v['id'] == 'VC001')
    actual(f'Phiếu VC001 {held["status"]} → hủy đơn: "{"; ".join(t)}"; đơn {sim.order(code)["status"]}; phiếu {v["status"]}, hạn giữ nguyên: {v["expiresAt"] == held["expiresAt"]}', cus.page)
    assert held['status'] == 'DANG_GIU' and sim.order(code)['status'] == 'DA_HUY'
    assert v['status'] == 'KHA_DUNG' and v['expiresAt'] == held['expiresAt'] and any('hủy thành công' in x for x in t)


@pytest.mark.tc('TC-TD-012')
def test_cancel_failed_payment_order(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order('MON11', 'M'); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 10 * MIN + 1000, hold=False)
    cus.go(f'track/{code}')
    cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    o = sim.order(code)
    hist = [h['status'] for i, h in enumerate(o['history']) if i == 0 or h['status'] != o['history'][i - 1]['status']]
    actual(f'Hủy đơn ở TT_THAT_BAI: {o["status"]}; lịch sử {hist}', cus.page)
    assert o['status'] == 'DA_HUY' and hist == ['CHO_THANH_TOAN', 'TT_THAT_BAI', 'DA_HUY']


@pytest.mark.tc('TC-TD-013')
def test_cancel_dialog_no(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    cus.go(f'track/{code}')
    cus.page.click('#cancelBtn'); sim.settle(300)
    cus.page.click('.modal-back [data-act="no"], .modal-back [data-x], .modal-back .btn-outline'); sim.settle(300)
    o = sim.order(code)
    actual(f'Chọn "Không" trên hộp thoại hủy: hộp thoại đóng ({cus.page.locator(".modal-back").count() == 0}); đơn {o["status"]}', cus.page)
    assert cus.page.locator('.modal-back').count() == 0 and o['status'] == 'CHO_THANH_TOAN'


@pytest.mark.parametrize('stage', [
    pytest.param(['CHO_PHA_CHE'], id='TC-TD-014'),
    pytest.param(['DANG_PHA_CHE', 'HOAN_THANH'], id='TC-TD-015'),
])
def test_cancel_paid_or_brewing_refused(sim, shop, actual, stage):
    """Thực hiện qua nút "Hủy đơn" trên màn hình theo dõi và qua hàm nghiệp vụ App.customerCancel (thay cho API hủy đơn)."""
    cus, staff = shop
    res = []
    for st in stage:
        code = paid_order(cus)
        if st in ('DANG_PHA_CHE', 'HOAN_THANH'):
            staff.barista_start_done(code, done=(st == 'HOAN_THANH'))
        cus.go(f'track/{code}')
        cus.page.click('#cancelBtn'); sim.settle(300)
        t = cus.toasts()
        api = cus.page.evaluate(f"App.customerCancel('{code}')")
        o = sim.order(code)
        res.append((st, o['status'], t, api))
        assert o['status'] == st and any(CANCEL_PAID in x for x in t) and not api['ok'] and api['msg'] == CANCEL_PAID
    actual('; '.join(f'{st}: giao diện "{"; ".join(t)}", tầng nghiệp vụ {api["ok"]} → giữ {s}' for st, s, t, api in res), cus.page)


@pytest.mark.tc('TC-TD-016')
def test_no_backward_transition(sim, shop, actual):
    cus, staff = shop
    code = paid_order(cus)
    staff.barista_start_done(code, done=False)
    staff.page.goto(f'{sim.base_url}/staff.html#barista'); sim.settle(400)
    start_btn = staff.page.locator(f'[data-start="{code}"]').count()
    r = staff.page.evaluate(f"App.baristaStart('{code}')")
    o = sim.order(code)
    actual(f'Đơn DANG_PHA_CHE: {start_btn} nút "Bắt đầu" trên màn hình pha chế; gọi lại bước bắt đầu → {r}; đơn {o["status"]}', staff.page)
    assert start_btn == 0 and not r['ok'] and o['status'] == 'DANG_PHA_CHE' and [h['status'] for h in o['history']].count('DANG_PHA_CHE') == 1


@pytest.mark.tc('TC-TD-017')
def test_no_change_after_final_status(sim, shop, actual):
    cus, staff = shop
    done = paid_order(cus); staff.barista_start_done(done); staff.hand_over(done)
    cancelled = cus.new_order(); cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    out = []
    for code, st in [(done, 'DA_NHAN'), (cancelled, 'DA_HUY')]:
        rs = [staff.page.evaluate(f"App.{fn}('{code}')") for fn in ('baristaStart', 'baristaDone', 'cashierHandOver', 'customerCancel')]
        o = sim.order(code)
        out.append(f'{st}: 4 thao tác đổi trạng thái đều bị từ chối = {all(not r["ok"] for r in rs)}, giữ {o["status"]}')
        assert o['status'] == st and all(not r['ok'] for r in rs)
    cus.go(f'track/{done}')
    assert cus.page.locator('#cancelBtn').count() == 0
    actual('; '.join(out), cus.page)


@pytest.mark.tc('TC-TD-018')
def test_lookup_unknown_code(sim, shop, actual):
    cus, staff = shop
    cus.go('orders')
    cus.page.fill('#lookupCode', 'DH9999'); cus.page.press('#lookupCode', 'Enter'); sim.settle(400)
    body = cus.text()
    staff.open_order('DH9999'); st = staff.page.inner_text('#view')
    actual(f'Khách tra DH9999: "{NOT_FOUND if NOT_FOUND in body else body[:60]}"; quầy tra DH9999: "{"Không tìm thấy đơn DH9999" if "Không tìm thấy đơn DH9999" in st else st[:60]}"', cus.page)
    assert NOT_FOUND in body and 'Không tìm thấy đơn DH9999' in st


@pytest.mark.tc('TC-TD-019')
def test_lookup_order_of_other_session(sim, shop, actual):
    cus, _ = shop
    now = sim.now()
    sim.patch_db(f"""db.orders.push({{code: 'DH1020', table: 'B12', sessionId: 'S-KHAC', lines: [{{itemId: 'MON01', name: 'Cà phê đen', size: 'M', qty: 1, unitPrice: 25000}}],
        subtotal: 25000, discount: 0, total: 25000, method: null, status: 'CHO_THANH_TOAN', createdAt: {now}, history: [{{status: 'CHO_THANH_TOAN', at: {now}}}], payments: []}})""")
    cus.go('orders')
    cus.page.fill('#lookupCode', 'DH1020'); cus.page.press('#lookupCode', 'Enter'); sim.settle(400)
    body = cus.text()
    actual(f'Bàn B05 tra cứu đơn DH1020 của bàn B12: "{NOT_FOUND if NOT_FOUND in body else body[:60]}"; lộ thông tin bàn B12: {"B12" in body}', cus.page)
    assert NOT_FOUND in body and 'B12' not in body


@pytest.mark.tc('TC-TD-020')
def test_track_after_session_expired(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order()
    sim.set_time(cus.session()['startedAt'] + (120 * 60 + 1) * 1000, hold=False)
    cus.go(f'track/{code}')
    body = cus.text()
    actual(f'Mở theo dõi đơn lúc 120:01: {"hiện màn hình phiên hết hạn" if "Phiên đặt món đã hết hạn" in body else "vẫn xem được đơn"}', cus.page)
    assert 'Phiên đặt món đã hết hạn' in body and code not in body


@pytest.mark.tc('TC-TD-021')
@pytest.mark.parametrize('ban', ['B21', 'XYZ@123'])
def test_track_with_invalid_qr(sim, actual, ban):
    cus = CustomerApp(sim)
    cus.page.goto(f'{sim.base_url}/customer.html?ban={ban}#/orders'); sim.settle(800)
    body = cus.text()
    actual(f'ban={ban}: "{"Không nhận diện được bàn" if "Không nhận diện được bàn" in body else body[:50]}"', cus.page)
    assert 'Không nhận diện được bàn' in body and 'Mã QR không hợp lệ' in body


@pytest.mark.tc('TC-TD-022')
def test_track_failed_payment_order(sim, shop, actual):
    cus, _ = shop
    code = cus.new_order(); cus.choose('CK')
    sim.set_time(sim.order(code)['qrShownAt'] + 10 * MIN + 1000, hold=False)
    cus.go(f'track/{code}')
    body = cus.text()
    actual(f'Theo dõi đơn TT_THAT_BAI: nhãn "Thanh toán không thành công": {"Thanh toán không thành công" in body}; nút "Tiếp tục thanh toán": {"Tiếp tục thanh toán" in body}', cus.page)
    assert 'Thanh toán không thành công' in body and 'Tiếp tục thanh toán' in body and cus.page.locator('#cancelBtn').count() == 1


@pytest.mark.tc('TC-TD-023')
def test_track_cancelled_order(sim, shop, actual):
    cus, _ = shop
    cus.login('0901112233')
    code = cus.new_order('MON01', 'M')
    cus.go(f'track/{code}'); cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    cus.go(f'track/{code}')
    body = cus.text()
    checks = {'Đã hủy': 'Đã hủy' in body, 'Khách tự hủy đơn': 'Khách tự hủy đơn' in body, '25.000đ': '25.000đ' in body,
              'Chưa chọn': 'Chưa chọn' in body, 'Không tích (đơn hủy)': 'Không tích (đơn hủy)' in body,
              'Đặt thêm món': 'Đặt thêm món' in body, 'không có nút hủy': cus.page.locator('#cancelBtn').count() == 0}
    actual('Đơn đã hủy: ' + ', '.join(f'{k} {"✓" if v else "✗"}' for k, v in checks.items()), cus.page)
    assert all(checks.values())


@pytest.mark.tc('TC-TD-024')
def test_websocket_lost():
    pytest.skip('Bị chặn: prototype không có WebSocket/máy chủ để mô phỏng mất kết nối')
