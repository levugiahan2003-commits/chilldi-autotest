"""Nhóm KM – tích ly Mua 8 tặng 1 và hạn dùng phiếu quà (FR-KM-02, FR-KM-05; BVA)."""
import pytest
from pages.customer import CustomerApp
from pages.staff import StaffApp
from data.test_data import KM_ACCUMULATE, KM_VOUCHER_EXPIRY

PHONE = '0988888888'
DAY = 86400000


@pytest.mark.parametrize('cups_before, lines, cups_after, new_vouchers', KM_ACCUMULATE)
def test_accumulate_cups(sim, actual, cups_before, lines, cups_after, new_vouchers):
    cus = CustomerApp(sim).scan_table()
    staff = StaffApp(sim)
    cus.login(PHONE)
    sim.patch_db(f"db.members['{PHONE}'].cups = {cups_before}")          # tiền điều kiện: số ly trên thẻ
    items = ['MON02', 'MON03']
    for i, q in enumerate(lines):
        cus.add_item(items[i], 'M', q)
    code = cus.place_order()
    cus.choose('CK')
    cus.bank_transfer('exact')
    staff.barista_start_done(code)
    staff.hand_over(code)
    cus.open_member()
    db = sim.db()
    o = sim.order(code)
    vs = [v for v in db['vouchers'] if v['phone'] == PHONE]
    count = cus.page.locator('.mc-count').inner_text().replace('\n', '')
    actual(f'Thẻ {cups_before} ly, đơn {code} {sum(lines)} ly → earnedCups {o.get("cupsEarned")}; màn hình "{count}"; '
           f'{len(vs)} phiếu mới ({", ".join(v["status"] for v in vs) or "không có"})', cus.page)
    assert o['status'] == 'DA_NHAN' and o['cupsEarned'] == sum(lines)
    assert db['members'][PHONE]['cups'] == cups_after and count.startswith(f'{cups_after}/8')
    assert len(vs) == new_vouchers and all(v['status'] == 'KHA_DUNG' for v in vs)
    assert len({v['id'] for v in vs}) == len(vs)


@pytest.mark.parametrize('offset_s, applicable', KM_VOUCHER_EXPIRY)
def test_voucher_expiry(sim, actual, offset_s, applicable):
    cus = CustomerApp(sim).scan_table()
    cus.login(PHONE)
    now = sim.now()
    created, expires = now - 15 * DAY, now + 60000   # V001 hết hạn sau 1 phút kể từ thời điểm hiện tại
    sim.patch_db(f"db.vouchers.push({{id: 'V001', phone: '{PHONE}', status: 'KHA_DUNG', createdAt: {created}, expiresAt: {expires},"
                 f" source: 'Dữ liệu kiểm thử', heldBy: null, usedBy: null}})")
    code = cus.new_order('MON02', 'M')
    sim.set_time(expires + offset_s * 1000)
    t = cus.apply_voucher('V001', 'MON06', 'L')
    o = sim.order(code)
    v = next(x for x in sim.db()['vouchers'] if x['id'] == 'V001')
    applied = bool(o.get('gift'))
    actual(f'Áp dụng V001 lúc hết hạn {offset_s:+d} giây: {"; ".join(t) if t is not None else "phiếu không hiển thị"}; '
           f'phiếu {v["status"]}; đơn {"có" if applied else "không có"} ly tặng', cus.page)
    assert applied == applicable
    if applicable:
        assert v['status'] == 'DANG_GIU'
    else:
        assert t is None or any('Phiếu quà đã hết hạn' in s for s in t)


# ---------------------------------------------------------------------------
# Các test case KM còn lại: điều kiện tích ly và vòng đời phiếu quà
# ---------------------------------------------------------------------------
MIN = 60000
BAC_XIU, TRA_DAO, CF_SUA = 'MON03', 'MON06', 'MON02'


