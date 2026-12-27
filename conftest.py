"""Cấu hình chung cho bộ kiểm thử tự động CHILL ĐI.

- Khởi động máy chủ web tĩnh phục vụ prototype trong thư mục app/.
- Mỗi test chạy trong một browser context mới (localStorage sạch) với đồng hồ trình duyệt
  bị "đóng băng" tại T0 để kiểm soát chính xác các mốc thời gian nghiệp vụ.
- Tự chụp ảnh màn hình cuối mỗi test và đính kèm vào báo cáo HTML; xuất kết quả ra results.json/.csv.
"""
import os, json, csv, base64, threading, functools, http.server, socketserver
from datetime import datetime, timezone, timedelta
import pytest
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.environ.get('CHILLDI_APP', os.path.join(ROOT, 'app'))
OUT_DIR = os.path.join(ROOT, 'reports')
VN = timezone(timedelta(hours=7))
T0 = datetime(2026, 12, 20, 9, 0, 0, tzinfo=VN)   # thời điểm bắt đầu mọi kịch bản

TOAST_HOOK = """
window.__toasts = [];
const __si = window.setInterval;
window.setInterval = function (fn, ms, ...args) {
  return __si(function () { if (ms === 1000) window.__lastTick = Date.now(); return fn.apply(this, arguments); }, ms, ...args);
};
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
  if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.innerText.replace(/^[✓!i]\\s*/, '').trim());
}))).observe(document, {childList: true, subtree: true});
"""


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@pytest.fixture(scope='session')
def base_url():
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(_Quiet, directory=APP_DIR))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{srv.server_address[1]}'
    srv.shutdown()


@pytest.fixture(scope='session')
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(headless=os.environ.get('HEADED') != '1')
        yield b
        b.close()


class Sim:
    """Điều khiển môi trường kiểm thử: đồng hồ, dữ liệu, các trang đang mở."""

    def __init__(self, ctx, base_url):
        self.ctx, self.base_url, self.pages, self.hold = ctx, base_url, [], False

    def new_page(self):
        p = self.ctx.new_page()
        self.pages.append(p)
        return p

    # ---- đồng hồ ----
    def settle(self, ms=400):
        """Cho giao diện xử lý: chạy đồng hồ ảo ms mili giây (hoặc chờ thật nếu đang giữ đúng mốc)."""
        if self.hold:
            self.pages[0].wait_for_timeout(min(ms, 300))
        else:
            self.ctx.clock.run_for(ms)

    def now(self):
        return self.pages[0].evaluate('App.now()')

    def set_time(self, ms_epoch, hold=True, refresh=False):
        """Đưa giờ nghiệp vụ của prototype tới đúng ms_epoch và giữ đứng yên tại mốc (hold=True).
        refresh=True: căn để nhịp cập nhật 1 giây của giao diện chạy đúng tại mốc, nhờ đó các bộ đếm trên màn hình
        (đếm ngược, nút "Gửi lại mã"...) hiển thị trạng thái đúng tại ms_epoch."""
        if not hold:
            self.ctx.clock.run_for(1100)
        page = self.pages[0]
        if refresh:
            self.ctx.clock.run_for(1000)
            last, d = page.evaluate('[window.__lastTick, Date.now()]')
            nxt = last + 1000
            while nxt <= d:
                nxt += 1000
            for p in self.pages:
                p.evaluate(f"localStorage.setItem('chilldi_clock_offset_v1', String({ms_epoch} - {nxt}))")
            self.ctx.clock.run_for(nxt - d)
        else:
            d = page.evaluate('Date.now()')
            for p in self.pages:
                p.evaluate(f"localStorage.setItem('chilldi_clock_offset_v1', String({ms_epoch} - {d})); App.tick()")
        self.hold = hold
        if not hold:
            self.ctx.clock.run_for(1100)

    def wait_for(self, page, selector, tries=15):
        """Chờ phần tử xuất hiện (đồng hồ ảo chạy từng 200 ms) – tránh kết quả chập chờn."""
        for _ in range(tries):
            if page.locator(selector).count():
                return True
            self.settle(200)
        return False

    def release(self):
        self.hold = False

    # ---- dữ liệu ----
    def db(self):
        return self.pages[0].evaluate("JSON.parse(localStorage.getItem('chilldi_db_v1'))")

    def patch_db(self, js_body):
        """Chuẩn bị dữ liệu tiền điều kiện: js_body nhận biến db, được ghi lại vào localStorage."""
        self.pages[0].evaluate(f"() => {{ const db = App.readDB(); {js_body}; localStorage.setItem('chilldi_db_v1', JSON.stringify(db)); }}")

    def order(self, code):
        return next(o for o in self.db()['orders'] if o['code'] == code)

    def toasts(self, page=None):
        return (page or self.pages[0]).evaluate('window.__toasts.splice(0)')


