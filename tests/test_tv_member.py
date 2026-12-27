"""Nhóm TV – đăng nhập thành viên bằng OTP, thẻ thành viên (FR-TV-01 – 03; EP, DT, ST, UC)."""
import pytest
from pages.customer import CustomerApp

PHONE = '0901234567'          # thành viên có sẵn trong dữ liệu mẫu
NEW_PHONE = '0977000111'
PHONE_INVALID = 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0'


@pytest.fixture
def cus(sim):
    return CustomerApp(sim).scan_table('B05')


def member(cus):
    return cus.page.evaluate('App.currentMember()')


@pytest.mark.tc('TC-TV-001')
def test_open_login_from_home(cus, actual):
    cus.go('home')
    cus.page.click('[data-go="member"]'); cus.sim.wait_for(cus.page, '#phoneInput')
    actual(f'Bấm "Đăng nhập thành viên" ở trang chủ → màn hình {cus.page.evaluate("location.hash")}, có ô nhập SĐT: {cus.page.locator("#phoneInput").count() == 1}', cus.page)
    assert cus.page.locator('#phoneForm #phoneInput').count() == 1


@pytest.mark.parametrize('phone', [
    pytest.param('09012abc67', id='TC-TV-005'),
    pytest.param('1901234567', id='TC-TV-006'),
    pytest.param('', id='TC-TV-007'),
])
def test_phone_invalid_format(cus, actual, phone):
    cus.request_otp(phone)
    err = cus.page.inner_text('#phoneErr')
    actual(f'SĐT "{phone}": "{err}"; chuyển sang nhập OTP: {cus.page.locator("#otpForm").count() == 1}', cus.page)
    assert err == PHONE_INVALID and cus.page.locator('#otpForm').count() == 0


@pytest.mark.tc('TC-TV-008')
def test_invalid_phone_stays_guest(cus, actual):
    cus.request_otp('090123456')
    cus.add_item('MON02', 'M'); cus.go('cart')
    body = cus.text()
    actual(f'Sau khi nhập SĐT sai: thành viên hiện tại = {member(cus)}; giỏ hàng ghi "{"Khách vãng lai" if "Khách vãng lai" in body else "?"}"', cus.page)
    assert member(cus) is None and 'Khách vãng lai' in body


@pytest.mark.tc('TC-TV-009')
def test_otp_six_digits_to_right_phone(cus, actual):
    cus.request_otp(PHONE)
    code = cus.otp_on_screen()
    body = cus.text()
    st = cus.page.evaluate(f"App.otpState('{PHONE}')")
    actual(f'Mã hiển thị trong tin nhắn mô phỏng: {code}; gửi tới {PHONE}: {PHONE in body}', cus.page)
    assert code and code.isdigit() and len(code) == 6 and st['code'] == code and PHONE in body


@pytest.mark.tc('TC-TV-013')
def test_wrong_otp_first_time(cus, actual):
    cus.request_otp(PHONE)
    code = cus.otp_on_screen()
    cus.enter_otp('000000' if code != '000000' else '111111')
    t = cus.submit_otp()
    actual(f'Nhập sai lần 1: "{"; ".join(t)}"', cus.page)
    assert any('Mã OTP không đúng. Bạn còn 2 lần thử' in x for x in t) and member(cus) is None


@pytest.mark.tc('TC-TV-018')
def test_otp_non_digits(cus, actual):
    cus.request_otp(PHONE)
    cus.page.click('#otpBoxes input >> nth=0')
    cus.page.keyboard.type('12ab3!')
    cus.sim.settle(200)
    value = cus.page.evaluate("[...document.querySelectorAll('#otpBoxes input')].map(b => b.value).join('')")
    actual(f'Gõ "12ab3!": ô OTP nhận "{value}"; nút Xác nhận {"bị khóa" if cus.page.is_disabled("#verifyBtn") else "bật"}', cus.page)
    assert value.isdigit() and value == '123' and cus.page.is_disabled('#verifyBtn')


