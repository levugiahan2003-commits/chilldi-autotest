# CHILL ĐI – Prototype hệ thống quản lý quán cà phê tự phục vụ tích hợp QR Code

Prototype Front-end (HTML5 + CSS3 + JavaScript thuần) phục vụ báo cáo môn **Đảm bảo chất lượng và Kiểm thử phần mềm**.
Dữ liệu, quy tắc nghiệp vụ và câu thông báo bám theo **bản tóm tắt SRS đã chốt** và **menu CHILL ĐI** của nhóm.

---

## 1. Cách chạy

**Cách 1 – mở trực tiếp:** giải nén, mở `index.html` bằng Chrome / Edge / Firefox.

**Cách 2 – chạy máy chủ tĩnh (khuyến nghị, để mở trên điện thoại cùng mạng Wi-Fi):**

```bash
cd chilldi
python -m http.server 8080
# Máy tính:  http://localhost:8080
# Điện thoại: http://<IP-máy-tính>:8080/customer.html?ban=B05
```
Hoặc dùng tiện ích **Live Server** của VS Code.

> Mã QR của 20 bàn ở `index.html` là mã QR thật, chứa đường dẫn tới `customer.html?ban=Bxx`. Khi chạy bằng cách 2 với địa chỉ IP, có thể quét trực tiếp bằng camera điện thoại.

**Mẹo kiểm thử nhiều vai trò cùng lúc:** mở `customer.html?ban=B05` (thu nhỏ cửa sổ hoặc bật chế độ thiết bị di động của DevTools) và `staff.html` ở **hai tab cạnh nhau**. Khi nhân viên bấm "Bắt đầu" / "Hoàn thành" / "Đã giao", màn hình khách tự cập nhật mà không cần tải lại trang.

---

## 2. Cấu trúc thư mục

```
chilldi/
├── index.html          Trang chủ prototype: chọn phân hệ, mô phỏng quét QR 20 bàn
├── customer.html       Phân hệ khách hàng (mobile-first, SPA điều hướng bằng hash)
├── staff.html          Phân hệ nhân viên: Thu ngân · Pha chế · Đối soát & hoàn tiền
├── manager.html        Phân hệ quản lý: Doanh thu · Menu · Danh mục · Đơn hàng
├── invoice.html        Hóa đơn điện tử (in / lưu PDF)
├── css/style.css       Hệ thống nhận diện & toàn bộ giao diện, responsive, in ấn
├── js/common.js        Dữ liệu mẫu, quy tắc nghiệp vụ, đồng hồ mô phỏng, tiện ích UI, công cụ kiểm thử
├── js/customer.js      Màn hình khách hàng
├── js/staff.js         Màn hình nhân viên
├── js/manager.js       Màn hình quản lý
├── js/invoice.js       Hóa đơn
├── js/xlsx-lite.js    Tạo file Excel .xlsx cho báo cáo (tự viết, không thư viện)
├── js/index.js         Trang chủ
└── assets/
    ├── logo.svg        Logo CHILL ĐI (tự thiết kế)
    └── vendor/qrcode.js  Thư viện tạo mã QR (qrcode-generator, MIT, Kazuhiko Arase)
```

Hình ly đồ uống được vẽ bằng SVG trong `common.js`, nên prototype không cần ảnh ngoài và vẫn chạy khi không có mạng (riêng font Be Vietnam Pro cần mạng, nếu không có sẽ dùng font hệ thống).

---

## 3. Cấu trúc màn hình và điều hướng

```
index.html ──► customer.html?ban=B05
                 │  (mã bàn sai / thiếu / phiên quá 120') ──► SCR-QR-01 Lỗi QR / phiên hết hạn
                 ▼
               Chào mừng (Bàn B05) ──► SCR-QR-02 Menu ──► SCR-DM-01 Chi tiết món (bottom sheet)
                                            │
                                            ▼
                                     SCR-DM-02 Giỏ hàng ──► [Kiểm tra lại đơn] ──► Xác nhận đặt món
                                                                                   (đơn CHO_THANH_TOAN)
                                                                                         ▼
                                     SCR-TT-01 Thanh toán (khối Phiếu quà · đơn 0đ → "Xác nhận đơn")
                                       ├─► SCR-TT-02 VietQR (đếm ngược 10:00) ─┐
                                       ├─► SCR-TT-03 Tại quầy (mã đơn cỡ lớn) ──┤──► SCR-TT-04 Thất bại
                                       │                                        │      (Thanh toán lại / Đổi PT / Hủy)
                                       └────────────────────────────────────────┴──► SCR-TT-05 Thành công + hóa đơn
                                                                                         ▼
                                                                         SCR-TD-01 Theo dõi đơn (tự cập nhật)
               Thanh điều hướng dưới: Trang chủ · Thực đơn · Đơn của tôi · Thành viên
               Thành viên: SCR-TV-01 Số điện thoại ──► SCR-TV-02 OTP ──► SCR-TV-03 Thẻ x/8 + phiếu quà

staff.html   #cashier  Thu ngân: tìm mã đơn, "Xác nhận đã thu tiền mặt", "Đã giao"
             #barista  Pha chế: 3 cột Chờ / Đang pha / Hoàn thành, cờ chậm trễ, hủy do hết nguyên liệu
             #recon    Đối soát giao dịch, danh sách hoàn tiền, webhook ngân hàng giả lập
manager.html #overview (doanh thu + xuất báo cáo) · #menu · #categories · #orders · #employees · #payment
invoice.html?code=DH0123
```

