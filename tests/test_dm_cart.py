"""Nhóm DM – chi tiết món, giỏ hàng và xác nhận đặt món (FR-DM-01 – 03; EP, BVA, DT, UC)."""
import pytest
from pages.customer import CustomerApp

QTY_RANGE = 'Số lượng phải từ 1 đến 10'
NOTE_MAX = 'Ghi chú tối đa 100 ký tự'
ORDER_MAX = 'Mỗi đơn hàng tối đa 20 ly'
SESSION_EXPIRED = 'Phiên đặt món đã hết hạn, vui lòng quét lại mã QR tại bàn'
# Mã món trong prototype
CF_DEN, CF_SUA, BAC_XIU, CF_MUOI, CF_COT_DUA = 'MON01', 'MON02', 'MON03', 'MON04', 'MON05'
TRA_DAO, TRA_VAI, TS_DAU, MATCHA_DX = 'MON06', 'MON07', 'MON11', 'MON15'


@pytest.fixture
def cus(sim):
    return CustomerApp(sim).scan_table('B05')


def subtotal(cus):
    return cus.page.evaluate("""() => { const s = App.getSession(), db = App.readDB();
        return s.cart.reduce((a, l) => a + App.menuItem(db, l.itemId).prices[l.size] * l.qty, 0); }""")


def cups(cus):
    return sum(l['qty'] for l in cus.cart())


def fill_cart(cus, lines):
    """Tiền điều kiện: đưa các dòng món (mã, size, SL, ghi chú) vào giỏ qua giao diện."""
    for item, size, qty, *note in lines:
        cus.add_item(item, size, qty, note[0] if note else None)


@pytest.mark.smoke
@pytest.mark.tc('TC-DM-001')
def test_add_valid_item(cus, actual):
    t = cus.add_item(TS_DAU, 'M', 2, 'Ít ngọt, ít đá')
    c = cus.cart()
    actual(f'Thông báo "{"; ".join(t)}"; giỏ {[(l["itemId"], l["size"], l["qty"], l["note"]) for l in c]}; tạm tính {subtotal(cus):,}đ', cus.page)
    assert 'Đã thêm 2 Trà sữa dâu (M) vào giỏ' in t
    assert len(c) == 1 and c[0]['qty'] == 2 and c[0]['note'] == 'Ít ngọt, ít đá' and subtotal(cus) == 70000


@pytest.mark.parametrize('qty, accepted, total', [
    pytest.param(11, False, 0, id='TC-DM-002'),
    pytest.param(0, False, 0, id='TC-DM-003'),
    pytest.param(1, True, 35000, id='TC-DM-004'),
    pytest.param(9, True, 315000, id='TC-DM-005'),
    pytest.param(10, True, 350000, id='TC-DM-006'),
])
def test_quantity_boundary(cus, actual, qty, accepted, total):
    t = cus.add_item(TS_DAU, 'M', qty)
    actual(f'SL = {qty}: "{"; ".join(t)}"; giỏ {cups(cus)} ly, tạm tính {subtotal(cus):,}đ', cus.page)
    if accepted:
        assert f'Đã thêm {qty} Trà sữa dâu (M) vào giỏ' in t and cups(cus) == qty and subtotal(cus) == total
    else:
        assert QTY_RANGE in t and cups(cus) == 0


@pytest.mark.parametrize('item, length, accepted, price', [
    pytest.param(BAC_XIU, 99, True, 31000, id='TC-DM-007'),
    pytest.param(CF_SUA, 100, True, 29000, id='TC-DM-008'),
    pytest.param(CF_MUOI, 101, False, 0, id='TC-DM-009'),
])
def test_note_length_boundary(cus, actual, item, length, accepted, price):
    note = ('Ít ngọt, ít đá, để riêng ống hút giúp mình. ' * 4)[:length - 1] + '.'
    t = cus.add_item(item, 'M', 1, note)
    c = cus.cart()
    actual(f'Ghi chú {len(note)} ký tự: "{"; ".join(t)}"; giỏ {len(c)} dòng' + (f', lưu {len(c[0]["note"])} ký tự' if c else ''), cus.page)
    if accepted:
        assert len(c) == 1 and c[0]['note'] == note and subtotal(cus) == price
    else:
        assert NOTE_MAX in t and len(c) == 0


