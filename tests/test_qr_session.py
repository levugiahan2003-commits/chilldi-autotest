"""Nhóm QR – thời hạn phiên bàn 120 phút (FR-QR-01, BVA)."""
import pytest
from pages.customer import CustomerApp
from data.test_data import QR_SESSION

SESSION_EXPIRED = 'Phiên đặt món đã hết hạn, vui lòng quét lại mã QR tại bàn'


@pytest.mark.parametrize('elapsed_s, still_valid', QR_SESSION)
def test_session_boundary(sim, actual, elapsed_s, still_valid):
    cus = CustomerApp(sim).scan_table('B01')
    started = cus.page.evaluate('App.getSession().startedAt')
    sim.set_time(started + elapsed_s * 1000)
    cus.go('menu')                                     # khách tiếp tục thao tác trên thực đơn
    expired_screen = SESSION_EXPIRED in cus.text()
    cart, t = 0, []
    if not expired_screen:
        cus.add_item('MON02', 'M')
        cart = cus.page.evaluate('(App.getSession().cart || []).length')
        t = cus.toasts()
    expired = expired_screen or any(SESSION_EXPIRED in x for x in t)
    actual(f'Tại {elapsed_s // 60}:{elapsed_s % 60:02d}: '
           + ('hiện màn hình "Phiên đặt món đã hết hạn"' if expired_screen
              else f'mở được thực đơn, giỏ hàng {cart} món; thông báo: {"; ".join(t) or "không có"}'), cus.page)
    if still_valid:
        assert cart == 1 and not expired, 'Phiên phải còn hiệu lực và thêm được món'
    else:
        assert expired and cart == 0, 'Phiên phải hết hạn và yêu cầu quét lại mã QR'
