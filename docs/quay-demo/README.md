# Quay demo: lưu video vào Google Drive

Trang `/app/quay-demo` dành cho tài khoản chính thức có quyền `demo:record` và email được ánh xạ tới thư mục Drive. Sidebar chỉ hiện Quay demo sau khi server xác minh quyền; URL trực tiếp cũng bị chặn nếu thiếu quyền. Mỗi người quay 208 từ, mục tiêu 10 lần mỗi từ; số đếm tách theo tài khoản. Backend chỉ chuyển video sang Drive và lưu metadata trong MongoDB; không chạy Python AI hoặc giữ video trên ổ đĩa Render.

## Cấu hình một lần

1. Đăng nhập Google bằng tài khoản sẽ sở hữu video, mở Google Apps Script và tạo dự án mới. Dán toàn bộ nội dung [apps-script.gs](apps-script.gs) vào trình soạn thảo.
2. Mở **Project Settings → Script Properties**, thêm `ROOT_FOLDER_ID` = `1eFY2m_KkdIWeYuYNaIS6aadHo6jY6bUx` (thư mục **video demo**), và `SECRET` với chuỗi ngẫu nhiên dài (ít nhất 32 byte ngẫu nhiên). Không dán secret vào mã nguồn, commit, trình duyệt người quay hoặc tài liệu. Chỉ chủ Drive và người quản lý Render giữ secret này.
3. Chọn **Deploy → New deployment → Web app**. Đặt **Execute as: Me**, **Who has access: Anyone**; cấp quyền Drive cho script bằng tài khoản chủ. Sao chép URL triển khai kết thúc bằng `/exec`, không dùng URL `/dev`. Nếu tổ chức Google chặn truy cập Anyone, cần dùng tài khoản được phép triển khai kiểu này.
4. Trong Render Dashboard của dịch vụ test, mở **Environment**, đặt:
   - `DEMO_DRIVE_URL`: URL `/exec` vừa triển khai.
   - `DEMO_DRIVE_SECRET`: giá trị giống hệt Script Property `SECRET`.
   - `DEMO_RECORDERS`: đặt chính xác `<email Phước Tuệ>=Phước Tuệ;<email Thành Danh>=Thành Danh;<email Công Trí>=Công Trí` (email thật chỉ nhập trong Render dashboard, không ghi vào repo). Các cặp `email=Tên thư mục` phân cách bằng dấu chấm phẩy. Email không phân biệt hoa thường; tên thư mục phải khớp chính xác. Chỉ backend chọn thư mục theo ánh xạ này, không lấy tên hiển thị hay dữ liệu client.
5. Lưu cấu hình và redeploy dịch vụ Render, rồi tạo/gán role theo phần dưới. Đăng nhập bằng từng tài khoản chính thức, mở sidebar **Quay demo**. Nếu thấy “Chưa cấu hình lưu trữ”, kiểm tra hai biến Drive và redeploy. Nếu bị từ chối quyền, kiểm tra quyền và email đăng nhập trong ánh xạ.

## Tạo role và tài khoản qua trang quản trị

Dự án chưa có cơ chế seed role mặc định; thay đổi này không tự chạy migration/seed và không tạo hay sửa tài khoản thật. Chủ dự án thực hiện một lần sau deploy bằng tài khoản ADMIN:

1. Mở **Quản trị → Vai trò & Phân quyền → Thêm vai trò**, đặt tên **Quay demo**, key **DEMO_RECORDER**, chỉ chọn quyền **Quay demo** (`demo:record`) rồi lưu. Nếu role đã có, mở sửa và giữ quyền này; không tạo role trùng. Role có quyền này mà không có `admin:access`/`staff:access` được cơ chế hiện tại xử lý như USER, không cấp quyền quản trị.
2. Mở **Tài khoản → Thêm tài khoản**, nhập thông tin từng người và chọn **Quay demo** trong dropdown vai trò; hoặc sửa tài khoản đã có để gán role. Dùng đúng ba email nêu trên, rồi đăng nhập lại để nạp quyền mới. Dropdown dùng role tùy chỉnh hiện có, không cần migration riêng.