@pytest.fixture
def sim(browser, base_url, request):
    ctx = browser.new_context(viewport={'width': 430, 'height': 900}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh')
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    ctx.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    ctx.clock.install(time=T0)
    ctx.clock.pause_at(T0 + timedelta(seconds=1))
    ctx.add_init_script(TOAST_HOOK)   # sau clock.install để bọc setInterval giả lập của Playwright
    s = Sim(ctx, base_url)
    request.node._sim = s
    yield s
    ctx.close()


def tc_id(item):
    m = item.get_closest_marker('tc')
    if m:
        return m.args[0]
    cs = getattr(item, 'callspec', None)
    return cs.id if cs else item.name


RESULTS = []


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    if rep.when != 'call':
        return
    s = getattr(item, '_sim', None)
    tid = tc_id(item)
    shot = None
    if s and s.pages:
        os.makedirs(os.path.join(OUT_DIR, 'shots'), exist_ok=True)
        page = getattr(item, '_shot_page', None) or s.pages[0]
        shot = os.path.join(OUT_DIR, 'shots', f'{tid}.png')
        try:
            png = page.screenshot(path=shot)
            extras = getattr(rep, 'extras', [])
            from pytest_html import extras as ex
            extras.append(ex.png(base64.b64encode(png).decode(), name=tid))
            rep.extras = extras
        except Exception:
            shot = None
    msg = ''
    if rep.failed and call.excinfo:
        msg = str(call.excinfo.value).split('\n')[0][:300]
    if rep.skipped:
        msg = str(rep.longrepr[2]).replace('Skipped: ', '') if isinstance(rep.longrepr, tuple) else str(rep.longrepr)
        item._actual = msg
    status = 'Đạt' if rep.passed else 'Bị chặn' if rep.skipped else 'Không đạt'
    RESULTS.append({'tc': tid, 'test': item.nodeid, 'status': status,
                    'duration_s': round(rep.duration, 2), 'message': msg,
                    'actual': getattr(item, '_actual', ''), 'shot': os.path.relpath(shot, ROOT) if shot else ''})


def pytest_sessionfinish(session, exitstatus):
    if not RESULTS:
        return
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, 'results.json'), 'w', encoding='utf-8') as f:
        json.dump(RESULTS, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, 'results.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['tc', 'status', 'actual', 'message', 'duration_s', 'test', 'shot'])
        w.writeheader()
        w.writerows(RESULTS)
    # Gộp theo mã test case (test case có nhiều bộ dữ liệu chỉ Đạt khi mọi bộ đều Đạt) – dùng để cập nhật Sheet
    by = {}
    for r in RESULTS:
        g = by.setdefault(r['tc'], {'tc': r['tc'], 'status': 'Đạt', 'actual': [], 'runs': 0})
        g['runs'] += 1
        g['actual'].append(r['actual'] or r['message'])
        if r['status'] == 'Không đạt' or (r['status'] == 'Bị chặn' and g['status'] == 'Đạt'):
            g['status'] = r['status']
    rows = sorted(by.values(), key=lambda g: g['tc'])
    with open(os.path.join(OUT_DIR, 'results_by_tc.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(['Mã TC', 'Trạng thái', 'Số bộ dữ liệu', 'Kết quả thực tế'])
        for g in rows:
            w.writerow([g['tc'], g['status'], g['runs'], ' | '.join(a for a in g['actual'] if a)])


@pytest.fixture
def actual(request):
    """Ghi lại kết quả thực tế (chuỗi) để đưa vào báo cáo và file kết quả."""
    def _set(text, page=None):
        request.node._actual = text
        if page is not None:
            request.node._shot_page = page
    return _set


def pytest_html_report_title(report):
    report.title = 'Báo cáo kiểm thử tự động – CHILL ĐI'


def pytest_html_results_table_header(cells):
    cells.insert(1, '<th>Mã TC</th>')
    cells.insert(2, '<th>Kết quả thực tế</th>')


def pytest_html_results_table_row(report, cells):
    r = next((x for x in reversed(RESULTS) if x['test'] == report.nodeid), None)
    cells.insert(1, f'<td>{r["tc"] if r else ""}</td>')
    cells.insert(2, f'<td>{r["actual"] if r else ""}</td>')
