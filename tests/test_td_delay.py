"""Nhóm TD – cờ chậm trễ khi pha chế quá 15 phút (FR-TD-03, BVA)."""
import pytest
from pages.customer import CustomerApp
from pages.staff import StaffApp
from data.test_data import TD_DELAY

DELAYED = 'Đơn của bạn đang chậm hơn dự kiến'


@pytest.mark.parametrize('elapsed_s, flagged', TD_DELAY)
def test_delay_flag(sim, actual, elapsed_s, flagged):
    cus = CustomerApp(sim).scan_table()
    staff = StaffApp(sim)
    code = cus.new_order()
    cus.choose('CK')
    cus.bank_transfer('exact')
    staff.barista_start_done(code, done=False)               # chuẩn bị: barista bắt đầu pha
    started = sim.order(code)['startedAt']
    sim.set_time(started + elapsed_s * 1000)
    cus.go(f'track/{code}')
    body = cus.text()
    o = sim.order(code)
    actual(f'{elapsed_s // 60}:{elapsed_s % 60:02d} sau khi bắt đầu pha: trạng thái {o["status"]}; '
           f'{"có" if DELAYED in body else "không có"} cảnh báo chậm trễ', cus.page)
    assert o['status'] == 'DANG_PHA_CHE'
    assert (DELAYED in body) == flagged
