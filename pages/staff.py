"""Page Object cho ứng dụng nhân viên (staff.html) – chỉ dùng làm bước chuẩn bị cho luồng khách hàng."""


class StaffApp:
    def __init__(self, sim):
        self.sim = sim
        self.page = sim.new_page()
        self.page.goto(f'{sim.base_url}/staff.html#cashier')
        sim.settle(400)

    def open_order(self, code):
        self.page.goto(f'{self.sim.base_url}/staff.html#cashier')
        self.sim.settle(400)
        self.page.fill('#lookupInput', code)
        self.page.press('#lookupInput', 'Enter')
        self.sim.settle(400)

    def confirm_cash(self):
        self.page.click('#confirmCash')
        self.page.wait_for_timeout(200)
        self.page.click('.modal-back [data-act="yes"]')
        self.page.wait_for_timeout(300)

    def hand_over(self, code):
        self.open_order(code)
        self.page.click('#handoverBtn')
        self.sim.settle(300)
        self.page.click('.modal-back [data-act="yes"]')
        self.sim.settle(500)

    def barista_start_done(self, code, done=True):
        """Màn hình Pha chế: bấm "Bắt đầu" (và "Hoàn thành") cho đơn."""
        self.page.goto(f'{self.sim.base_url}/staff.html#barista')
        self.sim.settle(400)
        self.page.click(f'[data-start="{code}"]')
        self.sim.settle(300)
        if done:
            self.page.click(f'[data-done="{code}"]')
            self.sim.settle(300)

    def webhook(self, tx_id, amount, content):
        self.page.goto(f'{self.sim.base_url}/staff.html#recon')
        self.sim.settle(500)
        self.sim.toasts(self.page)
        self.page.fill('#hookTx', tx_id)
        self.page.fill('#hookAmount', str(amount))
        self.page.fill('#hookContent', content)
        self.page.click('#hookForm button.btn-primary')
        self.sim.settle(500)
        return '; '.join(self.sim.toasts(self.page))