Role ADMIN hệ thống vốn có toàn bộ quyền nên cũng có `demo:record`, nhưng backend vẫn bắt buộc email có ánh xạ. USER/STAFF mặc định không được quay. Có quyền mà chưa có ánh xạ email vẫn bị 403 với hướng dẫn nhờ chủ dự án thêm email.

Video được lưu trong `video demo/<tên thư mục người quay>/<từ>/`. Thư mục gốc đã có sẵn, ID `1eFY2m_KkdIWeYuYNaIS6aadHo6jY6bUx`; các thư mục người quay là **Phước Tuệ** (`1rR3ni_JAmI5jEHrOXn1656s7ocbmc36i`), **Thành Danh** (`10qTrZ7xIdZdh4Exz2Uv9A39mZM4c4-jb`), **Công Trí** (`12RzpT-VKplwCYQappTgdVHcDTmvMtA31`). Script tìm thư mục người quay bằng tên chính xác ngay dưới root, chỉ tạo khi chưa có, rồi tạo thư mục từ nếu cần. Script không tự tạo thư mục gốc; cần cấu hình `ROOT_FOLDER_ID` đúng. Dùng tài khoản chủ Drive `phuoctue0312@gmail.com` để triển khai và cấp quyền. Không chia sẻ công khai thư mục hay file. Khi sửa script, cập nhật bản triển khai bằng **Deploy → Manage deployments → Edit → New version**.

## Cách quay

- 2026-12-11: thêm 8 từ hỏi/đại từ: “tôi”, “bạn”, “không biết”, “là gì”, “ở đâu”, “mấy giờ”, “ai”, “ngon miệng”, nâng tổng lên 208 từ; video mẫu đã tải lên Drive `_Video mẫu/<word>/1..n.mp4` (“là gì” và “mấy giờ” có 1 mẫu, “bạn” có 2 mẫu).
- Bản v10: thay tiếp 20 từ ít dùng trong giao tiếp (động vật, thể thao, đồ dùng học tập…) bằng từ giao tiếp thường ngày VSL400, giữ danh sách 200 từ theo thứ tự đã cập nhật; bộ lọc metadata cũ và khả năng xóa bản quay của từ đã bỏ từ bản v9 vẫn được giữ.
- Bản v9: thay 17 từ chưa quay bằng từ giao tiếp thường ngày, giữ danh sách 200 từ theo thứ tự mới; chủ Drive đã tải các thư mục của 17 từ mới vào `_Video mẫu`. Metadata của từ đã bỏ vẫn được giữ và có thể xóa bản quay cũ bằng ID; số đếm và danh sách gần đây chỉ hiển thị từ trong danh sách hiện tại.
- Bản v8: triển khai cùng lúc backend và website rồi tải lại trang; mỗi lần quay gửi một UUID `takeId` cố định qua mọi lần thử lại, chờ POST tối đa 90 giây. Backend tạo unique index `{userId, takeId}` trước khi nhận bản quay mới (không áp dụng cho metadata cũ thiếu `takeId`), đặt chỗ trước khi lưu Drive; gửi lại trả cùng mã bản quay với `201`, hoặc `409 DEMO_RECORDING_SAVING` kèm `Retry-After` khi đang lưu. Bản đang lưu không vào số đếm/danh sách và chưa thể xóa. Apps Script dùng tên file `<takeId>.webm` hoặc `<takeId>.mp4` để tái sử dụng file còn sống dưới cùng khóa, kể cả khi backend mất phản hồi Drive; chủ Drive phải dán lại toàn bộ `apps-script.gs`, lưu rồi **Deploy → Manage deployments → Edit → New version → Deploy** trước khi cho quay tiếp.
- Bản v7: dán lại toàn bộ `apps-script.gs`, lưu rồi **Deploy → Manage deployments → Edit → New version → Deploy** để bỏ qua thư mục và file trong thùng rác khi lưu hoặc đọc video mẫu.
- Bản v4: dán lại toàn bộ `apps-script.gs` vào Apps Script, lưu rồi **Deploy → Manage deployments → Edit → New version → Deploy** để bật xem bản đã lưu (`action: 'get'`). Giữ nguyên URL và Script Properties. Nếu chưa triển khai lại, panel và Xóa vẫn hoạt động; Xem bản cũ báo “Chưa xem được bản trên Drive”.
- Panel **Các lần quay của từ này** dưới tiêu đề liệt kê bản chờ lưu, đang lưu, lưu lỗi và đã lưu (API trả tối đa 50 bản đã lưu mới nhất). **Xem** ưu tiên blob trong phiên, bản cũ tải riêng từ Drive. **Xóa** cần bấm lại trong 3 giây; bản chưa upload bị bỏ tại máy, bản đang upload được xóa ngay sau khi lưu xong, bản đã lưu vào thùng rác Drive. Lỗi xóa giữ bản quay để thử lại. Số đếm trên tiêu đề/chip cập nhật ngay và đối chiếu phản hồi server.
- **Xóa lần vừa quay** cạnh nút Quay hoặc phím **Delete** áp dụng cho bản mới nhất trong phiên; Backspace vẫn là quay lại khi duyệt bản chưa lưu. Phím tắt không áp dụng khi đang nhập liệu hoặc thao tác điều khiển.

