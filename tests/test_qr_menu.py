"""Nhóm QR – quét mã QR, phiên bàn và xem menu (FR-QR-01, FR-QR-02)."""
import pytest
from pages.customer import CustomerApp

QR_INVALID = 'Mã QR không hợp lệ, vui lòng kiểm tra lại mã QR hoặc liên hệ nhân viên'
SESSION_EXPIRED = 'Phiên đặt món đã hết hạn'
MENU_FAIL = 'Không thể tải menu, vui lòng thử lại'


@pytest.mark.smoke
@pytest.mark.tc('TC-QR-001')
def test_scan_valid_qr(sim, actual):
    cus = CustomerApp(sim).scan_table('B01')
    s = cus.session()
    cus.go('menu')
    cards = cus.page.locator('.m-card').count()
    actual(f'Quét B01: mở phiên bàn {s["table"]}, thực đơn hiển thị {cards} món', cus.page)
    assert s and s['table'] == 'B01' and cards > 0


@pytest.mark.tc('TC-QR-002')
@pytest.mark.parametrize('ban', ['', 'BAN_01', 'B-01', 'ABC@%23', 'B00', 'B21', 'B99'])
def test_scan_invalid_qr(sim, actual, ban):
    cus = CustomerApp(sim)
    url = f'{sim.base_url}/customer.html' + (f'?ban={ban}' if ban else '')
    cus.page.goto(url); sim.settle(800)
    body = cus.text()
    s = cus.session()
    actual(f'ban="{ban}": {"hiện thông báo mã QR không hợp lệ" if QR_INVALID in body else "không có thông báo"}; phiên bàn: {s["table"] if s else "không mở"}', cus.page)
    assert QR_INVALID in body and not s


@pytest.mark.tc('TC-QR-003')
def test_scan_suspended_table():
    pytest.skip('Bị chặn: prototype không có chức năng thiết lập bàn tạm ngưng phục vụ')


@pytest.mark.tc('TC-QR-004')
def test_scan_session_open_error():
    pytest.skip('Bị chặn: prototype không có máy chủ/CSDL để mô phỏng lỗi ghi nhận phiên bàn')


@pytest.mark.tc('TC-QR-005')
def test_rescan_keeps_session(sim, actual):
    cus = CustomerApp(sim).scan_table('B01')
    cus.add_item('MON02', 'M')
    before = cus.session()
    sim.set_time(sim.now() + 30 * 60000, hold=False)
    cus.scan_table('B01')
    after = cus.session()
    actual(f'Quét lại sau 30 phút: phiên {before["id"]} → {after["id"]}; giỏ {len(after["cart"])} món', cus.page)
    assert after['id'] == before['id'] and len(after['cart']) == 1


@pytest.mark.tc('TC-QR-006')
def test_old_session_link_expired(sim, actual):
    cus = CustomerApp(sim).scan_table('B01')
    started = cus.session()['startedAt']
    sim.set_time(started + 121 * 60000, hold=False)
    cus.page.goto(f'{sim.base_url}/customer.html#/menu'); sim.settle(800)   # mở lại đường dẫn phiên cũ
    body = cus.text()
    actual(f'Mở lại đường dẫn sau 121 phút: {"hiện" if SESSION_EXPIRED in body else "không hiện"} "Phiên đặt món đã hết hạn"; '
           f'số món hiển thị {cus.page.locator(".m-card").count()}', cus.page)
    assert SESSION_EXPIRED in body and cus.page.locator('.m-card').count() == 0


@pytest.mark.smoke
@pytest.mark.tc('TC-QR-007')
def test_menu_with_valid_session(sim, actual):
    cus = CustomerApp(sim).scan_table('B05')
    cus.go('menu')
    cats = cus.page.locator('[data-cat]').count()
    n = cus.page.locator('.m-card').count()
    actual(f'Thực đơn bàn B05: {cats} nút danh mục (kể cả "Tất cả"), {n} món', cus.page)
    assert cats >= 2 and n > 0


