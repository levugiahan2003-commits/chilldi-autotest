"""Page Object cho ứng dụng khách hàng (customer.html)."""


class CustomerApp:
    def __init__(self, sim, table='B05'):
        self.sim, self.table = sim, table
        self.page = sim.new_page()

    # ---- điều hướng ----
    def scan_table(self, table=None):
        """SCR-QR-01: quét mã QR tại bàn (mở customer.html?ban=...)."""
        self.table = table or self.table
        self.page.goto(f'{self.sim.base_url}/customer.html?ban={self.table}')
        self.sim.settle(800)
        return self

    def go(self, route):
        self.page.evaluate(f"location.hash='/{route}'")
        self.sim.settle(500)

    def text(self):
        return self.page.inner_text('#app')

    def toasts(self):
        return self.sim.toasts(self.page)

    def session(self):
        return self.page.evaluate("JSON.parse(localStorage.getItem('chilldi_session_v1') || 'null') || App.getSession()")

    # ---- thực đơn & giỏ hàng ----
    def open_detail(self, item):
        self.go('menu')
        self.page.locator(f'.m-card[data-id="{item}"]').dispatch_event('click')
        self.sim.settle(400)

    def add_item(self, item='MON16', size='L', qty=1, note=None):
        """SCR-DM-01: mở chi tiết món, chọn size, số lượng, ghi chú rồi bấm "Thêm vào giỏ". Trả về các thông báo."""
        self.open_detail(item)
        if self.page.locator('#addBtn').count() == 0:
            return self.toasts()
        self.page.click(f'.sheet .size-opt:has(input[value="{size}"])')
        if qty != 1:
            self.page.fill('#qtyInput', str(qty))
            self.page.dispatch_event('#qtyInput', 'input')
        if note is not None:
            self.page.fill('#noteInput', note)
            self.page.dispatch_event('#noteInput', 'input')
        self.sim.settle(100)
        self.page.evaluate('window.__toasts.splice(0)')
        self.page.click('#addBtn')
        self.sim.settle(400)
        t = self.page.evaluate('window.__toasts.splice(0)')
        if self.page.locator('.sheet-back').count():        # thêm thất bại: đóng bảng chi tiết món
            self.page.click('.sheet [data-close]')
            self.sim.settle(200)
        return t

    def cart(self):
        return self.page.evaluate('(App.getSession() || {cart: []}).cart')

    def cart_row(self, item):
        return self.page.locator(f'.cart-line:has(.cart-line-name:text-is("{self.item_name(item)}"))')

    def item_name(self, item):
        return self.page.evaluate(f"App.menuItem(App.readDB(), '{item}').name")

    def set_available(self, items, available):
        """Tiền điều kiện do quản lý thực hiện (UC-QL-02): đổi tình trạng còn/hết hàng của món."""
        ids = ','.join(f"'{i}'" for i in items)
        self.sim.patch_db(f"db.menu.forEach(m => {{ if ([{ids}].includes(m.id)) m.available = {str(available).lower()}; }})")

    def set_flag(self, name, on=True):
        self.page.evaluate(f"""() => {{ const f = JSON.parse(localStorage.getItem('chilldi_test_flags_v1') || '{{}}');
            f['{name}'] = {str(on).lower()}; localStorage.setItem('chilldi_test_flags_v1', JSON.stringify(f)); }}""")

    def place_order(self):
        """Xác nhận đơn ở giỏ hàng, trả về mã đơn."""
        self.go('cart')
        self.page.click('#placeBtn')
        self.sim.settle(300)
        self.page.click('.modal [data-ok]')
        self.sim.settle(600)
        self.toasts()
        return self.page.evaluate('location.hash').split('/')[-1]

    def new_order(self, item='MON16', size='L', qty=1):
        self.add_item(item, size, qty)
        return self.place_order()

    # ---- thanh toán ----
    def choose(self, method):
        """method: 'CK' (VietQR) hoặc 'TM' (tiền mặt)."""
        self.page.click(f'[data-method="{method}"]')
        self.sim.settle(500)
        target = '#/qr/' if method == 'CK' else '#/cash/'
        for _ in range(10):                       # chờ chuyển màn hình (tránh kết quả chập chờn)
            if self.page.evaluate('location.hash').startswith(target):
                break
            self.sim.settle(200)

    def bank_transfer(self, kind):
        """Bảng mô phỏng ngân hàng trên màn hình VietQR: exact | under | over | nocode | dup."""
        self.page.wait_for_selector('details.sim-panel', state='attached', timeout=5000)
        self.page.evaluate("document.querySelector('details.sim-panel').open = true")
        self.sim.settle(100)
        self.page.evaluate('window.__toasts.splice(0)')
        self.page.click(f'[data-sim="{kind}"]')
        self.sim.settle(300)
        ts = self.page.evaluate('window.__toasts.slice()')
        return next((x for x in reversed(ts) if ':' in x), '; '.join(ts))

    def confirm_dialog(self):
        self.page.click('.modal-back [data-act="yes"]')
        self.sim.settle(500)

    # ---- thành viên ----
    def open_member(self):
        self.go('member')
        self.sim.wait_for(self.page, '#phoneInput, .mc-count')

    def request_otp(self, phone):
        self.open_member()
        self.page.fill('#phoneInput', phone)
        self.page.click('#phoneForm button[type="submit"], #phoneForm .btn-primary')
        self.sim.settle(400)

    def otp_on_screen(self):
        """Đọc mã OTP từ hộp tin nhắn mô phỏng trên màn hình (thay cho SMS thật)."""
        b = self.page.locator('.sms-sim b')
        return b.inner_text() if b.count() else None

    def enter_otp(self, code):
        boxes = self.page.locator('#otpBoxes input')
        n = boxes.count()
        self.page.evaluate("""([code, n]) => { const bs = document.querySelectorAll('#otpBoxes input');
            bs.forEach((b, i) => { b.value = code[i] || ''; b.dispatchEvent(new Event('input', {bubbles: true})); }); }""", [code, n])
        self.sim.settle(100)

    def submit_otp(self):
        self.page.evaluate('window.__toasts.splice(0)')
        self.page.evaluate("document.querySelector('#otpForm').requestSubmit()")
        self.sim.settle(300)
        return self.page.evaluate('window.__toasts.slice()')

    def resend_otp(self):
        self.page.evaluate('window.__toasts.splice(0)')
        btn = self.page.locator('#resendBtn')
        if btn.is_disabled():
            return [f'Nút gửi lại bị khóa: "{btn.inner_text()}"']
        btn.click()
        self.sim.settle(300)
        return self.page.evaluate('window.__toasts.slice()')

    def login(self, phone):
        self.request_otp(phone)
        self.enter_otp(self.otp_on_screen())
        self.submit_otp()

    # ---- phiếu quà ----
    def apply_voucher(self, voucher_id, item='MON12', size='L'):
        self.page.evaluate('window.__toasts.splice(0)')
        radio = self.page.locator(f'input[name="voucher"][value="{voucher_id}"]')
        if radio.count() == 0:
            return None
        radio.check(force=True)
        self.page.select_option('#giftItem', item)
        self.page.click(f'#giftSizes .size-opt:has(input[value="{size}"])')
        self.page.click('#applyV')
        self.sim.settle(400)
        return self.page.evaluate('window.__toasts.slice()')