@pytest.mark.tc('TC-TV-022')
def test_old_code_after_resend(cus, actual):
    cus.request_otp(PHONE)
    old = cus.otp_on_screen()
    sent = cus.page.evaluate(f"App.otpState('{PHONE}').sentAt")
    cus.sim.set_time(sent + 61000, refresh=True)
    cus.resend_otp()
    new = cus.otp_on_screen()
    if new == old:
        pytest.skip('Mã mới trùng mã cũ (ngẫu nhiên), chạy lại test')
    cus.enter_otp(old)
    t = cus.submit_otp()
    actual(f'Mã cũ {old}, mã mới {new}; nhập mã cũ → "{"; ".join(t)}"', cus.page)
    assert member(cus) is None and any('không đúng' in x for x in t)


@pytest.mark.tc('TC-TV-026')
def test_reuse_verified_otp(cus, actual):
    cus.request_otp(PHONE)
    code = cus.otp_on_screen()
    cus.enter_otp(code); cus.submit_otp()
    cus.page.evaluate('App.logout()')
    r = cus.page.evaluate(f"App.verifyOtp('{PHONE}', '{code}')")
    actual(f'Dùng lại mã {code} đã xác thực → {r}')
    assert not r['ok'] and member(cus) is None


@pytest.mark.tc('TC-TV-027')
def test_otp_of_other_phone(cus, actual):
    cus.request_otp('0911111111')
    code_a = cus.otp_on_screen()
    cus.page.click('#changePhone'); cus.sim.settle(300)
    cus.page.fill('#phoneInput', '0922222222'); cus.page.click('#phoneForm .btn-primary'); cus.sim.settle(400)
    code_b = cus.otp_on_screen()
    if code_a == code_b:
        pytest.skip('Hai mã ngẫu nhiên trùng nhau, chạy lại test')
    cus.enter_otp(code_a)
    t = cus.submit_otp()
    actual(f'Nhập mã của 0911111111 ({code_a}) cho 0922222222: "{"; ".join(t)}"', cus.page)
    assert member(cus) is None and any('không đúng' in x for x in t)


@pytest.mark.parametrize('phone, msg, created', [
    pytest.param(NEW_PHONE, 'Đăng ký thành viên thành công', True, id='TC-TV-028'),
    pytest.param(PHONE, 'Đăng nhập thành công', False, id='TC-TV-029'),
])
def test_register_or_login(cus, actual, phone, msg, created):
    before = phone in cus.sim.db()['members']
    cus.request_otp(phone)
    cus.enter_otp(cus.otp_on_screen())
    t = cus.submit_otp()
    m = cus.sim.db()['members'].get(phone)
    actual(f'SĐT {phone} (đã có tài khoản: {before}): "{"; ".join(t)}"; thẻ {m["cups"] if m else "?"} ly', cus.page)
    assert any(msg in x for x in t) and member(cus) == phone and before != created
    if created:
        assert m['cups'] == 0


@pytest.mark.tc('TC-TV-030')
def test_failed_login_stays_guest(cus, actual):
    n0 = len(cus.sim.db()['members'])
    cus.request_otp(NEW_PHONE)
    code = cus.otp_on_screen()
    cus.enter_otp('000000' if code != '000000' else '111111')
    t = cus.submit_otp()
    cus.go('home'); cus.go('member')
    card = cus.page.locator('.mc-count').count()
    actual(f'Nhập sai OTP: "{"; ".join(t)}"; mở Thành viên: {"hiện thẻ" if card else "chưa có thẻ, yêu cầu đăng nhập"}; thành viên = {member(cus)}', cus.page)
    assert any('Bạn còn 2 lần thử' in x for x in t) and card == 0 and member(cus) is None and len(cus.sim.db()['members']) == n0


