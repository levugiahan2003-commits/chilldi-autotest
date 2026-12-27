"""Chụp ảnh giao diện prototype CHILL ĐI phục vụ mục Thiết kế giao diện (PL2)."""
import os, sys
from datetime import timedelta
import pytest
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from conftest import Sim, TOAST_HOOK, T0
from pages.customer import CustomerApp
from pages.staff import StaffApp

OUT = '/home/claude/ui'


def ctx_for(browser, mobile=True):
    vp = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 800}
    c = browser.new_context(viewport=vp, device_scale_factor=2 if mobile else 1.5, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh')
    c.route('**/fonts.googleapis.com/**', lambda r: r.abort()); c.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    c.clock.install(time=T0); c.clock.pause_at(T0 + timedelta(seconds=1)); c.add_init_script(TOAST_HOOK)
    return c


def shot(page, name, full=False):
    page.evaluate("document.querySelectorAll('.toast, .tt-fab').forEach(t => t.remove())")
    page.mouse.move(1, 1); page.wait_for_timeout(700)
    page.screenshot(path=f'{OUT}/{name}.png', full_page=full)


def test_customer_screens(browser, base_url):
    ctx = ctx_for(browser); sim = Sim(ctx, base_url)
    cus = CustomerApp(sim)
    # lỗi mã QR
    cus.page.goto(f'{base_url}/customer.html?ban=B99'); sim.settle(800); shot(cus.page, 'c01_qr_invalid')
    cus.scan_table('B05'); shot(cus.page, 'c02_home')
    cus.go('menu'); shot(cus.page, 'c03_menu')
    cat = next(c for c in sim.db()['categories'] if c['name'] == 'Trà sữa')
    cus.page.click(f'[data-cat="{cat["id"]}"]'); sim.settle(300); shot(cus.page, 'c04_menu_category')
    cus.open_detail('MON11')
    cus.page.click('.sheet .size-opt:has(input[value="M"])'); cus.page.fill('#qtyInput', '2'); cus.page.dispatch_event('#qtyInput', 'input')
    cus.page.fill('#noteInput', 'Ít ngọt, ít đá'); cus.page.dispatch_event('#noteInput', 'input'); sim.settle(200)
    shot(cus.page, 'c05_item_detail')
    cus.page.click('#addBtn'); sim.settle(400)
    cus.go('menu'); cus.page.click('[data-cat="ALL"]'); sim.settle(200)
    cus.add_item('MON03', 'M', 1)
    cus.go('cart'); shot(cus.page, 'c06_cart', True)
    cus.page.click('#placeBtn'); sim.settle(300); cus.page.wait_for_timeout(800); shot(cus.page, 'c07_confirm_order')
    cus.page.click('.modal [data-ok]'); sim.settle(600)
    code = cus.page.evaluate('location.hash').split('/')[-1]
    shot(cus.page, 'c08_pay_method', True)
    cus.choose('CK'); shot(cus.page, 'c09_vietqr', True)
    cus.bank_transfer('exact'); sim.settle(400); cus.go(f'done/{code}'); shot(cus.page, 'c10_pay_success', True)
    inv = sim.new_page(); inv.goto(f'{base_url}/invoice.html?code={code}'); sim.settle(600); shot(inv, 'c11_invoice', True)
    cus.go(f'track/{code}'); shot(cus.page, 'c12_track', True)
    cus.go('orders'); shot(cus.page, 'c13_orders', True)
    # tiền mặt và thất bại
    c2 = cus.new_order('MON01', 'M'); cus.choose('TM'); shot(cus.page, 'c14_cash_wait', True)
    c3 = cus.new_order('MON02', 'M'); cus.choose('CK')
    sim.set_time(sim.order(c3)['qrShownAt'] + 10 * 60000 + 1000, hold=False)
    cus.go(f'fail/{c3}'); shot(cus.page, 'c15_pay_fail', True)
    cus.go(f'track/{c2}'); sim.release()
    # thành viên
    cus.open_member(); shot(cus.page, 'c16_login_phone')
    cus.page.fill('#phoneInput', '0901234567'); cus.page.click('#phoneForm .btn-primary'); sim.settle(500)
    shot(cus.page, 'c17_login_otp')
    cus.enter_otp(cus.otp_on_screen()); cus.submit_otp(); sim.settle(400)
    now = sim.now()
    sim.patch_db("db.members['0901234567'].cups = 5; db.vouchers.push({id: 'PQ0012', phone: '0901234567', status: 'KHA_DUNG', createdAt: %d, expiresAt: %d, source: 'Tích đủ 8 ly (đơn DH0090)', heldBy: null, usedBy: null})" % (now - 2 * 86400000, now + 13 * 86400000))
    cus.go('home'); cus.open_member(); shot(cus.page, 'c18_member_card', True)
    c4 = cus.new_order('MON03', 'M'); shot(cus.page, 'c19_voucher_select', True)
    cus.apply_voucher('PQ0012', 'MON06', 'L'); shot(cus.page, 'c20_voucher_applied', True)
    # phiên hết hạn
    sim.set_time(cus.session()['startedAt'] + 121 * 60000, hold=False); cus.go('menu'); shot(cus.page, 'c21_session_expired')
    ctx.close()


def test_staff_screens(browser, base_url):
    ctx = ctx_for(browser, mobile=False); sim = Sim(ctx, base_url)
    cus = CustomerApp(sim).scan_table('B07')
    a = cus.new_order('MON04', 'L'); cus.choose('CK'); cus.bank_transfer('exact')
    b = cus.new_order('MON06', 'M', 2); cus.choose('TM')
    c = cus.new_order('MON11', 'M'); cus.choose('CK'); cus.bank_transfer('nocode')
    st = StaffApp(sim)
    st.page.goto(f'{base_url}/staff.html#barista'); sim.settle(600); shot(st.page, 's01_barista')
    st.open_order(b); shot(st.page, 's02_cashier_cash')
    st.page.goto(f'{base_url}/staff.html#barista'); sim.settle(400)
    st.page.click(f'[data-start="{a}"]'); sim.settle(300); st.page.click(f'[data-done="{a}"]'); sim.settle(300)
    st.open_order(a); shot(st.page, 's03_cashier_handover')
    st.page.goto(f'{base_url}/staff.html#recon'); sim.settle(600); shot(st.page, 's04_recon', True)
    m = sim.new_page(); m.goto(f'{base_url}/manager.html#overview'); sim.settle(800); shot(m, 's05_manager_overview')
    m.goto(f'{base_url}/manager.html#menu'); sim.settle(600); shot(m, 's06_manager_menu')
    ctx.close()
