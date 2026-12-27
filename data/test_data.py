"""Dữ liệu kiểm thử (data-driven) – mỗi bộ ứng với một test case trong bộ test case của nhóm.
Thời gian tính bằng giây kể từ mốc bắt đầu của quy tắc tương ứng."""
import pytest

M = 60  # giây/phút

# FR-QR-01 – Phiên bàn 120 phút (TC-QR-013 – 015)
QR_SESSION = [
    pytest.param(119 * M + 59, True, id='TC-QR-013'),   # 119:59 – còn hiệu lực
    pytest.param(120 * M, False, id='TC-QR-014'),       # đúng 120:00 – hết hạn
    pytest.param(120 * M + 1, False, id='TC-QR-015'),   # 120:01 – hết hạn
]

# FR-TD-03 – Cờ chậm trễ pha chế 15 phút (TC-TD-007 – 009)
TD_DELAY = [
    pytest.param(14 * M + 59, False, id='TC-TD-007'),
    pytest.param(15 * M, False, id='TC-TD-008'),
    pytest.param(15 * M + 1, True, id='TC-TD-009'),
]

# FR-TV-01 – Số điện thoại 10 chữ số bắt đầu bằng 0 (TC-TV-002 – 004)
TV_PHONE = [
    pytest.param('0901234567', True, id='TC-TV-002'),
    pytest.param('090123456', False, id='TC-TV-003'),
    pytest.param('09012345678', False, id='TC-TV-004'),
]

# FR-TV-03 – OTP hiệu lực 180 giây (TC-TV-010 – 012)
TV_OTP_TTL = [
    pytest.param(179, True, id='TC-TV-010'),
    pytest.param(180, True, id='TC-TV-011'),
    pytest.param(181, False, id='TC-TV-012'),
]

# FR-TV-03 – Số lần nhập sai (TC-TV-014, 015)
TV_OTP_WRONG = [
    pytest.param(2, 'Mã OTP không đúng. Bạn còn 1 lần thử', id='TC-TV-014'),
    pytest.param(3, 'Bạn đã nhập sai quá 3 lần, vui lòng gửi lại mã mới', id='TC-TV-015'),
]

# FR-TV-03 – Độ dài OTP 6 chữ số (TC-TV-016, 017)
TV_OTP_LEN = [
    pytest.param('12345', id='TC-TV-016'),
    pytest.param('1234567', id='TC-TV-017'),
]

# FR-TV-03 – Gửi lại mã sau 60 giây (TC-TV-019 – 021)
TV_RESEND = [
    pytest.param(59, False, id='TC-TV-019'),
    pytest.param(60, True, id='TC-TV-020'),
    pytest.param(61, True, id='TC-TV-021'),
]

# FR-TV-03 – Tối đa 3 lần gửi mã trong 15 phút (TC-TV-023 – 025)
# (thời điểm lần gửi cuối, số lần gửi, được gửi?)
TV_SEND_LIMIT = [
    pytest.param(2 * M, 3, True, id='TC-TV-023'),
    pytest.param(14 * M + 59, 4, False, id='TC-TV-024'),
    pytest.param(15 * M, 4, True, id='TC-TV-025'),
]

# FR-KM-02 – Tích ly Mua 8 tặng 1 (TC-KM-007 – 012): (ly trên thẻ, các dòng món, ly sau, số phiếu mới)
KM_ACCUMULATE = [
    pytest.param(6, [1], 7, 0, id='TC-KM-007'),
    pytest.param(7, [1], 0, 1, id='TC-KM-008'),
    pytest.param(7, [2], 1, 1, id='TC-KM-009'),
    pytest.param(5, [10], 7, 1, id='TC-KM-010'),
    pytest.param(0, [8, 8], 0, 2, id='TC-KM-011'),
    pytest.param(7, [10], 1, 2, id='TC-KM-012'),
]

# FR-KM-05 – Hạn dùng phiếu quà (TC-KM-023 – 025): giây so với thời điểm hết hạn
KM_VOUCHER_EXPIRY = [
    pytest.param(-1, True, id='TC-KM-023'),
    pytest.param(0, False, id='TC-KM-024'),
    pytest.param(1, False, id='TC-KM-025'),
]

# FR-TT-02/04 – Hạn thanh toán 10 phút (giây kể từ lúc hiện QR / chọn tiền mặt)
TT_QR_DEADLINE = [
    pytest.param(9 * M + 59, True, id='TC-TT-009'),
    pytest.param(10 * M, True, id='TC-TT-032'),
    pytest.param(10 * M + 1, False, id='TC-TT-010'),
]
TT_CASH_DEADLINE = [
    pytest.param(9 * M + 59, True, id='TC-TT-008'),
    pytest.param(10 * M, True, id='TC-TT-033'),
    pytest.param(10 * M + 1, False, id='TC-TT-007'),
]