@pytest.mark.tc('TC-DM-010')
def test_cart_19_cups(cus, actual):
    fill_cart(cus, [(TRA_DAO, 'M', 10)])
    t = cus.add_item(MATCHA_DX, 'M', 9)
    actual(f'Giỏ 10 Trà đào + thêm 9 Matcha đá xay: "{"; ".join(t)}"; {cups(cus)}/20 ly, tạm tính {subtotal(cus):,}đ', cus.page)
    assert cups(cus) == 19 and subtotal(cus) == 783000


@pytest.mark.tc('TC-DM-011')
def test_cart_exactly_20_cups(cus, actual):
    fill_cart(cus, [(TRA_DAO, 'M', 10), (MATCHA_DX, 'M', 9)])
    cus.go('cart')
    cus.cart_row(MATCHA_DX).locator('[data-q="1"]').click(); cus.sim.settle(300)
    actual(f'Tăng Matcha đá xay 9 → 10 trong giỏ: {cups(cus)}/20 ly, tạm tính {subtotal(cus):,}đ', cus.page)
    assert cups(cus) == 20 and subtotal(cus) == 830000


@pytest.mark.tc('TC-DM-012')
def test_cart_over_20_cups(cus, actual):
    fill_cart(cus, [(TS_DAU, 'M', 10), (BAC_XIU, 'M', 10)])
    t = cus.add_item(TRA_DAO, 'S', 1)
    actual(f'Giỏ 20 ly, thêm 1 Trà đào S: "{"; ".join(t)}"; giỏ còn {cups(cus)} ly', cus.page)
    assert ORDER_MAX in t and cups(cus) == 20


@pytest.mark.tc('TC-DM-013')
def test_item_detail_three_sizes(cus, actual):
    cus.open_detail(CF_MUOI)
    sheet = cus.page.inner_text('.sheet')
    prices = cus.page.eval_on_selector_all('.sheet .size-opt small', 'els => els.map(e => e.textContent)')
    actual(f'Chi tiết Cà phê muối: giá S/M/L = {prices}', cus.page)
    assert 'Cà phê muối' in sheet and 'Cà phê sữa phủ lớp kem muối' in sheet
    assert prices == ['32.000đ', '36.000đ', '40.000đ']


@pytest.mark.tc('TC-DM-014')
def test_add_item_just_sold_out(cus, actual):
    cus.set_available([CF_COT_DUA], True)
    cus.open_detail(CF_COT_DUA)                     # khách đang mở chi tiết món
    cus.set_available([CF_COT_DUA], False)          # quản lý vừa chuyển món sang "Hết hàng"
    cus.page.evaluate('window.__toasts.splice(0)')
    cus.page.click('#addBtn'); cus.sim.settle(300)
    t = cus.toasts()
    actual(f'Bấm "Thêm vào giỏ" sau khi món vừa hết hàng: "{"; ".join(t)}"; giỏ {len(cus.cart())} dòng', cus.page)
    assert 'Món Cà phê cốt dừa vừa hết hàng, vui lòng chọn món khác' in t and not cus.cart()


@pytest.mark.tc('TC-DM-015')
def test_add_item_invalid_size_business_layer(cus, actual):
    """Kiểm thử ở tầng nghiệp vụ (hàm App.addToCart thay cho API-DM-01) vì giao diện chỉ cho chọn S/M/L."""
    r1 = cus.page.evaluate(f"App.addToCart('{TS_DAU}', 'XL', 1, '')")
    r2 = cus.page.evaluate(f"App.addToCart('{TS_DAU}', '', 1, '')")
    actual(f'size "XL" → {r1}; size rỗng → {r2}; giỏ {len(cus.cart())} dòng')
    assert not r1['ok'] and not r2['ok'] and not cus.cart()


@pytest.fixture
def cart3(cus):
    fill_cart(cus, [(CF_DEN, 'S', 2), (BAC_XIU, 'M', 1), (CF_MUOI, 'L', 1)])
    cus.go('cart')
    return cus


@pytest.mark.tc('TC-DM-016')
def test_view_cart_totals(cart3, actual):
    cus = cart3
    lines = cus.page.eval_on_selector_all('.cart-line', 'els => els.map(e => e.querySelector("b.mono").textContent)')
    body = cus.text()
    actual(f'Giỏ: thành tiền từng dòng {lines}; {cups(cus)}/20 ly; tạm tính {subtotal(cus):,}đ', cus.page)
    assert lines == ['44.000đ', '31.000đ', '40.000đ'] and '4/20 ly' in body and subtotal(cus) == 115000