def deliver(sim, cus, staff, code, method='CK'):
    """Thanh toán và giao đơn: chuyển khoản đủ tiền → pha chế → thu ngân bấm "Đã giao"."""
    cus.choose(method)
    if method == 'CK':
        cus.bank_transfer('exact')
    staff.barista_start_done(code)
    staff.hand_over(code)


def add_voucher(sim, phone, vid='V001', status='KHA_DUNG', held_by=None, used_by=None):
    now = sim.now()
    sim.patch_db(f"db.vouchers.push({{id: '{vid}', phone: '{phone}', status: '{status}', createdAt: {now - DAY}, expiresAt: {now + 14 * DAY},"
                 f" source: 'Dữ liệu kiểm thử', heldBy: {repr(held_by) if held_by else 'null'}, usedBy: {repr(used_by) if used_by else 'null'}}})")


def voucher(sim, vid):
    return next(v for v in sim.db()['vouchers'] if v['id'] == vid)


@pytest.fixture
def km(sim):
    return CustomerApp(sim).scan_table(), StaffApp(sim)


@pytest.mark.tc('TC-KM-001')
def test_accumulate_different_items(sim, km, actual):
    cus, staff = km
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 0")
    cus.add_item(BAC_XIU, 'S'); cus.add_item(TRA_DAO, 'L')
    code = cus.place_order(); deliver(sim, cus, staff, code)
    o = sim.order(code)
    actual(f'Đơn {code} (Bạc xỉu S + Trà đào L) → earnedCups {o.get("cupsEarned")}; thẻ {sim.db()["members"][PHONE]["cups"]}/8')
    assert o['cupsEarned'] == 2 and sim.db()['members'][PHONE]['cups'] == 2


@pytest.mark.tc('TC-KM-002')
def test_guest_order_not_credited(sim, km, actual):
    cus, staff = km
    code = cus.new_order(CF_SUA, 'M', 2); deliver(sim, cus, staff, code)
    o = sim.order(code)
    actual(f'Đơn khách vãng lai {code}: {o["status"]}, tích ly: {o.get("loyaltyCredited")}, phiếu tạo: {o.get("vouchersCreated")}')
    assert o['status'] == 'DA_NHAN' and not o.get('loyaltyCredited') and not o.get('vouchersCreated')


@pytest.mark.tc('TC-KM-003')
def test_login_after_order_not_credited(sim, km, actual):
    cus, staff = km
    code = cus.new_order(CF_SUA, 'M', 2)                 # đặt đơn khi chưa đăng nhập
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 3")
    cus.go(f'pay/{code}')
    deliver(sim, cus, staff, code)
    o = sim.order(code)
    actual(f'Đặt đơn {code} trước, đăng nhập sau: thành viên của đơn = {o.get("memberPhone")}; thẻ {sim.db()["members"][PHONE]["cups"]}/8')
    assert not o.get('memberPhone') and sim.db()['members'][PHONE]['cups'] == 3


@pytest.mark.tc('TC-KM-004')
def test_not_credited_before_handover(sim, km, actual):
    cus, staff = km
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 0")
    code = cus.new_order(CF_SUA, 'M', 2); cus.choose('CK'); cus.bank_transfer('exact')
    staff.barista_start_done(code)                          # món đã sẵn sàng nhưng chưa giao
    o = sim.order(code)
    actual(f'Đơn {code} ở {o["status"]}, chưa bàn giao: thẻ {sim.db()["members"][PHONE]["cups"]}/8')
    assert o['status'] == 'HOAN_THANH' and sim.db()['members'][PHONE]['cups'] == 0 and not o.get('loyaltyCredited')


@pytest.mark.tc('TC-KM-005')
def test_cancelled_order_not_credited(sim, km, actual):
    cus, staff = km
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 0")
    code = cus.new_order(CF_SUA, 'M', 2)
    cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    r = staff.page.evaluate(f"App.cashierHandOver('{code}')")
    actual(f'Đơn {code} đã hủy: giao món → {r}; thẻ {sim.db()["members"][PHONE]["cups"]}/8')
    assert sim.order(code)['status'] == 'DA_HUY' and not r['ok'] and sim.db()['members'][PHONE]['cups'] == 0


