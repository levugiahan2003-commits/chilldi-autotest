/* =====================================================================
 * CHILL ĐI – QR Café prototype
 * common.js: dữ liệu mô phỏng, quy tắc nghiệp vụ (theo SRS đã chốt),
 * đồng hồ hệ thống, tiện ích hiển thị và bảng công cụ kiểm thử.
 *
 * LƯU Ý: Toàn bộ nghiệp vụ chỉ được MÔ PHỎNG ở phía Front-end bằng
 * localStorage. Không có kết nối ngân hàng, không gửi OTP thật,
 * không gọi API thật.
 * ===================================================================== */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------
   * 1. HẰNG SỐ NGHIỆP VỤ (giá trị biên dùng cho kiểm thử ở Chương 4)
   * ------------------------------------------------------------------ */
  const RULES = {
    TABLE_COUNT: 20,               // B01–B20
    SESSION_MS: 120 * 60 * 1000,   // Phiên bàn 120 phút
    QTY_MIN: 1,
    QTY_MAX: 10,                   // 1–10 ly mỗi dòng món
    ORDER_MAX_CUPS: 20,            // Tối đa 20 ly mỗi đơn
    NOTE_MAX: 100,                 // Ghi chú tối đa 100 ký tự
    QR_WINDOW_MS: 10 * 60 * 1000,  // Hạn VietQR 10 phút (đúng 10:00 vẫn hiệu lực)
    CASH_WINDOW_MS: 10 * 60 * 1000,// Hạn tiền mặt 10 phút
    DELAY_MS: 15 * 60 * 1000,      // Pha chế quá 15 phút → cờ chậm trễ
    OTP_LEN: 6,
    OTP_TTL_MS: 180 * 1000,        // OTP hiệu lực 180 giây
    OTP_RESEND_MS: 60 * 1000,      // Gửi lại sau 60 giây
    OTP_MAX_ATTEMPTS: 3,           // Sai tối đa 3 lần
    OTP_MAX_SENDS: 3,              // Gửi quá 3 lần / 15 phút → khóa
    OTP_WINDOW_MS: 15 * 60 * 1000,
    OTP_LOCK_MS: 15 * 60 * 1000,
    CUPS_PER_VOUCHER: 8,           // Mua 8 tặng 1
    VOUCHER_DAYS: 15               // HSD: 23:59:59 của ngày tạo + 15 ngày
  };

  /* Câu thông báo chuẩn – dùng ĐÚNG TỪNG CHỮ theo mục 8 của SRS */
  const MSG = {
    QR_INVALID: 'Mã QR không hợp lệ, vui lòng kiểm tra lại mã QR hoặc liên hệ nhân viên',
    SESSION_EXPIRED: 'Phiên đặt món đã hết hạn, vui lòng quét lại mã QR tại bàn',
    MENU_LOAD_FAIL: 'Không thể tải menu, vui lòng thử lại',
    QTY_RANGE: 'Số lượng phải từ 1 đến 10',
    NOTE_MAX: 'Ghi chú tối đa 100 ký tự',
    ORDER_MAX: 'Mỗi đơn hàng tối đa 20 ly',
    ITEM_SOLD_OUT: (name) => `Món ${name} vừa hết hàng, vui lòng chọn món khác`,
    CART_HAS_SOLD_OUT: 'Một số món trong giỏ đã hết hàng, vui lòng xóa hoặc thay món khác',
    CANCEL_CONFIRM: (code) => `Bạn có chắc muốn hủy đơn ${code}?`,
    CANCEL_OK: 'Đơn hàng đã được hủy thành công',
    CANCEL_PAID: 'Đơn hàng đã được thanh toán, không thể tự hủy. Vui lòng liên hệ quầy',
    PAY_OK: 'Thanh toán thành công',
    QR_EXPIRED: 'Mã QR đã hết hạn',
    PAY_FAIL: 'Thanh toán không thành công. Vui lòng thanh toán lại hoặc đổi phương thức',
    UNDERPAID: 'Số tiền nhận được chưa đủ, vui lòng liên hệ quầy',
    CASH_TIMEOUT: 'Đơn đã hủy do quá thời gian thanh toán',
    ALREADY_PAID: 'Đơn hàng đã được thanh toán, không thể thanh toán lại hoặc đổi phương thức',
    PHONE_INVALID: 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0',
    OTP_WRONG: (n) => `Mã OTP không đúng. Bạn còn ${n} lần thử`,
    OTP_EXPIRED: 'Mã OTP đã hết hạn, vui lòng gửi lại mã mới',
    OTP_TOO_MANY_WRONG: 'Bạn đã nhập sai quá 3 lần, vui lòng gửi lại mã mới',
    OTP_TOO_MANY_SENDS: 'Bạn đã yêu cầu quá nhiều mã, vui lòng thử lại sau 15 phút',
    OTP_SEND_FAIL: 'Không gửi được mã OTP, vui lòng thử lại sau',
    VOUCHER_EXPIRED: 'Phiếu quà đã hết hạn',
    VOUCHER_HELD: 'Phiếu quà đang được sử dụng ở đơn hàng khác',
    VOUCHER_ONE: 'Mỗi đơn hàng chỉ được dùng 1 phiếu quà',
    VOUCHER_MEMBER_ONLY: 'Chỉ đơn hàng của thành viên đã đăng nhập khi đặt món mới được dùng phiếu quà',
    READY: 'Món của bạn đã sẵn sàng, vui lòng đến quầy nhận',
    DELAYED: 'Đơn của bạn đang chậm hơn dự kiến, mong bạn thông cảm',
    CANCEL_INGREDIENT: 'Đơn của bạn đã bị hủy do hết nguyên liệu, quán sẽ hoàn tiền tại quầy',
    ORDER_NOT_FOUND: 'Đơn hàng không tồn tại hoặc không thuộc phiên của bạn'
  };

  /* 7 trạng thái đơn hàng thống nhất + nhãn hiển thị cho khách */
  const ORDER_STATUS = {
    CHO_THANH_TOAN: { label: 'Chờ thanh toán', tone: 'amber' },
    TT_THAT_BAI: { label: 'Thanh toán không thành công', tone: 'red' },
    CHO_PHA_CHE: { label: 'Đã nhận đơn', tone: 'blue' },
    DANG_PHA_CHE: { label: 'Đang pha chế', tone: 'green' },
    HOAN_THANH: { label: 'Món đã sẵn sàng', tone: 'teal' },
    DA_NHAN: { label: 'Đã nhận món', tone: 'dark' },
    DA_HUY: { label: 'Đã hủy', tone: 'gray' }
  };

  /* 4 trạng thái phiếu quà */
  const VOUCHER_STATUS = {
    KHA_DUNG: { label: 'Có thể dùng', tone: 'green' },
    DANG_GIU: { label: 'Đang áp dụng', tone: 'amber' },
    DA_SU_DUNG: { label: 'Đã sử dụng', tone: 'gray' },
    HET_HAN: { label: 'Hết hạn', tone: 'red' }
  };

  const METHOD = {
    CHUYEN_KHOAN: 'Chuyển khoản VietQR',
    TIEN_MAT: 'Tiền mặt tại quầy',
    PHIEU_QUA: 'Phiếu quà (đơn 0đ)'
  };

  /* Thông tin tài khoản nhận tiền MẪU – dùng khi quản lý CHƯA cấu hình tài khoản thật */
  const BANK_SAMPLE = {
    bank: 'Ngân hàng mẫu (DEMO)',
    accountNo: '0000 1234 5678',
    accountName: 'CHILL DI COFFEE (MAU)'
  };

  /* Danh sách ngân hàng (mã BIN theo NAPAS) dùng cho VietQR */
  const BANKS = [
    { bin: '970436', name: 'Vietcombank' },
    { bin: '970415', name: 'VietinBank' },
    { bin: '970418', name: 'BIDV' },
    { bin: '970405', name: 'Agribank' },
    { bin: '970407', name: 'Techcombank' },
    { bin: '970422', name: 'MB Bank' },
    { bin: '970416', name: 'ACB' },
    { bin: '970432', name: 'VPBank' },
    { bin: '970423', name: 'TPBank' },
    { bin: '970403', name: 'Sacombank' }
  ];

  /* ------------------------------------------------------------------
   * VIETQR – chuỗi QR theo chuẩn EMVCo/NAPAS 247 (chuyển nhanh đến tài khoản)
   * Mã chứa sẵn: ngân hàng, số tài khoản, SỐ TIỀN và NỘI DUNG (= mã đơn),
   * nên khi quét bằng app ngân hàng, khách không phải tự nhập → tránh nhầm.
   * ------------------------------------------------------------------ */
  function tlv(id, value) { return id + String(value.length).padStart(2, '0') + value; }

  /* CRC-16/CCITT-FALSE (đa thức 0x1021, giá trị đầu 0xFFFF) – trường 63 của EMVCo */
  function crc16(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let k = 0; k < 8; k++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /* Bỏ dấu tiếng Việt, chỉ giữ ký tự an toàn cho nội dung chuyển khoản */
  function asciiOnly(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ]/g, '').trim();
  }

  function buildVietQR({ bin, accountNo, amount, content }) {
    const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', accountNo)) + tlv('02', 'QRIBFTTA');
    let s = tlv('00', '01') + tlv('01', '12') + tlv('38', merchant) + tlv('53', '704');
    if (amount > 0) s += tlv('54', String(Math.round(amount)));
    s += tlv('58', 'VN');
    const info = asciiOnly(content).slice(0, 25);
    if (info) s += tlv('62', tlv('08', info));
    s += '6304';
    return s + crc16(s);
  }

  /* Cấu hình tài khoản nhận tiền (quản lý nhập ở manager.html#payment) */
  function paymentConfig() {
    const p = (readDB().settings || {}).payment;
    if (!p || !p.bin || !p.accountNo) return null;
    const bank = BANKS.find(b => b.bin === p.bin);
    return Object.assign({ bankName: bank ? bank.name : p.bin }, p);
  }

  /* ------------------------------------------------------------------
   * 2. DỮ LIỆU MENU MẪU – khớp bộ menu CHILL ĐI của nhóm (5 DM, 20 món)
   *    style/c1/c2: dùng để vẽ minh họa ly nước bằng SVG
   * ------------------------------------------------------------------ */
  const SEED_CATEGORIES = [
    { id: 'DM01', name: 'Cà phê' },
    { id: 'DM02', name: 'Trà trái cây' },
    { id: 'DM03', name: 'Trà sữa' },
    { id: 'DM04', name: 'Đá xay' },
    { id: 'DM05', name: 'Nước ép và sinh tố' }
  ];

  const SEED_MENU = [
    ['MON01', 'DM01', 'Cà phê đen', 'Robusta rang mộc, pha phin', 22000, 25000, 29000, true, 'coffee', '#2B1A12', '#4A2C1E'],
    ['MON02', 'DM01', 'Cà phê sữa', 'Cà phê phin với sữa đặc', 25000, 29000, 33000, true, 'coffee', '#7A4A2E', '#A06B45'],
    ['MON03', 'DM01', 'Bạc xỉu', 'Nhiều sữa, ít cà phê, vị béo nhẹ', 27000, 31000, 35000, true, 'layer', '#E9D6BC', '#8B5A3C'],
    ['MON04', 'DM01', 'Cà phê muối', 'Cà phê sữa phủ lớp kem muối', 32000, 36000, 40000, true, 'cream', '#6B4028', '#F4EBDD'],
    ['MON05', 'DM01', 'Cà phê cốt dừa', 'Cà phê đá xay cùng cốt dừa', 35000, 39000, 43000, false, 'blend', '#C9A887', '#FFFFFF'],
    ['MON06', 'DM02', 'Trà đào cam sả', 'Trà đen, đào miếng, cam, sả', 32000, 36000, 40000, true, 'fruit', '#E8892B', '#F6C06A'],
    ['MON07', 'DM02', 'Trà vải', 'Trà xanh nhài với vải ngâm', 30000, 34000, 38000, true, 'fruit', '#F2D7A6', '#FBEAD0'],
    ['MON08', 'DM02', 'Trà chanh dây', 'Chanh dây tươi, trà xanh', 28000, 32000, 36000, true, 'fruit', '#E5B21B', '#F7DA6A'],
    ['MON09', 'DM02', 'Trà dưa lưới', 'Trà ô long với dưa lưới tươi', 33000, 37000, 41000, true, 'fruit', '#A9CF6B', '#D8EBA6'],
    ['MON10', 'DM03', 'Trà sữa truyền thống', 'Trà đen, sữa tươi, trân châu đen', 28000, 32000, 36000, true, 'pearl', '#C49A6C', '#DDBB92'],
    ['MON11', 'DM03', 'Trà sữa dâu', 'Trà sữa với mứt dâu tây Đà Lạt', 31000, 35000, 39000, true, 'pearl', '#EFA3B4', '#F8CCD6'],
    ['MON12', 'DM03', 'Trà sữa ô long nướng', 'Ô long rang đậm, sữa tươi', 33000, 37000, 41000, true, 'pearl', '#B07A4F', '#D1A27A'],
    ['MON13', 'DM03', 'Trà sữa matcha', 'Matcha Nhật pha sữa tươi', 35000, 39000, 43000, true, 'pearl', '#8DB56A', '#BFD9A0'],
    ['MON14', 'DM04', 'Cookie đá xay', 'Bánh cookie socola xay cùng sữa', 39000, 44000, 49000, true, 'blend', '#8C6A55', '#FFFFFF'],
    ['MON15', 'DM04', 'Matcha đá xay', 'Matcha, sữa tươi, kem tươi', 42000, 47000, 52000, true, 'blend', '#7FAE57', '#FFFFFF'],
    ['MON16', 'DM04', 'Socola bạc hà đá xay kem tươi phủ vụn bánh quy giòn', 'Socola, lá bạc hà, kem tươi, bánh quy', 45000, 50000, 55000, true, 'blend', '#5E8F6E', '#FFFFFF'],
    ['MON17', 'DM05', 'Nước ép cam', 'Cam sành vắt tươi, không đường', 30000, 35000, 40000, true, 'juice', '#F39A1E', '#FBC15B'],
    ['MON18', 'DM05', 'Nước ép dưa hấu', 'Dưa hấu ép tươi', 28000, 32000, 36000, true, 'juice', '#E5484D', '#F7868A'],
    ['MON19', 'DM05', 'Sinh tố bơ', 'Bơ sáp xay cùng sữa đặc', 38000, 42000, 46000, false, 'blend', '#9DBE5B', '#E9F1C9'],
    ['MON20', 'DM05', 'Sinh tố xoài', 'Xoài cát xay cùng sữa chua', 35000, 39000, 43000, true, 'blend', '#F6B729', '#FFE9A8']
  ].map(([id, cat, name, desc, S, M, L, available, style, c1, c2]) => ({
    id, cat, name, desc, prices: { S, M, L }, available, style, c1, c2
  }));

  /* ------------------------------------------------------------------
   * 3. ĐỒNG HỒ HỆ THỐNG MÔ PHỎNG
   *    now() = giờ máy + độ lệch do người kiểm thử "tua" trong bảng
   *    công cụ kiểm thử. Mọi bộ đếm ngược đều dùng now().
   * ------------------------------------------------------------------ */
  const KEYS = {
    DB: 'chilldi_db_v1',
    SESSION: 'chilldi_session_v1',
    AUTH: 'chilldi_auth_v1',
    CLOCK: 'chilldi_clock_offset_v1',
    FLAGS: 'chilldi_test_flags_v1'
  };

  function clockOffset() { return Number(localStorage.getItem(KEYS.CLOCK) || 0); }
  function now() { return Date.now() + clockOffset(); }
  function shiftClock(ms) { localStorage.setItem(KEYS.CLOCK, String(clockOffset() + ms)); }
  function resetClock() { localStorage.removeItem(KEYS.CLOCK); }

  function getFlags() {
    try { return JSON.parse(localStorage.getItem(KEYS.FLAGS)) || {}; } catch (e) { return {}; }
  }
  function setFlag(name, value) {
    const f = getFlags(); f[name] = value;
    localStorage.setItem(KEYS.FLAGS, JSON.stringify(f));
  }

  /* ------------------------------------------------------------------
   * 4. KHO DỮ LIỆU (localStorage) – đọc mới mỗi lần để đồng bộ giữa tab
   * ------------------------------------------------------------------ */
  const pad = (n, len = 2) => String(n).padStart(len, '0');

  /* Sinh số giả ngẫu nhiên có hạt giống – để dữ liệu mẫu ổn định */
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  /* Tạo dữ liệu mẫu: menu, thành viên, đơn lịch sử 7 ngày, vài đơn đang xử lý */
  function buildSeed() {
    const t = now();
    const rnd = seededRandom(2026);
    const db = {
      version: 1,
      rev: 1,
      categories: JSON.parse(JSON.stringify(SEED_CATEGORIES)),
      menu: JSON.parse(JSON.stringify(SEED_MENU)),
      orders: [],
      members: {},
      vouchers: [],
      otp: {},
      transactions: [],
      refunds: [],
      counters: { order: 0, invoice: 0, voucher: 0, tx: 0 },
      employees: seedEmployees(t),
      employeeSeed: EMPLOYEE_SEED_VERSION,
      settings: {}
    };

    const available = db.menu.filter(m => m.available);
    const sizes = ['S', 'M', 'L'];

    /* Đơn lịch sử đã hoàn tất trong 7 ngày (phục vụ dashboard quản lý) */
    for (let d = 6; d >= 0; d--) {
      const count = 10 + Math.floor(rnd() * 12);
      for (let i = 0; i < count; i++) {
        const dayStart = startOfDayVN(t - d * 86400000);
        let created = dayStart + (7 + rnd() * 14) * 3600000;
        if (created > t - 40 * 60000) created = t - (40 + rnd() * 200) * 60000; // không vượt quá hiện tại
        const lines = [];
        const lineCount = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < lineCount; k++) {
          const it = available[Math.floor(rnd() * available.length)];
          const size = sizes[Math.floor(rnd() * 3)];
          lines.push({ itemId: it.id, name: it.name, size, qty: 1 + Math.floor(rnd() * 2), unitPrice: it.prices[size], note: '' });
        }
        const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
        const method = rnd() < 0.62 ? 'CHUYEN_KHOAN' : 'TIEN_MAT';
        const code = nextCode(db, 'order');
        const order = {
          code, table: 'B' + pad(1 + Math.floor(rnd() * 20)), sessionId: 'SEED',
          lines, subtotal, discount: 0, total: subtotal, gift: null,
          memberPhone: null, status: 'DA_NHAN', method,
          createdAt: created, paidAt: created + 2 * 60000,
          startedAt: created + 4 * 60000, doneAt: created + 9 * 60000, receivedAt: created + 11 * 60000,
          history: [], payments: [], invoiceCode: null, seed: true
        };
        order.history = [
          { status: 'CHO_THANH_TOAN', at: created },
          { status: 'CHO_PHA_CHE', at: order.paidAt },
          { status: 'DANG_PHA_CHE', at: order.startedAt },
          { status: 'HOAN_THANH', at: order.doneAt },
          { status: 'DA_NHAN', at: order.receivedAt }
        ];
        order.payments.push({ txId: method === 'CHUYEN_KHOAN' ? 'FT' + code : 'CASH-' + code, amount: subtotal, at: order.paidAt, method });
        order.invoiceCode = nextCode(db, 'invoice');
        order.invoiceAt = order.paidAt;
        db.orders.push(order);
      }
    }

    /* Vài đơn đang xử lý để màn hình nhân viên có dữ liệu ngay */
    const activeSeeds = [
      { status: 'CHO_PHA_CHE', minutesAgo: 3, table: 'B03', lines: [['MON06', 'M', 2, 'Ít đá'], ['MON02', 'S', 1, '']] },
      { status: 'DANG_PHA_CHE', minutesAgo: 22, startedAgo: 17, table: 'B11', lines: [['MON16', 'L', 1, 'Thêm kem'], ['MON10', 'M', 2, '']] },
      { status: 'DANG_PHA_CHE', minutesAgo: 8, startedAgo: 5, table: 'B07', lines: [['MON13', 'M', 1, '']] },
      { status: 'HOAN_THANH', minutesAgo: 14, startedAgo: 11, doneAgo: 2, table: 'B15', lines: [['MON04', 'L', 1, ''], ['MON17', 'S', 1, 'Không đường']] }
    ];
    activeSeeds.forEach(s => {
      const created = t - s.minutesAgo * 60000;
      const lines = s.lines.map(([id, size, qty, note]) => {
        const it = db.menu.find(m => m.id === id);
        return { itemId: id, name: it.name, size, qty, unitPrice: it.prices[size], note };
      });
      const subtotal = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
      const code = nextCode(db, 'order');
      const o = {
        code, table: s.table, sessionId: 'SEED', lines, subtotal, discount: 0, total: subtotal, gift: null,
        memberPhone: null, status: s.status, method: 'CHUYEN_KHOAN', createdAt: created,
        paidAt: created + 60000, history: [{ status: 'CHO_THANH_TOAN', at: created }, { status: 'CHO_PHA_CHE', at: created + 60000 }],
        payments: [{ txId: 'FT' + code, amount: subtotal, at: created + 60000, method: 'CHUYEN_KHOAN' }], seed: true
      };
      if (s.startedAgo) { o.startedAt = t - s.startedAgo * 60000; o.history.push({ status: 'DANG_PHA_CHE', at: o.startedAt }); }
      if (s.doneAgo) { o.doneAt = t - s.doneAgo * 60000; o.history.push({ status: 'HOAN_THANH', at: o.doneAt }); }
      o.invoiceCode = nextCode(db, 'invoice'); o.invoiceAt = o.paidAt;
      db.orders.push(o);
    });

    /* Thành viên mẫu
       - 0901234567: thẻ 7/8, chưa có phiếu (khớp tiền điều kiện TC-KM-005)
       - 0912345678: thẻ 3/8, 1 phiếu Có thể dùng, 1 phiếu Hết hạn */
    db.members['0901234567'] = { phone: '0901234567', cups: 7, createdAt: t - 40 * 86400000 };
    db.members['0912345678'] = { phone: '0912345678', cups: 3, createdAt: t - 60 * 86400000 };
    createVoucher(db, '0912345678', t - 2 * 86400000, 'Dữ liệu mẫu');
    const old = createVoucher(db, '0912345678', t - 20 * 86400000, 'Dữ liệu mẫu');
    old.status = 'HET_HAN';

    /* Một giao dịch sai nội dung đang chờ đối soát */
    db.transactions.push({
      id: 'FT' + pad(++db.counters.tx, 6), amount: 35000, content: 'cafe', at: t - 25 * 60000,
      orderCode: null, result: 'NO_CODE', note: 'Nội dung không có mã đơn', handled: false
    });
    return db;
  }

  function nextCode(db, kind) {
    db.counters[kind] = (db.counters[kind] || 0) + 1;
    const n = db.counters[kind];
    if (kind === 'order') return 'DH' + pad(n % 10000, 4);
    if (kind === 'invoice') return 'HD' + pad(n % 10000, 4);
    if (kind === 'voucher') return 'PQ' + pad(n % 10000, 4);
    return 'FT' + pad(n, 6);
  }

  /* Nhân viên mẫu (tên giả định) */
  const ROLES = { QUAN_LY: 'Quản lý', PHUC_VU: 'Phục vụ', THU_NGAN: 'Thu ngân', PHA_CHE: 'Pha chế' };
  const SHIFTS = { SANG: 'Ca sáng (06:00–12:00)', CHIEU: 'Ca chiều (12:00–18:00)', TOI: 'Ca tối (18:00–22:00)', HANH_CHINH: 'Hành chính (08:00–17:00)' };
  const EMPLOYEE_SEED_VERSION = 2;
  /* Nhân viên của nhóm (số điện thoại là số giả định để minh họa) */
  function seedEmployees(t) {
    const d = (days) => startOfDayVN(t - days * 86400000);
    return [
      { id: 'NV01', name: 'Nguyễn Mai Linh', phone: '0903111222', role: 'QUAN_LY', shift: 'HANH_CHINH', status: 'DANG_LAM', startDate: d(180) },
      { id: 'NV02', name: 'Nguyễn Quang Huy', phone: '0903222333', role: 'PHA_CHE', shift: 'SANG', status: 'DANG_LAM', startDate: d(120) },
      { id: 'NV03', name: 'Hoàng Thanh Huyền', phone: '0903333444', role: 'PHUC_VU', shift: 'SANG', status: 'DANG_LAM', startDate: d(90) }
    ];
  }

  /* Bổ sung dữ liệu cho bản lưu cũ (đã mở prototype trước khi có tính năng mới) */
  function migrate(db) {
    let changed = false;
    // Thay danh sách nhân viên mẫu cũ bằng danh sách đúng của nhóm
    if (!db.employees || db.employeeSeed !== EMPLOYEE_SEED_VERSION) { db.employees = seedEmployees(now()); db.employeeSeed = EMPLOYEE_SEED_VERSION; changed = true; }
    if (!db.settings) { db.settings = {}; changed = true; }
    if (changed) localStorage.setItem(KEYS.DB, JSON.stringify(db));
    return db;
  }

  function readDB() {
    let raw = localStorage.getItem(KEYS.DB);
    if (!raw) {
      const seeded = buildSeed();
      localStorage.setItem(KEYS.DB, JSON.stringify(seeded));
      return seeded;
    }
    try { return migrate(JSON.parse(raw)); } catch (e) {
      const seeded = buildSeed();
      localStorage.setItem(KEYS.DB, JSON.stringify(seeded));
      return seeded;
    }
  }

  function writeDB(db) {
    db.rev = (db.rev || 0) + 1;
    localStorage.setItem(KEYS.DB, JSON.stringify(db));
    emitChange();
  }

  /* Giao dịch đọc–sửa–ghi. fn trả về kết quả; nếu fn trả về {abort:true} thì không ghi */
  function tx(fn) {
    const db = readDB();
    runTimers(db);
    const result = fn(db);
    if (!(result && result.abort)) writeDB(db);
    return result;
  }

  function resetAll() {
    localStorage.removeItem(KEYS.DB);
    localStorage.removeItem(KEYS.SESSION);
    localStorage.removeItem(KEYS.AUTH);
    localStorage.removeItem(KEYS.CLOCK);
    localStorage.removeItem(KEYS.FLAGS);
    readDB();
    emitChange();
  }

  /* Thông báo thay đổi trong cùng tab (tab khác nhận qua sự kiện 'storage') */
  const listeners = new Set();
  function onChange(fn) { listeners.add(fn); }
  function emitChange() { listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
  window.addEventListener('storage', (e) => {
    if (Object.values(KEYS).includes(e.key)) emitChange();
  });

  /* ------------------------------------------------------------------
   * 5. THỜI GIAN THEO MÚI GIỜ VIỆT NAM (UTC+7)
   * ------------------------------------------------------------------ */
  const VN_OFFSET = 7 * 3600000;
  function vnParts(ms) {
    const d = new Date(ms + VN_OFFSET);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds() };
  }
  function startOfDayVN(ms) { const p = vnParts(ms); return Date.UTC(p.y, p.m, p.d) - VN_OFFSET; }
  function fmtDate(ms) { const p = vnParts(ms); return `${pad(p.d)}/${pad(p.m + 1)}/${p.y}`; }
  function fmtTime(ms, withSec) { const p = vnParts(ms); return `${pad(p.hh)}:${pad(p.mm)}${withSec ? ':' + pad(p.ss) : ''}`; }
  function fmtDateTime(ms, withSec) { return `${fmtTime(ms, withSec)} ${fmtDate(ms)}`; }
  function fmtMoney(n) { return (Math.round(n) || 0).toLocaleString('vi-VN').replace(/,/g, '.') + 'đ'; }
  function fmtCountdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }
  function fmtDuration(ms) {
    const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
    return `${m}:${pad(s)}`;
  }
  /* HSD phiếu quà: 23:59:59 của (ngày tạo + 15 ngày), giờ Việt Nam */
  function voucherExpiry(createdMs) {
    const p = vnParts(createdMs);
    return Date.UTC(p.y, p.m, p.d + RULES.VOUCHER_DAYS, 23, 59, 59, 999) - VN_OFFSET;
  }

  /* ------------------------------------------------------------------
   * 6. QUY TẮC NGHIỆP VỤ
   * ------------------------------------------------------------------ */
  function setStatus(order, status, note) {
    order.status = status;
    order.history = order.history || [];
    order.history.push({ status, at: now(), note: note || '' });
  }

  function cupCount(lines) { return lines.reduce((s, l) => s + Number(l.qty || 0), 0); }

  function createVoucher(db, phone, createdAt, source) {
    const v = {
      id: nextCode(db, 'voucher'), phone, status: 'KHA_DUNG',
      createdAt, expiresAt: voucherExpiry(createdAt), source: source || '', heldBy: null, usedBy: null
    };
    db.vouchers.push(v);
    return v;
  }

  /* Trả phiếu đang giữ về KHA_DUNG (còn hạn) hoặc HET_HAN (hết hạn) */
  function releaseVoucher(db, order, keepLine) {
    if (!order.gift) return;
    const v = db.vouchers.find(x => x.id === order.gift.voucherId);
    if (v && v.status === 'DANG_GIU') {
      v.status = now() <= v.expiresAt ? 'KHA_DUNG' : 'HET_HAN';
      v.heldBy = null;
    }
    order.releasedGift = order.gift;
    order.gift = null;
    // Thanh toán thất bại / gỡ phiếu: bỏ ly tặng khỏi đơn. Hủy đơn: giữ dòng để đối chiếu lịch sử
    if (!keepLine) order.lines = order.lines.filter(l => !l.isGift);
    order.discount = 0;
    order.total = order.subtotal;
  }

  function addRefund(db, order, amount, reason) {
    if (amount <= 0) return;
    db.refunds.push({ id: 'HT' + pad(db.refunds.length + 1, 4), orderCode: order ? order.code : null, amount, reason, createdAt: now(), done: false });
  }

  /* Ghi nhận thanh toán thành công → CHO_PHA_CHE, tạo hóa đơn (BR-TT-08) */
  function markPaid(db, order, method, amount, txId) {
    order.method = method;
    order.paidAt = now();
    order.payments = order.payments || [];
    order.payments.push({ txId: txId || null, amount, at: now(), method });
    if (order.gift) {
      const v = db.vouchers.find(x => x.id === order.gift.voucherId);
      if (v) { v.status = 'DA_SU_DUNG'; v.usedBy = order.code; v.heldBy = null; }
    }
    order.invoiceCode = nextCode(db, 'invoice');
    order.invoiceAt = now();
    setStatus(order, 'CHO_PHA_CHE', 'Thanh toán đã được xác nhận');
  }

  /* Bộ hẹn giờ nghiệp vụ: chạy mỗi khi đọc/ghi và mỗi giây trên mọi trang */
  function runTimers(db) {
    const t = now();
    let changed = false;
    db.orders.forEach(o => {
      if (o.status !== 'CHO_THANH_TOAN') return;
      // VietQR: tại đúng 10:00 vẫn hiệu lực, sau đó → TT_THAT_BAI (T4)
      if (o.method === 'CHUYEN_KHOAN' && o.qrShownAt && t - o.qrShownAt > RULES.QR_WINDOW_MS) {
        o.failReason = 'EXPIRED';
        releaseVoucher(db, o);
        setStatus(o, 'TT_THAT_BAI', MSG.QR_EXPIRED);
        changed = true;
      }
      // Tiền mặt: quá 10 phút → DA_HUY (T7)
      if (o.method === 'TIEN_MAT' && o.cashChosenAt && t - o.cashChosenAt > RULES.CASH_WINDOW_MS) {
        o.cancelReason = MSG.CASH_TIMEOUT;
        o.cancelKind = 'TIMEOUT';
        releaseVoucher(db, o, true);
        setStatus(o, 'DA_HUY', MSG.CASH_TIMEOUT);
        changed = true;
      }
    });
    db.vouchers.forEach(v => {
      if (v.status === 'KHA_DUNG' && t > v.expiresAt) { v.status = 'HET_HAN'; changed = true; }
    });
    return changed;
  }

  /* Chạy hẹn giờ và chỉ ghi khi có thay đổi (gọi định kỳ) */
  function tick() {
    const db = readDB();
    if (runTimers(db)) writeDB(db);
  }

  function isDelayed(order) {
    return order.status === 'DANG_PHA_CHE' && order.startedAt && now() - order.startedAt > RULES.DELAY_MS;
  }

  function isPaid(order) { return !!order.paidAt; }

  /* ---------- Phiên bàn (mỗi trình duyệt = một "điện thoại") ---------- */
  function validTable(code) {
    if (!/^B\d{2}$/.test(code || '')) return false;
    const n = Number(code.slice(1));
    return n >= 1 && n <= RULES.TABLE_COUNT;
  }
  function getSession() {
    try { return JSON.parse(localStorage.getItem(KEYS.SESSION)); } catch (e) { return null; }
  }
  function saveSession(s) { localStorage.setItem(KEYS.SESSION, JSON.stringify(s)); emitChange(); }
  function sessionExpired(s) { return !s || now() - s.startedAt > RULES.SESSION_MS; }
  /* Quét QR: dùng lại phiên nếu cùng bàn & còn hạn; ngược lại mở phiên mới */
  function scanTable(table) {
    if (!validTable(table)) return { ok: false, msg: MSG.QR_INVALID };
    const s = getSession();
    if (s && s.table === table && !sessionExpired(s)) return { ok: true, session: s, reused: true };
    // Phiên mới: giỏ hàng làm lại từ đầu; danh sách đơn đã đặt trên điện thoại này được giữ để khách theo dõi tiếp
    const fresh = {
      id: 'S' + Math.random().toString(36).slice(2, 10).toUpperCase(), table, startedAt: now(), cart: [],
      orders: s ? s.orders || [] : [], seen: s ? s.seen || {} : {}, notifications: s ? s.notifications || [] : []
    };
    saveSession(fresh);
    return { ok: true, session: fresh, reused: false };
  }

  /* ---------- Thành viên & OTP (giả lập) ---------- */
  function currentMember() { return localStorage.getItem(KEYS.AUTH) || null; }
  function logout() { localStorage.removeItem(KEYS.AUTH); emitChange(); }
  function validPhone(p) { return /^0\d{9}$/.test(p || ''); }

  function requestOtp(phone) {
    if (!validPhone(phone)) return { ok: false, msg: MSG.PHONE_INVALID };
    if (getFlags().otpFail) return { ok: false, msg: MSG.OTP_SEND_FAIL };
    return tx(db => {
      const t = now();
      const st = db.otp[phone] || { sends: [] };
      if (st.lockedUntil && t < st.lockedUntil) return { ok: false, msg: MSG.OTP_TOO_MANY_SENDS, lockedUntil: st.lockedUntil };
      st.sends = (st.sends || []).filter(x => t - x < RULES.OTP_WINDOW_MS);
      if (st.sentAt && t - st.sentAt < RULES.OTP_RESEND_MS && st.code) {
        return { ok: false, msg: `Vui lòng đợi ${Math.ceil((RULES.OTP_RESEND_MS - (t - st.sentAt)) / 1000)} giây để gửi lại mã`, abort: false };
      }
      if (st.sends.length >= RULES.OTP_MAX_SENDS) {
        st.lockedUntil = t + RULES.OTP_LOCK_MS;
        db.otp[phone] = st;
        return { ok: false, msg: MSG.OTP_TOO_MANY_SENDS, lockedUntil: st.lockedUntil };
      }
      st.code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
      st.sentAt = t;
      st.expiresAt = t + RULES.OTP_TTL_MS;
      st.attemptsLeft = RULES.OTP_MAX_ATTEMPTS;
      st.sends.push(t);
      db.otp[phone] = st;
      return { ok: true, code: st.code, sentAt: t, expiresAt: st.expiresAt, sendsLeft: RULES.OTP_MAX_SENDS - st.sends.length };
    });
  }

  function verifyOtp(phone, code) {
    return tx(db => {
      const t = now();
      const st = db.otp[phone];
      if (!st || !st.code) {
        if (st && st.attemptsLeft === 0) return { ok: false, msg: MSG.OTP_TOO_MANY_WRONG, dead: true, abort: true };
        return { ok: false, msg: MSG.OTP_EXPIRED, dead: true, abort: true };
      }
      if (t > st.expiresAt) { st.code = null; return { ok: false, msg: MSG.OTP_EXPIRED, dead: true }; }
      if (code !== st.code) {
        st.attemptsLeft -= 1;
        if (st.attemptsLeft <= 0) { st.code = null; st.attemptsLeft = 0; return { ok: false, msg: MSG.OTP_TOO_MANY_WRONG, dead: true }; }
        return { ok: false, msg: MSG.OTP_WRONG(st.attemptsLeft), attemptsLeft: st.attemptsLeft };
      }
      st.code = null;
      let created = false;
      if (!db.members[phone]) { db.members[phone] = { phone, cups: 0, createdAt: t }; created = true; }
      localStorage.setItem(KEYS.AUTH, phone);
      return { ok: true, created };
    });
  }

  function otpState(phone) { const db = readDB(); return db.otp[phone] || null; }

  /* ---------- Giỏ hàng ---------- */
  function menuItem(db, id) { return db.menu.find(m => m.id === id); }

  function validateLineInput(qty, note) {
    const q = Number(qty);
    if (!Number.isInteger(q) || q < RULES.QTY_MIN || q > RULES.QTY_MAX) return MSG.QTY_RANGE;
    if ((note || '').length > RULES.NOTE_MAX) return MSG.NOTE_MAX;
    return null;
  }

  function addToCart(itemId, size, qty, note) {
    const s = getSession();
    if (sessionExpired(s)) return { ok: false, msg: MSG.SESSION_EXPIRED, sessionExpired: true };
    const err = validateLineInput(qty, note);
    if (err) return { ok: false, msg: err };
    const db = readDB();
    const it = menuItem(db, itemId);
    if (!it || !it.available) return { ok: false, msg: MSG.ITEM_SOLD_OUT(it ? it.name : itemId) };
    const q = Number(qty);
    if (cupCount(s.cart) + q > RULES.ORDER_MAX_CUPS) return { ok: false, msg: MSG.ORDER_MAX };
    const n = (note || '').trim();
    const same = s.cart.find(l => l.itemId === itemId && l.size === size && (l.note || '') === n);
    if (same) {
      if (same.qty + q > RULES.QTY_MAX) return { ok: false, msg: MSG.QTY_RANGE };
      same.qty += q;
    } else {
      s.cart.push({ key: 'L' + Math.random().toString(36).slice(2, 8), itemId, size, qty: q, note: n });
    }
    saveSession(s);
    return { ok: true };
  }

  function updateCartLine(key, patch) {
    const s = getSession();
    if (sessionExpired(s)) return { ok: false, msg: MSG.SESSION_EXPIRED, sessionExpired: true };
    const line = s.cart.find(l => l.key === key);
    if (!line) return { ok: false, msg: 'Không tìm thấy món trong giỏ' };
    const next = Object.assign({}, line, patch);
    const err = validateLineInput(next.qty, next.note);
    if (err) return { ok: false, msg: err };
    const others = s.cart.filter(l => l.key !== key);
    if (cupCount(others) + Number(next.qty) > RULES.ORDER_MAX_CUPS) return { ok: false, msg: MSG.ORDER_MAX };
    Object.assign(line, { qty: Number(next.qty), size: next.size, note: next.note });
    saveSession(s);
    return { ok: true };
  }

  function removeCartLine(key) {
    const s = getSession();
    if (!s) return;
    s.cart = s.cart.filter(l => l.key !== key);
    saveSession(s);
  }

  /* Xác nhận đặt món: kiểm tra lại phiên, còn hàng, giới hạn → tạo đơn CHO_THANH_TOAN */
  function placeOrder() {
    const s = getSession();
    if (sessionExpired(s)) return { ok: false, msg: MSG.SESSION_EXPIRED, sessionExpired: true };
    if (!s.cart.length) return { ok: false, msg: 'Giỏ hàng trống' };
    for (const l of s.cart) {
      const err = validateLineInput(l.qty, l.note);
      if (err) return { ok: false, msg: err };
    }
    if (cupCount(s.cart) > RULES.ORDER_MAX_CUPS) return { ok: false, msg: MSG.ORDER_MAX };
    const res = tx(db => {
      const soldOut = s.cart.map(l => menuItem(db, l.itemId)).filter(it => !it || !it.available);
      if (soldOut.length === 1) return { ok: false, msg: MSG.ITEM_SOLD_OUT(soldOut[0] ? soldOut[0].name : ''), abort: true };
      if (soldOut.length > 1) return { ok: false, msg: MSG.CART_HAS_SOLD_OUT, abort: true };
      const lines = s.cart.map(l => {
        const it = menuItem(db, l.itemId);
        return { itemId: l.itemId, name: it.name, size: l.size, qty: l.qty, unitPrice: it.prices[l.size], note: l.note || '' };
      });
      const subtotal = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
      const order = {
        code: nextCode(db, 'order'), table: s.table, sessionId: s.id, lines, subtotal, discount: 0, total: subtotal,
        gift: null, memberPhone: currentMember(), // Thành viên xác định tại thời điểm TẠO ĐƠN
        status: null, method: null, createdAt: now(), history: [], payments: []
      };
      setStatus(order, 'CHO_THANH_TOAN', 'Khách xác nhận đặt món');
      db.orders.push(order);
      return { ok: true, order };
    });
    if (res.ok) {
      const s2 = getSession();
      s2.cart = [];
      s2.orders.push(res.order.code);
      s2.seen[res.order.code] = 'CHO_THANH_TOAN';
      saveSession(s2);
    }
    return res;
  }

  /* Khách chỉ xem được đơn thuộc phiên của mình */
  function getOwnOrder(code) {
    const s = getSession();
    if (!s || !s.orders.includes(code)) return null;
    const db = readDB();
    return db.orders.find(o => o.code === code) || null;
  }
  function getOrder(code) { return readDB().orders.find(o => o.code === code) || null; }

  /* ---------- Phiếu quà ---------- */
  function memberVouchers(phone) {
    return readDB().vouchers.filter(v => v.phone === phone).sort((a, b) => b.createdAt - a.createdAt);
  }

  /* Kiểm tra phiếu có dùng được cho đơn không */
  function checkVoucher(db, voucherId, phone) {
    const v = db.vouchers.find(x => x.id === voucherId && x.phone === phone);
    if (!v) return { msg: 'Không tìm thấy phiếu quà' };
    if (v.status === 'HET_HAN' || now() > v.expiresAt) return { msg: MSG.VOUCHER_EXPIRED };
    if (v.status === 'DANG_GIU') return { msg: MSG.VOUCHER_HELD };
    if (v.status !== 'KHA_DUNG') return { msg: 'Phiếu quà đã được sử dụng' };
    return { v };
  }

  /* Gắn phiếu vào đơn: THÊM 1 ly bất kỳ (khách tự chọn món + size) với giá 0đ.
     Phiếu KHÔNG giảm giá trực tiếp vào các ly khách đang mua. */
  function attachGift(db, o, v, it, size) {
    v.status = 'DANG_GIU'; v.heldBy = o.code;
    o.lines = o.lines.filter(l => !l.isGift);
    o.lines.push({ itemId: it.id, name: it.name, size, qty: 1, unitPrice: 0, listPrice: it.prices[size], note: '', isGift: true, voucherId: v.id });
    o.gift = { voucherId: v.id, itemId: it.id, name: it.name, size, value: it.prices[size] };
    o.discount = 0;
    o.total = o.subtotal; // tổng tiền các ly khách mua giữ nguyên
    o.releasedGift = null;
  }

  /* Áp phiếu ở màn hình thanh toán, trước khi chọn phương thức */
  function applyVoucher(code, voucherId, itemId, size) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o) return { ok: false, msg: MSG.ORDER_NOT_FOUND, abort: true };
      if (isPaid(o)) return { ok: false, msg: MSG.ALREADY_PAID, abort: true };
      if (!o.memberPhone || o.memberPhone !== currentMember()) return { ok: false, msg: MSG.VOUCHER_MEMBER_ONLY, abort: true };
      if (o.method || o.methodLocked) return { ok: false, msg: 'Đã chọn phương thức thanh toán, không thể áp hoặc gỡ phiếu quà', abort: true };
      if (o.gift) return { ok: false, msg: MSG.VOUCHER_ONE, abort: true };
      const chk = checkVoucher(db, voucherId, o.memberPhone);
      if (chk.msg) return { ok: false, msg: chk.msg, abort: true };
      const it = menuItem(db, itemId);
      if (!it) return { ok: false, msg: 'Vui lòng chọn món được tặng', abort: true };
      if (!it.available) return { ok: false, msg: MSG.ITEM_SOLD_OUT(it.name), abort: true };
      if (!['S', 'M', 'L'].includes(size)) return { ok: false, msg: 'Vui lòng chọn size cho ly tặng', abort: true };
      if (cupCount(o.lines) + 1 > RULES.ORDER_MAX_CUPS) return { ok: false, msg: MSG.ORDER_MAX, abort: true };
      attachGift(db, o, chk.v, it, size);
      return { ok: true };
    });
  }

  /* Chỉ đổi phiếu lấy 1 ly, không mua thêm → đơn 0đ (T12: "Xác nhận đơn") */
  function createGiftOnlyOrder(voucherId, itemId, size) {
    const s = getSession();
    if (sessionExpired(s)) return { ok: false, msg: MSG.SESSION_EXPIRED, sessionExpired: true };
    const phone = currentMember();
    if (!phone) return { ok: false, msg: MSG.VOUCHER_MEMBER_ONLY };
    const res = tx(db => {
      const chk = checkVoucher(db, voucherId, phone);
      if (chk.msg) return { ok: false, msg: chk.msg, abort: true };
      const it = menuItem(db, itemId);
      if (!it || !it.available) return { ok: false, msg: MSG.ITEM_SOLD_OUT(it ? it.name : ''), abort: true };
      const order = {
        code: nextCode(db, 'order'), table: s.table, sessionId: s.id, lines: [], subtotal: 0, discount: 0, total: 0,
        gift: null, memberPhone: phone, status: null, method: null, createdAt: now(), history: [], payments: []
      };
      setStatus(order, 'CHO_THANH_TOAN', 'Khách đổi phiếu quà lấy 1 ly');
      attachGift(db, order, chk.v, it, size);
      db.orders.push(order);
      return { ok: true, order };
    });
    if (res.ok) {
      const s2 = getSession();
      s2.orders.push(res.order.code);
      s2.seen[res.order.code] = 'CHO_THANH_TOAN';
      saveSession(s2);
    }
    return res;
  }

  function removeVoucher(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o || !o.gift) return { ok: false, abort: true };
      if (!o.lines.some(l => !l.isGift)) return { ok: false, msg: 'Đơn chỉ gồm ly tặng. Nếu không dùng phiếu, vui lòng hủy đơn', abort: true };
      if (o.method || o.methodLocked || isPaid(o)) return { ok: false, msg: 'Đã chọn phương thức thanh toán, không thể áp hoặc gỡ phiếu quà', abort: true };
      releaseVoucher(db, o);
      o.releasedGift = null;
      return { ok: true };
    });
  }

  /* ---------- Thanh toán ---------- */
  function guardPayable(o) {
    if (!o) return MSG.ORDER_NOT_FOUND;
    if (isPaid(o)) return MSG.ALREADY_PAID;
    if (o.status === 'DA_HUY') return 'Đơn hàng đã bị hủy';
    if (!['CHO_THANH_TOAN', 'TT_THAT_BAI'].includes(o.status)) return MSG.ALREADY_PAID;
    return null;
  }

  /* Chọn/đổi sang VietQR hoặc "Thanh toán lại": tạo mã QR mới, đếm lại 10:00 */
  function chooseVietQR(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      const err = guardPayable(o);
      if (err) return { ok: false, msg: err, abort: true };
      const from = o.status;
      o.method = 'CHUYEN_KHOAN';
      o.methodLocked = true;
      o.qrShownAt = now();
      o.qrNo = (o.qrNo || 0) + 1;
      o.cashChosenAt = null;
      o.failReason = null;
      if (from === 'TT_THAT_BAI') setStatus(o, 'CHO_THANH_TOAN', 'Thanh toán lại bằng VietQR (mã QR mới)');
      else o.history.push({ status: 'CHO_THANH_TOAN', at: now(), note: 'Hiển thị mã VietQR #' + o.qrNo });
      return { ok: true };
    });
  }

  function chooseCash(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      const err = guardPayable(o);
      if (err) return { ok: false, msg: err, abort: true };
      const from = o.status;
      o.method = 'TIEN_MAT';
      o.methodLocked = true;
      o.cashChosenAt = now();
      o.qrShownAt = null;
      o.failReason = null;
      if (from === 'TT_THAT_BAI') setStatus(o, 'CHO_THANH_TOAN', 'Đổi sang thanh toán tiền mặt tại quầy');
      else o.history.push({ status: 'CHO_THANH_TOAN', at: now(), note: 'Chọn thanh toán tiền mặt tại quầy' });
      return { ok: true };
    });
  }

  /* Đơn 0 đồng sau khi áp phiếu: "Xác nhận đơn" → thẳng CHO_PHA_CHE (T12) */
  function confirmZeroOrder(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      const err = guardPayable(o);
      if (err) return { ok: false, msg: err, abort: true };
      if (o.total !== 0) return { ok: false, msg: 'Đơn chưa đủ điều kiện 0 đồng', abort: true };
      markPaid(db, o, 'PHIEU_QUA', 0, null);
      return { ok: true };
    });
  }

  /* Khách tự hủy: chỉ khi CHO_THANH_TOAN hoặc TT_THAT_BAI */
  function customerCancel(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o) return { ok: false, msg: MSG.ORDER_NOT_FOUND, abort: true };
      if (!['CHO_THANH_TOAN', 'TT_THAT_BAI'].includes(o.status)) {
        if (o.status === 'DA_HUY') return { ok: false, msg: 'Đơn hàng đã bị hủy trước đó', abort: true };
        return { ok: false, msg: MSG.CANCEL_PAID, abort: true };
      }
      releaseVoucher(db, o, true);
      o.cancelReason = 'Khách tự hủy đơn';
      o.cancelKind = 'CUSTOMER';
      setStatus(o, 'DA_HUY', 'Khách tự hủy đơn');
      return { ok: true };
    });
  }

  /* Webhook ngân hàng GIẢ LẬP – xử lý BR-TT-02 → BR-TT-06 */
  function receiveBankTransfer({ amount, content, txId }) {
    return tx(db => {
      const t = now();
      const id = (txId || '').trim() || nextCode(db, 'tx');
      if (db.transactions.some(x => x.id === id)) {
        return { ok: false, result: 'DUPLICATE', msg: `Giao dịch ${id} đã được ghi nhận trước đó – bỏ qua (BR-TT-06)`, abort: true };
      }
      const amt = Math.round(Number(amount) || 0);
      const rec = { id, amount: amt, content: content || '', at: t, orderCode: null, result: '', note: '', handled: false };
      db.transactions.push(rec);
      const m = String(content || '').toUpperCase().match(/DH\d{4}/);
      if (!m) { rec.result = 'NO_CODE'; rec.note = 'Nội dung không có mã đơn – chờ đối soát'; return { ok: true, rec }; }
      const o = db.orders.find(x => x.code === m[0]);
      rec.orderCode = m[0];
      if (!o) { rec.result = 'NO_ORDER'; rec.note = 'Không tìm thấy đơn – chờ đối soát'; return { ok: true, rec }; }
      if (isPaid(o)) {
        rec.result = 'ALREADY_PAID'; rec.handled = true;
        rec.note = 'Đơn đã thanh toán – trạng thái không đổi, ghi nhận để hoàn tiền';
        addRefund(db, o, amt, 'Thanh toán lần 2 cho đơn đã thanh toán');
        return { ok: true, rec };
      }
      const qrValid = o.status === 'CHO_THANH_TOAN' && o.method === 'CHUYEN_KHOAN' && o.qrShownAt && t - o.qrShownAt <= RULES.QR_WINDOW_MS;
      if (!qrValid) { rec.result = 'LATE'; rec.note = 'Tiền về khi mã QR không còn hiệu lực – chờ đối soát'; return { ok: true, rec }; }
      if (amt >= o.total) {
        rec.handled = true;
        if (amt > o.total) {
          rec.result = 'OVERPAID'; rec.note = `Thừa ${fmtMoney(amt - o.total)} – ghi nhận để hoàn`;
          o.overpaid = amt - o.total;
          addRefund(db, o, amt - o.total, 'Chuyển khoản thừa tiền (phần chênh lệch)');
        } else { rec.result = 'MATCHED'; rec.note = 'Khớp mã đơn, đủ tiền'; }
        markPaid(db, o, 'CHUYEN_KHOAN', amt, id);
        return { ok: true, rec };
      }
      rec.result = 'UNDERPAID'; rec.handled = true; rec.note = `Thiếu ${fmtMoney(o.total - amt)} – đơn chuyển TT_THAT_BAI`;
      o.failReason = 'UNDERPAID';
      addRefund(db, o, amt, 'Chuyển khoản thiếu tiền (hoàn khoản đã chuyển)');
      releaseVoucher(db, o);
      setStatus(o, 'TT_THAT_BAI', MSG.UNDERPAID);
      return { ok: true, rec };
    });
  }

  /* ---------- Nghiệp vụ nhân viên ---------- */
  function staffConfirmCash(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o) return { ok: false, msg: 'Không tìm thấy đơn', abort: true };
      if (isPaid(o)) return { ok: false, msg: MSG.ALREADY_PAID, abort: true };
      if (o.status !== 'CHO_THANH_TOAN' || o.method !== 'TIEN_MAT') return { ok: false, msg: 'Đơn không ở trạng thái chờ thu tiền mặt', abort: true };
      markPaid(db, o, 'TIEN_MAT', o.total, 'CASH-' + o.code);
      return { ok: true };
    });
  }

  function baristaStart(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o || o.status !== 'CHO_PHA_CHE') return { ok: false, msg: 'Chỉ bắt đầu được đơn đang chờ pha chế', abort: true };
      o.startedAt = now();
      setStatus(o, 'DANG_PHA_CHE', 'Pha chế bắt đầu');
      return { ok: true };
    });
  }

  function baristaDone(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o || o.status !== 'DANG_PHA_CHE') return { ok: false, msg: 'Chỉ hoàn thành được đơn đang pha chế', abort: true };
      o.doneAt = now();
      o.wasDelayed = now() - o.startedAt > RULES.DELAY_MS;
      setStatus(o, 'HOAN_THANH', 'Pha chế hoàn thành');
      return { ok: true };
    });
  }

  /* Hủy do hết nguyên liệu (T9): hoàn tiền tại quầy, trả phiếu kèm hạn mới 15 ngày */
  function baristaCancelIngredient(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o || o.status !== 'CHO_PHA_CHE') return { ok: false, msg: 'Chỉ hủy được đơn đang chờ pha chế', abort: true };
      if (o.gift) {
        const v = db.vouchers.find(x => x.id === o.gift.voucherId);
        if (v) { v.status = 'KHA_DUNG'; v.usedBy = null; v.createdAt = now(); v.expiresAt = voucherExpiry(now()); v.source = 'Trả lại do đơn ' + o.code + ' bị hủy'; }
      }
      addRefund(db, o, o.total, 'Hủy do hết nguyên liệu');
      o.cancelReason = MSG.CANCEL_INGREDIENT;
      o.cancelKind = 'INGREDIENT';
      setStatus(o, 'DA_HUY', 'Hủy do hết nguyên liệu');
      return { ok: true };
    });
  }

  /* Thu ngân bấm "Đã giao" (T11): HOAN_THANH → DA_NHAN, cộng ly cho thành viên */
  function cashierHandOver(code) {
    return tx(db => {
      const o = db.orders.find(x => x.code === code);
      if (!o || o.status !== 'HOAN_THANH') return { ok: false, msg: 'Chỉ giao được đơn có món đã sẵn sàng', abort: true };
      o.receivedAt = now();
      setStatus(o, 'DA_NHAN', 'Thu ngân xác nhận đã giao món');
      let info = '';
      if (o.memberPhone && !o.loyaltyCredited) {
        const mem = db.members[o.memberPhone] || (db.members[o.memberPhone] = { phone: o.memberPhone, cups: 0, createdAt: now() });
        const earned = cupCount(o.lines) - (o.gift ? 1 : 0); // ly được tặng không tính
        mem.cups += earned;
        const created = [];
        while (mem.cups >= RULES.CUPS_PER_VOUCHER) {
          mem.cups -= RULES.CUPS_PER_VOUCHER;
          created.push(createVoucher(db, o.memberPhone, now(), 'Tích đủ 8 ly (đơn ' + o.code + ')').id);
        }
        o.loyaltyCredited = true;
        o.cupsEarned = earned;
        o.vouchersCreated = created;
        info = `Cộng ${earned} ly cho ${o.memberPhone}` + (created.length ? `, tạo ${created.length} phiếu quà` : '');
      } else if (!o.memberPhone) {
        info = 'Đơn khách vãng lai – không tích ly';
      }
      return { ok: true, info };
    });
  }

  function markRefundDone(id) {
    return tx(db => { const r = db.refunds.find(x => x.id === id); if (r) { r.done = true; r.doneAt = now(); } return { ok: true }; });
  }
  function markTxHandled(id) {
    return tx(db => { const r = db.transactions.find(x => x.id === id); if (r) { r.handled = true; r.handledAt = now(); } return { ok: true }; });
  }

  /* ------------------------------------------------------------------
   * 7. TIỆN ÍCH GIAO DIỆN
   * ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function statusBadge(status) {
    const s = ORDER_STATUS[status] || { label: status, tone: 'gray' };
    return `<span class="badge badge-${s.tone}">${esc(s.label)}</span>`;
  }
  function voucherBadge(status) {
    const s = VOUCHER_STATUS[status] || { label: status, tone: 'gray' };
    return `<span class="badge badge-${s.tone}">${esc(s.label)}</span>`;
  }

  function toast(msg, type) {
    let wrap = $('#toastWrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toastWrap'; wrap.className = 'toast-wrap'; wrap.setAttribute('aria-live', 'polite'); document.body.appendChild(wrap); }
    const el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    const icon = { success: '✓', error: '!', warn: '!', info: 'i' }[type || 'info'];
    el.innerHTML = `<span class="toast-icon">${icon}</span><span>${esc(msg)}</span>`;
    wrap.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, type === 'error' ? 4200 : 3000);
  }

  /* Hộp thoại xác nhận (trả về Promise<boolean>) */
  function confirmDialog(message, opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'modal-back show';
      back.innerHTML = `
        <div class="modal modal-sm" role="dialog" aria-modal="true">
          <div class="modal-body">
            <div class="confirm-icon ${opts.danger ? 'danger' : ''}">${opts.danger ? '!' : '?'}</div>
            <p class="confirm-text">${esc(message)}</p>
          </div>
          <div class="modal-foot">
            <button class="btn btn-outline" data-act="no">${esc(opts.cancelText || 'Không')}</button>
            <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" data-act="yes">${esc(opts.okText || 'Đồng ý')}</button>
          </div>
        </div>`;
      document.body.appendChild(back);
      const close = (v) => { back.remove(); resolve(v); };
      back.addEventListener('click', e => {
        if (e.target === back) close(false);
        const act = e.target.closest('[data-act]');
        if (act) close(act.dataset.act === 'yes');
      });
    });
  }

  /* Logo thương hiệu CHILL ĐI (SVG gốc, tự thiết kế) */
  function logoSVG(size, withText) {
    const s = size || 40;
    const mark = `<svg width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#286B32"/>
      <path d="M19 27h24l-2.6 20.5a4 4 0 0 1-4 3.5H25.6a4 4 0 0 1-4-3.5z" fill="#F7F7E9"/>
      <path d="M43 31h2.5a5 5 0 0 1 0 10H42" fill="none" stroke="#F7F7E9" stroke-width="3" stroke-linecap="round"/>
      <path d="M21.4 33h19.2l-1.6 12.6a3 3 0 0 1-3 2.6h-10a3 3 0 0 1-3-2.6z" fill="#4A8C45"/>
      <path d="M33 23c0-7 5-11 12-11 0 7-5 11-12 11z" fill="#A9CF6B"/>
      <path d="M33 23c3-4 6-6.5 10-8.6" stroke="#286B32" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <path d="M27 22c-1.5-2 1.5-3.5 0-5.5M23 22c-1.5-2 1.5-3.5 0-5.5" stroke="#F7F7E9" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    </svg>`;
    if (!withText) return mark;
    return `<span class="brand">${mark}<span class="brand-text"><b>CHILL ĐI</b><small>coffee · tea · qr order</small></span></span>`;
  }

  /* Minh họa ly nước bằng SVG theo kiểu món (không dùng ảnh ngoài) */
  let cupSeq = 0;
  function cupSVG(item, size) {
    const id = 'g' + (++cupSeq);
    const w = size || 96;
    const c1 = item.c1, c2 = item.c2;
    let inner = '';
    const style = item.style;
    if (style === 'layer') {
      inner = `<path d="M24 60h52l-4 40H28z" fill="${c2}"/>`;
    }
    if (style === 'pearl') {
      for (let i = 0; i < 11; i++) {
        const x = 32 + (i * 37) % 36, y = 108 - (i % 3) * 7 - (i * 13) % 5;
        inner += `<circle cx="${x}" cy="${y}" r="3.6" fill="#3A2418"/>`;
      }
    }
    if (style === 'fruit') {
      inner = `<circle cx="38" cy="78" r="8" fill="${c2}" opacity=".9"/><circle cx="38" cy="78" r="5.5" fill="none" stroke="#fff" stroke-width="1" opacity=".7"/>
               <circle cx="62" cy="96" r="7" fill="${c2}" opacity=".9"/><path d="M56 62l6 -4l2 7z" fill="#6FA34A"/>`;
    }
    if (style === 'juice') {
      inner = `<circle cx="64" cy="70" r="9" fill="${c2}" opacity=".7"/>`;
    }
    const ice = style === 'blend' ? '' :
      `<rect x="34" y="50" width="12" height="12" rx="3" fill="#fff" opacity=".45" transform="rotate(-12 40 56)"/>
       <rect x="52" y="54" width="11" height="11" rx="3" fill="#fff" opacity=".35" transform="rotate(14 57 59)"/>`;
    const top = style === 'blend' || style === 'cream'
      ? `<path d="M22 42c2-10 12-12 18-10 4-8 18-8 22 0 7-2 16 2 16 10z" fill="${style === 'cream' ? c2 : '#FFFFFF'}"/>
         <circle cx="40" cy="34" r="2" fill="${c1}" opacity=".6"/><circle cx="56" cy="31" r="2" fill="${c1}" opacity=".6"/>`
      : '';
    return `<svg class="cup-svg" width="${w}" height="${w * 1.25}" viewBox="0 0 100 125" aria-hidden="true">
      <defs>
        <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient>
        <linearGradient id="${id}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="119" rx="28" ry="4" fill="#000" opacity=".08"/>
      <rect x="57" y="4" width="6" height="40" rx="3" fill="#286B32" transform="rotate(12 60 24)"/>
      <path d="M20 42h60l-6.5 70a5 5 0 0 1-5 4.6h-37a5 5 0 0 1-5-4.6z" fill="#fff" opacity=".55" stroke="#DCE3D3"/>
      <path d="M23 48h54l-6 63a4 4 0 0 1-4 3.6H33a4 4 0 0 1-4-3.6z" fill="url(#${id})"/>
      ${inner}${ice}
      <path d="M23 48h54l-6 63a4 4 0 0 1-4 3.6H33a4 4 0 0 1-4-3.6z" fill="url(#${id}s)"/>
      ${top}
      <rect x="17" y="40" width="66" height="6" rx="3" fill="#E9EEE1"/>
      <path d="M38 84h24" stroke="#fff" stroke-opacity=".5" stroke-width="0"/>
      <g transform="translate(50 92)" opacity=".9"><circle r="7" fill="#fff" opacity=".85"/><path d="M-2.5 -1.5h5l-.6 4.4a1 1 0 0 1-1 .9h-1.8a1 1 0 0 1-1-.9z" fill="#286B32"/><path d="M0 -2.4c0-2 1.4-3 3.2-3 0 2-1.4 3-3.2 3z" fill="#4A8C45"/></g>
    </svg>`;
  }

  /* Mã QR THẬT (đọc được) mã hóa chuỗi mô phỏng – dùng thư viện qrcode-generator (MIT) */
  function qrSVG(text, px, opts) {
    opts = opts || {};
    if (typeof global.qrcode !== 'function') return `<div class="qr-fallback">QR</div>`;
    const qr = global.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const q = 2;
    let path = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + q} ${r + q}h1v1h-1z`;
    const size = n + q * 2;
    const logo = opts.logo ? `<g transform="translate(${size / 2 - 3.5} ${size / 2 - 3.5}) scale(${7 / 64})"><rect x="-6" y="-6" width="76" height="76" rx="12" fill="#fff"/>${logoSVG(64).replace(/<\/?svg[^>]*>/g, '')}</g>` : '';
    return `<svg class="qr-svg" width="${px || 180}" height="${px || 180}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Mã QR mô phỏng">
      <rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="${opts.color || '#1E3A22'}"/>${logo}</svg>`;
  }

  /* Biểu tượng nét (inline SVG) */
  const ICON = {
    bell: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/></svg>',
    cart: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-1.4 11.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    table: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9h18M6 9v10M18 9v10M5 5h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    cup: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 8h12l-1.3 12a1.5 1.5 0 0 1-1.5 1.3H8.8a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M5 5h14v3H5zM13 5l1.5-3"/></svg>',
    gift: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1.5S9.5 8 12 8zm0 0c2-4 6-4 6-1.5S14.5 8 12 8z"/></svg>',
    home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    receipt: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/></svg>',
    chart: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    list: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    tag: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
    cash: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>',
    qr: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg>',
    bank: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 9l9-5 9 5zM5 10v8M10 10v8M14 10v8M19 10v8M3 21h18"/></svg>',
    flag: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
    print: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>'
  };

  /* ------------------------------------------------------------------
   * 8. BẢNG CÔNG CỤ KIỂM THỬ (không thuộc giao diện thật của quán)
   *    – Tua giờ hệ thống để kiểm thử giá trị biên
   *    – Bật lỗi giả lập (tải menu, gửi OTP)
   *    – Khôi phục dữ liệu mẫu
   * ------------------------------------------------------------------ */
  function mountTestTools(extraHTML, onExtra) {
    if ($('#testTools')) return;
    const wrap = document.createElement('div');
    wrap.id = 'testTools';
    wrap.className = 'tt';
    wrap.innerHTML = `
      <button class="tt-fab" type="button" aria-expanded="false" title="Công cụ kiểm thử">🧪<span>Kiểm thử</span></button>
      <div class="tt-panel" hidden>
        <div class="tt-head">
          <b>Công cụ kiểm thử</b>
          <button class="tt-close" type="button" aria-label="Đóng">${ICON.x}</button>
        </div>
        <p class="tt-note">Không thuộc giao diện thật. Dùng để tua giờ và giả lập lỗi khi chạy test case.</p>
        <div class="tt-sec">
          <div class="tt-label">Giờ hệ thống mô phỏng</div>
          <div class="tt-clock" data-tt-clock>--</div>
          <div class="tt-offset" data-tt-offset></div>
          <div class="tt-grid">
            <button data-shift="10000">+10 giây</button>
            <button data-shift="60000">+1 phút</button>
            <button data-shift="300000">+5 phút</button>
            <button data-shift="900000">+15 phút</button>
            <button data-shift="3600000">+1 giờ</button>
            <button data-shift="86400000">+1 ngày</button>
          </div>
          <button class="tt-wide" data-reset-clock>Về giờ thực</button>
        </div>
        <div class="tt-sec">
          <div class="tt-label">Giả lập lỗi</div>
          <label class="tt-check"><input type="checkbox" data-flag="menuFail"> Lỗi tải menu</label>
          <label class="tt-check"><input type="checkbox" data-flag="otpFail"> Lỗi gửi OTP</label>
        </div>
        ${extraHTML || ''}
        <div class="tt-sec">
          <button class="tt-wide tt-danger" data-reset-all>Khôi phục dữ liệu mẫu</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const fab = $('.tt-fab', wrap), panel = $('.tt-panel', wrap);
    const toggle = (open) => { panel.hidden = !open; fab.setAttribute('aria-expanded', String(open)); };
    fab.addEventListener('click', () => toggle(panel.hidden));
    $('.tt-close', wrap).addEventListener('click', () => toggle(false));
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.shift) { shiftClock(Number(b.dataset.shift)); tick(); emitChange(); render(); }
      if (b.hasAttribute('data-reset-clock')) { resetClock(); emitChange(); render(); }
      if (b.hasAttribute('data-reset-all')) {
        if (await confirmDialog('Xóa toàn bộ dữ liệu mô phỏng và khôi phục dữ liệu mẫu ban đầu?', { danger: true, okText: 'Khôi phục' })) {
          resetAll(); toast('Đã khôi phục dữ liệu mẫu', 'success');
          setTimeout(() => location.reload(), 400);
        }
      }
      if (onExtra) onExtra(e, b);
    });
    $$('[data-flag]', wrap).forEach(cb => {
      cb.checked = !!getFlags()[cb.dataset.flag];
      cb.addEventListener('change', () => { setFlag(cb.dataset.flag, cb.checked); emitChange(); });
    });
    function render() {
      $('[data-tt-clock]', wrap).textContent = fmtDateTime(now(), true);
      const off = clockOffset();
      $('[data-tt-offset]', wrap).textContent = off ? `Đã tua: +${fmtDuration(off).replace(/^(\d+):/, (m, x) => x + ' phút ')} giây` : 'Đang dùng giờ thực';
    }
    render();
    setInterval(render, 1000);
  }

  function maskPhone(p) { return p ? p.slice(0, 4) + '***' + p.slice(7) : ''; }

  /* Hóa đơn điện tử (SCR-TT-05 / invoice.html) – chỉ tạo sau khi thanh toán (BR-TT-08) */
  function invoiceHTML(o) {
    const db = readDB();
    const gift = o.gift;
    const rows = o.lines.map((l, i) => `
      <tr>
        <td><b>${esc(l.name)}</b><div class="xs muted">Size ${l.size}${l.note ? ' · ' + esc(l.note) : ''}</div>
          ${l.isGift ? `<span class="gift-tag">Ly tặng – phiếu ${esc(l.voucherId)} (trị giá ${fmtMoney(l.listPrice)})</span>` : ''}</td>
        <td class="r">${l.qty}</td>
        <td class="r">${l.isGift ? '0đ' : fmtMoney(l.unitPrice)}</td>
        <td class="r">${fmtMoney(l.qty * l.unitPrice)}</td>
      </tr>`).join('');
    const received = (o.payments || []).reduce((s, p) => s + p.amount, 0);
    const cancelled = o.status === 'DA_HUY';
    let payState = 'Đã thanh toán';
    if (cancelled) payState = 'Đã hủy – hoàn tiền tại quầy';
    const earned = cupCount(o.lines) - (gift ? 1 : 0);
    const loyalty = o.memberPhone ? `
      <div class="dashed"></div>
      <div class="card-title" style="margin-bottom:6px">Mua 8 tặng 1</div>
      <dl class="kv">
        <dt>Thành viên</dt><dd>${esc(maskPhone(o.memberPhone))}</dd>
        <dt>Phiếu quà áp dụng</dt><dd>${gift ? esc(gift.voucherId) + ' · tặng 1 ' + esc(gift.name) + ' ' + gift.size : 'Không'}</dd>
        <dt>Ly tích lũy từ đơn</dt><dd>${cancelled ? '0 ly (đơn đã hủy)' : o.loyaltyCredited ? 'Đã cộng ' + o.cupsEarned + ' ly' : earned + ' ly · cộng khi nhận món'}</dd>
        ${o.vouchersCreated && o.vouchersCreated.length ? `<dt>Phiếu mới nhận</dt><dd>${o.vouchersCreated.map(esc).join(', ')}</dd>` : ''}
      </dl>` : '';
    return `
      <article class="invoice" id="invoice">
        ${cancelled ? '<div class="stamp void">ĐÃ HỦY</div>' : '<div class="stamp">ĐÃ THANH TOÁN</div>'}
        <div class="inv-head">
          ${logoSVG(52, true)}
          <div class="inv-title">HÓA ĐƠN ĐIỆN TỬ</div>
          <div class="xs muted">Quán cà phê tự phục vụ CHILL ĐI</div>
        </div>
        <dl class="inv-meta">
          <div><dt>Mã hóa đơn</dt><dd>${esc(o.invoiceCode)}</dd></div>
          <div><dt>Mã đơn hàng</dt><dd>${esc(o.code)}</dd></div>
          <div><dt>Bàn</dt><dd>${esc(o.table)}</dd></div>
          <div><dt>Ngày giờ đặt</dt><dd>${fmtDateTime(o.createdAt)}</dd></div>
          <div><dt>Thanh toán lúc</dt><dd>${fmtDateTime(o.invoiceAt || o.paidAt)}</dd></div>
          <div><dt>Hình thức</dt><dd>Tại quán · tự phục vụ</dd></div>
        </dl>
        <table class="inv-items">
          <thead><tr><th>Món</th><th class="r">SL</th><th class="r">Đơn giá</th><th class="r">Thành tiền</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div style="margin-top:12px">
          <div class="sum-row"><span>Tạm tính</span><span>${fmtMoney(o.subtotal)}</span></div>
          ${gift ? `<div class="sum-row"><span>Ly tặng Mua 8 tặng 1 (${esc(gift.name)} ${gift.size})</span><span>0đ</span></div>` : ''}
          <div class="row-between" style="margin-top:6px"><b style="font-size:16px">TỔNG CỘNG</b><span class="inv-total">${fmtMoney(o.total)}</span></div>
        </div>
        <div class="dashed"></div>
        <dl class="kv">
          <dt>Phương thức</dt><dd>${esc(METHOD[o.method] || '—')}</dd>
          <dt>Trạng thái thanh toán</dt><dd>${payState}</dd>
          ${o.method === 'CHUYEN_KHOAN' ? `<dt>Số tiền nhận</dt><dd>${fmtMoney(received)}</dd>` : ''}
          ${o.overpaid ? `<dt>Chênh lệch hoàn lại</dt><dd>${fmtMoney(o.overpaid)}</dd>` : ''}
        </dl>
        ${loyalty}
        <div class="dashed"></div>
        <p class="xs muted" style="text-align:center">Cảm ơn bạn đã chọn CHILL ĐI · Hóa đơn mô phỏng phục vụ báo cáo, không có giá trị pháp lý</p>
      </article>`;
  }

  /* Bộ đếm hệ thống: chạy hẹn giờ nghiệp vụ mỗi giây trên mọi trang */
  setInterval(tick, 1000);

  global.App = {
    ROLES, SHIFTS,
    RULES, MSG, ORDER_STATUS, VOUCHER_STATUS, METHOD, BANK_SAMPLE, BANKS, KEYS, ICON,
    buildVietQR, crc16, asciiOnly, paymentConfig,
    now, shiftClock, resetClock, clockOffset, getFlags, setFlag,
    readDB, tx, resetAll, onChange, emitChange, tick,
    fmtDate, fmtTime, fmtDateTime, fmtMoney, fmtCountdown, fmtDuration, startOfDayVN, voucherExpiry,
    isDelayed, isPaid, cupCount, validTable, getSession, saveSession, sessionExpired, scanTable,
    currentMember, logout, validPhone, requestOtp, verifyOtp, otpState,
    addToCart, updateCartLine, removeCartLine, placeOrder, getOwnOrder, getOrder, menuItem,
    memberVouchers, applyVoucher, removeVoucher, createGiftOnlyOrder, chooseVietQR, chooseCash, confirmZeroOrder, customerCancel,
    receiveBankTransfer, staffConfirmCash, baristaStart, baristaDone, baristaCancelIngredient, cashierHandOver,
    markRefundDone, markTxHandled,
    maskPhone, invoiceHTML,
    esc, $, $$, statusBadge, voucherBadge, toast, confirmDialog, logoSVG, cupSVG, qrSVG, mountTestTools
  };
})(window);
