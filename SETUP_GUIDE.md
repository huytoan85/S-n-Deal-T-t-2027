# Hướng dẫn thiết lập Supabase, Biến môi trường & Deploy Vercel

## 1. Thiết lập cơ sở dữ liệu Supabase (Miễn phí)
1. Đăng nhập [Supabase](https://supabase.com/) và bấm **New project**.
2. Đặt tên project (ví dụ `san-deal-tet-2027`), chọn Region gần Việt Nam (**Singapore `ap-southeast-1`**) và tạo mật khẩu DB.
3. Sau khi project khởi tạo xong, mở **SQL Editor → New query**.
4. Sao chép toàn bộ nội dung file [`supabase/schema.sql`](./supabase/schema.sql) dán vào và bấm **Run**.
   - Bảng `public.product_clicks` và các index tối ưu sẽ được tạo.
   - Row Level Security (RLS) được bật và chặn toàn bộ quyền đọc/ghi công khai (`anon`, `authenticated`).
5. Mở **Project Settings → API** và sao chép 2 giá trị:
   - **Project URL** → dùng cho `SUPABASE_URL`
   - **service_role secret** → dùng cho `SUPABASE_SERVICE_ROLE_KEY` *(tuyệt đối giữ bí mật, chỉ khai báo trên server)*

---

## 2. Cấu hình biến môi trường trên Vercel
Trong Vercel Dashboard → Project **s-n-deal-t-t-2027** → **Settings → Environment Variables**, thêm đầy đủ 5 biến sau (chọn phạm vi **Production** và **Preview**):

| Biến môi trường | Giá trị mẫu / Hướng dẫn |
|---|---|
| `SUPABASE_URL` | `https://xxxxxxxxxxxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJhbGciOi...` (key `service_role` trong Supabase) |
| `ADMIN_USERNAME` | Tên đăng nhập chủ shop (ví dụ `chuton`) |
| `ADMIN_PASSWORD` | Mật khẩu mạnh để đăng nhập `/admin` |
| `ADMIN_SESSION_SECRET` | Chuỗi ngẫu nhiên >= 32 ký tự (tạo bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |

> Nếu chạy thử nghiệm cục bộ trên máy cá nhân, tạo file `.env.local` dựa theo `.env.example` (file `.env.local` đã được `.gitignore` chặn đẩy lên GitHub).

---

## 3. Truy cập trang quản trị Dashboard (`/admin`)
- Địa chỉ: `https://<ten-mien-cua-anh>/admin` (ví dụ `https://sandealshopee.vercel.app/admin`)
- Đường dẫn `/admin` **không hiển thị** trên giao diện mua sắm công khai và đã gắn header `X-Robots-Tag: noindex, nofollow`.
- Chỉ tài khoản đăng nhập đúng `ADMIN_USERNAME` và `ADMIN_PASSWORD` mới xem được báo cáo, biểu đồ và xuất file Excel/CSV.

---

## 4. Tùy chỉnh ngày đếm ngược Tết
Mở file [`config.js`](./config.js) và chỉnh `tetTargetIso`:
```js
tetTargetIso: '2027-02-06T00:00:00+07:00'
```

---

## 5. Đẩy Production lên Vercel
Sau khi đã kiểm tra bản Preview và cấu hình xong 5 biến môi trường trên Vercel:
```bash
git checkout main
git merge feat/tet-2027-upgrade
git push origin main
```
Vercel sẽ tự động build và deploy lên Production ngay khi nhánh `main` được cập nhật.