API mới dùng cùng các guard tài khoản chính thức, quyền `demo:record`, email ánh xạ: `GET /api/v1/demo-recordings/takes?word=<từ>` trả `{success:true,data:{takes:[{id,createdAt,durationMs,sizeBytes}]}}`, chỉ bản của người gọi chưa xóa, mới nhất trước, tối đa 50; từ ngoài vocab trả 400. `GET /api/v1/demo-recordings/:id/video` chỉ đọc bản của người gọi chưa xóa, id sai trả 400, bản không thuộc người gọi/đã xóa trả 404; MP4/WebM tối đa 8 MB, kiểm tra magic bytes, `nosniff`, cache riêng tư 24 giờ, 60 yêu cầu/phút. Secret và Drive id chỉ đi từ backend tới Apps Script.

- Dùng Chrome/Edge hiện đại qua HTTPS, cho phép camera. Mở camera, đợi khung xương sẵn sàng rồi chọn từ; có thể tra ký hiệu trong từ điển của app. Video mẫu chỉ hiển thị cho người quay có quyền, không tải về hoặc chia sẻ.
- Giữ toàn bộ thân trên và hai bàn tay trong khung hình, ánh sáng đều, tránh ngược sáng. Chọn 2/3/4/5 giây (mặc định 3), bấm **Quay** hoặc Space để đếm 3–2–1.
- Mặc định video được giữ trong trình duyệt để xem lại (lặp, tắt tiếng, có lớp khung xương). Bấm **Lưu lên Google Drive** hoặc Enter để lưu; **Quay lại**, R hay Backspace bỏ bản quay. Chỉ có một bản chờ; phải lưu hoặc bỏ trước khi quay tiếp. Phím tắt không ghi đè thao tác trong ô nhập hay các điều khiển.
- **Tự lưu sau khi quay** mặc định tắt và được nhớ trên trình duyệt. **Tự chuyển từ khi đủ 10 lần** mặc định bật; số đếm và chuyển từ cập nhật ngay khi đưa vào hàng đợi, rồi đối chiếu số đếm server khi lưu xong.
- **Quay 1 lần rồi sang từ mới** được nhớ trên trình duyệt: sau khi đưa vào hàng đợi, chuyển tới từ kế tiếp chưa đủ 10 lần theo thứ tự danh sách, quay vòng; nếu tất cả đã đủ thì chuyển tới từ kế tiếp. Chế độ này ưu tiên hơn tự chuyển ở mốc 10; bật cùng **Tự lưu sau khi quay** để dùng Space → quay → lưu → từ mới.
- **Nền trơn (chỉ khung xương)** dùng để kiểm tra theo dõi tay; mô hình chỉ đọc tọa độ khung xương. Video được lưu vẫn là camera gốc, không có overlay, không lật gương. Chỉ phần xem trước được lật như gương.
- Khi lưu lỗi, bản quay vẫn còn để **Thử lưu lại** hoặc **Tải bản quay về máy**. Hãy tải trước khi đóng/rời trang vì bản chưa lưu chỉ nằm trong RAM. Sau lỗi mạng không rõ kết quả, kiểm tra thư mục Drive trước khi thử lại để tránh bản trùng.
- **Gần đây → Xóa** chuyển file vào thùng rác Drive và bỏ khỏi số đếm. Có thể khôi phục file trực tiếp trên Drive theo chính sách thùng rác của Google; khôi phục trên Drive không tự phục hồi metadata/số đếm trong app.

