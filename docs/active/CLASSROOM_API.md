# CLASSROOM_API — Hợp đồng API lớp học Pha 1

Trạng thái: **ĐỀ XUẤT, chưa triển khai, chưa có code** · Ngày: 2026-12-11 · Task: TEACH-API (chỉ tài liệu)
Căn cứ: TEACH-DESIGN §14–16 và §22 (quyết định chủ dự án 2026-12-11, chat). Tài liệu thiết kế/audit gốc nằm ngoài repo (`E:\WorkSpace\SignVoice\TEACH-DESIGN.md`, `TEACH-AUDIT.md`); mọi điều cần thiết đã được chép lại bên dưới để tài liệu này tự đứng được.
Đã đối chiếu code tại `gitlab/dev` (`20aad8a6`): `models/Learning.model.ts`, `SentenceProgress.model.ts`, `LearningEvent.model.ts`, `Notification.model.ts`, `AuditLog.model.ts`, `services/user-data.service.ts`, `user-export.service.ts`, `common/middlewares/*`, `routes/notification.routes.ts`, `backend/docs/openapi.yaml`. Chỗ chưa xác minh được ghi **[CẦN XÁC MINH]**; câu hỏi cần chủ dự án/lead quyết ghi **[Q#]** ở mục 13.

## 0. Quyết định đã chốt (ràng buộc cứng của hợp đồng)

| Quyết định | Hệ quả trong API |
|---|---|
| Phương án B, Pha 0 làm trước | Tài liệu này chỉ là Pha 1; không có đường quay lại sửa Pha 0 |
| Học sinh là **người lớn / học viên trung tâm** (tự đồng ý, không giám hộ) | Join bắt buộc `adultConfirmed:true`; không có trường tuổi, không có luồng giám hộ |
| GV chỉ thấy: **tên hiển thị, % hoàn thành bài giao, số ký hiệu đã nhớ, từ hay sai** | Mọi DTO phía GV chỉ có các trường này. **Không** email, **không** thời gian/lần hoạt động cuối, không video/điểm camera, không `userId` thô. Vì vậy **bỏ** `shareProgress` và `lastActivityAt` khỏi DTO (design §6/§8/§10 cũ) |
| Camera **tắt mặc định** theo từng bài; không có camera/không cho phép → "không áp dụng" | `requirements.cameraRequired=false`; endpoint "không áp dụng" riêng, không dùng lại bypass reason cũ của `WordProgress` |
| Còn lại dùng khuyến nghị thiết kế | Duyệt GV tay (`users:write`), 10 lớp/GV, 60 HS/lớp, retention 90 ngày, thông báo chỉ trong app, cảnh báo (không chặn) nội dung chưa duyệt chuyên gia |
| Không sửa `backend/src/routes/sign-collection.routes.ts` | Mọi route mới nằm trong **`backend/src/routes/class.routes.ts`** (file mới) |

## 1. Quy ước chung

- Tiền tố `/api/v1`. Mount trong `app.ts` (file này **được phép** thêm một dòng): `app.use('/api/v1', (await import('./routes/class.routes')).default)` — và đường dẫn trong bảng mục 4 là đường dẫn sau tiền tố.
- Envelope như hiện có: thành công `{"success":true,"data":…}`; lỗi `{"success":false,"error":{"code","message"}}` (qua `AppError` + `errorHandler`). Thông báo lỗi tiếng Việt, `code` ổn định để client dịch.
- Mọi route: `requireAuth` → `requirePermanentAccount` (khách bị `403 AUTH_GUEST_RESTRICTED`); header `Cache-Control: no-store` trên **mọi** response của file này (dữ liệu học viên).
- Validation: `zod` `.strict()` cho `params/query/body` qua `validate()` (như `notification.routes.ts`); id là ObjectId 24 hex (`idParams`). Body/query thừa trường → `422 VALIDATION_ERROR`.
- Kiểm tra quyền **object-level ở tầng service** (`class-access.service.ts`: `loadClassForTeacher`, `loadMembershipForStudent`), không dựa riêng vào middleware. Đối tượng không thuộc quyền người gọi trả **`404 NOT_FOUND`** (không `403`) để không lộ sự tồn tại của lớp/bài tập/học viên khác lớp. Ngoại lệ có chủ đích: đã là thành viên nhưng sai vai trò (ví dụ HS gọi route GV) → `403 CLASS_ROLE_FORBIDDEN`.
- Phân trang: `?limit` (mặc định 50, tối đa 50) và `?cursor` (opaque, `_id` tăng dần); trả `nextCursor` hoặc `null`. Danh sách HS tối đa 60 nên một trang là đủ, vẫn giữ giao diện phân trang để mở rộng.
- Thời gian ISO-8601 UTC. `dueAt/openAt` hợp lệ: `openAt ≤ dueAt`, `dueAt` ≤ 1 năm sau hiện tại.
- Alias hiển thị: `displayName` trong DTO GV = `membership.classAlias ?? user.displayName` (≤ 40 ký tự, đã trim, không email/URL — validator từ chối chuỗi chứa `@` hoặc `http`).

## 2. Mô hình dữ liệu và chỉ mục

Tên collection theo kiểu hiện có (`snake_case`). Mọi collection chứa dữ liệu của một người dùng mang trường **`userId`** (khớp quét xóa/xuất, xem mục 9). Model đặt trong `backend/src/models/Class.model.ts` (một file, như `Learning.model.ts`); `timestamps: true` trừ khi ghi chú khác. Index tạo qua cùng cơ chế tạo index hiện có (`learning-indexes.service.ts` hoặc `.index()` trong schema — [CẦN XÁC MINH] nơi project tạo index lúc khởi động).

### 2.1 `teacher_profiles`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `userId` | ObjectId, required | 1 hồ sơ/người |
| `status` | `PENDING`\|`VERIFIED`\|`REJECTED`\|`SUSPENDED` | mặc định `PENDING` |
| `organization` | string ≤120, required | tên trường/trung tâm |
| `contactNote` | string ≤500 | ghi chú cho admin duyệt |
| `reviewedBy` | ObjectId\|null | admin |
| `reviewedAt` | Date\|null | |
| `reviewReason` | string ≤300 | bắt buộc khi `REJECTED/SUSPENDED` |

Index: `{userId:1}` **unique**; `{status:1,createdAt:-1}` (danh sách duyệt).

### 2.2 `classes`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `ownerUserId` | ObjectId, required | GV chủ lớp. Khi GV xóa tài khoản → ObjectId zero (xem 9.3) |
| `name` | string 1–80 | |
| `level` | string ≤40 | gợi ý (A1…), tùy chọn |
| `joinMode` | `APPROVE`(mặc định)\|`OPEN` | |
| `joinCodeHash` | string\|null | HMAC-SHA256(code chuẩn hóa, `CLASS_JOIN_CODE_PEPPER`) hex; `null` = tắt mã |
| `joinCodeExpiresAt` | Date\|null | mặc định +14 ngày khi tạo/xoay |
| `status` | `ACTIVE`\|`ARCHIVED` | |
| `archivedAt`, `retentionUntil` | Date\|null | `retentionUntil = archivedAt + 90 ngày` |
| `consentVersion` | string | phiên bản văn bản đồng ý tại lúc tạo (hằng số trong code) |

Index: `{ownerUserId:1,status:1}`; `{joinCodeHash:1}` **unique, partialFilterExpression `{joinCodeHash:{$type:'string'}}`** (không dùng sparse: mã tắt là `null`); `{retentionUntil:1}` partial `{status:'ARCHIVED'}` (job xóa).

### 2.3 `class_memberships`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `classId`, `userId` | ObjectId, required | |
| `role` | `TEACHER`\|`STUDENT` | `ASSISTANT` dành cho v2, chưa có trong enum |
| `state` | `PENDING`\|`ACTIVE`\|`LEFT`\|`REMOVED` | |
| `classAlias` | string ≤40\|null | HS tự đặt khi join |
| `consentAt`, `consentVersion` | Date, string | bắt buộc khi `STUDENT` rời `PENDING` |
| `adultConfirmedAt` | Date | HS xác nhận là người lớn/học viên trung tâm |
| `joinedAt`, `leftAt` | Date | |
| `purgeAt` | Date\|null | đặt khi `LEFT/REMOVED` = +90 ngày; **TTL** xóa hàng tombstone |

Index: `{classId:1,userId:1}` **unique** (join lại = đổi `state` trên cùng hàng, không tạo hàng mới); `{userId:1,state:1}` (hộp bài tập); `{classId:1,state:1,role:1}` (danh sách/đếm sĩ số); `{purgeAt:1}` `expireAfterSeconds:0` partial `{purgeAt:{$type:'date'}}`.
Khi `LEFT/REMOVED`: **xóa** `classAlias`, giữ `classId,userId,state,consentAt,consentVersion,leftAt` tối đa 90 ngày làm bằng chứng đồng ý/chống lạm dụng, rồi TTL xóa (quyết định #6 mặc định — xem **[Q3]**).

### 2.4 `assignments`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `classId`, `createdBy` | ObjectId | |
| `kind` | `TOPIC`\|`COLLECTION`\|`SENTENCES` | `REVIEW_COLLECTION`, `CAMERA_PRACTICE` để v2 |
| `source` | `{topicId?, offset?, limit?, collectionId?}` | chỉ để hiển thị/nguồn gốc; không dùng để tính |
| `items` | `[{kind:'WORD'\|'SENTENCE', refId, contentVersion?}]`, 1–200 | **snapshot cố định lúc giao**; `contentVersion` chỉ cho `SENTENCE` |
| `title` | string 1–120 | |
| `instructions` | string ≤500 | |
| `openAt`, `dueAt` | Date | `openAt` mặc định = lúc tạo |
| `requirements` | `{cameraRequired:boolean(false)}` | `minWords/minAccuracy` của design **không** có ở MVP (không điểm số) |
| `status` | `ACTIVE`\|`CANCELLED` | hủy = ẩn khỏi HS, giữ để audit trong retention |
| `acknowledgedUnreviewed` | boolean | GV đã xác nhận cảnh báo nội dung chưa duyệt |

Index: `{classId:1,status:1,dueAt:1}`; `{'items.refId':1}` multikey (tìm bài tập chứa một mục — dùng cho thông báo/đối soát v2, không cần trên đường nóng MVP).

### 2.5 `assignment_progress` (chỉ giữ cái **không suy ra được** — khác design §14)
Design đề xuất `assignment_progress` là **cache** cập nhật bằng hook sau mutation học. Hợp đồng này **bỏ cache**: tiến độ luôn **tính khi đọc** từ `WordProgress`/`SentenceProgress` (mục 7), nên không có hook vào `learning.routes.ts`, không có lệch dữ liệu (R6), không cần job đối soát. Bảng chỉ lưu trạng thái do người dùng/hệ thống đặt:

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `assignmentId`, `classId`, `userId` | ObjectId | |
| `cameraNotApplicable` | boolean (false) | HS báo không dùng được camera |
| `cameraNotApplicableReason` | `NO_CAMERA`\|`PERMISSION_DENIED`\|`ACCESSIBILITY`\|`DEVICE_UNSUPPORTED`\|null | chỉ lưu ở đây, **không** ghi vào `WordProgress.camera.bypass` |
| `lastNudgeAt` | Date\|null | giới hạn nhắc 1 lần/ngày/HS |

Index: `{assignmentId:1,userId:1}` **unique**; `{classId:1,userId:1}` (xóa khi HS rời lớp). Hàng chỉ được tạo khi cần (upsert).
Đánh đổi: mỗi lần GV mở bảng tiến độ phải đọc `WordProgress` của ≤60 HS × ≤200 mục = ≤12.000 hàng bằng **một** truy vấn theo index có sẵn `{userId:1,entryId:1}` (`$in`). Mục tiêu p95 < 1 s ở quy mô đó (đo trong test plan, mục 12); nếu vượt thì mới thêm cache — **[Q8]**.

### 2.6 Không có `class_events`
Audit dùng `AuditLog` hiện có (mục 10), không thêm collection.

## 3. Ma trận quyền

Ký hiệu: ✔ được · ✖ bị từ chối · `404` trả "không tìm thấy" (không lộ tồn tại). "Chủ lớp" = membership `TEACHER` `ACTIVE` của chính lớp đó **và** `teacher_profiles.status=VERIFIED`.

| Hành động | Khách | User thường (chưa vào lớp) | HS `PENDING` | HS `ACTIVE` | GV `PENDING` (chưa duyệt), lớp của mình | GV `VERIFIED`, lớp của mình | GV `VERIFIED`, **lớp khác** | Admin (`users:write`) | Staff |
|---|---|---|---|---|---|---|---|---|---|
| Gọi bất kỳ route lớp | ✖ `AUTH_GUEST_RESTRICTED` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Nộp hồ sơ GV / xem trạng thái mình | ✖ | ✔ | ✔ | ✔ | ✔ | ✔ | — | ✔ | ✔ |
| Duyệt/từ chối/đình chỉ GV | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ (audit) | ✖ |
| Tạo lớp | ✖ | ✖ `TEACHER_NOT_VERIFIED`¹ | ✖ | ✖ | ✔ tối đa 1 lớp nháp² | ✔ ≤10 lớp ACTIVE | — | ✖ (không phải GV) | ✖ |
| Sửa/lưu trữ/đổi-tắt mã lớp | ✖ | `404` | `404` | ✖ `CLASS_ROLE_FORBIDDEN` | ✔ | ✔ | `404` | ✖ `404` | ✖ `404` |
| Duyệt/gỡ HS, xem danh sách HS (alias) | ✖ | `404` | `404` | ✖ | ✔ | ✔ | `404` | ✖ `404` | ✖ `404` |
| Giao/sửa/hủy bài | ✖ | `404` | `404` | ✖ | ✖ `TEACHER_NOT_VERIFIED` | ✔ | `404` | ✖ `404` | ✖ `404` |
| Xem **bảng tiến độ**, xuất CSV, nhắc | ✖ | `404` | `404` | ✖ | ✖ `TEACHER_NOT_VERIFIED` | ✔ (audit xuất) | `404` | ✖ `404` | ✖ `404` |
| Xem bài tập của lớp (nội dung, hạn) | ✖ | `404` | ✖ `MEMBERSHIP_PENDING` | ✔ | ✔ | ✔ | `404` | ✖ `404` | ✖ `404` |
| Xem tiến độ **của chính mình** trong bài | ✖ | `404` | ✖ | ✔ | — | — | — | ✖ | ✖ |
| Xem tiến độ HS khác | ✖ | ✖ | ✖ | ✖ `404` | ✖ | chỉ qua bảng GV (mục 4.6) | `404` | ✖ | ✖ |
| Rời lớp / xuất dữ liệu lớp của mình | ✖ | — | ✔ (hủy yêu cầu) | ✔ | ✔ | ✔ | — | ✔ (của chính họ) | ✔ (của chính họ) |

¹ Người chưa có hồ sơ `VERIFIED` và chưa có hồ sơ `PENDING` → `TEACHER_NOT_VERIFIED`; `PENDING` tạo được **1** lớp nháp.
² Lớp nháp (GV `PENDING`): ≤5 HS `ACTIVE`, **không** thấy tiến độ, **không** giao bài (design §3 cho phép lớp nháp nhưng không bảng tiến độ; hợp đồng này cũng chặn giao bài để không phát sinh dữ liệu HS trước khi GV được duyệt).

Nguyên tắc cô lập chéo lớp (bắt buộc có test phủ định, mục 12):
1. Mọi truy vấn lớp/bài/membership lọc theo `classId` **và** membership của người gọi trong **cùng** truy vấn hoặc bước kiểm tra liền trước; không bao giờ tin `classId` từ body khi `:id` đã có trong path.
2. `assignmentId` luôn phải thuộc `classId` trong path (`{_id:aid, classId}`), nếu không `404`.
3. `memberId` (id membership, không phải `userId`) luôn phải thuộc `classId` trong path.
4. Admin **không** có đường mặc định vào tiến độ lớp. Admin chỉ xem hồ sơ GV và (v2) báo cáo lớp có lý do + audit.
5. GV chuyển sang `SUSPENDED` → mọi route GV của lớp đó trả `403 TEACHER_SUSPENDED`; HS thấy lớp ở trạng thái "tạm dừng" (không thấy bài mới). Dữ liệu không bị xóa.

## 4. Danh sách endpoint

Định dạng lỗi chung (HTTP + `code`): `401 AUTH_REQUIRED`, `403 AUTH_GUEST_RESTRICTED`, `422 VALIDATION_ERROR`, `404 NOT_FOUND`, `429 CLASS_RATE_LIMITED`, `423 ACCOUNT_DELETION_LOCKED` (tài khoản đang chờ xóa, theo `userTransaction`). Chỉ liệt kê thêm lỗi riêng từng endpoint. Mọi endpoint ghi (POST/PATCH/DELETE) chạy trong `userTransaction`/`mongoose.connection.transaction` để tránh va chạm xóa tài khoản đang chạy.

Rate limit mặc định (`express-rate-limit`, `keyGenerator: req => String(req.user!.id)`, `standardHeaders:'draft-8'`, `legacyHeaders:false`, message envelope `CLASS_RATE_LIMITED`): **120 request/phút/người cho GET, 30/phút/người cho ghi**, trừ các giới hạn chặt hơn nêu riêng.

### 4.1 Hồ sơ giáo viên
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| T1 | `POST /teachers/apply` | user thường | 5/giờ/người |
| T2 | `GET /teachers/me` | user | mặc định |
| T3 | `GET /admin/teachers?status=&cursor=&limit=` | `users:write` | mặc định |
| T4 | `PATCH /admin/teachers/:userId` | `users:write` | mặc định |

- **T1** body `{organization:string(1..120), contactNote?:string(≤500)}` → `201 {profile}`; đã có hồ sơ → `409 TEACHER_PROFILE_EXISTS` (nếu `REJECTED`, cho nộp lại: `PATCH`-giống, đặt về `PENDING`, tối đa 3 lần/30 ngày → `429 TEACHER_APPLY_LIMIT`). Audit `TEACHER_APPLY`.
- **T2** → `{status:'NONE'|'PENDING'|'VERIFIED'|'REJECTED'|'SUSPENDED', organization?, reviewReason?, classLimits:{maxClasses,maxStudentsPerClass}}`. `NONE` là `200`, không `404`.
- **T3/T4** `PATCH` body `{status:'VERIFIED'|'REJECTED'|'SUSPENDED', reason?:string(≤300)}` (`reason` bắt buộc khi `REJECTED/SUSPENDED`); chuyển trạng thái hợp lệ: `PENDING→VERIFIED|REJECTED`, `VERIFIED→SUSPENDED`, `SUSPENDED→VERIFIED`, `REJECTED→VERIFIED`; khác → `409 TEACHER_TRANSITION_INVALID`. Danh sách admin trả `email` **không**; chỉ `{userId, displayName, organization, status, createdAt}` (theo F3 che email — admin muốn email dùng màn quản trị hiện có). Audit `TEACHER_REVIEW` (có `reason`). Admin bị yêu cầu `administratorTransaction` như các thao tác quản trị hiện có.

### 4.2 Lớp
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| C1 | `POST /classes` | GV (VERIFIED, hoặc PENDING tạo 1 lớp nháp) | 10/giờ/người |
| C2 | `GET /classes` | GV: lớp mình làm chủ | mặc định |
| C3 | `GET /classes/:id` | GV chủ lớp | mặc định |
| C4 | `PATCH /classes/:id` | GV chủ lớp | mặc định |
| C5 | `POST /classes/:id/archive` | GV chủ lớp | mặc định |
| C6 | `POST /classes/:id/join-code` | GV chủ lớp (xoay mã) | 10/giờ/lớp |
| C7 | `DELETE /classes/:id/join-code` | GV chủ lớp (tắt mã) | mặc định |
| C8 | `GET /me/classes` | HS/GV: lớp mình là thành viên | mặc định |

- **C1** body `{name, level?, joinMode?:'APPROVE'|'OPEN'}` → `201 {class, joinCode:"K7QM-4HZT", joinCodeExpiresAt}`. **Mã chỉ trả ở response này và ở C6.** Lỗi: `409 CLASS_LIMIT_REACHED` (≥10 lớp ACTIVE hoặc GV PENDING đã có 1 lớp), `403 TEACHER_NOT_VERIFIED`.
- **C2** `{items:[{id,name,level,joinMode,status,studentCount,pendingCount,joinCodeActive,joinCodeExpiresAt,assignmentCount,dueSoonCount}],nextCursor}`; **không** có mã (chỉ cờ `joinCodeActive`).
- **C3** như một phần tử C2 + `consentVersion`, `retentionUntil`.
- **C4** body (mọi trường tùy chọn, ít nhất 1): `{name?, level?, joinMode?}`; lớp `ARCHIVED` → `409 CLASS_ARCHIVED`.
- **C5** body `{}`: `status=ARCHIVED`, `archivedAt=now`, `retentionUntil=+90d`, tắt mã, hủy bài đang mở (`CANCELLED`), HS `ACTIVE` giữ trạng thái nhưng GV chỉ còn số liệu tổng hợp (mục 7.5, 9.2). Idempotent (đã lưu trữ → `200` không đổi). Audit `CLASS_ARCHIVE`.
- **C6** body `{expiresInDays?:1..30}` → `{joinCode, joinCodeExpiresAt}` (mã cũ vô hiệu ngay). Audit `CLASS_CODE_ROTATE`. **C7** → `{joinCodeActive:false}`, audit `CLASS_CODE_DISABLE`.
- **C8** `{items:[{classId,name,role,state,teacherName,teacherVerified,archived,suspended}]}`. HS thấy `teacherName` = `displayName` của GV chủ lớp; không có email GV.
- Không có `DELETE /classes/:id` ở MVP: xóa vĩnh viễn = job retention (mục 9.2). Design §15 có `DELETE` — thay bằng `archive` để không xóa dữ liệu HS đột ngột.

### 4.3 Tham gia bằng mã (kèm đồng ý)
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| J1 | `POST /classes/join/preview` | user | **chặt**, xem dưới |
| J2 | `POST /classes/join` | user | **chặt**, chung bộ đếm J1 |
| J3 | `POST /classes/:id/consent` | HS (đã là thành viên) | mặc định |

Luồng (khớp wireframe HS-1 → HS-2):
1. HS nhập mã → **J1** `{code}` (chuẩn hóa: bỏ khoảng trắng và `-`, đổi sang chữ hoa; không đổi ký tự khác vì bảng chữ cái đã loại ký tự dễ nhầm). Server tính HMAC, tra `classes.joinCodeHash`. Mã sai/hết hạn/đã tắt/lớp lưu trữ/GV đình chỉ **đều trả cùng** `404 CLASS_CODE_INVALID` + cùng thông điệp và thời gian xử lý tương đương (không phân biệt lý do, không gợi ý mã gần đúng).
   Thành công → `{className, level, teacherName, teacherVerified:true, joinMode, alreadyMember:boolean, consent:{version, shows:['DISPLAY_NAME','COMPLETION_PERCENT','SIGNS_MEMORISED','HARD_WORDS'], neverShows:['EMAIL','CAMERA_VIDEO','ACTIVITY_TIME','SELF_STUDY','OTHER_CLASSES']}}`. Preview **không ghi gì** (không tạo membership).
2. Màn đồng ý hiển thị `shows/neverShows` (chữ do chủ dự án soạn, VI/EN — **[Q2]**); client lưu `consent.version`.
3. HS bấm "Đồng ý và tham gia" → **J2** `{code, consentVersion, adultConfirmed:true, classAlias?}`:
   - `adultConfirmed` phải đúng `true` → ngược lại `422 ADULT_CONFIRMATION_REQUIRED`.
   - `consentVersion` phải bằng phiên bản hiện hành của server → ngược lại `409 CONSENT_VERSION_MISMATCH` (client tải lại J1).
   - Tạo/chuyển membership `STUDENT`: `joinMode=OPEN` → `ACTIVE`; `APPROVE` → `PENDING`. Ghi `consentAt, consentVersion, adultConfirmedAt, joinedAt`. Trong một transaction, kiểm tra sĩ số (`ACTIVE+PENDING < 60`, hoặc 5 với lớp nháp) → `409 CLASS_FULL`.
   - Đã `ACTIVE/PENDING` → `200` idempotent (`alreadyMember:true`). Đã `REMOVED` → `403 MEMBERSHIP_REMOVED` (GV gỡ thì không tự vào lại bằng mã; GV phải duyệt lại — xem 4.4). `LEFT` → vào lại được (cùng hàng, `consentAt` làm mới).
   - Response `201 {membership:{classId,state:'PENDING'|'ACTIVE'}}`. **Không** có thông tin lớp ngoài tên (HS `PENDING` chưa xem bài).
4. **J3** `{consentVersion, adultConfirmed:true}`: dùng khi server nâng `consentVersion` — HS `ACTIVE` phải đồng ý lại, trong lúc chưa đồng ý lại thì GV **không** thấy tiến độ của HS đó (cờ `consentCurrent=false` trong DTO GV, hàng bị che như HS-không-đồng-ý). Audit `CLASS_CONSENT`.

Rate limit J1+J2 (cùng một middleware và bộ đếm, `skipSuccessfulRequests:true` nên chỉ mã sai được đếm): **5 lần sai/10 phút/người** và **30 lần sai/10 phút/IP** (`ipKeyGenerator` như `auth-rate-limit.ts`); vượt → `429 CLASS_CODE_RATE_LIMITED` + `Retry-After`. Thêm khóa theo lớp **không** làm được (mã chưa biết lớp) → dựa entropy 40 bit + hạn mã. Audit: `CLASS_JOIN_REQUEST` khi J2 thành công; mã sai nhiều lần ghi `SECURITY_ALERT` (WARNING) khi chạm giới hạn người dùng.

### 4.4 Thành viên
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| M1 | `GET /classes/:id/members?state=` | GV chủ lớp | mặc định |
| M2 | `POST /classes/:id/members/:memberId/approve` | GV chủ lớp | mặc định |
| M3 | `POST /classes/:id/members/:memberId/reject` | GV chủ lớp | mặc định |
| M4 | `DELETE /classes/:id/members/:memberId` | GV chủ lớp (gỡ) | mặc định |
| M5 | `DELETE /classes/:id/membership` | HS (tự rời / hủy yêu cầu) | mặc định |

- **M1** `{items:[{memberId,displayName,state,consentCurrent,joinedAt}],nextCursor}`; `state` lọc `PENDING|ACTIVE`; **không** email, không `userId`, không trường hoạt động.
- **M2** chuyển `PENDING→ACTIVE` (kiểm tra sĩ số `ACTIVE ≤ 60`); gửi thông báo `CLASS_JOIN_APPROVED` cho HS. Sai trạng thái → `409 MEMBERSHIP_STATE_INVALID`. Audit `CLASS_MEMBER_APPROVE`.
- **M3** `PENDING→LEFT` (HS có thể thử lại sau); audit `CLASS_MEMBER_REJECT`. (Không thông báo từ chối để tránh xung đột; HS thấy trạng thái ở C8.)
- **M4** `ACTIVE|PENDING→REMOVED`; xóa tiến độ lớp của HS (mục 9.1); audit `CLASS_MEMBER_REMOVE`; HS nhận thông báo in-app trung tính "Bạn không còn trong lớp X".
- **M5** `{}`: `→LEFT`, xóa `assignment_progress` + `classAlias` của HS (mục 9.1), tombstone 90 ngày; **tiến độ cá nhân (`WordProgress` …) không bị động**. Idempotent. GV chủ lớp gọi M5 → `409 OWNER_CANNOT_LEAVE` (phải `archive`). Audit `CLASS_MEMBER_LEAVE`.

### 4.5 Bài tập
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| A1 | `POST /classes/:id/assignments` | GV VERIFIED chủ lớp | 30/giờ/lớp |
| A2 | `GET /classes/:id/assignments?status=` | GV chủ lớp; HS ACTIVE | mặc định |
| A3 | `GET /classes/:id/assignments/:aid` | như A2 | mặc định |
| A4 | `PATCH /classes/:id/assignments/:aid` | GV VERIFIED chủ lớp | mặc định |
| A5 | `DELETE /classes/:id/assignments/:aid` | GV VERIFIED chủ lớp (hủy) | mặc định |
| A6 | `GET /me/assignments?classId=&status=` | HS ACTIVE (đa lớp) | mặc định |
| A7 | `POST /me/assignments/:aid/camera-not-applicable` | HS ACTIVE | 20/giờ/người |

- **A1** body:
  ```json
  {"kind":"TOPIC|COLLECTION|SENTENCES",
   "source":{"topicId":"…","offset":0,"limit":20}|{"collectionId":"…"}|{"topicId":"…","unitIds":["…"]},
   "title":"Gia đình – tuần 1","instructions":"…","openAt":"…","dueAt":"…",
   "requirements":{"cameraRequired":false},
   "notifyStudents":true,"acknowledgeUnreviewed":false}
  ```
  Server **giải quyết nguồn thành `items` snapshot** (tối đa 200; vượt → `422 ASSIGNMENT_TOO_LARGE`):
  - `TOPIC`: các `DictionaryEntry` `PUBLISHED` của chủ đề, theo đúng thứ tự `GET /learning/topics/:id/words` của học viên, cắt `[offset, offset+limit)` **[CẦN XÁC MINH]** hàm/thứ tự nguồn trong `learning.service.ts`.
  - `COLLECTION`: `SignCollection.entryIds` của bộ **do chính GV sở hữu** (`collection.userId == req.user.id`; bộ người khác → `404`); chỉ nhận entry `PUBLISHED`, mục khác bị bỏ và trả trong `skipped:[entryId]`. Bộ sau đó bị sửa **không** đổi bài đã giao.
  - `SENTENCES`: `SentenceUnit` `PUBLISHED` của chủ đề, ghi `contentVersion` hiện tại. Có unit `reviewStatus=NEEDS_EXPERT_REVIEW` mà `acknowledgeUnreviewed≠true` → `409 UNREVIEWED_CONTENT_CONFIRM` kèm `unitIds` (cảnh báo, không chặn — mặc định #12, **[Q5]**).
  Trả `201 {assignment, skipped?, warnings?}`. Nếu `notifyStudents` tạo `ASSIGNMENT_NEW` cho HS `ACTIVE` (mục 8). Audit `ASSIGNMENT_CREATE`. Lỗi: `409 CLASS_ARCHIVED`, `403 TEACHER_NOT_VERIFIED`, `409 ASSIGNMENT_LIMIT_REACHED` (>200 bài `ACTIVE`/lớp), `422 DUE_DATE_INVALID`.
- **A2/A3** DTO GV: `{id,kind,title,instructions,openAt,dueAt,status,itemCount,requirements,counts:{notStarted,inProgress,done,late}}` (`counts` tính như 7.3; **không** kèm danh sách HS — đó là việc của mục 4.6). DTO HS: cùng trường **không** có `counts`, kèm `my:{done,total,percent,status,needsReview}` (7.4) và `teacherName`. HS chỉ thấy bài `ACTIVE` đã đến `openAt`.
- **A4** chỉ sửa được `{title?,instructions?,dueAt?,requirements?}`; **không** sửa `items/kind/source` (giữ snapshot) → muốn đổi nội dung thì hủy và giao bài mới (`422 ASSIGNMENT_ITEMS_IMMUTABLE`). Audit `ASSIGNMENT_UPDATE`.
- **A5** → `status=CANCELLED` (không xóa cứng); HS không thấy nữa; xóa `ASSIGNMENT_*` chưa đọc liên quan. Audit `ASSIGNMENT_CANCEL`.
- **A6** hộp bài tập đa lớp, sắp theo `dueAt` tăng dần, `≤50`, kèm `classId,className`. Phản hồi nhỏ (<20 KB). Mỗi bài gồm `my` (7.4); `items` **không** trả ở danh sách (tránh payload lớn) — lấy bằng A3.
- **A3 cho HS** trả thêm `items:[{kind,refId,title,state:'DONE'|'NEEDS_REVIEW'|'TODO'}]` (tiêu đề từ `DictionaryEntry.word`/`SentenceUnit.title`; mục không còn `PUBLISHED` → `state:'UNAVAILABLE'`, **không tính** vào mẫu số, mục 7.1). Client mở học qua các route học hiện có (`/learning/…`), **không** có route học mới.
- **A7** body `{reason:'NO_CAMERA'|'PERMISSION_DENIED'|'ACCESSIBILITY'|'DEVICE_UNSUPPORTED'}` → `{cameraNotApplicable:true}`. Chỉ hợp lệ khi bài có `cameraRequired=true` (khác → `409 CAMERA_NOT_REQUIRED`). Idempotent. Không cần xin phép GV; GV chỉ thấy cờ tổng hợp "không áp dụng" (7.3), không thấy lý do.

### 4.6 Bảng tiến độ, xuất, nhắc
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| P1 | `GET /classes/:id/assignments/:aid/progress` | GV VERIFIED chủ lớp | 60/phút/người |
| P2 | `GET /classes/:id/assignments/:aid/export.csv` | GV VERIFIED chủ lớp | 10/giờ/người |
| P3 | `POST /classes/:id/nudge` | GV VERIFIED chủ lớp | 20/giờ/lớp |
| P4 | `GET /classes/:id/privacy` | GV chủ lớp; HS thành viên | mặc định |

- **P1** (xem 7.3 cho cách tính). Response:
  ```json
  {"assignmentId":"…","total":20,"summary":{"notStarted":2,"inProgress":4,"done":18,"late":0,"cameraNotApplicable":1},
   "students":[{"memberId":"…","displayName":"Minh A.","done":20,"total":20,"percent":100,"signsMemorised":20,
                "status":"DONE","cameraNotApplicable":false}],
   "hardWords":{"visible":true,"items":[{"refId":"…","title":"mẹ","kind":"WORD","strugglingCount":6}]},
   "nextCursor":null}
  ```
  `signsMemorised` = số mục `DONE` của HS trong **bài này**; `class.memorisedDistinct` (tổng số ký hiệu khác nhau đã nhớ trong mọi bài `ACTIVE` của lớp) có ở `GET /classes/:id` (C3) cho GV. `hardWords.visible=false` khi chưa đủ ngưỡng ẩn danh (7.3); khi đó `items:[]`. Không trả trường thời gian hoạt động nào. HS `PENDING`, `consentCurrent=false`, `LEFT/REMOVED` **không** xuất hiện.
  Lớp `ARCHIVED` → `students:[]`, chỉ `summary` (số tổng hợp ẩn danh) và `hardWords`.
- **P2** `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="class-<id>-<aid>-YYYYMMDD.csv"`, BOM UTF-8 để Excel đọc tiếng Việt. Cột: `displayName,done,total,percent,status` + dòng đầu `# SignVoice export YYYY-MM-DD` (watermark). Ô bắt đầu bằng `= + - @` được tiền tố `'` (chống CSV injection — `displayName` do HS đặt). **Không** email/id/thời gian. Audit `CLASS_PROGRESS_EXPORT` (ghi `classId,assignmentId,rowCount`).
- **P3** body `{assignmentId, memberIds?:[…]}` (mặc định: mọi HS `ACTIVE` chưa `DONE` của bài đó). Mỗi HS tối đa **1 lần/ngày/bài** (`assignment_progress.lastNudgeAt`; HS đã nhắc hôm nay bị bỏ qua, không lỗi). Trả `{sent, skippedRecentlyNudged}`. Tạo `UserNotification` `ASSIGNMENT_NUDGE` (mục 8); tôn trọng `notificationsEnabled` (HS tắt → `skippedDisabled`). Không cho nhắc bài đã hủy/quá hạn >30 ngày. Audit `CLASS_NUDGE`.
- **P4** `{shows:[…], neverShows:[…], retentionDays:90, consentVersion, myConsentAt?}` — bản đúng cho màn "Quyền riêng tư lớp học" (cùng nguồn chuỗi với J1).

### 4.7 Dữ liệu của tôi
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| D1 | `GET /me/classes/export` | mọi người dùng thường | 5/giờ/người |

Xem mục 9. Phần dữ liệu lớp **cũng** nằm trong `GET /users/data/export` hiện có (group mới `classes`), D1 là đường tắt chỉ riêng lớp.

## 5. Định dạng lỗi riêng của module

| HTTP | `code` | Khi nào |
|---|---|---|
| 403 | `TEACHER_NOT_VERIFIED` | thao tác cần GV `VERIFIED` |
| 403 | `TEACHER_SUSPENDED` | GV bị đình chỉ |
| 403 | `CLASS_ROLE_FORBIDDEN` | là thành viên nhưng sai vai trò |
| 403 | `MEMBERSHIP_PENDING` | HS chưa được duyệt |
| 403 | `MEMBERSHIP_REMOVED` | HS đã bị gỡ vào lại bằng mã |
| 404 | `CLASS_CODE_INVALID` | mã sai/hết hạn/tắt/lớp lưu trữ (gộp) |
| 409 | `CLASS_FULL`, `CLASS_LIMIT_REACHED`, `CLASS_ARCHIVED`, `OWNER_CANNOT_LEAVE`, `MEMBERSHIP_STATE_INVALID`, `ASSIGNMENT_LIMIT_REACHED`, `CONSENT_VERSION_MISMATCH`, `UNREVIEWED_CONTENT_CONFIRM`, `CAMERA_NOT_REQUIRED`, `TEACHER_PROFILE_EXISTS`, `TEACHER_TRANSITION_INVALID` | tên tự giải thích |
| 422 | `ADULT_CONFIRMATION_REQUIRED`, `ASSIGNMENT_TOO_LARGE`, `ASSIGNMENT_ITEMS_IMMUTABLE`, `DUE_DATE_INVALID`, `VALIDATION_ERROR` | |
| 429 | `CLASS_RATE_LIMITED`, `CLASS_CODE_RATE_LIMITED`, `TEACHER_APPLY_LIMIT` | |

Thêm các mã này vào `errorCodes.ts` hoặc dùng chuỗi trực tiếp như `notification.routes.ts` đang làm (không bắt buộc sửa `ErrorCodes`).

## 6. Tương thích với dữ liệu/route hiện có

- Học tập **không đổi**: không sửa `learning.routes.ts`, `learning.service.ts`, `WordProgress`, `SentenceProgress`, `LearningEvent`. Bài tập là danh sách thêm vào; hàng đợi ôn SRS hôm nay giữ nguyên.
- Thay đổi code **bắt buộc** ngoài file mới: (1) `AuditLog.model.ts` — thêm giá trị `AuditAction` (mục 10); (2) `Notification.model.ts` — thêm kind vào enum (mục 8) + `notification-copy.ts`; (3) `user-data.service.ts` (`clearOwnedData`) và `user-export.service.ts` — đăng ký collection mới (mục 9); (4) `app.ts` — mount; (5) `backend/docs/openapi.yaml` — documentation (mục 11). **Không** đụng `sign-collection.routes.ts`; GV đọc `SignCollection` trực tiếp qua model trong service lớp.
- Role/permission: **không** thêm permission mới; duyệt GV dùng `users:write` sẵn có (design §3, MVP). `requirePermission('users:write')` cho T3/T4.

## 7. Cách tính tiến độ bài tập (tái dùng dữ liệu có sẵn)

Tính khi đọc; không ghi vào `WordProgress`/`SentenceProgress`; không tạo bài kiểm tra thứ hai.

### 7.1 Trạng thái từng mục của một HS
- `WORD`: bản ghi `WordProgress{userId, entryId:refId}` (index `{userId:1,entryId:1}`).
  - `DONE` ⇔ `stage==='REMEMBERED'` **và** (nếu `cameraRequired` và `!cameraNotApplicable`) `camera.passedAt != null` hoặc `camera.bypass.reason==='NO_TEMPLATE'` (từ chưa có mẫu camera thì không chặn).
  - `NEEDS_REVIEW` ⇔ `stage==='REVIEW'` (đã học nhưng quên khi ôn) — **không** tính `DONE` nhưng HS thấy rõ.
  - `TODO` ⇔ chưa có bản ghi hoặc `stage==='LEARNING'`.
- `SENTENCE`: `SentenceProgress{userId, unitId:refId, contentVersion==snapshot}`, cùng quy tắc `stage`. Chỉ khớp **đúng** `contentVersion` snapshot (unit đổi phiên bản sau khi giao không làm HS mất/được điểm oan).
- `UNAVAILABLE`: mục không còn `PUBLISHED` (từ bị gỡ) → bỏ khỏi cả tử số lẫn mẫu số của **mọi** HS (mẫu số = `items.length − unavailable`). Nếu mẫu số bằng 0 → `percent=100, status=DONE`.
- Tiến độ **có từ trước** khi giao vẫn được tính (tái dùng dữ liệu, không bắt học lại) — **[Q6]**.
- "Hoàn thành" theo `stage==='REMEMBERED'` hiện tại: HS có thể tụt từ `DONE` về `NEEDS_REVIEW` khi quên lúc ôn; chấp nhận ở MVP, không "khóa" hoàn thành — **[Q7]**. Ý nghĩa `REMEMBERED/REVIEW` đối chiếu `learning.service.ts` dòng ~150–260 (REVIEW hiển thị khi `nextReviewAt` đến hạn là **phép tính hiển thị**, còn `stage` lưu trong DB là giá trị lưu); **[CẦN XÁC MINH]** khi Codex triển khai, vì quyết định `DONE` dựa vào giá trị lưu hay giá trị hiển thị.

### 7.2 Số liệu một HS trong một bài
`done = #DONE`, `total = items − #UNAVAILABLE`, `percent = floor(100·done/total)`, `needsReview = #NEEDS_REVIEW`.
`status`: nếu `done==total` → `DONE`; nếu `dueAt < now` → `LATE`; nếu `done>0` hoặc có bản ghi tiến độ cho bất kỳ mục nào → `IN_PROGRESS`; ngược lại `NOT_STARTED`. (`LATE` ưu tiên hơn `IN_PROGRESS/NOT_STARTED`; không ghi "ai làm lúc nào".)

### 7.3 Bảng GV (P1)
1. Kiểm tra quyền (mục 3). Lấy danh sách HS `ACTIVE` + `consentCurrent` của lớp (≤60).
2. Một truy vấn `WordProgress.find({userId:{$in:ids}, entryId:{$in:wordRefs}})` (+ `SentenceProgress` tương tự) chỉ chọn `userId,entryId,stage,camera.passedAt,camera.bypass.reason`; gom theo `userId` trong bộ nhớ.
3. Áp 7.1–7.2 cho từng HS; ghép `cameraNotApplicable` từ `assignment_progress`.
4. **Từ hay sai** (`hardWords`): với mỗi mục, đếm số HS "gặp khó" = HS có ≥2 sự kiện sai trong `LearningEvent` (kind `QUIZ_REVIEWED|PRACTICE|SENTENCE_REVIEWED` với `score` thấp, hoặc `CAMERA` `outcome==='FAIL'`) kể từ `assignment.openAt`, hoặc có `WordProgress.stage==='REVIEW'`. Ngưỡng điểm "sai" và đơn vị `score` **[CẦN XÁC MINH]** trong `learning.service.ts` (`score` 0–10 theo schema). Trả tối đa 10 mục có `strugglingCount ≥ 5`; **nếu lớp có <5 HS `ACTIVE` hoặc mục nào <5 HS gặp khó → không trả** (`visible:false` khi không còn mục nào). Không trả danh sách HS gặp khó. Chỉ số này đọc `LearningEvent` (index `editorial_hard_word_events`/`{userId,entryId,createdAt}` có sẵn); không truy vấn nào trên tự học ngoài các mục được giao.
5. Sắp xếp `displayName` tăng dần (không theo điểm → tránh bảng xếp hạng). `summary` đếm theo `status`.

### 7.4 HS thấy của mình (A3/A6)
Cùng 7.1–7.2 cho một `userId`: 1–2 truy vấn nhỏ.

### 7.5 Giới hạn riêng tư cứng
Các trường **không bao giờ** xuất hiện trong DTO GV/CSV: email, `userId`, thời gian/lần hoạt động cuối, `lastReviewAt/nextReviewAt`, `camera.*` ngoài cờ `cameraNotApplicable` gộp, video/ảnh, tiến độ ngoài `items` của bài, thông tin lớp khác, bất kỳ dữ liệu sau khi HS `LEFT/REMOVED`. Test contract kiểm tra bằng **whitelist** khóa DTO (mục 12), không bằng blacklist.

## 8. Thông báo (chỉ trong app)

Dùng `UserNotification` hiện có (`user_notifications`, TTL 30 ngày, key duy nhất `{userId,key}`); **không** gửi email/push (quyết định #14: chỉ trong app; hạ tầng push `deliverNotificationBatch` không được gọi cho kind lớp — **[Q9]**).

| `kind` mới | Khi nào | `key` (idempotent) | `route` |
|---|---|---|---|
| `ASSIGNMENT_NEW` | A1 với `notifyStudents` (HS `ACTIVE`) | `ASSIGNMENT_NEW:<aid>` | `/assignments/<aid>` |
| `ASSIGNMENT_DUE` | trước hạn 24 h, chưa `DONE` | `ASSIGNMENT_DUE:<aid>` | `/assignments/<aid>` |
| `ASSIGNMENT_NUDGE` | P3 | `ASSIGNMENT_NUDGE:<aid>:<YYYYMMDD>` | `/assignments/<aid>` |
| `CLASS_JOIN_APPROVED` | M2 | `CLASS_JOIN_APPROVED:<classId>` | `/classes` |

- Tạo bằng `insertOne` có bắt trùng key (không tạo trùng khi retry).
- `ASSIGNMENT_DUE` **không dùng scheduler mới**: sinh lười khi HS mở danh sách thông báo hoặc hộp bài tập (cùng mẫu `refreshNotifications`) **[CẦN XÁC MINH]** cách `refreshNotifications` sinh `STUDY_REMINDER` để mở rộng cho kind này.
- Tôn trọng `UserSettings.notificationsEnabled` (tắt → không tạo, vẫn thấy bài ở hộp bài tập) và `language` (VI/EN copy trong `notification-copy.ts`; GV và HS có thể khác ngôn ngữ). Copy không dùng âm thanh; chữ + hình đủ nghĩa (trợ năng).
- Nội dung thông báo **không** chứa dữ liệu tiến độ của người khác.

## 9. Xuất, xóa dữ liệu và lưu giữ

### 9.1 Khi HS rời/bị gỡ (M4/M5)
Trong cùng transaction: xóa `assignment_progress{classId,userId}`; `class_memberships` → `LEFT/REMOVED`, xóa `classAlias`, đặt `purgeAt=now+90d`; xóa `UserNotification` kind `ASSIGNMENT_*`/`CLASS_*` của lớp đó. **Không** động `WordProgress`/`SentenceProgress`/`LearningEvent`. Từ thời điểm này GV không còn thấy HS (mọi truy vấn lọc `state:'ACTIVE'`).

### 9.2 Khi lớp kết thúc (lưu trữ) và hết hạn lưu giữ
- C5: `retentionUntil = archivedAt + 90d`; GV chỉ thấy tổng hợp ẩn danh (P1 `students:[]`); HS vẫn thấy lớp ở C8 (`archived:true`) và có thể rời.
- Job xóa `class-retention.service.ts` (chạy định kỳ, idempotent, theo lô): với `classes{status:'ARCHIVED', retentionUntil ≤ now}` xóa theo thứ tự `assignment_progress` → `assignments` → `class_memberships` → `classes` (mỗi lô trong transaction), ghi `CLASS_DATA_PURGE` (chỉ số lượng). Nơi chạy job: cùng cơ chế dọn nền hiện có (**[CẦN XÁC MINH]** — repo hiện chưa có scheduler chung đã xác minh; nếu không có thì chạy lúc khởi động + mỗi 24 h bằng `setInterval` có khóa, tương tự hàng đợi AI/learning — **[Q4]**).
- Giá trị 90 ngày là mặc định của dự án, không phải chuẩn pháp lý; để trong hằng số cấu hình `CLASS_RETENTION_DAYS=90`.

### 9.3 Xóa tài khoản và đặt lại học tập
`clearOwnedData(userId, session, deletingAccount)` hiện **không** biết collection mới. Thay đổi bắt buộc, **chỉ khi `deletingAccount===true`** (đặt lại tiến độ học `deletingAccount=false` **không** được xóa tư cách thành viên lớp):
- Xóa theo `userId`: `class_memberships`, `assignment_progress`, `teacher_profiles` (thêm vào mảng model trong vòng lặp `deleted[...]`).
- GV xóa tài khoản: mọi lớp `ownerUserId==userId` → `status:'ARCHIVED'`, `archivedAt=now`, `retentionUntil=+90d`, `ownerUserId=ObjectId('000000000000000000000000')` (mẫu như `RewardVoucher.allocatedTo`), `assignments` của lớp → `CANCELLED`; HS thấy "lớp đã kết thúc". **Chuyển lớp cho GV khác không có ở MVP** (**[Q10]**).
- `AuditLog` của hành vi lớp: `purgeAccount` đã xóa `AuditLog` theo `userId`; chấp nhận (nhất quán mọi audit khác).
- Mọi query có `userId` nên khớp quét/đối soát hiện có; test "không còn hàng nào với `userId`" bắt buộc (mục 12).

### 9.4 Xuất dữ liệu
- `streamUserExport` (`groups[]`): thêm group `classMemberships` (`classId, className, role, state, classAlias, consentAt, consentVersion, adultConfirmedAt, joinedAt, leftAt`), `assignmentProgress` (`assignmentId, cameraNotApplicable, cameraNotApplicableReason, lastNudgeAt`), `teacherProfile`; với GV thêm `classesOwned` (`name, level, joinMode, status, createdAt`) và `assignmentsCreated` (`title, kind, dueAt, itemCount`). Mọi group `select` **loại** `userId/__v` như nhóm hiện có. **Không bao giờ** xuất dữ liệu của HS khác (GV không xuất danh sách HS qua đường này).
- D1 trả đúng các group lớp ở dạng JSON, `Cache-Control: no-store`, cùng cơ chế stream/abort (`streamUserExport`-style).
- CSV của GV (P2) là báo cáo lớp, **không** phải xuất dữ liệu cá nhân.

## 10. Sự kiện audit

Thêm vào `AuditAction` (và dùng `AuditLog.create`/hàm ghi hiện có; `severity:INFO` trừ khi ghi chú):
`TEACHER_APPLY`, `TEACHER_REVIEW`, `CLASS_CREATE`, `CLASS_UPDATE`, `CLASS_ARCHIVE`, `CLASS_CODE_ROTATE`, `CLASS_CODE_DISABLE`, `CLASS_JOIN_REQUEST`, `CLASS_CONSENT`, `CLASS_MEMBER_APPROVE`, `CLASS_MEMBER_REJECT`, `CLASS_MEMBER_REMOVE`, `CLASS_MEMBER_LEAVE`, `ASSIGNMENT_CREATE`, `ASSIGNMENT_UPDATE`, `ASSIGNMENT_CANCEL`, `CLASS_PROGRESS_EXPORT`, `CLASS_NUDGE`, `CLASS_DATA_PURGE`.
Truy cập trái phép giữa lớp (`404` do sai lớp trong khi `classId` có thật) → `SECURITY_ALERT` (`WARNING`) với `details:{route, classId}`; chỉ ghi khi lớp **tồn tại** nhưng người gọi không phải thành viên (tránh log spam do đoán id); giới hạn 1 bản ghi/phút/người.
Mỗi bản ghi: `userId` (người thực hiện), `actorRole` (`TEACHER|STUDENT|ADMIN`), `resourceType` (`Class|Assignment|TeacherProfile|Membership`), `resourceId`, `details` **không chứa** email, mã lớp, hoặc tên HS (chỉ id/đếm/trạng thái). Mã lớp không bao giờ vào `details` (`AuditLog.pre('save')` chỉ che vài khóa — không dựa vào đó).
Xem bảng tiến độ (P1) **không** ghi audit (số lượng lớn, dữ liệu tổng hợp). Xuất CSV và nhắc có audit. Màn "ai đã xem tiến độ của tôi" của HS: v2.

## 11. OpenAPI

`backend/docs/openapi.yaml` được kiểm bởi `backend/scripts/validate-openapi.ts` và `check-api-coverage.ts`: **mọi route thật phải có path tương ứng** — task triển khai phải thêm đủ các path trong mục 4. Đoạn dưới là phần cố định để dán (components) và đại diện cho từng nhóm; các path còn lại theo cùng khuôn (`security`, `parameters`, `$ref` response) và bảng mục 4–5.

```yaml
# --- components/schemas (thêm vào backend/docs/openapi.yaml) ---
ClassRole: { type: string, enum: [TEACHER, STUDENT] }
MembershipState: { type: string, enum: [PENDING, ACTIVE, LEFT, REMOVED] }
AssignmentKind: { type: string, enum: [TOPIC, COLLECTION, SENTENCES] }
AssignmentStatusForStudent: { type: string, enum: [NOT_STARTED, IN_PROGRESS, DONE, LATE] }
ClassCamera: { type: object, additionalProperties: false, required: [cameraRequired],
  properties: { cameraRequired: { type: boolean, default: false } } }
JoinPreview:
  type: object
  required: [className, teacherName, teacherVerified, joinMode, alreadyMember, consent]
  properties:
    className: { type: string }
    level: { type: string }
    teacherName: { type: string }
    teacherVerified: { type: boolean }
    joinMode: { type: string, enum: [APPROVE, OPEN] }
    alreadyMember: { type: boolean }
    consent:
      type: object
      required: [version, shows, neverShows]
      properties:
        version: { type: string }
        shows: { type: array, items: { type: string, enum: [DISPLAY_NAME, COMPLETION_PERCENT, SIGNS_MEMORISED, HARD_WORDS] } }
        neverShows: { type: array, items: { type: string, enum: [EMAIL, CAMERA_VIDEO, ACTIVITY_TIME, SELF_STUDY, OTHER_CLASSES] } }
JoinRequest:
  type: object
  additionalProperties: false
  required: [code, consentVersion, adultConfirmed]
  properties:
    code: { type: string, minLength: 8, maxLength: 12 }
    consentVersion: { type: string }
    adultConfirmed: { type: boolean, enum: [true] }
    classAlias: { type: string, minLength: 1, maxLength: 40 }
AssignmentCreate:
  type: object
  additionalProperties: false
  required: [kind, source, title, dueAt]
  properties:
    kind: { $ref: '#/components/schemas/AssignmentKind' }
    source: { type: object, additionalProperties: false,
      properties: { topicId: { type: string }, offset: { type: integer, minimum: 0 }, limit: { type: integer, minimum: 1, maximum: 200 },
                    collectionId: { type: string }, unitIds: { type: array, maxItems: 200, items: { type: string } } } }
    title: { type: string, minLength: 1, maxLength: 120 }
    instructions: { type: string, maxLength: 500 }
    openAt: { type: string, format: date-time }
    dueAt: { type: string, format: date-time }
    requirements: { $ref: '#/components/schemas/ClassCamera' }
    notifyStudents: { type: boolean, default: true }
    acknowledgeUnreviewed: { type: boolean, default: false }
ProgressStudentRow:
  type: object
  required: [memberId, displayName, done, total, percent, signsMemorised, status, cameraNotApplicable]
  properties:
    memberId: { type: string }
    displayName: { type: string }
    done: { type: integer }
    total: { type: integer }
    percent: { type: integer, minimum: 0, maximum: 100 }
    signsMemorised: { type: integer }
    status: { $ref: '#/components/schemas/AssignmentStatusForStudent' }
    cameraNotApplicable: { type: boolean }
  additionalProperties: false      # whitelist: không email, userId, thời gian hoạt động
ClassProgress:
  type: object
  required: [assignmentId, total, summary, students, hardWords, nextCursor]
  properties:
    assignmentId: { type: string }
    total: { type: integer }
    summary: { type: object, required: [notStarted, inProgress, done, late, cameraNotApplicable],
      properties: { notStarted: {type: integer}, inProgress: {type: integer}, done: {type: integer}, late: {type: integer}, cameraNotApplicable: {type: integer} } }
    students: { type: array, maxItems: 50, items: { $ref: '#/components/schemas/ProgressStudentRow' } }
    hardWords: { type: object, required: [visible, items],
      properties: { visible: {type: boolean}, items: { type: array, maxItems: 10,
        items: { type: object, required: [refId, title, kind, strugglingCount],
          properties: { refId: {type: string}, title: {type: string}, kind: {type: string, enum: [WORD, SENTENCE]}, strugglingCount: {type: integer, minimum: 5} } } } } }
    nextCursor: { type: string, nullable: true }

# --- paths (đại diện; các path còn lại theo bảng mục 4) ---
/api/v1/classes/join/preview:
  post:
    tags: [Classes]
    summary: Xem lớp theo mã và nội dung đồng ý (không ghi dữ liệu)
    security: [{ bearerAuth: [] }]
    requestBody: { required: true, content: { application/json: { schema:
      { type: object, additionalProperties: false, required: [code], properties: { code: { type: string, minLength: 8, maxLength: 12 } } } } } }
    responses:
      '200': { description: OK, content: { application/json: { schema:
        { type: object, properties: { success: { type: boolean }, data: { $ref: '#/components/schemas/JoinPreview' } } } } } }
      '404': { description: CLASS_CODE_INVALID (gộp sai/hết hạn/tắt) }
      '429': { description: CLASS_CODE_RATE_LIMITED }
/api/v1/classes/join:
  post:
    tags: [Classes]
    summary: Tham gia lớp bằng mã kèm đồng ý
    security: [{ bearerAuth: [] }]
    requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/JoinRequest' } } } }
    responses:
      '200': { description: Đã là thành viên (idempotent) }
      '201': { description: Tạo yêu cầu/vào lớp }
      '403': { description: MEMBERSHIP_REMOVED }
      '404': { description: CLASS_CODE_INVALID }
      '409': { description: CLASS_FULL hoặc CONSENT_VERSION_MISMATCH }
      '422': { description: ADULT_CONFIRMATION_REQUIRED }
      '429': { description: CLASS_CODE_RATE_LIMITED }
/api/v1/classes/{id}/assignments:
  post:
    tags: [Classes]
    summary: Giao bài (snapshot nội dung)
    security: [{ bearerAuth: [] }]
    parameters: [{ name: id, in: path, required: true, schema: { type: string } }]
    requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/AssignmentCreate' } } } }
    responses:
      '201': { description: Đã giao }
      '403': { description: TEACHER_NOT_VERIFIED }
      '404': { description: Không phải chủ lớp (không lộ tồn tại) }
      '409': { description: CLASS_ARCHIVED, ASSIGNMENT_LIMIT_REACHED hoặc UNREVIEWED_CONTENT_CONFIRM }
      '422': { description: ASSIGNMENT_TOO_LARGE hoặc DUE_DATE_INVALID }
/api/v1/classes/{id}/assignments/{aid}/progress:
  get:
    tags: [Classes]
    summary: Bảng tiến độ của GV (chỉ trường được phép)
    security: [{ bearerAuth: [] }]
    parameters:
      - { name: id, in: path, required: true, schema: { type: string } }
      - { name: aid, in: path, required: true, schema: { type: string } }
      - { name: cursor, in: query, schema: { type: string } }
      - { name: limit, in: query, schema: { type: integer, minimum: 1, maximum: 50, default: 50 } }
    responses:
      '200': { description: OK, content: { application/json: { schema:
        { type: object, properties: { success: { type: boolean }, data: { $ref: '#/components/schemas/ClassProgress' } } } } } }
      '403': { description: TEACHER_NOT_VERIFIED hoặc TEACHER_SUSPENDED }
      '404': { description: Không phải chủ lớp }
```

Tag mới `Classes` (và `Teachers` cho T1–T4) thêm vào mục `tags`. Cập nhật nhóm vai trò trong phần mô tả đầu file: "Giáo viên" = user thường có hồ sơ GV `VERIFIED`, **không** phải role `STAFF/ADMIN`.

## 12. Kế hoạch kiểm thử

Chạy bằng `node scripts/test-isolated.cjs` (Mongo isolated như hiện có). File gợi ý: `backend/tests/class-*.test.ts`; helper tạo GV/HS/lớp nhỏ trong file test. Test viết **trước** code (TDD) theo ma trận quyền.

**A. Quyền và cô lập chéo lớp (bắt buộc, phủ định)** — hai GV (GV1,GV2), hai lớp (L1,L2), HS1∈L1, HS2∈L2, HS3 không lớp:
1. Mỗi endpoint trong mục 4 gọi bởi: khách (`403`), user thường (`404`/`403` đúng ma trận), HS PENDING, HS ACTIVE (route GV → `403 CLASS_ROLE_FORBIDDEN`), GV PENDING, **GV2 vào lớp L1 → `404`**, admin/staff (`404`), `assignmentId` của L2 trong path L1 (`404`), `memberId` của L2 trong path L1 (`404`).
2. Dữ liệu: HS1 không đọc được bài của L2 (A3/A6 lọc), không thấy HS khác (không có endpoint), `GET /me/assignments` chỉ lớp của mình.
3. GV SUSPENDED → `403 TEACHER_SUSPENDED` trên mọi route GV; HS vẫn rời lớp được.
4. Admin sửa tiến độ HS qua route admin hiện có → bảng GV phản ánh ngay lần đọc kế (không cache).

**B. Riêng tư (whitelist)**: snapshot khóa của P1/P2/M1/A2/A3 (GV) khớp **đúng** whitelist (mục 7.5); chuỗi email của HS/GV không xuất hiện ở bất kỳ response GV/CSV nào (so khớp văn bản toàn bộ body); không có khóa nào chứa `lastActivity|createdAt|updatedAt` của HS; `camera.reasons/score` không lộ; HS `PENDING/LEFT/REMOVED/consentCurrent=false` vắng mặt ở P1; `hardWords.visible=false` khi lớp <5 HS và khi chỉ 4 HS gặp khó; `displayName` có `@`/URL bị từ chối ở join.

**C. Tham gia + đồng ý**: mã đúng (APPROVE→PENDING; OPEN→ACTIVE); mã sai/hết hạn/tắt/lớp lưu trữ/GV đình chỉ cho **response giống hệt** (so body + status); rate limit 5 sai/10 phút/người và 30/IP (đúng `skipSuccessfulRequests`), `Retry-After`; `adultConfirmed:false/thiếu` → `422`; `consentVersion` cũ → `409`; sĩ số 60 (race: 2 join đồng thời cho chỗ cuối → đúng 1 thành công); join lại sau `LEFT` ok, sau `REMOVED` → `403`; J1 không ghi DB (đếm hàng trước/sau); mã trong DB không bao giờ ở dạng rõ (so sánh `joinCodeHash` ≠ mã, không chứa mã).

**D. Bài tập và tiến độ**: snapshot không đổi khi sửa bộ/chủ đề sau giao; `TOPIC/COLLECTION/SENTENCES` giải quyết đúng mục và `skipped`; bộ của người khác → `404`; >200 mục → `422`; `NEEDS_EXPERT_REVIEW` cần `acknowledgeUnreviewed`; tính `DONE/NEEDS_REVIEW/TODO/UNAVAILABLE` (bảng quyết định 7.1, mỗi nhánh một test) cho từ và câu (đúng/sai `contentVersion`); camera: mặc định tắt không ảnh hưởng, bật + chưa đạt → chưa `DONE`, `camera-not-applicable` → `DONE` theo `stage`, không ghi `WordProgress.camera.bypass`; `LATE` ưu tiên đúng; mẫu số 0; p95 P1 < 1 s với 60 HS × 200 mục (seed bằng script test, đo bằng `performance.now()` 20 lần, in số liệu — không đoán).

**E. Xóa/xuất/lưu giữ**: rời lớp xóa `assignment_progress` + alias nhưng **không** đổi `WordProgress/SentenceProgress/LearningEvent` (so băm trước/sau); tombstone có `purgeAt` ≈ +90 ngày; account deletion/purge `deletingAccount=true` không để lại hàng nào có `userId` (quét mọi collection mới) và lớp GV chuyển `ARCHIVED` + owner zero + bài `CANCELLED`; đặt lại học tập (`deletingAccount=false`) **không** xóa membership; export có group lớp, không có `userId`, không chứa dữ liệu HS khác; job retention xóa đúng lớp quá hạn, idempotent, không xóa lớp chưa hết hạn.

**F. Thông báo/audit/CSV**: kind mới được schema chấp nhận; key idempotent (giao hai lần cùng retry không nhân đôi); `notificationsEnabled=false` → không tạo; nudge giới hạn 1/ngày/bài/HS; mỗi hành động ở mục 10 sinh đúng một `AuditLog` và `details` không chứa email/mã; CSV có BOM + watermark + escape `=+-@`, không email/id.

**G. Hợp đồng**: `npm run typecheck`, `npm run lint`, `npm test`, `validate-openapi`, `check-api-coverage` (đủ path mục 4), test contract schema OpenAPI khớp response (whitelist `additionalProperties:false`).
**H. Thủ công trước khi mở cho người dùng thật (không phải task code)**: QA trợ năng bàn phím/đọc màn hình ở UI GV/HS, kiểm thử với người Điếc/HoH thật (design §11); kiểm tra thông báo hiển thị không dựa vào âm thanh.

## 13. Câu hỏi mở

| # | Câu hỏi | Mặc định đang dùng | Ảnh hưởng nếu đổi |
|---|---|---|---|
| Q1 | Mã lớp chỉ hiện **một lần** (băm HMAC) có bất tiện khi GV cần chiếu lại mã giữa buổi? | Xoay mã để lấy mã mới (C6); không lưu mã rõ | Lưu mã mã hóa (AES-GCM + khóa) để hiện lại: thêm quản lý khóa, tăng rủi ro lộ DB |
| Q2 | Văn bản đồng ý/quyền riêng tư lớp học VI/EN do ai soạn? | Placeholder khóa `shows/neverShows`, chủ dự án soạn chữ | Chặn phát hành, không chặn code |
| Q3 | Khi HS rời lớp giữ tombstone (state + consentAt) 90 ngày hay xóa hẳn ngay? | Giữ 90 ngày (bằng chứng đồng ý, chống vào lại sau khi bị gỡ) | Xóa hẳn: mất chứng cứ + HS `REMOVED` vào lại được bằng mã |
| Q4 | Chạy job retention ở đâu (repo chưa có scheduler chung xác minh được)? | Quét khi khởi động + mỗi 24 h có khóa | Cần quyết định hạ tầng (cron Render) |
| Q5 | Nội dung `NEEDS_EXPERT_REVIEW`: cảnh báo hay chặn? | Cảnh báo + `acknowledgeUnreviewed` | Chặn: thêm `422`, bớt xác nhận |
| Q6 | Tiến độ có từ **trước** khi giao có tính vào bài không? | Có (tái dùng dữ liệu) | Chỉ tính từ `openAt`: cần đọc `LearningEvent`, phức tạp hơn nhiều |
| Q7 | `DONE` có "khóa" khi đã đạt, hay tụt về `NEEDS_REVIEW` nếu quên khi ôn? | Không khóa (đơn giản, trung thực) | Khóa: cần lưu `completedAt` (ghi khi đọc hoặc hook) |
| Q8 | Có cần cache `assignment_progress` (như design) nếu đo p95 > 1 s? | Không cache; tính khi đọc | Thêm hook `evaluateRewards`-style + job đối soát |
| Q9 | Có đẩy push (Firebase) cho thông báo lớp không? | Không (chỉ trong app) | Gọi `deliverNotificationBatch`; phụ thuộc cấu hình Firebase, tôn trọng quiet hours |
| Q10 | GV xóa tài khoản: lớp lưu trữ (mặc định) hay chuyển cho GV khác? | Lưu trữ | Cần endpoint chuyển quyền + xác nhận GV nhận |
| Q11 | Ngưỡng ẩn danh "từ hay sai" = 5 HS có đúng ý chủ dự án (đề xuất design là 5)? Định nghĩa "sai" (`score` thấp + `CAMERA FAIL` + `stage REVIEW`)? | 5 HS, ≥2 sự kiện sai hoặc `REVIEW` | Đổi ngưỡng/định nghĩa chỉ ảnh hưởng 7.3 bước 4 |
| Q12 | Lớp nháp của GV `PENDING`: giữ 1 lớp/≤5 HS, **không giao bài**? | Có | Cho giao bài: GV chưa duyệt sinh dữ liệu HS |
| Q13 | Nhập tuổi: `adultConfirmed` tự khai là đủ, hay cần bằng chứng khác cho học viên trung tâm? | Tự khai + audit | Cần tư vấn pháp lý trước khi mở cho trường phổ thông |
| Q14 | Admin có cần đường xử lý khiếu nại lớp (xem tiến độ có lý do + audit)? | Không có ở Pha 1 | v2 `class-report` flow |

## 14. Thứ tự triển khai gợi ý (cho Lead chia task)

1. Model + index + `AuditAction` + `Notification` kind + `notification-copy` (không route).
2. Dịch vụ quyền (`class-access.service.ts`) + teacher profile + admin duyệt (T1–T4) kèm test A.
3. Lớp + mã + join/consent + thành viên (C*, J*, M*) kèm test A/C.
4. Bài tập + tiến độ HS/GV + CSV + nudge (A*, P*) kèm test B/D/F.
5. Xuất/xóa/retention (đăng ký `clearOwnedData`/`user-export`, job, D1) kèm test E.
6. OpenAPI đầy đủ + `check-api-coverage`; sau đó mới giao UI (web GV do Neon; HS Flutter/web) bám hợp đồng này.

Hai vòng review tối đa/task theo quy định dự án; không triển khai prod (đang tạm dừng) — chỉ local/test.
