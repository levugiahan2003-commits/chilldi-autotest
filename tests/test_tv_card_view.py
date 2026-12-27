"""Màn hình báo cáo Thẻ thành viên – kiểm thử cơ sở dữ liệu/View (FR-TV-02; TC-TV-044 – 049).
Prototype không có CSDL thật: VIEW v_the_thanh_vien được kiểm thử trên SQLite dựng theo từ điển dữ liệu."""
import os, sqlite3
from datetime import datetime, timezone
import pytest
from pages.customer import CustomerApp
from pages.staff import StaffApp

SQL = os.path.join(os.path.dirname(__file__), '..', 'data', 'sql')
COLS = 'so_ly_hien_tai, so_ly_con_thieu, tong_ly_da_tich, phieu_co_the_dung, phieu_dang_giu, phieu_da_dung, phieu_het_han, tong_phieu'


@pytest.fixture
def db():
    c = sqlite3.connect(':memory:')
    c.execute('PRAGMA foreign_keys=ON')
    c.executescript(open(os.path.join(SQL, 'schema.sql'), encoding='utf-8').read())
    c.executescript(open(os.path.join(SQL, 'view.sql'), encoding='utf-8').read())
    yield c
    c.close()


def member(c, mid, phone, cups):
    c.execute("INSERT INTO Member VALUES (?, ?, datetime('now','-30 days'))", (mid, phone))
    c.execute('INSERT INTO LoyaltyCard VALUES (?, ?, ?)', ('C' + mid, mid, cups))


def entry(c, mid, oid, n):
    c.execute("INSERT INTO LoyaltyEntry VALUES (?, ?, ?, ?, datetime('now','-1 day'))", ('E' + oid, 'C' + mid, oid, n))


def voucher(c, mid, vid, status, exp="datetime('now','+10 days')", src=None, used=None):
    c.execute(f"INSERT INTO Voucher VALUES (?, ?, ?, ?, ?, datetime('now','-5 days'), {exp})", (vid, 'C' + mid, src, used, status))


@pytest.mark.tc('TC-TV-044')
def test_view_cup_counts(db, actual):
    member(db, 'M1', '0901111111', 5); entry(db, 'M1', 'O1', 3); entry(db, 'M1', 'O2', 2)
    member(db, 'M2', '0902222222', 0)
    r = db.execute(f'SELECT phoneNumber, {COLS} FROM v_the_thanh_vien ORDER BY phoneNumber').fetchall()
    actual(str(r))
    assert r[0][1:4] == (5, 3, 5) and r[1][1:4] == (0, 8, 0)


@pytest.mark.tc('TC-TV-045')
def test_view_isolates_members(db, actual):
    member(db, 'M1', '0901111111', 5); member(db, 'M2', '0902222222', 2)
    voucher(db, 'M1', 'V1', 'KHA_DUNG'); voucher(db, 'M2', 'V2', 'KHA_DUNG'); voucher(db, 'M2', 'V3', 'DA_SU_DUNG', used='O3')
    r = db.execute(f"SELECT {COLS} FROM v_the_thanh_vien WHERE phoneNumber = '0901111111'").fetchall()
    actual(str(r))
    assert len(r) == 1 and r[0][3] == 1 and r[0][7] == 1


@pytest.mark.tc('TC-TV-046')
def test_view_voucher_status_and_expiry(db, actual):
    member(db, 'M1', '0901111111', 1)
    voucher(db, 'M1', 'V1', 'KHA_DUNG', "datetime('now','+1 second')")
    voucher(db, 'M1', 'V2', 'KHA_DUNG', "datetime('now','-1 second')")
    voucher(db, 'M1', 'V3', 'DANG_GIU'); voucher(db, 'M1', 'V4', 'DA_SU_DUNG', used='O5')
    voucher(db, 'M1', 'V5', 'HET_HAN', "datetime('now','-3 days')")
    r = db.execute('SELECT phieu_co_the_dung, phieu_dang_giu, phieu_da_dung, phieu_het_han, tong_phieu FROM v_the_thanh_vien').fetchone()
    actual(f'có thể dùng, đang giữ, đã dùng, hết hạn, tổng = {r}')
    assert r == (1, 1, 1, 2, 5)