## Vận hành và kiểm tra thủ công

Mỗi video tối đa 8 MB; giới hạn 20 lần lưu/phút và 3.000 lần/24 giờ cho mỗi tài khoản. Chất lượng ghi khoảng 1,5 Mbps, không thu âm. 6.000 video × 3 giây khoảng 3,4 GB (ước tính, tùy trình duyệt); kiểm tra dung lượng Drive và quota Apps Script của tài khoản. Render Free có thể mất thời gian khởi động sau khi ngủ.

Trước khi cho cả nhóm quay, thử một từ và kiểm tra: video đúng người/từ trên Drive, video không bị lật, cả ba chế độ xem, xem lại/Enter/R, tự lưu sau reload, thử lỗi mạng rồi lưu lại hoặc tải về, Xóa chỉ đưa file demo vào thùng rác, camera tắt khi rời trang. Kiểm tra tài khoản ngoài allowlist bị 403. Secret sai hoặc file ngoài thư mục gốc phải trả `{ok:false}` và không thay đổi Drive. Quota/ủy quyền lỗi cũng chỉ trả `{ok:false}`, không lộ secret; xem quyền và quota trong Apps Script nếu backend báo không lưu được.

## Video mẫu nội bộ

Tải thư mục **`_Video mẫu`** vào thư mục **video demo**, ngang hàng với các thư mục người quay. Cấu trúc: `_Video mẫu/<từ>/1.mp4`, `2.mp4`, `3.mp4`; tên thư mục từ khớp chính xác danh sách 208 từ trong `backend/src/config/demo-vocab.json`, mỗi từ 1–3 mẫu, mỗi file tối đa 3 MB. Không đưa file vào repo hoặc `public/`, không bật chia sẻ “Anyone with the link” cho file/thư mục: giấy phép VSL400/VieSign không cho phép phân phối công khai.

Dán lại toàn bộ [apps-script.gs](apps-script.gs), rồi chọn **Deploy → Manage deployments → Edit → Version: New version → Deploy**. Cách này giữ nguyên URL `/exec` hiện có, không cần đổi `DEMO_DRIVE_URL` trên Render. Script đọc mẫu bằng secret hiện có và không tự tạo thư mục mẫu.

API `GET /api/v1/demo-recordings/samples/:index?word=<từ>` chỉ nhận mẫu 1–3 và từ trong danh sách; yêu cầu đăng nhập tài khoản chính thức, quyền `demo:record` và email được ánh xạ. Mẫu không tồn tại trả 404 `DEMO_SAMPLE_NOT_FOUND`; chỉ nhận MP4/WebM, tối đa 120 yêu cầu/phút/tài khoản, cache HTTP riêng tư 24 giờ và không cache trên server. Trình duyệt dùng bearer token và blob URL, giữ tối đa 6 mẫu trong trang, tải trước mẫu 1 của từ tiếp theo và thu hồi URL khi không dùng.

Danh sách từ ở trên cùng có tìm kiếm và cuộn riêng. Bên dưới, video mẫu cạnh camera; chọn **Mẫu 1/2/3**, tốc độ **0.5× / 1×** hoặc tạm dừng bằng điều khiển video. Video mẫu từ dataset nghiên cứu, chỉ dùng nội bộ, không tải về/chia sẻ.