Route của khách: `#/`, `#/menu`, `#/cart`, `#/orders`, `#/pay/DHxxxx`, `#/qr/DHxxxx`, `#/cash/DHxxxx`, `#/fail/DHxxxx`, `#/done/DHxxxx`, `#/track/DHxxxx`, `#/member`.

---

## 4. Dữ liệu mẫu có sẵn

| Dữ liệu | Giá trị |
|---|---|
| Menu | 5 danh mục (DM01–DM05), 20 món (MON01–MON20), giá S/M/L theo menu CHILL ĐI |
| Món hết hàng | MON05 Cà phê cốt dừa, MON19 Sinh tố bơ |
| Món tên dài | MON16 (52 ký tự) |
| Bàn | B01–B20 |
| Thành viên | `0901234567`: thẻ 7/8, chưa có phiếu (tiền điều kiện TC-KM-005) · `0912345678`: thẻ 3/8, 1 phiếu Có thể dùng, 1 phiếu Hết hạn |
| Đơn | Khoảng 100 đơn đã hoàn tất trong 7 ngày (minh họa doanh thu) và 4 đơn đang xử lý, trong đó 1 đơn đã pha quá 15 phút |
| Đối soát | 1 giao dịch sai nội dung ("cafe") |

Bấm **🧪 Kiểm thử → Khôi phục dữ liệu mẫu** để đưa toàn bộ về trạng thái ban đầu.

---

## 5. Bảng công cụ kiểm thử (nút 🧪 ở góc dưới mỗi trang)

Bảng này **không thuộc giao diện thật**, chỉ dùng để chạy test case:

- **Tua giờ hệ thống:** +10 giây, +1 phút, +5 phút, +15 phút, +1 giờ, +1 ngày; "Về giờ thực". Mọi bộ đếm (VietQR 10:00, tiền mặt 10:00, OTP 180s, gửi lại 60s, khóa 15 phút, cờ chậm trễ 15 phút, phiên 120 phút, HSD phiếu) đều dùng giờ mô phỏng này. Nhờ vậy có thể kiểm thử các giá trị biên 9:59 / 10:00 / 10:01 và ngày 14 / 15 / 16.
- **Giả lập lỗi:** lỗi tải menu, lỗi gửi OTP.
- **Phiên bàn** (trên trang khách): làm phiên hết hạn ngay.
- **Webhook ngân hàng giả lập:** nằm ở màn hình VietQR của khách (mục "Mô phỏng ngân hàng") và ở `staff.html#recon`. Có thể gửi giao dịch đủ tiền, thiếu, thừa, sai nội dung hoặc báo trùng.

---

## 6. Chức năng đã mô phỏng