@pytest.mark.tc('TC-DM-017')
def test_update_cart_line(cart3, actual):
    cus = cart3
    row = cus.cart_row(BAC_XIU)
    row.locator('[data-size="L"]').click(); cus.sim.settle(300)
    cus.cart_row(BAC_XIU).locator('[data-q="1"]').click(); cus.sim.settle(300)
    cus.cart_row(BAC_XIU).locator('[data-note]').click(); cus.sim.settle(200)
    cus.page.fill('#noteEdit', 'ít đá'); cus.page.click('.modal-back [data-ok]'); cus.sim.settle(300)
    line = next(l for l in cus.cart() if l['itemId'] == BAC_XIU)
    actual(f'Bạc xỉu → size {line["size"]}, SL {line["qty"]}, ghi chú "{line["note"]}"; {cups(cus)}/20 ly; tạm tính {subtotal(cus):,}đ', cus.page)
    assert (line['size'], line['qty'], line['note']) == ('L', 2, 'ít đá') and cups(cus) == 5 and subtotal(cus) == 154000


@pytest.mark.tc('TC-DM-018')
def test_update_cart_line_qty_11(cus, actual):
    fill_cart(cus, [(BAC_XIU, 'L', 10, 'ít đá')])
    cus.go('cart')
    plus_disabled = cus.cart_row(BAC_XIU).locator('[data-q="1"]').is_disabled()
    inp = cus.cart_row(BAC_XIU).locator('[data-qinput]')
    inp.fill('11'); inp.dispatch_event('change'); cus.sim.settle(300)
    t = cus.toasts()
    line = cus.cart()[0]
    actual(f'Nút "+" {"bị khóa" if plus_disabled else "bật"} ở SL 10; nhập 11 → "{"; ".join(t)}"; SL giữ {line["qty"]}; tạm tính {subtotal(cus):,}đ', cus.page)
    assert plus_disabled and QTY_RANGE in t and line['qty'] == 10 and subtotal(cus) == 350000


@pytest.mark.tc('TC-DM-019')
def test_remove_one_line(cus, actual):
    fill_cart(cus, [(CF_DEN, 'S', 2), (BAC_XIU, 'L', 2, 'ít đá'), (CF_MUOI, 'L', 1)])
    cus.go('cart')
    cus.cart_row(BAC_XIU).locator('[data-del]').click(); cus.sim.settle(200)
    cus.confirm_dialog()
    c = cus.cart()
    actual(f'Xóa Bạc xỉu: giỏ còn {[(l["itemId"], l["size"], l["qty"]) for l in c]}; {cups(cus)}/20 ly; tạm tính {subtotal(cus):,}đ', cus.page)
    assert [l['itemId'] for l in c] == [CF_DEN, CF_MUOI] and cups(cus) == 3 and subtotal(cus) == 84000


@pytest.mark.tc('TC-DM-020')
def test_remove_last_line(cus, actual):
    fill_cart(cus, [(CF_DEN, 'M', 1)])
    cus.go('cart')
    cus.cart_row(CF_DEN).locator('[data-del]').click(); cus.sim.settle(200)
    cus.confirm_dialog()
    cus.go('cart')
    body = cus.text()
    place = cus.page.locator('#placeBtn').count()
    actual(f'Xóa món cuối: {"hiện" if "Giỏ hàng trống" in body else "không hiện"} "Giỏ hàng trống"; nút xác nhận đặt món: {place}', cus.page)
    assert not cus.cart() and 'Giỏ hàng trống' in body and place == 0 and 'Xem thực đơn' in body


@pytest.mark.tc('TC-DM-021')
def test_update_missing_line_business_layer(cus, actual):
    """Kiểm thử ở tầng nghiệp vụ (App.updateCartLine / App.removeCartLine) vì giao diện chỉ hiện các dòng đang có."""
    fill_cart(cus, [(TS_DAU, 'M', 1)])
    before = cus.cart()
    r = cus.page.evaluate("App.updateCartLine('KHONG_TON_TAI', {qty: 2})")
    cus.page.evaluate("App.removeCartLine('KHONG_TON_TAI')")
    after = cus.cart()
    actual(f'Cập nhật dòng không tồn tại → {r}; xóa dòng không tồn tại → giỏ {len(after)} dòng, không đổi')
    assert not r['ok'] and after == before


