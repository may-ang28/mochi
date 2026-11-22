# ♡ MOCHI – YOUR FRIENDLY PERSONAL FINANCE ASSISTANT

<div align="center">
  <img src="frontend/public/mochi-logo.svg" alt="Mochi Logo" width="180" />

  <h2>MOCHI</h2>
  <p><strong>Your Friendly Personal Finance Assistant</strong></p>
  <p>Quản lý tài chính cá nhân nhẹ nhàng, rõ ràng và gần gũi hơn mỗi ngày ♡</p>

  ![Pastel Pink](https://img.shields.io/badge/Pastel%20Pink-F5D9E6?style=flat-square)
  ![Accent](https://img.shields.io/badge/Accent-A84E9F?style=flat-square)
  ![Frontend](https://img.shields.io/badge/Frontend-React%20%7C%20TypeScript-blue?style=flat-square)
  ![Backend](https://img.shields.io/badge/Backend-Node.js%20%7C%20Express-green?style=flat-square)
</div>

---

## 1. Giới thiệu dự án

**Mochi** là ứng dụng quản lý tài chính cá nhân được xây dựng nhằm hỗ trợ người dùng theo dõi thu nhập, chi tiêu, ngân sách và các nguồn tiền một cách trực quan, thuận tiện.

Ứng dụng kết hợp giao diện thân thiện với các chức năng quản lý tài chính và hệ thống nhiệm vụ, phần thưởng, giúp người dùng hình thành thói quen quản lý tài chính cá nhân hiệu quả hơn.

## 2. Các chức năng chính

| Chức năng | Mô tả |
|---|---|
| **Tổng quan Home** | Theo dõi tổng thu, tổng chi và số dư các nguồn tiền. |
| **Giao dịch** | Thêm, chỉnh sửa và quản lý các giao dịch thu, chi và những loại giao dịch liên quan. |
| **Ngân sách** | Thiết lập và theo dõi ngân sách theo danh mục. |
| **Nguồn tiền** | Quản lý nhiều nguồn tiền, theo dõi số dư, khoản nợ và khoản cho mượn. |
| **Mochi & nhiệm vụ** | Hoàn thành nhiệm vụ để nhận điểm thưởng và sử dụng điểm để tùy chỉnh nhân vật. |
| **ChiChat** | Hỗ trợ tổng kết dữ liệu tài chính ngay trong trình duyệt. |
| **Sao lưu và khôi phục** | Xuất dữ liệu và tùy chỉnh thành tệp JSON, nhập tệp JSON để khôi phục dữ liệu. |

## 3. Công nghệ sử dụng

Các công nghệ chính được sử dụng trong dự án:

| Thành phần | Công nghệ |
|---|---|
| Giao diện người dùng | React, TypeScript |
| Công cụ xây dựng và phát triển | Vite |
| Lưu trữ dữ liệu phía trình duyệt | IndexedDB, Dexie |
| Backend | Node.js, Express, TypeScript |
| Cơ sở dữ liệu phía máy chủ | PostgreSQL |
| Giới hạn tần suất yêu cầu | express-rate-limit |
| Quản lý mã nguồn | Git, GitHub |

## 4. Kiến trúc hệ thống

Mochi được tổ chức theo mô hình frontend và backend tách biệt.

```text
                 NGƯỜI DÙNG
                      |
                      v
              FRONTEND (React)
                      |
          +-----------+-----------+
          |                       |
          v                       v
    IndexedDB / Dexie       Các API Backend
    Lưu dữ liệu cục bộ             |
                                  v
                          BACKEND (Express)
                                  |
                         +--------+--------+
                         |                 |
                         v                 v
                    PostgreSQL       API AI tùy chọn
```

**Frontend:** Hiển thị giao diện, xử lý nghiệp vụ và lưu trữ dữ liệu ứng dụng trên trình duyệt thông qua IndexedDB.

**Backend:** Cung cấp các API phục vụ những chức năng phía máy chủ, bao gồm xác thực tài khoản và endpoint AI tùy chọn.

**ChiChat:** Phần tổng kết dữ liệu hiện được thực hiện trong trình duyệt. Giao diện hiện tại không tự động gửi dữ liệu tài chính đến dịch vụ AI bên ngoài.

**Lưu ý về quyền riêng tư:** Khi endpoint `POST /api/chat` được gọi, nội dung tin nhắn và tên người dùng (nếu có) được chuyển đến dịch vụ được cấu hình trong `AI_API_URL`. Người dùng không nên gửi thông tin tài chính nhạy cảm nếu không muốn chia sẻ với dịch vụ đó.

## 5. Cấu trúc thư mục

```text
Mochi/
│
├── frontend/
│   ├── public/              # Hình ảnh và tài nguyên tĩnh
│   ├── src/                 # Mã nguồn giao diện và xử lý nghiệp vụ
│   ├── package.json         # Dependencies và scripts frontend
│   └── ...
│
├── backend/
│   ├── src/                 # Mã nguồn API và xử lý phía máy chủ
│   ├── migrations/          # Các tệp migration cơ sở dữ liệu
│   ├── .env.example         # Mẫu cấu hình môi trường
│   ├── package.json         # Dependencies và scripts backend
│   └── ...
│
├── docs/
│   └── screenshots/         # Hình ảnh minh họa giao diện
│
└── README.md
```

## 6. Yêu cầu môi trường

Trước khi cài đặt, cần chuẩn bị:

- Node.js và npm tương thích với các phiên bản dependencies trong dự án.
- Git để tải mã nguồn.
- Trình duyệt hiện đại có hỗ trợ IndexedDB.
- PostgreSQL nếu cần chạy các chức năng backend phụ thuộc cơ sở dữ liệu.
- Visual Studio Code hoặc trình soạn thảo mã nguồn tương đương.

Kiểm tra môi trường bằng lệnh:

```bash
node -v
npm -v
git --version
```

## 7. Hướng dẫn cài đặt

### 7.1. Tải mã nguồn

Clone dự án về máy:

```bash
git clone https://github.com/may-ang28/mochi.git
```

Di chuyển vào thư mục dự án:

```bash
cd Mochi
```

### 7.2. Cài đặt và chạy Frontend

Di chuyển vào thư mục frontend:

```bash
cd frontend
```

Cài đặt các thư viện:

```bash
npm install
```

Khởi động môi trường phát triển:

```bash
npm run dev
```

Sau khi khởi động thành công, Vite sẽ hiển thị địa chỉ truy cập trong terminal, thông thường là:

```text
http://localhost:5173
```

Mở địa chỉ được hiển thị bằng trình duyệt để sử dụng ứng dụng.

### 7.3. Kiểm tra và xây dựng Frontend

Để kiểm tra TypeScript và xây dựng phiên bản production:

```bash
npm run build
```

Nếu quá trình hoàn tất mà không có lỗi, frontend đã vượt qua bước kiểm tra build.

### 7.4. Cấu hình Backend

Nếu cần chạy các chức năng backend, mở terminal mới và di chuyển vào thư mục:

```bash
cd backend
```

Cài đặt dependencies:

```bash
npm install
```

Tạo tệp cấu hình môi trường từ tệp mẫu:

```bash
```

Sao chép `backend/.env.example` thành `backend/.env` bằng công cụ quản lý tệp.

Cấu hình các biến môi trường theo yêu cầu trong `.env.example`, bao gồm:

- `PORT`: Cổng chạy backend.
- `DATABASE_URL`: Kết nối PostgreSQL cho ứng dụng.
- `MIGRATION_DATABASE_URL`: Kết nối phục vụ migration.
- `MIGRATION_SCHEMA_OWNER`: Vai trò sở hữu schema và các đối tượng cơ sở dữ liệu theo thiết kế.
- `CORS_ORIGINS`: Danh sách origin frontend được phép truy cập.
- `AI_API_URL`: Địa chỉ dịch vụ AI nếu sử dụng.
- `AI_API_KEY`: Khóa API tương ứng nếu sử dụng dịch vụ AI.

Không chia sẻ hoặc đưa tệp `.env` chứa thông tin bí mật lên GitHub.

**Lưu ý:** Trước khi chạy backend, cần tạo và cấu hình PostgreSQL phù hợp với thiết kế dự án. Các migration trong `backend/migrations/` được sử dụng để khởi tạo và cập nhật cấu trúc cơ sở dữ liệu. Thực hiện các lệnh migration và khởi động backend theo scripts được khai báo trong `backend/package.json`.

## 8. Hướng dẫn chạy ứng dụng

Để chạy frontend trong môi trường phát triển:

1. Mở terminal thứ nhất.
2. Di chuyển đến thư mục `frontend`.
3. Chạy `npm run dev`.
4. Truy cập địa chỉ localhost được Vite hiển thị.
5. Thực hiện thao tác trên giao diện ứng dụng.

Nếu cần sử dụng chức năng backend, cần cấu hình PostgreSQL, biến môi trường và khởi động backend theo hướng dẫn tại mục 7.4.

## 9. Hướng dẫn tái lập kết quả

Phần này mô tả quy trình để người khác có thể cài đặt, chạy lại và kiểm chứng các chức năng chính của Mochi.

### 9.1. Tái lập môi trường

1. Tải mã nguồn từ repository.
2. Cài đặt Node.js và npm.
3. Cài đặt dependencies frontend bằng `npm install`.
4. Cấu hình backend và PostgreSQL nếu cần kiểm tra chức năng phía máy chủ.
5. Khởi động ứng dụng bằng `npm run dev` trong thư mục frontend.

### 9.2. Tái lập các chức năng

Sau khi truy cập ứng dụng, thực hiện lần lượt các thao tác sau:

| STT | Thao tác thực hiện | Kết quả mong đợi |
|---|---|---|
| 1 | Truy cập trang Home | Hiển thị giao diện tổng quan tài chính. |
| 2 | Thêm một nguồn tiền | Nguồn tiền mới xuất hiện trong danh sách. |
| 3 | Thêm giao dịch thu | Giao dịch được ghi nhận và tổng thu được cập nhật. |
| 4 | Thêm giao dịch chi | Giao dịch được ghi nhận và số dư được cập nhật tương ứng. |
| 5 | Thiết lập ngân sách | Ngân sách được hiển thị theo danh mục đã chọn. |
| 6 | Chỉnh sửa giao dịch | Thông tin giao dịch được cập nhật trên giao diện. |
| 7 | Hoàn thành nhiệm vụ | Trạng thái nhiệm vụ và điểm thưởng được cập nhật. |
| 8 | Xuất bản sao lưu | Ứng dụng tạo được tệp sao lưu JSON. |
| 9 | Nhập bản sao lưu | Dữ liệu được khôi phục theo nội dung tệp hợp lệ. |

### 9.3. Kiểm tra lưu trữ dữ liệu

Để kiểm tra khả năng lưu trữ dữ liệu cục bộ:

1. Thêm một số nguồn tiền và giao dịch mẫu.
2. Tải lại trang bằng phím F5.
3. Kiểm tra các dữ liệu đã tạo.
4. Đối chiếu thông tin trước và sau khi tải lại.

Kết quả mong đợi: dữ liệu được lưu trữ trong IndexedDB và vẫn tồn tại sau khi tải lại trang trên cùng trình duyệt và cùng tài khoản cục bộ.

### 9.4. Kiểm tra sao lưu và khôi phục

1. Tạo dữ liệu thử nghiệm trên ứng dụng.
2. Sử dụng chức năng xuất bản sao lưu để tạo tệp JSON.
3. Kiểm tra tệp JSON được tạo.
4. Sử dụng chức năng nhập bản sao lưu.
5. Đối chiếu dữ liệu sau khi khôi phục với dữ liệu trong tệp sao lưu.

Kết quả mong đợi: dữ liệu và các tùy chỉnh được hỗ trợ trong bản sao lưu được khôi phục đúng theo nội dung tệp.

## 10. Kiểm thử và đánh giá

Có thể sử dụng bảng sau để ghi nhận kết quả kiểm thử khi tái lập dự án:

| STT | Chức năng kiểm thử | Tiêu chí đánh giá |
|---|---|---|
| 1 | Hiển thị trang Home | Các thành phần giao diện hiển thị đúng. |
| 2 | Quản lý nguồn tiền | Thêm và hiển thị nguồn tiền chính xác. |
| 3 | Quản lý giao dịch | Thông tin giao dịch được ghi nhận chính xác. |
| 4 | Quản lý ngân sách | Ngân sách hiển thị theo danh mục. |
| 5 | Nhiệm vụ và phần thưởng | Trạng thái nhiệm vụ và điểm được cập nhật. |
| 6 | Lưu trữ cục bộ | Dữ liệu vẫn tồn tại sau khi tải lại trang. |
| 7 | Sao lưu và khôi phục | Dữ liệu được xuất và nhập từ tệp JSON. |
| 8 | Xây dựng frontend | Lệnh `npm run build` hoàn thành không có lỗi. |

Kết quả kiểm thử thực tế cần được ghi nhận sau khi thực hiện trên môi trường tương ứng.

## 11. Hình ảnh giao diện

Các hình ảnh dưới đây minh họa giao diện của ứng dụng Mochi.

<div align="center">
  <img src="docs/screenshots/home.png" alt="Giao diện Home của Mochi" width="720" />
  <p><em>Hình 1. Giao diện tổng quan Home</em></p>
</div>

Có thể bổ sung thêm ảnh giao diện giao dịch, ngân sách, nguồn tiền, Mochi và ChiChat tại thư mục `docs/screenshots/`.

## 12. Giới hạn hiện tại

- Dữ liệu tài chính của ứng dụng được lưu trữ cục bộ trên trình duyệt thông qua IndexedDB.
- Chức năng ChiChat hiện tổng kết dữ liệu trong trình duyệt; endpoint AI backend là tùy chọn.
- API đồng bộ dữ liệu cloud `/api/data` hiện đang tạm khóa để bảo đảm an toàn dữ liệu trong thời gian hoàn thiện cơ chế đồng bộ.
- Sao lưu và khôi phục thông qua tệp JSON là chức năng riêng, không đồng nghĩa với đồng bộ dữ liệu giữa nhiều thiết bị.

## 13. Thành viên thực hiện

| STT | Họ và tên |
|---|---|
| 1 | Nguyễn Ngọc Mỹ Anh |
| 2 | Lê Nguyễn Quỳnh Trang |

---

<div align="center">
  <p><strong>Made with ♡ and a little Mochi magic</strong></p>
  <sub>MOCHI – Your Friendly Personal Finance Assistant</sub>
</div>