**Khách hàng**
- Nhận diện bàn từ tham số QR (`?ban=B05`). Mã sai hoặc ngoài B01–B20 sẽ báo lỗi. Phiên bàn có hiệu lực 120 phút; quét lại trên cùng điện thoại thì dùng lại phiên.
- Menu theo danh mục, tìm kiếm không dấu, giá S/M/L, nhãn "Hết hàng" (vẫn hiển thị nhưng không chọn được). Giả lập lỗi tải menu kèm nút Thử lại.
- Chi tiết món: chọn size (giá cập nhật), số lượng 1–10, ghi chú có bộ đếm 0/100.
- Giỏ hàng: đổi size, tăng/giảm/nhập số lượng, sửa ghi chú, xóa dòng, tạm tính, thanh x/20 ly. Màn hình **Kiểm tra lại đơn** trước khi xác nhận.
- Kiểm tra lại tình trạng còn hàng khi xác nhận (quản lý đổi MON03 sang Hết hàng ở tab khác thì giỏ hàng cập nhật ngay).
- Sinh mã đơn `DHxxxx`; đơn ở trạng thái CHO_THANH_TOAN.
- Thanh toán: khối Phiếu quà (chỉ với đơn của thành viên, áp/gỡ trước khi chọn phương thức). Phiếu **tặng thêm 1 ly bất kỳ**: khách tự chọn món và size, ly tặng được thêm vào đơn với giá 0đ, các ly khách đang mua giữ nguyên giá. Ly tặng tính vào giới hạn 20 ly và không được tích lũy.
- Đơn 0đ (T12): ở thẻ thành viên bấm **"Chỉ đổi lấy 1 ly"** để tạo đơn chỉ gồm ly tặng; màn hình thanh toán chỉ có nút "Xác nhận đơn".
- VietQR: nếu quản lý đã nhập tài khoản ở **Cài đặt thanh toán** (`manager.html#payment`), mỗi đơn có mã **VietQR chuẩn NAPAS** chứa sẵn ngân hàng, số tài khoản, **số tiền** và **nội dung = mã đơn**. Quét bằng app ngân hàng sẽ tự điền, khách không phải gõ tay. Nếu chưa cấu hình thì hiện mã QR mô phỏng. Có đếm ngược 10:00, nút đổi phương thức và nút hủy đơn.
- Tiền mặt: mã đơn cỡ lớn, đếm ngược 10:00, đổi sang chuyển khoản, hủy; quá hạn thì đơn tự hủy.
- Thất bại: lý do (hết hạn QR / thiếu tiền), Thanh toán lại (mã QR mới, đếm lại 10:00), Đổi phương thức, Hủy đơn.
- Thành công: hóa đơn điện tử và nút Theo dõi đơn.
- Theo dõi đơn: thanh tiến trình 4 bước, nhãn 7 trạng thái, cờ "Chậm hơn dự kiến", thông báo hủy/hoàn tiền, lịch sử trạng thái, chuông thông báo và toast khi trạng thái đổi.
- Khách chỉ xem được đơn trong phiên của mình; mã đơn lạ sẽ báo lỗi.
- Thành viên: đăng nhập/đăng ký bằng số điện thoại và OTP 6 số. OTP hết hạn sau 180 giây, nhập sai tối đa 3 lần, gửi lại sau 60 giây, khóa 15 phút nếu gửi quá 3 lần trong 15 phút. Mã OTP hiện trong "tin nhắn mô phỏng".
- Thẻ x/8 ly bằng biểu tượng ly, danh sách phiếu kèm trạng thái và dòng "HSD: dd/mm/yyyy", nút Đăng xuất.

**Nhân viên**
- Thu ngân: tìm mã đơn, xác nhận đã thu tiền mặt (T3), "Đã giao" (T11, cộng ly cho thành viên, tạo phiếu khi đủ 8 ly).
- Pha chế: bảng 3 cột, đồng hồ chờ/pha, cờ chậm trễ sau 15 phút, Bắt đầu (T8), Hoàn thành (T10), hủy do hết nguyên liệu (T9: thêm vào danh sách hoàn tiền, trả phiếu quà kèm hạn mới 15 ngày).
- Đối soát: giao dịch sai nội dung, không tìm thấy đơn hoặc tiền về sau hạn; danh sách hoàn tiền (thiếu tiền, thừa tiền, thanh toán lần 2, hủy hết nguyên liệu); nhật ký webhook.

**Quản lý**
- Quản lý doanh thu: chọn kỳ Hôm nay / 7 ngày / 30 ngày / Tùy chọn (từ ngày – đến ngày); **bấm vào một cột của biểu đồ** để xem danh sách đơn của ngày (hoặc giờ) đó, bấm "Xem" để xem chi tiết từng đơn.
- **Xuất báo cáo:** Excel `.xlsx` (4 sheet: Tổng quan, Theo ngày, Chi tiết đơn, Theo món – tạo ngay trên trình duyệt, không cần thư viện) hoặc PDF khổ A4 (qua hộp thoại in).
- **Quản lý nhân viên:** thêm / sửa / xóa; mã NV tự sinh; kiểm tra họ tên, SĐT 10 số không trùng; vai trò Quản lý / Thu ngân / Pha chế; ca làm; trạng thái Đang làm / Tạm nghỉ; không cho xóa hoặc đổi vai trò quản lý cuối cùng.
- Cài đặt thanh toán: chọn ngân hàng, nhập số tài khoản và tên chủ tài khoản, xem trước mã VietQR mẫu (70.000đ, DH0123).
- Dashboard: tổng doanh thu, tổng số đơn, số ly đã bán, giá trị TB/đơn, so sánh kỳ trước, biểu đồ theo giờ/ngày, món bán chạy, giao dịch gần nhất.
- Menu: thêm / sửa / xóa món (kiểm tra tên trùng, giá bội số 1.000đ, S ≤ M ≤ L), bật tắt Còn hàng – Hết hàng.
- Danh mục: thêm / đổi tên / xóa (không cho xóa khi còn món).
- Đơn hàng: lọc theo trạng thái, tìm theo mã đơn hoặc bàn, xem lịch sử trạng thái.