@pytest.mark.tc('TC-QR-008')
def test_menu_all_items(sim, actual):
    cus = CustomerApp(sim).scan_table('B05')
    cus.go('menu')
    cus.page.click('[data-cat="ALL"]'); sim.settle(200)
    db = sim.db()
    n = cus.page.locator('.m-card').count()
    first = cus.page.locator('.m-card').first
    has_prices = first.locator('.m-prices span').count() == 3
    soldout_badges = cus.page.locator('.m-card .badge-soldout').count()
    actual(f'"Tất cả": {n}/{len(db["menu"])} món; mỗi món có tên, mô tả, giá S/M/L; {soldout_badges} món gắn nhãn "Hết hàng"', cus.page)
    assert n == len(db['menu']) and has_prices
    assert soldout_badges == sum(1 for m in db['menu'] if not m['available'])


@pytest.mark.tc('TC-QR-009')
def test_menu_one_category(sim, actual):
    cus = CustomerApp(sim).scan_table('B05')
    cus.go('menu')
    cat = next(c for c in sim.db()['categories'] if c['name'] == 'Trà sữa')
    cus.page.click(f'[data-cat="{cat["id"]}"]'); sim.settle(200)
    shown = cus.page.eval_on_selector_all('.m-card', 'els => els.map(e => e.dataset.id)')
    expected = [m['id'] for m in sim.db()['menu'] if m['cat'] == cat['id']]
    actual(f'Danh mục "Trà sữa": hiển thị {len(shown)} món {shown}', cus.page)
    assert sorted(shown) == sorted(expected)


@pytest.mark.tc('TC-QR-010')
def test_sold_out_item_cannot_be_chosen(sim, actual):
    cus = CustomerApp(sim).scan_table('B05')
    cus.set_available(['MON11'], False)                     # Trà sữa dâu hết nguyên liệu
    cus.go('menu')
    card = cus.page.locator('.m-card[data-id="MON11"]')
    badge = card.locator('.badge-soldout').count() == 1
    card.click(force=True); sim.settle(300)
    opened = cus.page.locator('.sheet-back').count() == 1
    t = cus.toasts()
    actual(f'Trà sữa dâu: {"có" if badge else "không có"} nhãn "Hết hàng"; bấm chọn → {"mở" if opened else "không mở"} chi tiết; thông báo: {"; ".join(t)}', cus.page)
    assert badge and not opened


@pytest.mark.tc('TC-QR-011')
def test_menu_load_failure(sim, actual):
    """Prototype có công tắc "lỗi tải menu" trong bảng Kiểm thử (cờ menuFail) để mô phỏng lỗi truy xuất dữ liệu."""
    cus = CustomerApp(sim).scan_table('B05')
    cus.set_flag('menuFail', True)
    cus.go('menu')
    body = cus.text()
    n = cus.page.locator('.m-card').count()
    retry = cus.page.locator('#retryMenu').count() == 1
    actual(f'Bật lỗi tải menu: {"hiện" if MENU_FAIL in body else "không hiện"} "{MENU_FAIL}"; {n} món hiển thị; '
           f'{"có" if retry else "không có"} nút "Thử lại"', cus.page)
    assert MENU_FAIL in body and n == 0 and retry


@pytest.mark.tc('TC-QR-012')
def test_category_all_sold_out(sim, actual):
    cus = CustomerApp(sim).scan_table('B05')
    cat = next(c for c in sim.db()['categories'] if c['name'] == 'Trà sữa')
    ids = [m['id'] for m in sim.db()['menu'] if m['cat'] == cat['id']]
    cus.set_available(ids, False)
    cus.go('menu')
    cus.page.click(f'[data-cat="{cat["id"]}"]'); sim.settle(200)
    n = cus.page.locator('.m-card').count()
    sold = cus.page.locator('.m-card.soldout').count()
    actual(f'Danh mục "Trà sữa" hết hàng toàn bộ: vẫn hiển thị {n} món, {sold} món nhãn "Hết hàng"', cus.page)
    assert n == len(ids) and sold == n