@pytest.mark.smoke
@pytest.mark.tc('TC-DM-022')
def test_place_order_guest(cus, actual):
    fill_cart(cus, [(TS_DAU, 'M', 2)])
    code = cus.place_order()
    o = cus.sim.order(code)
    actual(f'Tạo đơn {code}: {o["status"]}, bàn {o["table"]}, thành viên {o.get("memberPhone")}, tổng {o["total"]:,}đ; màn hình {cus.page.evaluate("location.hash")}', cus.page)
    assert o['status'] == 'CHO_THANH_TOAN' and o['table'] == 'B05' and not o.get('memberPhone') and o['total'] == 70000
    assert cus.page.evaluate('location.hash') == f'#/pay/{code}'


@pytest.mark.tc('TC-DM-023')
def test_place_order_member(cus, actual):
    cus.login('0348123928')
    fill_cart(cus, [(TRA_VAI, 'M', 2)])
    code = cus.place_order()
    o = cus.sim.order(code)
    actual(f'Thành viên đặt đơn {code}: {o["status"]}, thành viên {o.get("memberPhone")}, tổng {o["total"]:,}đ, {sum(l["qty"] for l in o["lines"])} ly', cus.page)
    assert o['status'] == 'CHO_THANH_TOAN' and o.get('memberPhone') == '0348123928' and o['total'] == 68000
    assert cus.page.evaluate('location.hash') == f'#/pay/{code}'


@pytest.mark.tc('TC-DM-024')
def test_place_order_empty_cart(cus, actual):
    cus.go('cart')
    body = cus.text()
    r = cus.page.evaluate('App.placeOrder()')
    n = len(cus.sim.db()['orders'])
    actual(f'Giỏ trống: "{"Giỏ hàng trống" if "Giỏ hàng trống" in body else body[:60]}", nút xác nhận: {cus.page.locator("#placeBtn").count()}; gọi tạo đơn → {r}')
    assert 'Giỏ hàng trống' in body and cus.page.locator('#placeBtn').count() == 0 and not r['ok']


@pytest.mark.parametrize('sold_out, message', [
    pytest.param([MATCHA_DX], 'Món Matcha đá xay vừa hết hàng, vui lòng chọn món khác', id='TC-DM-025'),
    pytest.param([MATCHA_DX, TS_DAU], 'Một số món trong giỏ đã hết hàng, vui lòng xóa hoặc thay món khác', id='TC-DM-026'),
])
def test_place_order_with_sold_out(cus, actual, sold_out, message):
    fill_cart(cus, [(TS_DAU, 'M', 1), (MATCHA_DX, 'M', 1)])
    cus.go('cart')
    n0 = len(cus.sim.db()['orders'])
    cus.set_available(sold_out, False)                 # quản lý chuyển món sang "Hết hàng" trước khi khách xác nhận
    cus.page.click('#placeBtn'); cus.sim.settle(300)
    t = cus.toasts()
    badges = cus.page.locator('.cart-line .badge-red').count()
    actual(f'Xác nhận khi {len(sold_out)} món vừa hết hàng: "{"; ".join(t)}"; {badges} món gắn nhãn "Hết hàng"; giỏ giữ {cups(cus)} ly, tạm tính {subtotal(cus):,}đ', cus.page)
    assert message in t and badges == len(sold_out) and cups(cus) == 2 and len(cus.sim.db()['orders']) == n0


@pytest.mark.tc('TC-DM-027')
def test_place_order_session_expired(cus, actual):
    fill_cart(cus, [(TS_DAU, 'M', 1)])
    cus.go('cart')
    n0 = len(cus.sim.db()['orders'])
    sim = cus.sim
    sim.set_time(cus.session()['startedAt'] + (120 * 60 + 1) * 1000)
    cus.page.click('#placeBtn'); sim.settle(300)
    if cus.page.locator('.modal [data-ok]').count():
        cus.page.click('.modal [data-ok]'); sim.settle(300)
    t = cus.toasts(); body = cus.text()
    msg = any(SESSION_EXPIRED in x for x in t) or 'Phiên đặt món đã hết hạn' in body
    actual(f'Xác nhận đặt món lúc 120:01: {"; ".join(t) or "màn hình phiên hết hạn"}; số đơn mới {len(sim.db()["orders"]) - n0}', cus.page)
    assert msg and len(sim.db()['orders']) == n0