**Hóa đơn:** logo, mã hóa đơn, mã đơn, ngày giờ, bàn, món/size/SL/đơn giá, tổng tiền, phương thức, trạng thái thanh toán, thông tin Mua 8 tặng 1. Có nút In hóa đơn và nút Tải PDF (dùng hộp thoại in → "Lưu dưới dạng PDF"); khổ in 80 mm.

---

## 7. Chức năng CHƯA tích hợp Backend (chỉ mô phỏng phía Front-end)

| Nghiệp vụ | Cách mô phỏng | Khi triển khai thật |
|---|---|---|
| Lưu trữ dữ liệu | `localStorage` của trình duyệt (mỗi trình duyệt là một "máy chủ" riêng) | CSDL + API phía máy chủ |
| Phiên bàn & đồng bộ trạng thái | Sự kiện `storage` giữa các tab + kiểm tra mỗi giây | WebSocket / SSE |
| Thanh toán VietQR | Mã VietQR chuẩn (EMVCo/NAPAS, có CRC) tạo ngay trên trình duyệt từ tài khoản quản lý nhập. Tiền chuyển thật sẽ vào tài khoản đó nhưng hệ thống **không tự nhận biết** | Dịch vụ theo dõi số dư (SePay, Casso…) gọi webhook |
| Webhook ngân hàng `POST /api/payments/webhook` | Form giả lập trên giao diện | Endpoint máy chủ, kiểm tra chữ ký |
| Gửi OTP | Mã hiển thị trong "tin nhắn mô phỏng", không gửi SMS | Dịch vụ SMS/OTP |
| Giờ hệ thống | Giờ trình duyệt + độ lệch tua giờ, múi giờ Việt Nam | Giờ máy chủ (múi giờ Việt Nam) |
| Xác thực nhân viên / quản lý | Có quản lý hồ sơ nhân viên nhưng chưa có đăng nhập / phân quyền | Tài khoản và phân quyền theo vai trò |
| Quản lý nguyên liệu | Không làm (ngoài phạm vi prompt giao diện) | Theo SRS mục Quản lý |
| Xuất PDF | Hộp thoại in của trình duyệt | Sinh PDF phía máy chủ |

Dữ liệu doanh thu 7 ngày là **dữ liệu mẫu sinh tự động** để minh họa biểu đồ, không phải số liệu khảo sát.

---

## 8. Các điểm cần nhóm xác nhận (phát hiện khi dựng giao diện)

1. **Prompt và SRS lệch nhau.** Prompt dùng danh mục Trà/Cacao/Bơ/Matcha/Sữa, bàn "C01", "lịch sử mua hàng", timeline 7 trạng thái. Prototype làm theo **SRS và menu đã chốt**: 5 danh mục, bàn B01–B20, không làm lịch sử mua hàng, thanh tiến trình 4 bước kèm nhãn của cả 7 trạng thái.
2. **Phiếu quà = tặng thêm 1 ly** (đã chỉnh theo bài làm của nhóm): không giảm trực tiếp vào ly đang mua. Đơn 0đ (T12) chỉ xảy ra khi khách chỉ đổi phiếu lấy ly tặng, không mua thêm.
3. **Phiếu quà khi thanh toán thất bại.** SRS ghi "thanh toán thất bại thì phiếu trở về KHA_DUNG", và "đã chọn phương thức thì không áp/gỡ phiếu". Prototype làm đúng như vậy: khi đơn sang TT_THAT_BAI, phiếu được trả về và ly tặng bị gỡ khỏi đơn; khách không áp lại được cho đơn đó. Nhóm nên xác nhận hành vi này có đúng ý không.
4. **Mốc tính hạn tiền mặt.** BR-TT-07 trong tài liệu quy ước ghi "tính từ lúc xác nhận đơn", còn bản SRS chốt ghi "kể từ khi chọn tiền mặt". Prototype dùng **thời điểm chọn tiền mặt**.
5. **Tiền chuyển khoản về sau khi khách đã đổi sang tiền mặt.** Prototype không tự xác nhận giao dịch này mà đưa vào danh sách đối soát (LATE).
6. **Người bấm "Đã giao" (T11).** Tài liệu quy ước ghi là Pha chế, còn SRS chốt ghi là **Thu ngân**. Prototype đặt nút ở màn hình Thu ngân.
7. **Đơn CHO_THANH_TOAN chưa chọn phương thức** không có hạn tự hủy, vì SRS chưa quy định.