@pytest.mark.tc('TC-TV-031')
def test_login_without_password(cus, actual):
    cus.open_member()
    pw = cus.page.locator('input[type="password"]').count()
    actual(f'Màn hình đăng nhập: {pw} ô mật khẩu; chỉ có ô số điện thoại', cus.page)
    assert pw == 0 and cus.page.locator('#phoneInput').count() == 1


def seed_vouchers(sim, phone, ids):
    now = sim.now()
    js = ';'.join(f"db.vouchers.push({{id: '{v}', phone: '{phone}', status: '{st}', createdAt: {now - 86400000}, expiresAt: {now + 14 * 86400000}, source: 'Dữ liệu kiểm thử', heldBy: null, usedBy: {('null' if st != 'DA_SU_DUNG' else repr('DH0001'))}}})" for v, st in ids)
    sim.patch_db(js)


@pytest.mark.tc('TC-TV-033')
def test_open_card_logged_in(cus, actual):
    cus.login(PHONE)
    cus.sim.patch_db(f"db.members['{PHONE}'].cups = 5")
    seed_vouchers(cus.sim, PHONE, [('V-A1', 'KHA_DUNG')])
    cus.go('home'); cus.open_member()
    count = cus.page.inner_text('.mc-count').replace('\n', '')
    body = cus.text()
    actual(f'Thẻ thành viên: "{count}", phiếu V-A1 "Có thể dùng": {"V-A1" in body and "Có thể dùng" in body}', cus.page)
    assert count.startswith('5/8') and 'V-A1' in body and 'Có thể dùng' in body and PHONE in body


@pytest.mark.tc('TC-TV-037')
def test_voucher_detail(cus, actual):
    cus.login(PHONE)
    seed_vouchers(cus.sim, PHONE, [('V-A1', 'KHA_DUNG'), ('V-A2', 'DA_SU_DUNG')])
    cus.go('home'); cus.open_member()
    tickets = cus.page.eval_on_selector_all('.v-ticket', 'els => els.map(e => e.innerText.replace(/\\s+/g, " "))')
    actual(f'Phiếu quà hiển thị: {tickets}', cus.page)
    assert any('V-A1' in x and 'HSD' in x and 'Có thể dùng' in x for x in tickets)
    assert any('V-A2' in x and 'Đã sử dụng' in x for x in tickets)


@pytest.mark.tc('TC-TV-041')
def test_only_own_card(cus, actual):
    other = '0912345678'
    seed_vouchers(cus.sim, other, [('V-B1', 'KHA_DUNG')])
    cus.login(PHONE)
    seed_vouchers(cus.sim, PHONE, [('V-A1', 'KHA_DUNG')])
    cus.go('home'); cus.open_member()
    body = cus.text()
    actual(f'Thành viên {PHONE} mở thẻ: thấy V-A1: {"V-A1" in body}; thấy phiếu V-B1 của {other}: {"V-B1" in body}', cus.page)
    assert 'V-A1' in body and 'V-B1' not in body and other not in body


@pytest.mark.tc('TC-TV-042')
def test_logout(cus, actual):
    cus.login(PHONE)
    cus.go('home'); cus.open_member()
    cus.page.click('#logoutBtn'); cus.sim.settle(200); cus.confirm_dialog()
    t = cus.toasts()
    actual(f'Đăng xuất: "{"; ".join(t)}"; thành viên = {member(cus)}; về màn hình nhập SĐT: {cus.page.locator("#phoneInput").count() == 1}', cus.page)
    assert member(cus) is None and any('Đã đăng xuất' in x for x in t) and cus.page.locator('#phoneInput').count() == 1


@pytest.mark.tc('TC-TV-043')
def test_card_requires_login(cus, actual):
    cus.open_member()
    card = cus.page.locator('.mc-count, .v-ticket').count()
    actual(f'Khách chưa đăng nhập mở Thành viên: {card} phần tử thẻ/phiếu; hiển thị màn hình đăng nhập: {cus.page.locator("#phoneForm").count() == 1}', cus.page)
    assert card == 0 and cus.page.locator('#phoneForm').count() == 1
