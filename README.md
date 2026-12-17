# STEM-CLIL Digital Learning Hub

Ba cổng riêng, dùng chung một backend Google Apps Script:

| Trang | Người dùng | Chức năng |
|---|---|---|
| `index.html` | Học sinh (không cần tài khoản) | Vào lớp bằng mã lớp hoặc mã học sinh, học từ mới có âm thanh, flashcard, quiz hai điểm |
| `teacher.html` | Giáo viên | Quản lý lớp và bài học, tải giáo án .docx, chuẩn 25–30% tiếng Anh, trình chiếu/xuất PPTX, tiện ích lớp học |
| `admin.html` | Quản trị viên | Cấp, đặt lại mật khẩu, xóa tài khoản giáo viên; xem số lớp, bài học |

## Cài đặt (làm một lần)
1. Tạo Google Sheet từ `STEM-CLIL_Hub_Mau.xlsx` → Tiện ích mở rộng → Apps Script → dán `Code.gs`.
2. Project Settings → Script properties:
   - `REG_KEY`: mã đăng ký giáo viên do nhà trường tự đặt.
   - `ADMIN_EMAILS`: email quản trị, cách nhau bằng dấu phẩy.
3. Deploy → New deployment → Web app: Execute as **Me**, Who has access **Anyone**. Chép URL `/exec`.
4. Dán URL vào `assets/config.js` (`window.CLIL_API_URL = "..."`).
5. Tạo tài khoản quản trị đầu tiên: ở `teacher.html` bấm tạo tài khoản bằng email có trong `ADMIN_EMAILS` và `REG_KEY`; sau đó đăng nhập `admin.html` để cấp tài khoản cho giáo viên khác.

## Đưa lên GitHub Pages
Tạo repository, tải toàn bộ thư mục này (không cần `build.py`), vào Settings → Pages → Deploy from branch → `main` / root.
Học sinh vào `.../index.html`; liên kết nhanh theo lớp: `.../index.html#lop-11H1`.

## Lưu ý
- Âm thanh dùng giọng đọc có sẵn trong điện thoại/máy tính (Web Speech API), không cần tệp mp3; cần trình duyệt có giọng English.
- Khi chưa gắn URL Apps Script, hệ thống chạy thử trong trình duyệt (không dùng cho lớp thật, cổng Quản trị cần Apps Script).
- Sau khi sửa `Code.gs`, phải Deploy lại bản mới (Manage deployments → Edit → New version).

## Tải giáo án PowerPoint (.pptx)
Ở trang Giáo viên → Xưởng giáo án: chọn file .pptx. Đặt tiêu đề slide từ mới là “Vocabulary”, “Key Terms” hoặc “Từ vựng”; mỗi dòng `term – nghĩa` hoặc bảng 3 cột English | Vietnamese | Definition. Các slide Objectives, Sentence frames, Practice/Exercise được nhận diện tự động. Lưu vào lớp, học sinh bấm “Nghe tất cả từ mới” (đọc từng từ hai lần, có thể kèm định nghĩa).

Bài giảng lý thuyết không có slide từ vựng: hệ thống tự gợi ý khoảng 24 thuật ngữ từ nội dung slide (câu chứa thuật ngữ làm định nghĩa, nghĩa tiếng Việt để trống). Giáo viên bỏ chọn từ không phù hợp và điền nghĩa ngay trong danh sách trước khi lưu vào lớp.

## Kết nối Apps Script
URL `/exec` đặt trong `assets/config.js` (một lần cho mọi thiết bị). Trang Giáo viên và Quản trị tự ẩn khung kết nối khi đã có URL; cần chỉnh lại thì mở `teacher.html?setup=1` hoặc `admin.html?setup=1`.