@pytest.mark.tc('TC-KM-006')
def test_gift_cup_not_credited(sim, km, actual):
    cus, staff = km
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 0")
    add_voucher(sim, PHONE)
    code = cus.new_order(CF_SUA, 'M', 2)
    cus.apply_voucher('V001', TRA_DAO, 'M')
    deliver(sim, cus, staff, code)
    o = sim.order(code)
    actual(f'Đơn {code}: {sum(l["qty"] for l in o["lines"])} ly (1 ly tặng) → earnedCups {o.get("cupsEarned")}; thẻ {sim.db()["members"][PHONE]["cups"]}/8')
    assert o['cupsEarned'] == 2 and sim.db()['members'][PHONE]['cups'] == 2


@pytest.mark.tc('TC-KM-013')
def test_no_double_credit(sim, km, actual):
    """Gửi lại sự kiện tích lũy bằng cách gọi lại bước bàn giao ở tầng nghiệp vụ (App.cashierHandOver)."""
    cus, staff = km
    cus.login(PHONE); sim.patch_db(f"db.members['{PHONE}'].cups = 7")
    code = cus.new_order(CF_SUA, 'M', 1); deliver(sim, cus, staff, code)
    before = (sim.db()['members'][PHONE]['cups'], len([v for v in sim.db()['vouchers'] if v['phone'] == PHONE]))
    r = staff.page.evaluate(f"App.cashierHandOver('{code}')")
    after = (sim.db()['members'][PHONE]['cups'], len([v for v in sim.db()['vouchers'] if v['phone'] == PHONE]))
    actual(f'Sau lần giao đầu: thẻ {before[0]}/8, {before[1]} phiếu; gửi lại → {r}; thẻ {after[0]}/8, {after[1]} phiếu')
    assert before == (0, 1) and after == before and not r['ok']


@pytest.mark.tc('TC-KM-014')
def test_guest_cannot_apply_voucher(sim, km, actual):
    cus, _ = km
    add_voucher(sim, PHONE)
    code = cus.new_order(BAC_XIU, 'S')
    block = cus.page.locator('input[name="voucher"]').count()
    r = cus.page.evaluate(f"App.applyVoucher('{code}', 'V001', '{TRA_DAO}', 'L')")
    actual(f'Đơn khách vãng lai: {block} phiếu để chọn; gọi áp dụng V001 → {r}; phiếu {voucher(sim, "V001")["status"]}', cus.page)
    assert block == 0 and not r['ok'] and voucher(sim, 'V001')['status'] == 'KHA_DUNG' and not sim.order(code).get('gift')


@pytest.mark.tc('TC-KM-015')
def test_no_available_voucher(sim, km, actual):
    cus, _ = km
    cus.login('0966555444')
    code = cus.new_order(BAC_XIU, 'S')
    body = cus.text()
    actual(f'Thành viên không có phiếu: "{"Bạn chưa có phiếu quà" if "Bạn chưa có phiếu quà" in body else "?"}"; vẫn chọn được phương thức thanh toán: {cus.page.locator("[data-method]").count() == 2}', cus.page)
    assert 'chưa có phiếu quà' in body and cus.page.locator('[data-method]').count() == 2 and sim.order(code)['total'] == 27000


