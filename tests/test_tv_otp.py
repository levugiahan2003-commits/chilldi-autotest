"""Nhóm TV – đăng nhập thành viên bằng OTP (FR-TV-01, FR-TV-03; BVA, DT)."""
import pytest
from pages.customer import CustomerApp
from data.test_data import TV_PHONE, TV_OTP_TTL, TV_OTP_WRONG, TV_OTP_LEN, TV_RESEND, TV_SEND_LIMIT

PHONE = '0901234567'
PHONE_INVALID = 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0'
OTP_EXPIRED = 'Mã OTP đã hết hạn, vui lòng gửi lại mã mới'
TOO_MANY_SENDS = 'Bạn đã yêu cầu quá nhiều mã, vui lòng thử lại sau 15 phút'
LOGIN_OK = ('Đăng ký thành viên thành công', 'Đăng nhập thành công')


def otp_state(cus):
    return cus.page.evaluate(f"App.otpState('{PHONE}')")


@pytest.mark.parametrize('phone, valid', TV_PHONE)
def test_phone_length(sim, actual, phone, valid):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(phone)
    err = cus.page.locator('#phoneErr').inner_text() if cus.page.locator('#phoneErr').count() else ''
    on_otp = cus.page.locator('#otpForm').count() == 1
    actual(f'SĐT {phone} ({len(phone)} chữ số): {"chuyển sang màn hình nhập OTP" if on_otp else "báo lỗi: " + err}')
    assert on_otp == valid
    if not valid:
        assert err == PHONE_INVALID


@pytest.mark.parametrize('elapsed_s, accepted', TV_OTP_TTL)
def test_otp_ttl(sim, actual, elapsed_s, accepted):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(PHONE)
    code = cus.otp_on_screen()
    sim.set_time(otp_state(cus)['sentAt'] + elapsed_s * 1000, refresh=True)
    countdown = cus.page.inner_text('#otpExpire')
    screen_err = cus.page.inner_text('#otpErr')
    cus.enter_otp(code)
    t = cus.submit_otp()
    ok = any(x in s for s in t for x in LOGIN_OK)
    actual(f'Giây {elapsed_s}: đồng hồ hiện {countdown}' + (f', dòng báo "{screen_err}"' if screen_err else '')
           + f'; nhập OTP đúng → {"; ".join(t)}', cus.page)
    assert ok == accepted
    if not accepted:
        assert any(OTP_EXPIRED in s for s in t)


@pytest.mark.parametrize('wrong_times, message', TV_OTP_WRONG)
def test_otp_wrong_attempts(sim, actual, wrong_times, message):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(PHONE)
    code = cus.otp_on_screen()
    wrong = '000000' if code != '000000' else '111111'
    last = []
    for _ in range(wrong_times):
        cus.enter_otp(wrong)
        last = cus.submit_otp()
    st = otp_state(cus)
    actual(f'Nhập sai lần {wrong_times}: "{"; ".join(last)}"; mã còn hiệu lực: {bool(st.get("code"))}')
    assert any(message in s for s in last)
    assert bool(st.get('code')) == (wrong_times < 3)


@pytest.mark.parametrize('typed', TV_OTP_LEN)
def test_otp_length(sim, actual, typed):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(PHONE)
    cus.page.click('#otpBoxes input >> nth=0')
    cus.page.keyboard.type(typed)
    sim.settle(200)
    value = cus.page.evaluate("[...document.querySelectorAll('#otpBoxes input')].map(b => b.value).join('')")
    disabled = cus.page.is_disabled('#verifyBtn')
    actual(f'Gõ "{typed}" ({len(typed)} chữ số): ô OTP nhận "{value}" ({len(value)} chữ số); nút Xác nhận {"bị khóa" if disabled else "bật"}')
    assert len(value) <= 6
    if len(typed) < 6:
        assert disabled, 'Mã dưới 6 chữ số không được phép xác nhận'
    else:
        assert value == typed[:6], 'Chữ số thứ 7 phải bị bỏ qua'


@pytest.mark.parametrize('elapsed_s, allowed', TV_RESEND)
def test_resend_after_60s(sim, actual, elapsed_s, allowed):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(PHONE)
    first = otp_state(cus)
    sim.set_time(first['sentAt'] + elapsed_s * 1000, refresh=True)
    t = cus.resend_otp()
    st = otp_state(cus)
    sent = st['sentAt'] != first['sentAt']
    actual(f'Bấm "Gửi lại mã" ở giây {elapsed_s}: {"; ".join(t)}')
    assert sent == allowed
    if allowed:
        assert st['expiresAt'] - st['sentAt'] == 180000 and len(st['code']) == 6


@pytest.mark.parametrize('last_at_s, nth, allowed', TV_SEND_LIMIT)
def test_send_limit_15_minutes(sim, actual, last_at_s, nth, allowed):
    cus = CustomerApp(sim).scan_table()
    cus.request_otp(PHONE)
    t0 = otp_state(cus)['sentAt']
    schedule = [60, 120, last_at_s][: nth - 1] if nth == 4 else [60, last_at_s]
    msgs = []
    for s in schedule:
        sim.set_time(t0 + s * 1000, refresh=True)
        msgs = cus.resend_otp()
    st = otp_state(cus)
    sent = st['sentAt'] == t0 + schedule[-1] * 1000
    actual(f'Lần gửi thứ {nth} tại {last_at_s // 60}:{last_at_s % 60:02d} kể từ lần đầu: {"; ".join(msgs)}')
    assert sent == allowed
    if not allowed:
        assert any(TOO_MANY_SENDS in m for m in msgs)