@pytest.mark.tc('TC-TV-047')
def test_view_ledger_consistency(db, actual):
    member(db, 'M1', '0901111111', 1)
    for o, n in [('O1', 5), ('O2', 4), ('O3', 8)]:
        entry(db, 'M1', o, n)
    voucher(db, 'M1', 'V1', 'DA_SU_DUNG', src='O2', used='O4'); voucher(db, 'M1', 'V2', 'KHA_DUNG', src='O3')
    bad = db.execute('SELECT * FROM v_the_thanh_vien WHERE tong_ly_da_tich - 8 * tong_phieu <> so_ly_hien_tai').fetchall()
    actual(f'17 ly đã tích, 2 phiếu, thẻ 1 ly → {len(bad)} dòng lệch')
    assert bad == []


@pytest.mark.tc('TC-TV-048')
def test_integrity_constraints(db, actual):
    member(db, 'M1', '0901111111', 5); entry(db, 'M1', 'O1', 5)
    errs = []
    for sql in ["INSERT INTO LoyaltyEntry VALUES ('E-dup','CM1','O1',5,datetime('now'))",
                "UPDATE LoyaltyCard SET accumulatedCups = 8 WHERE cardId = 'CM1'",
                "INSERT INTO LoyaltyCard VALUES ('C-dup','M1',0)"]:
        with pytest.raises(sqlite3.IntegrityError) as e:
            db.execute(sql)
        errs.append(str(e.value))
    actual('; '.join(errs))
    assert db.execute('SELECT so_ly_hien_tai, tong_ly_da_tich FROM v_the_thanh_vien').fetchone() == (5, 5)


@pytest.mark.tc('TC-TV-049')
def test_card_screen_matches_view(sim, db, actual):
    phone = '0987654321'
    cus = CustomerApp(sim).scan_table()
    staff = StaffApp(sim)
    cus.login(phone)
    for qty in (5, 4):                                     # hai đơn: 5 ly và 4 ly → 9 ly, sinh 1 phiếu, dư 1 ly
        code = cus.new_order('MON02', 'M', qty)
        cus.choose('CK'); cus.bank_transfer('exact')
        staff.barista_start_done(code)
        staff.hand_over(code)
    cus.open_member()
    screen = cus.page.locator('.mc-count').inner_text().replace('\n', '')
    usable = cus.page.locator('.badge.badge-green').first.inner_text()
    data = sim.db()
    utc = lambda ms: datetime.fromtimestamp(ms / 1000, timezone.utc).strftime('%Y-%m-%d %H:%M:%S')
    db.execute('INSERT INTO Member VALUES (?, ?, ?)', ('M1', phone, utc(data['members'][phone]['createdAt'])))
    db.execute('INSERT INTO LoyaltyCard VALUES (?, ?, ?)', ('C1', 'M1', data['members'][phone]['cups']))
    for o in data['orders']:
        if o.get('memberPhone') == phone and o.get('loyaltyCredited'):
            db.execute('INSERT INTO LoyaltyEntry VALUES (?, ?, ?, ?, ?)', ('E' + o['code'], 'C1', o['code'], o['cupsEarned'], utc(o['receivedAt'])))
    for v in data['vouchers']:
        if v['phone'] == phone:   # hạn dùng được dời theo giờ thực để so với datetime('now') của SQLite
            db.execute("INSERT INTO Voucher VALUES (?, 'C1', NULL, NULL, ?, datetime('now'), datetime('now','+15 days'))", (v['id'], v['status']))
    r = db.execute(f"SELECT {COLS} FROM v_the_thanh_vien WHERE phoneNumber = ?", (phone,)).fetchone()
    actual(f'Màn hình: "{screen}", "{usable}"; VIEW: {r}', cus.page)
    assert screen.startswith('1/8') and usable.startswith('1')
    assert r[0] == 1 and r[2] == 9 and r[3] == 1 and r[7] == 1