@pytest.mark.parametrize('lines, gift_item', [
    pytest.param([(BAC_XIU, 'S', 1), (TRA_DAO, 'L', 1)], TRA_DAO, id='TC-KM-016'),
    pytest.param([(TRA_DAO, 'L', 3)], TRA_DAO, id='TC-KM-017'),
])
def test_voucher_adds_free_cup(sim, km, actual, lines, gift_item):
    """Quy tắc nhóm chốt ngày 25/12 (theo SDD mục 3.6): phiếu quà tặng thêm 1 ly 0đ do khách chọn,
    không giảm giá các món đang mua; số tiền phải trả giữ nguyên."""
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    for it, sz, q in lines:
        cus.add_item(it, sz, q)
    code = cus.place_order()
    before = sim.order(code)['total']
    cus.apply_voucher('V001', gift_item, 'L')
    o = sim.order(code)
    gift = [l for l in o['lines'] if l.get('isGift')]
    bought = sum(q for _, _, q in lines)
    actual(f'Áp V001, chọn Trà đào L: thêm {len(gift)} dòng ly tặng ({gift[0]["qty"] if gift else 0} ly, {gift[0]["unitPrice"] if gift else "-"}đ); '
           f'phải trả {before:,}đ → {o["total"]:,}đ;'.replace(',', '.') + f' {bought} ly mua + {sum(l["qty"] for l in gift)} ly tặng; phiếu {voucher(sim, "V001")["status"]}', cus.page)
    assert len(gift) == 1 and gift[0]['qty'] == 1 and gift[0]['unitPrice'] == 0 and gift[0]['itemId'] == gift_item
    assert o['total'] == before and voucher(sim, 'V001')['status'] == 'DANG_GIU'


@pytest.mark.tc('TC-KM-018')
def test_second_voucher_refused(sim, km, actual):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE, 'V001'); add_voucher(sim, PHONE, 'V002')
    code = cus.new_order(BAC_XIU, 'S')
    cus.apply_voucher('V001', TRA_DAO, 'L')
    r = cus.page.evaluate(f"App.applyVoucher('{code}', 'V002', '{TRA_DAO}', 'M')")
    has_v2 = cus.page.locator('input[name="voucher"][value="V002"]:not([disabled])').count()
    actual(f'Đã áp V001; thử áp thêm V002 → {r}; V001 {voucher(sim, "V001")["status"]}, V002 {voucher(sim, "V002")["status"]}', cus.page)
    assert not r['ok'] and r['msg'] == 'Mỗi đơn hàng chỉ được dùng 1 phiếu quà'
    assert voucher(sim, 'V001')['status'] == 'DANG_GIU' and voucher(sim, 'V002')['status'] == 'KHA_DUNG'


@pytest.mark.parametrize('owner, status, held, used', [
    pytest.param('0912345678', 'KHA_DUNG', None, None, id='TC-KM-019'),
    pytest.param(PHONE, 'DANG_GIU', 'DH0001', None, id='TC-KM-020'),
    pytest.param(PHONE, 'DA_SU_DUNG', None, 'DH0001', id='TC-KM-021'),
])
def test_voucher_not_usable(sim, km, actual, owner, status, held, used):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, owner, 'V009', status, held, used)
    code = cus.new_order(BAC_XIU, 'S')
    shown = cus.page.locator('input[name="voucher"][value="V009"]:not([disabled])').count()
    r = cus.page.evaluate(f"App.applyVoucher('{code}', 'V009', '{TRA_DAO}', 'L')")
    v = voucher(sim, 'V009')
    actual(f'Phiếu V009 ({status}, của {owner}): chọn được trên màn hình = {bool(shown)}; áp dụng → {r}; phiếu giữ {v["status"]}', cus.page)
    assert not r['ok'] and v['status'] == status and not sim.order(code).get('gift')


@pytest.mark.tc('TC-KM-022')
def test_gift_item_sold_out(sim, km, actual):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    cus.set_available([TRA_DAO], False)
    code = cus.new_order(BAC_XIU, 'S')
    opt_disabled = cus.page.locator(f'#giftItem option[value="{TRA_DAO}"]').get_attribute('disabled') is not None
    r = cus.page.evaluate(f"App.applyVoucher('{code}', 'V001', '{TRA_DAO}', 'L')")
    actual(f'Trà đào hết hàng: lựa chọn bị khóa trên màn hình = {opt_disabled}; áp dụng → {r}; phiếu {voucher(sim, "V001")["status"]}', cus.page)
    assert opt_disabled and not r['ok'] and 'hết hàng' in r['msg'] and voucher(sim, 'V001')['status'] == 'KHA_DUNG'


