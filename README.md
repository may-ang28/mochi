<div align="center">
      <img src="frontend/public/mochi-logo.svg" alt=width="720" />
   </div>

## Chạy ứng dụng và ChiChat

ChiChat trên giao diện hiện tổng kết dữ liệu ngay trong trình duyệt và không tự gửi dữ liệu tài chính ra ngoài. Backend có endpoint AI tùy chọn `POST /api/chat`; khi được gọi, endpoint chuyển nội dung tin nhắn và tên người dùng (nếu có) tới dịch vụ được cấu hình trong `AI_API_URL`. Không gửi thông tin tài chính nhạy cảm trong nội dung chat nếu chưa muốn chia sẻ với dịch vụ đó.

Chạy frontend:

   ```sh
   <div align="center">
      <br />
      <img src="https://img.shields.io/badge/♡-MOCHI-F5D9E6?style=for-the-badge&labelColor=A84E9F" alt="Mochi logo" />
      <h1>MOCHI</h1>
      <p><strong>Your Friendly Personal Finance Assistant</strong></p>
      <p>Quản lý tài chính cá nhân nhẹ nhàng, rõ ràng và gần gũi hơn mỗi ngày ♡</p>
   </div>

   <div align="center">
      <img src="https://img.shields.io/badge/Pastel%20Pink-F5D9E6-F5D9E6?style=flat-square" alt="Pastel Pink" />
      <img src="https://img.shields.io/badge/Accent-A84E9F-A84E9F?style=flat-square" alt="Mochi accent" />
      <img src="https://img.shields.io/badge/White-FFFFFF-FFFFFF?style=flat-square" alt="White" />
   </div>

   <br />

   ## ♡ Giới thiệu

   **Mochi** là ứng dụng quản lý tài chính cá nhân giúp bạn theo dõi thu chi, số dư các nguồn tiền và ngân sách theo danh mục. Giao diện thân thiện kết hợp cùng Mochi, nhiệm vụ và phần thưởng để việc chăm sóc tài chính trở nên thú vị hơn.

   ## ✿ Các chức năng chính

   | Chức năng | Mô tả |
   |:--|:--|
   | **Tổng quan Home** | Theo dõi tổng thu, tổng chi và tổng số dư của các nguồn MO; số dư âm được tính vào nợ. |
   | **Giao dịch & ngân sách** | Ghi nhận khoản chi vào hũ danh mục, hỗ trợ danh mục con và cập nhật số dư nguồn. |
   | **Nguồn MO** | Quản lý nhiều nguồn tiền, tùy chỉnh loại nguồn và xem tổng nợ hoặc MO đang cho mượn. |
   | **Mochi & phần thưởng** | Hoàn thành nhiệm vụ để nhận sao, dùng sao mua phụ kiện và tùy chỉnh diện mạo. |
   | **ChiChat** | Tổng kết dữ liệu ngay trong trình duyệt; giao diện hiện không gọi endpoint AI backend. |
   | **Sao lưu & khôi phục** | Xuất dữ liệu và tùy chỉnh thành tệp JSON, hoặc nhập tệp để khôi phục. |

   ## ♡ Công nghệ sử dụng

   - **Frontend:** JavaScript, npm, Vite.
   - **Backend:** Node.js, Express.
   - **Giới hạn yêu cầu:** `express-rate-limit`.
   - **AI tùy chọn:** endpoint `POST /api/chat`, cấu hình bằng `AI_API_URL` và `AI_API_KEY`.

   ## ✿ Kiến trúc hệ thống

   ```text
   Người dùng
         │
         ▼
   Frontend (Vite) ── ChiChat tổng kết dữ liệu trong trình duyệt
         │
         └── API tùy chọn ── Backend (Express) ── Dịch vụ AI đã cấu hình
   ```

   ChiChat trên giao diện không tự gửi dữ liệu tài chính ra ngoài. Khi endpoint AI được gọi, nội dung tin nhắn và tên người dùng (nếu có) được chuyển tới dịch vụ cấu hình trong `AI_API_URL`. Không gửi thông tin tài chính nhạy cảm nếu bạn không muốn chia sẻ với dịch vụ đó.

   ## ♡ Cấu trúc thư mục

   ```text
   .
   ├── frontend/          # Ứng dụng giao diện
   └── backend/           # API Express và cấu hình môi trường mẫu
         └── .env.example
   ```

   ## ✿ Hướng dẫn cài đặt

   ### Chạy frontend

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

   Mở địa chỉ Vite hiển thị trong terminal.

   ### Cấu hình backend

   Sao chép `backend/.env.example` thành `backend/.env`. Đặt `CORS_ORIGINS` thành danh sách origin được phép, phân tách bằng dấu phẩy. Nếu dùng endpoint AI, cấu hình `AI_API_KEY` cùng `AI_API_URL`. Backend giới hạn `/api` ở 100 yêu cầu mỗi 15 phút và `/api/chat` ở 10 yêu cầu mỗi 15 phút.

   ## ♡ Hình ảnh giao diện

   <div align="center">
      <img src="docs/screenshots/home.png" alt="Giao diện Home của Mochi" width="720" />
      <p><sub>Home — tổng quan tài chính của bạn</sub></p>
   </div>

   ## ✿ Thành viên thực hiện

   | Thành viên | Vai trò |
   |:--|:--|
   | *Nguyễn Ngọc Mỹ Anh* | *PPT + README.md* |
   | *Lê Nguyễn Quỳnh Trang* | *Báo cáo + 2/3 code* |
   <br />

   <div align="center">
      <sub>Made with ♡ and a little Mochi magic</sub>
   </div>