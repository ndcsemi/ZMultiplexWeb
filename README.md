# ZMultiplex – by nDcSemi

Dùng nhiều tài khoản Zalo trên một máy. Thanh bên trái để chọn tài khoản, bên phải hiện Zalo của tài khoản đó.

## Chạy thử (máy bạn)
1. Cài Node.js bản LTS: https://nodejs.org
2. Mở thư mục này, bấm vào thanh địa chỉ, gõ `cmd` rồi Enter.
3. Chạy:
   ```
   npm install
   npm start
   ```

## Tạo file cài đặt để gửi người khác
```
npm run build
```
→ Ra file `dist\ZMultiplex-Setup.exe`. Người dùng chỉ cần bấm đúp file này, app tự cài và tạo biểu tượng ngoài Desktop.
(Windows có thể cảnh báo "Windows protected your PC" vì app chưa ký số → bấm **More info → Run anyway**.)

## Tính năng
- Thanh bên hiện ảnh, tên Zalo, trạng thái đăng nhập, số tin chưa đọc; bấm « để thu gọn
- Bấm tài khoản bên trái để chuyển, hoặc Ctrl + 1…9
- Tự lấy ảnh đại diện Zalo sau khi đăng nhập
- Chấm đỏ báo số tin chưa đọc, nhấp nháy Taskbar khi có tin mới
- Chuột phải vào tài khoản: Đổi tên / Tải lại / Đăng xuất & xoá
- Kéo thả để sắp xếp thứ tự tài khoản
- Nút dưới: phóng to/thu nhỏ chữ, toàn màn hình, ghim cửa sổ, tải lại
- Bấm X → thu xuống khay hệ thống (góc phải Taskbar), vẫn nhận tin nhắn
- Đăng nhập được lưu lại, lần sau mở không cần quét QR