@pytest.mark.tc('TC-KM-026')
def test_remove_held_voucher(sim, km, actual):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    code = cus.new_order(BAC_XIU, 'S')
    cus.apply_voucher('V001', TRA_DAO, 'L')
    cus.page.click('#removeV'); sim.settle(400)
    o = sim.order(code); v = voucher(sim, 'V001')
    actual(f'Gỡ phiếu: V001 {v["status"]}, giữ cho đơn {v.get("heldBy")}; đơn còn ly tặng: {bool(o.get("gift"))}; phải trả {o["total"]:,}đ', cus.page)
    assert v['status'] == 'KHA_DUNG' and not v.get('heldBy') and not o.get('gift') and o['total'] == 27000


@pytest.mark.tc('TC-KM-027')
def test_cancel_releases_voucher(sim, km, actual):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    code = cus.new_order(BAC_XIU, 'S')
    cus.apply_voucher('V001', TRA_DAO, 'L')
    cus.page.click('#cancelBtn'); sim.settle(300); cus.confirm_dialog()
    v = voucher(sim, 'V001')
    actual(f'Hủy đơn chưa thanh toán: đơn {sim.order(code)["status"]}; V001 {v["status"]}, giữ cho {v.get("heldBy")}', cus.page)
    assert sim.order(code)['status'] == 'DA_HUY' and v['status'] == 'KHA_DUNG' and not v.get('heldBy')


@pytest.mark.tc('TC-KM-028')
def test_voucher_used_after_payment(sim, km, actual):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    code = cus.new_order(BAC_XIU, 'S')
    cus.apply_voucher('V001', TRA_DAO, 'L')
    cus.choose('CK'); r = cus.bank_transfer('exact')
    v = voucher(sim, 'V001')
    actual(f'Chuyển khoản thành công: "{r}"; đơn {sim.order(code)["status"]}; V001 {v["status"]}, dùng cho {v.get("usedBy")}', cus.page)
    assert sim.order(code)['status'] == 'CHO_PHA_CHE' and v['status'] == 'DA_SU_DUNG' and v.get('usedBy') == code


@pytest.mark.parametrize('case', [
    pytest.param('failed', id='TC-KM-029'),
    pytest.param('qr_timeout', id='TC-KM-030'),
    pytest.param('cash_timeout', id='TC-KM-031'),
])
def test_voucher_released_on_payment_failure(sim, km, actual, case):
    cus, _ = km
    cus.login(PHONE); add_voucher(sim, PHONE)
    code = cus.new_order(BAC_XIU, 'S')
    cus.apply_voucher('V001', TRA_DAO, 'L')
    if case == 'failed':                                  # bảng mô phỏng không có "giao dịch thất bại": dùng chuyển thiếu tiền
        cus.choose('CK'); cus.bank_transfer('under')
    elif case == 'qr_timeout':
        cus.choose('CK'); sim.set_time(sim.order(code)['qrShownAt'] + 11 * MIN, hold=False)
    else:
        cus.choose('TM'); sim.set_time(sim.order(code)['cashChosenAt'] + 11 * MIN, hold=False)
    o = sim.order(code); v = voucher(sim, 'V001')
    expected = 'DA_HUY' if case == 'cash_timeout' else 'TT_THAT_BAI'
    actual(f'{case}: đơn {o["status"]}; V001 {v["status"]}, giữ cho {v.get("heldBy")}', cus.page)
    assert o['status'] == expected and v['status'] == 'KHA_DUNG' and not v.get('heldBy')
