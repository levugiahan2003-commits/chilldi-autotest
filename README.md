# Bộ kiểm thử tự động CHILL ĐI

Kiểm thử tự động giao diện prototype CHILL ĐI (thư mục `app/`) bằng **Playwright + pytest**, theo mô hình Page Object
và dữ liệu kiểm thử tách riêng (data-driven). Mỗi test mang đúng mã test case trong bộ test case của nhóm.

## Cấu trúc

```
app/                   prototype CHILL ĐI (HTML/JS tĩnh)
conftest.py            máy chủ web, trình duyệt, điều khiển đồng hồ, chụp ảnh, xuất kết quả
pages/                 Page Object: customer.py (khách hàng), staff.py (nhân viên – bước chuẩn bị)
data/test_data.py      bảng dữ liệu biên cho các test data-driven
data/sql/              lược đồ và VIEW v_the_thanh_vien (kiểm thử CSDL trên SQLite)
tests/                 kịch bản kiểm thử theo nhóm QR, TD, TV, KM, TT
.github/workflows/     quy trình CI chạy kiểm thử hồi quy trên GitHub Actions
reports/               (sinh ra khi chạy) report.html, results.json, results.csv, shots/
```

## Chạy trên máy

```bash
pip install -r requirements.txt
python -m playwright install chromium
python -m pytest                      # chạy toàn bộ
python -m pytest -m smoke             # chỉ luồng chính
python -m pytest -k TC-TV-011         # một test case
HEADED=1 python -m pytest -k TC-QR    # mở trình duyệt để quan sát (Windows: set HEADED=1)
```

Mở `reports/report.html` để xem báo cáo (kèm ảnh màn hình từng test).
`reports/results.csv` có cột Mã TC – Trạng thái – Kết quả thực tế để dán vào Sheet test case.

## Điều khiển thời gian

Đồng hồ trình duyệt được Playwright "đóng băng" (`context.clock`). Hàm `sim.set_time(mốc)` đưa giờ nghiệp vụ
của prototype tới đúng mốc và giữ đứng yên, nhờ đó kiểm tra chính xác các giá trị biên như 179/180/181 giây
mà không phải chờ thời gian thật.

## Đưa lên GitHub để chạy CI

1. Tạo repository mới trên GitHub (Private cũng được).
2. Trong thư mục này: `git init`, `git add .`, `git commit -m "Bo kiem thu tu dong"`,
   `git branch -M main`, `git remote add origin <URL repo>`, `git push -u origin main`.
3. Vào tab **Actions** của repo: quy trình "CHILL DI - Kiem thu tu dong" tự chạy; báo cáo nằm ở mục Artifacts.
