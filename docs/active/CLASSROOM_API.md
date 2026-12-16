# CLASSROOM_API — Lớp đã triển khai và hợp đồng đề xuất

Trạng thái: **HWBE2 bổ sung A7, cameraRequired, SENTENCES, P2/P3 và vòng đời dữ liệu bài giao trên nền HWBE1** · Cập nhật: 2026-12-16 · Code local; chưa nghiệm thu thiết bị, review độc lập hay triển khai TEST.
Căn cứ: TEACH-DESIGN §14–16 và §22 (quyết định chủ dự án 2026-12-11, chat). Tài liệu thiết kế/audit gốc nằm ngoài repo (`E:\WorkSpace\SignVoice\TEACH-DESIGN.md`, `TEACH-AUDIT.md`); mọi điều cần thiết đã được chép lại bên dưới để tài liệu này tự đứng được.
Mục **Hiện trạng đã đối chiếu** dưới đây mô tả code hiện có. Mục 0–16 giữ hợp đồng thiết kế và lịch sử review tại `846d32ed`; đó **không phải đặc tả đầy đủ của runtime hiện tại**, kể cả khi đường dẫn trùng route đã có. Khi khác nhau, dùng source được dẫn ở phần hiện trạng; không dùng DTO, trạng thái hoặc acceptance cũ để khẳng định tính năng đã chạy. P4 chỉ đọc source/test, không chạy backend, trình duyệt hay nghiệm thu TEST.

## HWBE2 — hợp đồng runtime hiện hành ngày 2026-12-16

Phần này thay các giới hạn BE1 và các câu “chưa triển khai” trong lịch sử bên dưới. Backend dùng TeacherApplication APPROVED, không phải teacher_profiles/VERIFIED của thiết kế gốc. Delta thời gian/consent trong PLAN-HOMEWORK-2026-12-16.md vẫn có hiệu lực.

- A1/A4 nhận `requirements.cameraRequired:boolean`. A7 `POST /me/assignments/:aid/camera-not-applicable` (alias `/classes/:id/assignments/:aid/camera-not-applicable`, chung giới hạn 20/giờ/người) nhận strict `{reason:NO_CAMERA|PERMISSION_DENIED|ACCESSIBILITY|DEVICE_UNSUPPORTED}`, trả `{cameraNotApplicable:true}`; chỉ HS đủ điều kiện của bài bật camera, idempotent, giữ lý do đầu tiên. Không ghi stage/camera evidence/event/reward. GV chỉ thấy `cameraNotApplicable:boolean` trong hàng và số tổng hợp trong summary, không lý do.
- Với WORD trong context, yêu cầu camera hiện hành của bài/A7 thay global flag. Có template, không exempt/A7 và chưa PASSED/NOT_APPLICABLE hợp lệ thì chưa DONE và chưa được ghi mastery. Bỏ khóa trang/prefix ngoài snapshot. Phiên practice đang mở áp lại A4/A7 khi đọc/write/complete; thêm câu camera còn thiếu khi A4 bật, giữ đáp án quiz đã làm. Camera/default quiz context vẫn dùng VIDEO_RECALL; hoàn tất vẫn kiểm camera thật của từng từ. Provenance mastery không camera chỉ được ghi sau write hợp lệ khi bài OFF/A7; không dùng provenance để miễn bài khác ON. Camera-only evidence vẫn chỉ là CAMERA PASS thật; runtime reward hiện có mastery/streak, chưa có tiêu chí thưởng riêng camera.
- SENTENCES: source `{topicId,unitIds?}` strict, tối đa 200 ID riêng biệt; không truyền unitIds lấy câu PUBLISHED của topic theo order/id, quá 200 trả 422. Snapshot `{kind:SENTENCE,refId,contentVersion:number}` bất biến. NEEDS_EXPERT_REVIEW cần `acknowledgeUnreviewed:true`, nếu thiếu trả `409 UNREVIEWED_CONTENT_CONFIRM` và `data.unitIds`. Unpublished/topic inactive/version đổi thành UNAVAILABLE, bỏ khỏi mẫu số. Không mẫu số thì DONE/100%. Bảng/hardWords đọc SentenceProgress đúng version; không lẫn version cũ.
- Sentence list/summary và create/answer exercise nhận assignmentId tùy chọn. Snapshot đúng version bỏ điều kiện mastery từ thành phần; nội dung không khả dụng vẫn bị chặn. GET trong context không tạo SentenceProgress hay chuyển trạng thái bài; unlock cá nhân chưa có attempt không tính IN_PROGRESS. WATCH_AND_PICK_MEANING lấy nghĩa nhiễu từ câu hiển thị, đủ từ thành phần PUBLISHED trong các topic ACTIVE ngoài snapshot, nên snapshot 1–3 câu vẫn học được khi có đủ bốn nghĩa trong kho. Receipt bind context riêng, kiểm lại consent/quyền/version cả lúc retry; không đổi binding bằng body. Chỉ work đã bind có startedAt/thời gian ước tính/accuracy, replay không cộng lại; tự học có thể hoàn thành bài nhưng không sinh thời gian. Camera câu luôn không áp dụng.
- P2 `GET /classes/:id/assignments/:aid/export.csv`: GV APPROVED chủ lớp, 10/giờ/người, ACTIVE class; ARCHIVED trả 409. UTF-8 BOM, watermark quote một ô, header dòng 2, mọi ô quote/escape, CRLF và chống CSV injection theo §4.6. Cột chính xác `displayName,done,total,percent,status,startedAt,completedAt,activeMinutes,accuracy,late`; thời điểm ISO +07:00 (Asia/Ho_Chi_Minh), thiếu để trống, accuracy phần trăm, activeMinutes ước tính làm tròn 2 chữ số. Cùng eligible set, không ID/email/camera. Audit CLASS_PROGRESS_EXPORT chỉ classId/assignmentId/rowCount.
- P3 `POST /classes/:id/nudge`: strict `{assignmentId}`, 20/giờ/lớp; chọn toàn eligible set chưa DONE, tối đa một lần/ngày lịch Asia/Ho_Chi_Minh/bài/HS. Luôn cùng success envelope `202 {accepted:true}` cho rỗng/DONE/disabled/recent/delivered; không count hoặc kết quả từng người trong DTO/audit. Bài CANCELLED/chưa mở/quá hạn >30 ngày trả 404. ASSIGNMENT_NUDGE chỉ in-app, VI/EN theo HS, tôn trọng settings; ASSIGNMENT_DUE sinh lười khi mở inbox/A6 trong 24 giờ trước hạn, cùng guard, key idempotent/dismissal và không push. Hủy bài dọn mọi ASSIGNMENT_* chưa đọc.
- D1 và `/users/data/export` thêm `assignmentProgress`, `assignmentsCreated`, `teacherProfile`, cùng whitelist/ownership theo §9.4. assignmentProgress xuất thêm startedAt/completedAt/activeSeconds/attempts/answered/correct của chính người dùng theo delta được đồng ý; không xuất lessonTiming/internal IDs. TeacherApplication.organisation/message map thành organization/contactNote. Giữ streaming batch10, abort/backpressure/budget. WordProgress/LearningEvent chính chủ có provenance; không mở DTO GV.
- Rời/gỡ/xóa tài khoản dọn AssignmentProgress và thông báo bài trong transaction; không xóa WordProgress/SentenceProgress/LearningEvent khi rời/gỡ. Cả grace purge và admin/guest hard purge dùng detach hiện có: archive/zero owner, CANCELLED assignments, zero createdBy/reviewedBy, không gia hạn retention khi retry. Legacy soft deletion giữ nguyên. Learning reset giữ membership/A7/assignmentProgress, xóa personal progress/event và notifications nên bảng có thể giảm.
- Job `class-lifecycle.service.ts` hiện có được mở rộng để dọn assignment_progress → assignments → memberships/invitations → classes ARCHIVED quá 90 ngày, kèm notice và audit chỉ đếm. Startup/stop-await đã đăng ký trong server.ts, chạy startup + mỗi 6 giờ, unref, chống overlap trong process, budget 30 giây và tối đa 20 lớp/lượt. Không tạo scheduler thứ hai. Một instance; scale-out cần lease riêng. Không tự hết hạn lớp ACTIVE; AuditLog TTL 365 ngày không đổi.
- A2/A6/P5 batch content/WordProgress/SentenceProgress/AssignmentProgress thay đọc theo từng bài; A2 HS kiểm lớp/chủ lớp ngay cả danh sách rỗng. Completion tự học kiểm eligibility theo lớp và đọc progress cả batch. Cursor hex không phân biệt chữ hoa/thường. Fixture chờ learning models init; không nới deadline production.
- Website chỉ bật hai nút nhắc/CSV qua transport đã xác thực, có trạng thái bận/lỗi và biên nhận chung; không redesign. UI tạo/học câu, camera A7 trên web/Flutter và nghiệm thu thật không được tuyên bố từ thay đổi hai nút này.

## HWBE1 — lịch sử runtime trước HWBE2

Quyết định chủ dự án trong `PLAN-HOMEWORK-2026-12-16.md` thay thế các điều khoản cũ cấm thời gian của bài giao. Phần R4C/P4 và thiết kế bên dưới giữ lịch sử; các delta sau là hợp đồng hiện hành cho phần đã triển khai. Nguồn: [assignment.service.ts](../../backend/src/services/assignment.service.ts), [assignment-context.service.ts](../../backend/src/services/assignment-context.service.ts), [class.routes.ts](../../backend/src/routes/class.routes.ts), [OpenAPI](../../backend/docs/openapi.yaml).

- A1–A6: `TOPIC` lấy từ của chủ đề và các chủ đề con trực tiếp, hoặc `COLLECTION` do chính GV sở hữu; snapshot WORD cố định, tối đa 200 mục, 200 bài ACTIVE/lớp, 30 lần tạo/giờ/lớp. TOPIC sort `word,_id`, cắt offset/limit trước tiến độ. Khi không truyền limit, quá 200 trả `422 ASSIGNMENT_TOO_LARGE`. Bộ người khác trả 404. A4 chỉ đổi title/instructions/dueAt và requirements.cameraRequired=false; đổi items/kind/source trả `422 ASSIGNMENT_ITEMS_IMMUTABLE`. Không hỗ trợ SENTENCES hay cameraRequired=true.
- A2: `status=ACTIVE|OVERDUE|CANCELLED`, sort dueAt/id; GV nhận `counts`, HS chỉ thấy ACTIVE đã mở, thêm `my` và `teacherName`. A3 HS thêm items `{kind,refId,title,state}`; UNAVAILABLE bỏ khỏi tử/mẫu số. A6 `GET /me/assignments?classId=&status=NOT_STARTED|IN_PROGRESS|DONE|LATE|DONE_LATE`, ≤50, thêm classId/className, không items. Cursor là id phần tử cuối trong thứ tự hiện tại, không phải userId.
- P1 `GET /classes/:id/assignments/:aid/progress`: GV APPROVED chủ lớp, 20/phút; dùng toàn eligible set để tính summary rồi mới lọc `status`/phân trang ≤60; sort bí danh/memberId. Whitelist hàng GV: `memberId,displayName,status,done,total,percent,signsMemorised,startedAt,completedAt,activeSeconds,accuracy,late`. Không cameraNotApplicable trong pha này. `summary={notStarted,inProgress,done,late,avgActiveSeconds,pendingConsent}`. DONE_LATE được cộng vào cả done và late. avgActiveSeconds chỉ trung bình hàng có thời gian >0; chưa có trả 0. Lớp ARCHIVED trả students=[]; hardWords áp ngưỡng ≥5 như §7.3, không trả số người sai.
- P5 `GET /classes/:id/members/:memberId/assignments`: GV chủ lớp; `{items:[{assignmentId,title,dueAt,status,done,total,percent,startedAt,completedAt,activeSeconds,accuracy}]}`. Cùng eligible set; memberId không thuộc lớp/chưa consent trả 404; lớp ARCHIVED trả 404; bỏ bài CANCELLED.
- Tiến độ vẫn tính từ stored WordProgress, gồm tự học cùng từ. startedAt là write hợp lệ đầu tiên trong context; completedAt ghi ở write làm mọi mục khả dụng thành REMEMBERED, kể cả write tự học, không đổi sau khi giảm tiến độ. Dữ liệu hoàn thành có trước ngày giao có thể có completedAt=null. DONE_LATE khi đang done và completedAt>dueAt; nếu chưa done mà quá hạn là LATE; công việc trong context cũng đủ IN_PROGRESS. `my` A3/A6 có startedAt/completedAt/activeSeconds/accuracy/late.
- Thời gian và accuracy chỉ từ context đã bind. Phiên practice/quiz lưu assignmentId + assignmentTiming; mỗi phiên tối đa 1200 giây, khoảng cách >300 giây kết thúc việc cộng thời gian của phiên đó. Không tính khoảng trống; một phiên mới có bộ đếm mới. Lesson dùng các write start/progress/cursor để ước tính thời gian, idle >300 giây bắt đầu đoạn mới. Không cộng thời gian từ GET. Accuracy=correct/answered×100 hoặc null; practice dùng đáp án server của các lần thử, quiz dùng kết quả server khi submit (retry không đếm lại). Mọi số giây là ước tính, không phải chứng nhận thời gian học.
- Learning routes nhận assignmentId tùy chọn ở query word-list/cursor và body start/progress/cursor/practice/quiz/camera. Snapshot-only word list và practice page dùng thứ tự trong snapshot, bỏ khóa trang/prefix bên ngoài. Server kiểm STUDENT ACTIVE, consent mới, account/chủ lớp hoạt động, GV APPROVED, lớp/bài ACTIVE, openAt và membership owner đúng; kiểm lại trong transaction ở mỗi write. Phiên giữ binding kể cả request sau bỏ assignmentId; không cho đổi binding. Sai lớp, người học, từ, consent hoặc bài hủy trả 404. Legacy practice-results với context bắt buộc practiceId của phiên server đã bind, không tin số đúng từ client.
- Camera tắt trong context; quiz format CAMERA/default được chuyển VIDEO_RECALL. Mastery không camera có provenance nội bộ `assignmentMasteryWithoutCameraAt`, sự kiện có assignmentId/cameraRequirement; không tạo camera PASS/bypass giả. SRS/video recall cá nhân giữ quyền ôn sau khi lớp/bài không còn khả dụng; provenance không miễn từ khác. Chưa có A7/cameraRequired=true. Reward hiện chỉ có mastery/streak, không thêm camera-only reward trong pha này.
- Consent hiện hành `2026-12-16`, shows thêm `ASSIGNMENT_START_COMPLETE_TIME,ASSIGNMENT_ACTIVE_TIME_ESTIMATE,ASSIGNMENT_ACCURACY`; neverShows có email, video/ảnh camera, hoạt động ngoài bài, lần hoạt động cuối ngoài bài, mục không giao/lớp khác. HS consent cũ tiếp tục học cá nhân, không vào bảng GV; pendingConsent chỉ đếm tài khoản ACTIVE chưa đồng ý, không nêu tên. Re-consent dùng POST consent hiện có.
- ASSIGNMENT_NEW chỉ in-app, tôn trọng notificationsEnabled/language, key `ASSIGNMENT_NEW:<aid>`, route `/assignments/<aid>`, hạn 30 ngày; batch push loại ASSIGNMENT_* kể cả được kích hoạt bởi thông báo khác. Audit ASSIGNMENT_CREATE/UPDATE/CANCEL chỉ chứa ID, không alias/email/nội dung bài.

**FIX1:** WORD chỉ khả dụng khi PUBLISHED và chủ đề hiện tại ACTIVE, dùng chung cho snapshot, detail, completion và P1. Cursor GET truyền entryId ngoài snapshot trả 404; fallback chỉ dùng khi không yêu cầu entry cụ thể. Mọi mục snapshot đã xác minh được bỏ cả khóa trang lẫn prefix, không mở từ ngoài snapshot. Practice và quiz cá nhân/bài A/bài B giữ draft và đáp án riêng khi chuyển context. completedAt chỉ được thu thập khi người học đủ consent hiện hành, tài khoản/lớp/chủ lớp hợp lệ ngay tại write; tự học vẫn được tính DONE, đồng ý lại không tạo timestamp hồi tố. Counter 30/giờ/lớp dùng ObjectId chữ thường. P1 nhóm failures/REVIEW theo user+entry một lần, giữ nguyên ngưỡng riêng tư §7.3.

### FIX1 — rollout index trên TEST

Chỉ áp dụng sau review/duyệt, chưa chạy DDL trên TEST trong task. Startup hiện có gọi `ensureClassroomIndexes({provision:true})` trước khi nhận request; request chỉ kiểm tra, không thực hiện DDL.

1. Dừng/drain các instance cũ để không có writer dùng scope cũ trong lúc rollout. Không triển khai xen kẽ hai phiên bản.
2. Startup tạo/kiểm index khai báo: `learning_practice_sessions.open_practice_context_scope` unique `{userId:1,topicId:1,page:1,assignmentId:1}`, partial `{status:'OPEN'}`; `learning_review_quizzes.draft_topic_context_scope` unique `{userId:1,topicId:1,assignmentId:1}`, partial `{status:'DRAFT',topicId:{$exists:true}}`. assignmentId thiếu/null là context cá nhân; mỗi assignment có scope riêng.
3. Chỉ sau khi tạo index mới thành công, guard gỡ index legacy có đúng key/options đã biết: practice `{userId:1,topicId:1,page:1}`, unique, partial OPEN (tên mặc định `userId_1_topicId_1_page_1`); quiz `{userId:1,topicId:1}`, unique, partial DRAFT + topicId exists (`draft_topic_scope`). Guard kiểm key/options, không đoán theo tên và không `syncIndexes`/drop collection/delete document. Index bất thường hoặc quyền DDL thiếu làm startup thất bại; request còn index legacy/thiếu index mới trả 503 CLASS_INDEXES_NOT_READY.
4. Xác minh toàn bộ index mới, legacy đã hết, số draft/đáp án không đổi; chạy smoke cá nhân → A → B → cá nhân và chiều ngược lại trước mở traffic. Restart idempotent. Nếu tạo index thất bại, giữ dữ liệu/index cũ để điều tra; không tự xóa duplicate. Sau khi có nhiều draft khác context, không rollback code cũ hay tạo lại unique scope cũ trước khi có kế hoạch riêng; không tự bỏ draft để rollback.

**Chưa triển khai trong HWBE1:** A7, P2 CSV, P3 nudge, ASSIGNMENT_DUE/NUDGE, SENTENCES; hooks export/xóa/retention dữ liệu assignment ở §9 thuộc HWBE2. Kiểm thử hiệu năng local ở [assignments-performance.test.ts](../../backend/tests/assignments-performance.test.ts); số đo ghi trong báo cáo FIX1, không đại diện Render. Chưa nghiệm thu web/Flutter. Không dùng kết quả đọc code hoặc test API làm bằng chứng đã triển khai dịch vụ.

## Hiện trạng R4C/P4 đã đối chiếu ngày 2026-12-13 (lịch sử)

Các đường API dưới đây có tiền tố `/api/v1`. Nguồn đăng ký route và validation: [backend/src/routes/class.routes.ts](../../backend/src/routes/class.routes.ts). Router yêu cầu đăng nhập, tài khoản thường và đặt `Cache-Control: no-store` cho các tiền tố lớp; không mở quyền lớp cho khách.

| Phần đã có code | Route và giới hạn hiện tại | Nguồn đối chiếu |
|---|---|---|
| Hướng dẫn giáo viên | `GET/POST /teachers/onboarding` lưu cờ đã hiểu theo tài khoản. | [class.routes.ts](../../backend/src/routes/class.routes.ts) |
| Quản lý lớp | `POST/GET /classes`, `GET/PATCH /classes/:id`, `POST /classes/:id/archive`; tên, mô tả tùy chọn, cấp độ và chế độ `APPROVE/OPEN`. Không có bài giao hay số liệu tiến độ trong DTO lớp. | [class.routes.ts](../../backend/src/routes/class.routes.ts), [class.service.ts](../../backend/src/services/class.service.ts) (`classDto`, `createClass`, `updateClass`) |
| Mã lớp | `POST/DELETE /classes/:id/join-code`; mã rõ chỉ trả khi tạo lớp/đổi mã. Đây là mã tham gia lớp, **khác mã/QR chia sẻ bộ ký hiệu** của [pilot Pha 0](TEACHER_PILOT.md). | [class.routes.ts](../../backend/src/routes/class.routes.ts), [class.service.ts](../../backend/src/services/class.service.ts) |
| Xem lớp và tham gia | `POST /classes/join/preview` chỉ xem trước; `POST /classes/join` mới tham gia sau đồng ý. `OPEN` vào `ACTIVE`, `APPROVE` chờ `PENDING`; không tự ghi danh khi mở liên kết/QR. | [student-classes.tsx](../../apps/website/components/student-classes.tsx), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts) (`enrol`) |
| Lời mời | `POST /classes/:id/invitations` nhận email làm địa chỉ mời, trả biên nhận `202`; `POST /class-invitations/:id/accept` vẫn cần bí danh và đồng ý, hoặc `/decline` để từ chối. Email nhập để mời không phải trường email trả trong danh sách học viên. | [class.routes.ts](../../backend/src/routes/class.routes.ts), [student-classes.tsx](../../apps/website/components/student-classes.tsx) |
| Thành viên | `GET /classes/:id/members`, duyệt/từ chối/gỡ/cho phép tham gia lại và `PATCH /classes/:id/members/:memberId` cho tên/ghi chú riêng của giáo viên. DTO hiện có `memberId,displayName,note,state,joinedAt`; ngày tham gia **không phải thời gian hoạt động học**. Không trả email, `userId`, video/điểm camera hay tiến độ học. | [class.routes.ts](../../backend/src/routes/class.routes.ts), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts) (`memberDto`) |
| Lớp của tôi | `GET /me/classes`; `PATCH /classes/:id/membership` đổi/xóa bí danh; `POST /classes/:id/consent` đồng ý lại; `DELETE /classes/:id/membership` tự rời hoặc hủy yêu cầu. UI có hộp xác nhận rời lớp; service xóa membership/thông báo lớp, giữ dữ liệu học cá nhân. | [student-classes.tsx](../../apps/website/components/student-classes.tsx), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts) (`ownClassMembership`) |
| Quyền riêng tư và xuất của chính mình | `GET /classes/:id/privacy` trả thông tin consent cho thành viên `ACTIVE/PENDING`; `GET /me/classes/export` gọi luồng xuất dữ liệu chính chủ. **Đây không phải CSV tiến độ dành cho giáo viên.** | [class.routes.ts](../../backend/src/routes/class.routes.ts) |

**Đồng ý trước khi vào lớp:** trên web `/app/lop-cua-toi`, nhập mã hoặc mở `?code=…` chỉ xem tên lớp/giáo viên trước. Người học đọc nội dung chia sẻ, tự đặt bí danh (không email/URL), xác nhận **“Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.”**, rồi bấm **Đồng ý và tham gia**; có thể hủy màn đồng ý hoặc từ chối lời mời. Server kiểm `eligibilityConfirmed:true` và `consentVersion`; phiên bản hiện tại là `2026-12-11`. Khi nội dung đổi, UI cho xem lại và đồng ý; có thể rút đồng ý bằng **Rời lớp**, kể cả yêu cầu đang chờ duyệt. Nguồn: [student-classes.tsx](../../apps/website/components/student-classes.tsx), [class-policy.ts](../../backend/src/services/class-policy.ts), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts).

**Giới hạn dữ liệu và phần còn chờ:** `classConsent.shows` hiện vẫn chứa `COMPLETION_PERCENT`, `SIGNS_MEMORISED`, `HARD_WORDS`, `CSV_EXPORT`, `PRIOR_ASSIGNED_ITEM_PROGRESS`; UI cũng có lời văn về tiến độ/CSV, đồng thời nói rõ hiện chỉ quản lý thành viên. Đây là phạm vi đồng ý dự kiến, **không phải bằng chứng đã có bài giao, bảng tiến độ, từ khó của lớp hay CSV tiến độ**. Router hiện không đăng ký A1–A7, P1–P3 dưới đây; `neverShows` nêu email, video camera, thời gian hoạt động, mục ngoài bài và lớp khác không được chia sẻ. Tên/ghi chú do giáo viên đặt không thay bí danh hay sự đồng ý của người học. Nguồn: [class-policy.ts](../../backend/src/services/class-policy.ts), [student-classes.tsx](../../apps/website/components/student-classes.tsx), [messages/vi/classroom.ts](../../apps/website/messages/vi/classroom.ts), [class.routes.ts](../../backend/src/routes/class.routes.ts), [class-membership.service.ts](../../backend/src/services/class-membership.service.ts).

**Cấu hình mã lớp:** `classCodeHash` yêu cầu `CLASS_JOIN_CODE_PEPPER` riêng, ít nhất **32 ký tự**; thiếu/ngắn hơn trả `503 CLASSROOM_NOT_READY`. Không ghi giá trị bí mật vào tài liệu/log. Chưa kiểm biến môi trường trên TEST; cần người phụ trách xác nhận trước buổi thử mã lớp. Nguồn: [backend/src/services/class-policy.ts](../../backend/src/services/class-policy.ts).

**Giới hạn bằng chứng:** [apps/website/e2e/classroom.cjs](../../apps/website/e2e/classroom.cjs) dùng API fixture trên host local, có ca QR chỉ preview, consent, chờ duyệt, mời lại, rời lớp và lỗi/thử lại; script có kiểm trợ năng và ảnh ở 1440/390 px. Việc đọc script không xác nhận test PASS, backend thật hay bản TEST đã sẵn sàng. Không dùng ảnh Pha 0 ngày 2026-12-11 làm bằng chứng cho R4C.

## 0. Quyết định đã chốt (ràng buộc cứng của hợp đồng)

**Ranh giới R4C:** C1–C8, J1–J3, M1–M7, P4/D1 có route; chi tiết hiện hành nằm ở phần hiện trạng bên trên. `teacher_applications` với trạng thái `APPROVED/REVOKED` được tái sử dụng thay cho `teacher_profiles`/`VERIFIED/SUSPENDED` trong thiết kế cũ; nguồn: [class-access.service.ts](../../backend/src/services/class-access.service.ts). Bảng quyết định và mục 1–16 bên dưới là **hợp đồng thiết kế gốc**, không cập nhật ngược mọi DTO/schema theo R4C. Đặc biệt các trường tiến độ/CSV ở đây vẫn là đề xuất.

**Ghi nhận lịch sử R4C-R1 (2026-12-12):** bổ sung đình chỉ quyền lớp, mời lại người đã bị gỡ và retention. P4 không nghiệm thu các job, transaction hoặc môi trường; không coi ghi nhận lịch sử này là kết quả chạy mới.

| Quyết định | Hệ quả trong API |
|---|---|
| Phương án B, Pha 0 làm trước | Tài liệu này chỉ là Pha 1; không có đường quay lại sửa Pha 0 |
| Học sinh: **MVP từ 16 tuổi hoặc học viên trung tâm**, tự đồng ý; chưa xử lý trẻ em/giám hộ | Join bắt buộc `eligibilityConfirmed:true` với đúng câu xác nhận này; không gọi 16–17 tuổi là người lớn. Giữ nguyên §22 #3; điều kiện mở cho trung tâm có học viên dưới 16 ở Q13 |
| GV chỉ thấy: **tên hiển thị, % hoàn thành bài giao, số ký hiệu đã nhớ, từ hay sai** | Mọi DTO phía GV chỉ có các trường này. **Không** email, **không** thời gian/lần hoạt động cuối, không video/điểm camera, không `userId` thô. Vì vậy **bỏ** `shareProgress` và `lastActivityAt` khỏi DTO (design §6/§8/§10 cũ) |
| Camera **tắt mặc định** theo từng bài; không có camera/không cho phép → "không áp dụng" | `requirements.cameraRequired=false`; endpoint "không áp dụng" riêng; ngữ cảnh bài giao phải đi qua cổng camera và khóa trang hiện có (mục 6.1), không ghi bypass cũ vào `WordProgress` |
| Còn lại dùng khuyến nghị thiết kế | Duyệt GV tay (`users:write`), 10 lớp/GV, 60 HS/lớp, retention 90 ngày, thông báo chỉ trong app, cảnh báo (không chặn) nội dung chưa duyệt chuyên gia |
| Không sửa `backend/src/routes/sign-collection.routes.ts` | Mọi route mới nằm trong **`backend/src/routes/class.routes.ts`** (file mới) |

## 1. Quy ước chung

- Tiền tố `/api/v1`. Mount trong `app.ts`, trước fallback 404 và sau router API hiện có: `app.use('/api/v1', (await import('./routes/class.routes')).default)` — và đường dẫn trong bảng mục 4 là đường dẫn sau tiền tố.
- Envelope như hiện có: thành công `{"success":true,"data":…}`; lỗi `{"success":false,"error":{"code","message"}}` (qua `AppError` + `errorHandler`). Thông báo lỗi tiếng Việt, `code` ổn định để client dịch.
- Middleware phải gắn **từng route hoặc tiền tố riêng** `/classes`, `/teachers`, `/admin/teachers`, `/me/classes`, `/me/assignments`; không `router.use(requireAuth/requirePermanentAccount)` vô điều kiện trên router mount ở `/api/v1` vì sẽ chặn router công khai phía sau. Đăng ký `/classes/join/preview`, `/classes/join` trước `/classes/:id`; kiểm tra `/me/*` không ảnh hưởng `/users/me/*`.
- Mọi route: `requireAuth` → `requirePermanentAccount` (khách bị `403 AUTH_GUEST_RESTRICTED`); header `Cache-Control: no-store` trên **mọi** response của file này (dữ liệu học viên).
- Validation: `zod` `.strict()` cho `params/query/body` qua `validate()` (như `notification.routes.ts`); id là ObjectId 24 hex (`idParams`). Body/query thừa trường → `422 VALIDATION_ERROR`.
- Kiểm tra quyền **object-level ở tầng service** (`class-access.service.ts`: `loadClassForTeacher`, `loadMembershipForStudent`), không dựa riêng vào middleware. Đối tượng không thuộc quyền người gọi trả **`404 NOT_FOUND`** (không `403`) để không lộ sự tồn tại của lớp/bài tập/học viên khác lớp. Ngoại lệ có chủ đích: đã là thành viên nhưng sai vai trò (ví dụ HS gọi route GV) → `403 CLASS_ROLE_FORBIDDEN`.
- Phân trang: `?limit` (mặc định 60, tối đa 60; A6 riêng ≤50) và `?cursor` (opaque, `_id` tăng dần; P1 riêng tuple alias/memberId theo sort mục7.3); trả `nextCursor` hoặc `null`. Danh sách HS tối đa 60 nên một trang là đủ, vẫn giữ giao diện phân trang để mở rộng.
- Thời gian ISO-8601 UTC. `dueAt/openAt` hợp lệ: `openAt ≤ dueAt`, `dueAt` ≤ 1 năm sau hiện tại.
- Alias hiển thị: join **bắt buộc** `classAlias` (1–40 ký tự sau trim, không email/URL: từ chối `@`, `http` không phân biệt hoa thường và control characters). DTO GV chỉ dùng alias đã validate, **không fallback `User.displayName`** (trường này hiện cho chuỗi tự do 2–50 ký tự). M6 cho đổi/xóa alias; xóa sinh tên an toàn `Học viên <6 hex cuối membershipId>` từ server, không dùng tên tài khoản. Chỉ HS tự thay alias; copy nhắc không nhập tên thật/email.

## 2. Mô hình dữ liệu và chỉ mục

Tên collection theo kiểu hiện có (`snake_case`). Các model sở hữu trực tiếp theo người dùng (`teacher_profiles`, `class_memberships`, `assignment_progress`) mang **`userId`**. `classes.ownerUserId`, `assignments.createdBy`, `teacher_profiles.reviewedBy` là tham chiếu khác, **không** được quét tự động bằng `userId`; phải detach/xuất theo mục 9. Không đổi tên `classes.ownerUserId` thành `userId` vì sẽ xóa lớp còn HS khi purge GV. Model đặt trong `backend/src/models/Class.model.ts` (một file, như `Learning.model.ts`); `timestamps: true` trừ khi ghi chú khác. Khai báo `.index()` trong schema; triển khai phải có kiểm tra/provision index riêng theo mẫu `ensureSentenceIndexes` ở `server.ts`: production và local Atlas đang tắt autoIndex/autoCreate, không giả định schema tự tạo index. Không tự sửa index DB thật; thiếu unique/counter index thì module chưa được mở.

### 2.1 `teacher_profiles`

**Thiết kế cũ, không phải model đang dùng:** R4C dùng `teacher_applications` như phần hiện trạng; không tạo model song song theo bảng này.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `userId` | ObjectId, required | 1 hồ sơ/người |
| `status` | `PENDING`\|`VERIFIED`\|`REJECTED`\|`SUSPENDED` | mặc định `PENDING` |
| `organization` | string ≤120, required | tên trường/trung tâm |
| `contactNote` | string ≤500 | ghi chú cho admin duyệt |
| `reviewedBy` | ObjectId\|null | admin |
| `reviewedAt` | Date\|null | |
| `reviewReason` | string ≤300 | bắt buộc khi `REJECTED/SUSPENDED` |
| `activeClassCount` | integer ≥0 | điểm tuần tự hóa giới hạn lớp; tăng có điều kiện <10 (PENDING <1), giảm đúng một lần khi archive |

Index: `{userId:1}` **unique**; `{status:1,createdAt:-1}` (danh sách duyệt).

### 2.2 `classes`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `ownerUserId` | ObjectId, required | GV chủ lớp. Khi GV xóa tài khoản → ObjectId zero (xem 9.3) |
| `name` | string 1–80 | |
| `level` | string ≤40 | gợi ý (A1…), tùy chọn |
| `joinMode` | `APPROVE`(mặc định)\|`OPEN` | |
| `joinCodeHash` | string\|null | HMAC-SHA256(code chuẩn hóa, `CLASS_JOIN_CODE_PEPPER`) hex; `null` = tắt mã |
| `joinCodeExpiresAt` | Date\|null | APPROVE mặc định 14 ngày, tối đa 30; OPEN mặc định/tối đa 7 ngày |
| `previousJoinCodeHash`, `previousJoinCodeExpiresAt` | string\|null, Date\|null | một mã cũ khi xoay, hạn min(hạn cũ, now+10 phút); tắt mã/archive/đình chỉ xóa cả hai |
| `memberCount` | integer ≥0 | chỉ STUDENT ACTIVE; giới hạn 60 (nháp 5), không phải số liệu GV được xem |
| `pendingCount` | integer ≥0 | counter nội bộ STUDENT PENDING chưa hết hạn, trần riêng 30 (nháp 5); không giữ chỗ ACTIVE |
| `status` | `ACTIVE`\|`ARCHIVED` | |
| `archivedAt`, `retentionUntil` | Date\|null | `retentionUntil = archivedAt + 90 ngày` |
| `consentVersion` | string | phiên bản lúc tạo chỉ để audit; so đồng ý luôn dùng hằng phiên bản hiện hành server, không dùng trường này |

Index: `{ownerUserId:1,status:1}`; `{joinCodeHash:1}` **unique, partialFilterExpression `{joinCodeHash:{$type:'string'}}`** (không dùng sparse: mã tắt là `null`); `{previousJoinCodeHash:1}` partial `{previousJoinCodeHash:{$type:'string'}}` cho lookup mã ân hạn; `{retentionUntil:1}` partial `{status:'ARCHIVED'}` (job xóa). Unique hiện tại không bảo đảm duy nhất chéo hai trường; preview phải fail closed nếu trùng giữa các lớp như4.3.

### 2.3 `class_memberships`
| Trường | Kiểu | Ghi chú |
|---|---|---|
| `classId`, `userId` | ObjectId, required | |
| `role` | `TEACHER`\|`STUDENT` | bắt buộc trừ marker REMOVED (không lưu role); `ASSISTANT` để v2 |
| `state` | `PENDING`\|`ACTIVE`\|`REMOVED` | LEFT là kết quả rời, không lưu hàng |
| `classAlias` | string 1–40 | HS bắt buộc đặt khi join; REMOVED không giữ alias |
| `consentAt`, `consentVersion` | Date, string | bắt buộc ngay J2 cho STUDENT PENDING/ACTIVE; không có ở REMOVED |
| `eligibilityConfirmedAt` | Date | xác nhận từ 16 tuổi hoặc học viên trung tâm |
| `joinedAt` | Date | chỉ PENDING/ACTIVE; LEFT không lưu hàng |
| `pendingExpiresAt` | Date\|null | PENDING: joinedAt + 7 ngày; ACTIVE: null; retry J2 không gia hạn |

Index: `{classId:1,userId:1}` **unique** (chặn trùng thành viên; LEFT đã xóa thì join tạo hàng mới); `{userId:1,state:1}` (hộp bài tập); `{classId:1,state:1,role:1}` (danh sách/đếm sĩ số).
Khi rời (`LEFT`): xóa hàng ngay, vào lại tự do. Khi `REMOVED`: chỉ giữ marker `{classId,userId,state:'REMOVED'}` (ngoài `_id` kỹ thuật), không alias/consent/timestamps; không TTL 90 ngày, giữ tới khi lớp purge hoặc GV M7 bỏ marker. Xóa tài khoản vẫn xóa mọi membership. Không dùng timestamps tự động để làm đầy marker.

`ownerUserId` là nguồn sự thật quyền sở hữu; membership TEACHER là ràng buộc kiểm tra phải trùng owner. Tạo lớp + membership TEACHER trong cùng transaction; không có chuyển quyền ở MVP. M2–M4/M7 luôn lọc `role:'STUDENT'` (marker REMOVED không role thì chỉ M7 xử lý), không được gỡ/duyệt chính GV.

Giới hạn cần **ghi chung một document**, không chỉ count trong snapshot transaction: J2 OPEN tăng có điều kiện `memberCount < cap` (60/nháp5), không khớp → CLASS_FULL; J2 APPROVE tăng có điều kiện `pendingCount < pendingCap` (30/nháp5), không khớp → CLASS_PENDING_LIMIT. PENDING không giữ một trong 60 chỗ. M2 chuyển yêu cầu chưa hết hạn bằng một update có điều kiện `memberCount < cap`, tăng memberCount và giảm pendingCount cùng transaction chuyển membership; đầy → CLASS_FULL và giữ yêu cầu tới hạn. M3/M4/M5/purge HS giảm đúng counter theo trạng thái cũ, retry không giảm hai lần. Hết hạn PENDING xóa như LEFT, giảm pendingCount trong cùng transaction; lọc hết hạn ngay khi đọc/duyệt, dọn trước J2/M2 và bằng job startup+6h có budget/idempotency (không TTL-delete riêng làm lệch counter). Thêm index `{state:1,pendingExpiresAt:1}` cho job. C1 tuần tự hóa tương tự trên `teacher_profiles.activeClassCount`; race 10 lớp/60 ACTIVE/30 PENDING chỉ một thắng ở chỗ cuối. Counter lưu trong DB không xuất trực tiếp trong DTO và không dùng cho thống kê đủ đồng ý; trường DTO pendingCount cùng tên phải tính lại từ yêu cầu chưa hết hạn đủ consent/User theo7.0.

### 2.4 `assignments`

**HWBE1 triển khai TOPIC/COLLECTION WORD** trong Class.model.ts; SENTENCES/contentVersion và acknowledgedUnreviewed của thiết kế bên dưới chưa có. Xem delta đầu tài liệu cho runtime hiện hành.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `classId`, `createdBy` | ObjectId | |
| `kind` | `TOPIC`\|`COLLECTION`\|`SENTENCES` | `REVIEW_COLLECTION`, `CAMERA_PRACTICE` để v2 |
| `source` | `{topicId?, offset?, limit?, collectionId?}` | chỉ để hiển thị/nguồn gốc; không dùng để tính |
| `items` | `[{kind:'WORD'\|'SENTENCE', refId, contentVersion?}]`, 1–200 | **snapshot cố định lúc giao**; `contentVersion:number` (integer ≥1) bắt buộc cho `SENTENCE`, không có cho `WORD` |
| `title` | string 1–120 | |
| `instructions` | string ≤500 | |
| `openAt`, `dueAt` | Date | `openAt` mặc định = lúc tạo |
| `requirements` | `{cameraRequired:boolean(false)}` | `minWords/minAccuracy` của design **không** có ở MVP (không điểm số) |
| `status` | `ACTIVE`\|`CANCELLED` | hủy = ẩn khỏi HS, giữ để audit trong retention |
| `acknowledgedUnreviewed` | boolean | GV đã xác nhận cảnh báo nội dung chưa duyệt |

Index: `{classId:1,status:1,dueAt:1}`; `{'items.refId':1}` multikey (tìm bài tập chứa một mục — dùng cho thông báo/đối soát v2, không cần trên đường nóng MVP).

### 2.5 `assignment_progress` (chỉ giữ cái **không suy ra được** — khác design §14)

**HWBE1 triển khai timing/accuracy** trong assignment_progress: startedAt, completedAt, activeSeconds, attempts, correct, answered, lessonTiming và hai index bên dưới. Các trường cameraNotApplicable/lastNudgeAt trong bảng thiết kế cũ chưa triển khai (HWBE2).

Tiến độ luôn **tính khi đọc** từ `WordProgress` (mục 7), không lưu cache done/total/percent. HWBE1 có hook ghi timing/accuracy/completedAt trong transaction học; các cột camera/nudge trong bảng thiết kế sau chờ HWBE2, không được hiểu là schema runtime đầy đủ.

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

**Ma trận thiết kế:** các quyền giao bài/tiến độ/CSV bên dưới chưa có; trạng thái giáo viên hiện hành dùng `APPROVED/REVOKED`, không phải tên trạng thái cũ trong bảng.

Ký hiệu: ✔ được · ✖ bị từ chối · `404` trả "không tìm thấy" (không lộ tồn tại). "Chủ lớp" = `ownerUserId` trùng người gọi và membership `TEACHER ACTIVE` cùng lớp; thao tác cần VERIFIED kiểm thêm hồ sơ. Ngoại lệ PENDING được ghi rõ trong bảng.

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

**Danh sách thiết kế, không phải danh mục API runtime.** C1–C8/J1–J3/M1–M7/P4/D1 có route nhưng DTO hiện hành khác các ví dụ cũ (ví dụ C2 không có `assignmentCount/dueSoonCount`). A1–A7 và P1–P3 **chưa triển khai**; lời mời và chỉnh ghi chú bổ sung trong phần hiện trạng, không có trong bảng gốc này.

Định dạng lỗi chung (HTTP + `code`): `401 AUTH_REQUIRED`, `403 AUTH_GUEST_RESTRICTED`, `422 VALIDATION_ERROR`, `404 NOT_FOUND`, `429 CLASS_RATE_LIMITED`, `423 ACCOUNT_DELETION_PENDING` (mã hiện có: authenticate chặn non-GET/HEAD/OPTIONS, kể cả POST preview J1; `userTransaction` chặn mutation. Module còn chặn mọi route GV, kể cả GET P1/P2, khi chờ xóa; mục 7.0). Chỉ liệt kê thêm lỗi riêng từng endpoint. Mọi endpoint ghi (POST/PATCH/DELETE) chạy trong `userTransaction`/`mongoose.connection.transaction` để tránh va chạm xóa tài khoản đang chạy.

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
- **T3/T4** `PATCH` body `{status:'VERIFIED'|'REJECTED'|'SUSPENDED', reason?:string(≤300)}` (`reason` bắt buộc khi `REJECTED/SUSPENDED`); chuyển trạng thái hợp lệ: `PENDING→VERIFIED|REJECTED`, `VERIFIED→SUSPENDED`, `SUSPENDED→VERIFIED`, `REJECTED→VERIFIED`; khác → `409 TEACHER_TRANSITION_INVALID`. SUSPENDED tắt cả mã hiện tại/ân hạn của các lớp, service chặn quyền GV/bài mới; không xóa dữ liệu. VERIFIED lại không phục hồi mã cũ, GV phải C6 cấp mã mới. Danh sách admin trả `email` **không**; chỉ `{userId, displayName, organization, status, createdAt}` (theo F3 che email — admin muốn email dùng màn quản trị hiện có). Audit `TEACHER_REVIEW` (có `reason`). Admin bị yêu cầu `administratorTransaction` như các thao tác quản trị hiện có.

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
- **C6** body `{expiresInDays?:1..30}` (OPEN chỉ 1..7; vượt → 422 VALIDATION_ERROR) → `{joinCode, joinCodeExpiresAt}`; một mã cũ giữ tối đa 10 phút và không quá hạn cũ; lần xoay tiếp thay thế mã cũ trước đó. Audit `CLASS_CODE_ROTATE`. **C7** tắt cả mã hiện tại/lẫn mã ân hạn → `{joinCodeActive:false}`, audit `CLASS_CODE_DISABLE`.
- **C8** `{items:[{classId,name,role,state,teacherName,teacherVerified,archived,suspended}]}`. HS thấy `teacherName` đã lọc email/URL/control từ tên GV (fallback `Giáo viên`); owner zero/không còn User → `Giáo viên đã xóa tài khoản`, `teacherVerified:false`. Không trả tên owner cũ từ snapshot; J1 không preview lớp owner zero (CLASS_CODE_INVALID).
- Không có `DELETE /classes/:id` ở MVP: xóa vĩnh viễn = job retention (mục 9.2). Design §15 có `DELETE` — thay bằng `archive` để không xóa dữ liệu HS đột ngột.

### 4.3 Tham gia bằng mã (kèm đồng ý)

**Owner approved 2026-12-11 (chat), lịch sử hợp đồng** — chủ dự án đã duyệt nội dung đồng ý VI/EN của mục này tại bản `636211cd`; không thay đổi lời văn trong P4. Cổng tư vấn pháp lý trước sử dụng dưới 16 tuổi vẫn được giữ. Điều kiện chờ pilot trước khi code Pha 1 là quyết định ở thời điểm thiết kế; hiện R4C đã có code lớp/thành viên, chưa có bài giao/tiến độ/CSV. Ghi nhận này không xác nhận pilot đã diễn ra hay cho phép mở tính năng tiếp theo.

| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| J1 | `POST /classes/join/preview` | user | **chặt**, xem dưới |
| J2 | `POST /classes/join` | user | **chặt**, chung bộ đếm J1 |
| J3 | `POST /classes/:id/consent` | HS (đã là thành viên) | mặc định |

Luồng (khớp wireframe HS-1 → HS-2):
1. HS nhập mã → **J1** `{code}` (chuẩn hóa: bỏ khoảng trắng và `-`, đổi sang chữ hoa; không đổi ký tự khác vì bảng chữ cái đã loại ký tự dễ nhầm). Server tính HMAC, tra hash hiện tại **hoặc** previousJoinCodeHash với đúng hạn tương ứng; chỉ nhận lớp ACTIVE và owner User ACTIVE không deletionPendingAt, hồ sơ VERIFIED hoặc PENDING (lớp nháp). Mã sai/hết hạn/đã tắt/lớp lưu trữ/GV đình chỉ/owner không còn hợp lệ **đều trả cùng** `404 CLASS_CODE_INVALID` + cùng thông điệp và thời gian xử lý tương đương (không phân biệt lý do, không gợi ý mã gần đúng). Tra cứu không được chọn tùy tiện nếu hash trùng giữa hai lớp: fail closed CLASS_CODE_INVALID; khi sinh mã phải kiểm cả hai trường và sinh lại khi trùng.
   Thành công → `{className, level, teacherName, teacherVerified:boolean, joinMode, alreadyMember:boolean, consent:{version, shows:['DISPLAY_NAME','COMPLETION_PERCENT','SIGNS_MEMORISED','HARD_WORDS','CSV_EXPORT','PRIOR_ASSIGNED_ITEM_PROGRESS'], neverShows:['EMAIL','CAMERA_VIDEO','ACTIVITY_TIME','UNASSIGNED_ITEM_PROGRESS','OTHER_CLASSES']}}`. teacherName dùng cùng lọc/fallback như C8; lớp nháp teacherVerified=false, không gắn nhãn đã duyệt. Preview **không ghi membership hay dữ liệu lớp** (auth/limiter vẫn có metadata riêng).
2. Văn bản bắt buộc nói rõ: tiến độ gồm học trước/người học tự học **cùng mục được giao**; mục không được giao không chia sẻ; GV có thể tải CSV tên trong lớp + tiến độ về máy và bản tải đã rời hệ thống không thu hồi được khi rời lớp; rút đồng ý = rời lớp M5, ngừng hiển thị ngay; alias bắt buộc, không lấy tên tài khoản. Màn đồng ý hiển thị `shows/neverShows` (chữ do chủ dự án soạn, VI/EN — **[Q2]**); client lưu `consent.version`.
3. HS bấm "Đồng ý và tham gia" → **J2** `{code, consentVersion, eligibilityConfirmed:true, classAlias}`:
   - `eligibilityConfirmed` phải đúng `true` → ngược lại `422 ELIGIBILITY_CONFIRMATION_REQUIRED`.
   - `consentVersion` phải bằng phiên bản hiện hành của server → ngược lại `409 CONSENT_VERSION_MISMATCH` (client tải lại J1).
   - Tạo/chuyển membership `STUDENT`: `joinMode=OPEN` → `ACTIVE`; `APPROVE` → `PENDING`. Ghi `consentAt, consentVersion, eligibilityConfirmedAt, joinedAt`; PENDING có pendingExpiresAt sau7 ngày. Counter ACTIVE và PENDING độc lập theo2.3 → `409 CLASS_FULL` hoặc `409 CLASS_PENDING_LIMIT`; không giữ chỗ ACTIVE cho yêu cầu chờ duyệt.
   - Đã `ACTIVE/PENDING` → `200` idempotent (`alreadyMember:true`). Đã `REMOVED` → `403 MEMBERSHIP_REMOVED` (GV gỡ thì không tự vào lại bằng mã; GV phải bỏ marker bằng M7 rồi HS mới join/đồng ý lại — xem 4.4). `LEFT` đã xóa hàng → tạo mới, đồng ý mới. GV nhập mã lớp mình → `409 OWNER_ALREADY_MEMBER`, không sửa membership TEACHER.
   - Response `201 {membership:{classId,state:'PENDING'|'ACTIVE'}}`. **Không** có thông tin lớp ngoài tên (HS `PENDING` chưa xem bài).
4. **J3** `{consentVersion, eligibilityConfirmed:true}`: dùng khi server nâng `consentVersion` — HS `ACTIVE/PENDING` phải đồng ý lại, xác nhận đúng câu từ16 tuổi hoặc học viên trung tâm; thiếu/false →422 ELIGIBILITY_CONFIRMATION_REQUIRED, version cũ →409 CONSENT_VERSION_MISMATCH. Trong lúc chưa đồng ý lại thì GV **không** thấy hàng HS hoặc bất kỳ đóng góp số liệu nào của HS đó (mục 7.0); không trả hàng consentCurrent=false để đếm suy ra. Audit `CLASS_CONSENT`.

Rate limit J1+J2: **5 lần sai/10 phút/người**, **100 lần sai/10 phút/IP**, chung bộ đếm; middleware `requireProxyClientIp` trước limiter, IP chuẩn hóa bằng `ipKeyGenerator` theo `auth-rate-limit.ts`. Chỉ tăng khi kết quả CLASS_CODE_INVALID; không tính lỗi consent/quyền/validation/capacity là đoán mã. Không dùng `skipSuccessfulRequests` đơn thuần vì nó tính mọi response lỗi. Vượt → `429 CLASS_CODE_RATE_LIMITED` + `Retry-After`. Sau resolve mã, J2 còn giới hạn **60 join thành công/10 phút/lớp** (nháp 5), retry đã là thành viên không tính lại. Bộ đếm mặc định in-memory chỉ đúng khi **1 instance**; trước scale-out phải có shared store/limiter, không hứa giới hạn xuyên instance.

Mã dùng CSPRNG, 8 ký tự từ alphabet **31 ký tự** `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (không I/L/O/0/1), hiển thị nhóm 4–4; kiểm tra alphabet/entropy trong test. HMAC-SHA256 với pepper riêng ngoài DB/log, thiếu pepper thì module fail closed; không dùng mã rõ/mã mã hóa. Entropy `31^8 ≈ 8.53×10^11 ≈ 2^39.6`; pepper lộ thì hash không ngăn brute force offline. OPEN hạn ≤7 ngày; APPROVE ≤30 ngày/mặc định14; đổi APPROVE→OPEN rút cả hai hạn còn tối đa7 ngày từ hiện tại. Audit CLASS_JOIN_REQUEST khi join thành công; chạm hạn người dùng ghi SECURITY_ALERT (không mã).

### 4.4 Thành viên
| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| M1 | `GET /classes/:id/members?state=` | GV chủ lớp | mặc định |
| M2 | `POST /classes/:id/members/:memberId/approve` | GV chủ lớp | mặc định |
| M3 | `POST /classes/:id/members/:memberId/reject` | GV chủ lớp | mặc định |
| M4 | `DELETE /classes/:id/members/:memberId` | GV chủ lớp (gỡ) | mặc định |
| M5 | `DELETE /classes/:id/membership` | HS (tự rời / hủy yêu cầu/rút đồng ý) | mặc định |
| M6 | `PATCH /classes/:id/membership` | HS ACTIVE/PENDING, alias của mình | mặc định |
| M7 | `POST /classes/:id/members/:memberId/restore` | GV chủ lớp, marker REMOVED | mặc định |

- **M1** `{items:[{memberId,displayName,state}],nextCursor}`; `state` lọc `PENDING|ACTIVE`; tập ACTIVE dùng 7.0, PENDING chỉ danh sách yêu cầu đủ điều kiện tài khoản/đồng ý để duyệt (không tính số liệu học); **không** email, không `userId`, không trường hoạt động.
- **M2** chỉ STUDENT, chuyển `PENDING→ACTIVE` khi còn hạn và còn chỗ ACTIVE (cap60/nháp5), chuyển hai counter theo2.3; đầy → `409 CLASS_FULL`, hết hạn → xóa như LEFT và `409 MEMBERSHIP_STATE_INVALID`. Gửi thông báo `CLASS_JOIN_APPROVED` cho HS. Sai trạng thái → `409 MEMBERSHIP_STATE_INVALID`. Audit `CLASS_MEMBER_APPROVE`.
- **M3** chỉ STUDENT, xóa yêu cầu PENDING như LEFT (HS có thể thử lại sau); audit `CLASS_MEMBER_REJECT`. (Không thông báo từ chối; lần đọc C8 sau không còn lớp này.)
- **M4** chỉ STUDENT, `ACTIVE|PENDING→REMOVED`; xóa tiến độ lớp của HS (mục 9.1); trả `{memberId,state:'REMOVED'}` để UI có hành động khôi phục M7 (không giữ alias trong marker); audit `CLASS_MEMBER_REMOVE`; HS nhận thông báo in-app trung tính "Bạn không còn trong lớp X".
- **M5** `{}`: xóa membership ngay cùng `assignment_progress` (mục 9.1), không tombstone LEFT; **tiến độ cá nhân (`WordProgress` …) không bị động**. Idempotent. GV chủ lớp gọi M5 → `409 OWNER_CANNOT_LEAVE` (phải `archive`). Audit `CLASS_MEMBER_LEAVE`.
- **M6** body `{classAlias:string|null}`: string qua validator mục1; null thay bằng alias server an toàn, không fallback tài khoản; trả `{classAlias}`. Không cập nhật consent bằng route này. Audit CLASS_ALIAS_UPDATE (không ghi alias).
- **M7** chỉ marker REMOVED trong lớp mình: xóa marker → `{restored:true}`; **không** tạo ACTIVE/khôi phục alias, consent hay progress; HS nhập mã và đồng ý lại, APPROVE vẫn cần M2. Membership TEACHER/khác lớp →404; trạng thái khác →409 MEMBERSHIP_STATE_INVALID. Audit CLASS_MEMBER_RESTORE.

### 4.5 Bài tập

**HWBE2 có A1–A7 TOPIC/COLLECTION/SENTENCES.** Dùng delta runtime hiện hành đầu tài liệu cho camera, timing và consent; bảng dưới giữ số hiệu endpoint.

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
  - `TOPIC`: các `DictionaryEntry` `PUBLISHED` của chủ đề, theo thứ tự `word:1,_id:1` của `topicWords` (`learning.service.ts`), cắt `[offset, offset+limit)` trước lọc stage, không phụ thuộc trang đã mở của từng HS (6.1).
  - `COLLECTION`: `SignCollection.entryIds` của bộ **do chính GV sở hữu** (`collection.userId == req.user.id`; bộ người khác → `404`); chỉ nhận entry `PUBLISHED`, mục khác bị bỏ và trả trong `skipped:[entryId]`. Bộ sau đó bị sửa **không** đổi bài đã giao.
  - `SENTENCES`: `SentenceUnit` `PUBLISHED` của chủ đề, ghi `contentVersion` hiện tại. Có unit `reviewStatus=NEEDS_EXPERT_REVIEW` mà `acknowledgeUnreviewed≠true` → `409 UNREVIEWED_CONTENT_CONFIRM` kèm `unitIds` (cảnh báo, không chặn — mặc định #12, **[Q5]**).
  Trả `201 {assignment, skipped?, warnings?}`. Nếu `notifyStudents` tạo `ASSIGNMENT_NEW` cho HS `ACTIVE` (mục 8). Audit `ASSIGNMENT_CREATE`. Lỗi: `409 CLASS_ARCHIVED`, `403 TEACHER_NOT_VERIFIED`, `409 ASSIGNMENT_LIMIT_REACHED` (>200 bài `ACTIVE`/lớp), `422 DUE_DATE_INVALID`.
- **A2/A3** DTO GV: `{id,kind,title,instructions,openAt,dueAt,status,itemCount,requirements,counts:{notStarted,inProgress,done,late}}` (`counts` tính như 7.3; **không** kèm danh sách HS — đó là việc của mục 4.6). DTO HS: cùng trường **không** có `counts`, kèm `my:{done,total,percent,status,needsReview}` (7.4) và `teacherName`. HS chỉ thấy bài `ACTIVE` đã đến `openAt`.
- **A4** chỉ sửa được `{title?,instructions?,dueAt?,requirements?}`; **không** sửa `items/kind/source` (giữ snapshot) → muốn đổi nội dung thì hủy và giao bài mới (`422 ASSIGNMENT_ITEMS_IMMUTABLE`). Audit `ASSIGNMENT_UPDATE`.
- **A5** → `status=CANCELLED` (không xóa cứng); HS không thấy nữa; xóa `ASSIGNMENT_*` chưa đọc liên quan. Audit `ASSIGNMENT_CANCEL`.
- **A6** hộp bài tập đa lớp, sắp theo `dueAt` tăng dần, `≤50`, kèm `classId,className`. Phản hồi nhỏ (<20 KB). Mỗi bài gồm `my` (7.4); `items` **không** trả ở danh sách (tránh payload lớn) — lấy bằng A3.
- **A3 cho HS** trả thêm `items:[{kind,refId,contentVersion?,title,state:'DONE'|'NEEDS_REVIEW'|'TODO'|'UNAVAILABLE'}]` (`contentVersion` number cho câu; tiêu đề từ `DictionaryEntry.word`/`SentenceUnit.title`; mục không còn PUBLISHED hoặc câu đổi version → UNAVAILABLE, **không tính** mẫu số theo7.1). Client mở học qua các route học hiện có (`/learning/…`) với `assignmentId` được server kiểm tra (6.1); không chỉ thêm cờ ở assignment_progress rồi bỏ qua cổng học.
- **A7** body `{reason:'NO_CAMERA'|'PERMISSION_DENIED'|'ACCESSIBILITY'|'DEVICE_UNSUPPORTED'}` → `{cameraNotApplicable:true}`. Chỉ hợp lệ khi bài có `cameraRequired=true` (khác → `409 CAMERA_NOT_REQUIRED`). Idempotent. Hiệu lực phải được `assertCameraProgress` đọc trong đúng ngữ cảnh bài (6.1), không chỉ đổi cách tính bảng. Không tự đặt REMEMBERED/trao thưởng. Không cần xin phép GV; GV chỉ thấy cờ tổng hợp "không áp dụng" (7.3), không thấy lý do.

### 4.6 Bảng tiến độ, xuất, nhắc

**HWBE2 có P1/P2/P3/P5.** P1 có timing/accuracy, DONE_LATE, avgActiveSeconds/pendingConsent/cameraNotApplicable theo delta đầu tài liệu. P4 lấy `classConsent` với `version=2026-12-16` (không phải consentVersion của ví dụ cũ).

| # | Method + path | Ai | Rate limit |
|---|---|---|---|
| P1 | `GET /classes/:id/assignments/:aid/progress` | GV VERIFIED chủ lớp | 20/phút/người |
| P2 | `GET /classes/:id/assignments/:aid/export.csv` | GV VERIFIED chủ lớp | 10/giờ/người |
| P3 | `POST /classes/:id/nudge` | GV VERIFIED chủ lớp | 20/giờ/lớp |
| P4 | `GET /classes/:id/privacy` | GV chủ lớp; HS thành viên | mặc định |
| P5 | `GET /classes/:id/members/:memberId/assignments` | GV APPROVED chủ lớp | mặc định |

- **P1** (xem 7.3 cho cách tính). Response:
  ```json
  {"assignmentId":"…","total":20,"summary":{"notStarted":2,"inProgress":4,"done":18,"late":0,"cameraNotApplicable":1},
   "students":[{"memberId":"…","displayName":"Minh A.","done":20,"total":20,"percent":100,"signsMemorised":20,
                "status":"DONE","cameraNotApplicable":false}],
   "hardWords":{"visible":true,"items":[{"refId":"…","title":"mẹ","kind":"WORD"}]},
   "nextCursor":null}
  ```
  `signsMemorised` = số mục `DONE` của HS trong **bài này**. `class.memorisedDistinct` của thiết kế chưa thêm vào C3 trong HWBE1. `hardWords.visible=false` khi chưa đủ ngưỡng ẩn danh (7.3); khi đó `items:[]`. HWBE1 trả thời gian bắt đầu/hoàn thành và thời lượng ước tính trong bài theo consent mới; không trả hoạt động ngoài bài. Tất cả hàng và số liệu chỉ dùng eligible set (7.0). `summary`/`hardWords` tính trên toàn tập đó; cursor chỉ phân trang `students`, không thay summary.
  Lớp `ARCHIVED` → `students:[]`, chỉ `summary` (số tổng hợp ẩn danh) và `hardWords`.
- **P2** `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="class-<id>-<aid>-YYYYMMDD.csv"`, BOM UTF-8 để Excel đọc tiếng Việt. Cột: `displayName,done,total,percent,status,startedAt,completedAt,activeMinutes,accuracy,late` (thời điểm ISO Asia/Ho_Chi_Minh +07:00, phút ước tính, accuracy %) + dòng đầu `# SignVoice export YYYY-MM-DD` (watermark). Watermark là bản ghi CSV comment một ô, luôn quote: `"# SignVoice export YYYY-MM-DD"` + CRLF; header kế tiếp, importer phải bỏ dòng đầu (Excel sẽ hiện một hàng chú thích, không tính là dữ liệu). Mọi ô quote và escape `"` thành `""`, dòng CRLF. Ô có ký tự nguy hiểm `= + - @` sau whitespace đầu, hoặc bắt đầu tab/CR/LF, được tiền tố `'` (chống CSV injection — `displayName` do HS đặt). **Không** email/id hoặc hoạt động ngoài bài. Audit `CLASS_PROGRESS_EXPORT` (ghi `classId,assignmentId,rowCount`).
- **P3** body strict chỉ `{assignmentId}`; không nhận `memberIds` hoặc bộ lọc nhóm con (thừa trường →422 VALIDATION_ERROR). Server chọn mọi HS trong eligible set chưa DONE. Mỗi HS tối đa **1 lần/ngày/bài** (`assignment_progress.lastNudgeAt`); tạo `UserNotification` ASSIGNMENT_NUDGE theo mục8, tôn trọng notificationsEnabled. Trả cùng biên nhận `202 {accepted:true}` cho cả tập rỗng, đã nhắc, tắt thông báo hoặc đã gửi; không trả sent/skipped, skippedDisabled/skippedRecentlyNudged, memberIds hay kết quả theo người, kể cả audit/DTO GV. Như vậy lớp chỉ có một HS cũng không lộ preference. Không cho nhắc bài đã hủy/quá hạn >30 ngày. Audit CLASS_NUDGE không chứa kết quả delivery theo HS.
- **P4** `{shows:[…], neverShows:[…], retentionDays:90, consentVersion, myConsentAt?}` — bản đúng cho màn "Quyền riêng tư lớp học" (cùng nguồn chuỗi với J1); ghi rõ rút đồng ý bằng M5, sửa/xóa alias bằng M6, dữ liệu CSV đã tải không thể thu hồi. Alias do HS tự đặt, có thể trùng/đổi và không xác minh danh tính; UI GV giải thích điều này, không gợi ý tra email/tên tài khoản. Retention90 ngày tính từ archive: marker REMOVED tối thiểu `{classId,userId,state}` tồn tại cả khi lớp ACTIVE lâu hơn90 ngày, tới M7/purge lớp hoặc purge tài khoản; không còn alias/consent/progress lớp.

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
| 409 | `CLASS_FULL`, `CLASS_PENDING_LIMIT`, `CLASS_LIMIT_REACHED`, `CLASS_ARCHIVED`, `OWNER_CANNOT_LEAVE`, `MEMBERSHIP_STATE_INVALID`, `ASSIGNMENT_LIMIT_REACHED`, `CONSENT_VERSION_MISMATCH`, `UNREVIEWED_CONTENT_CONFIRM`, `CAMERA_NOT_REQUIRED`, `OWNER_ALREADY_MEMBER`, `TEACHER_PROFILE_EXISTS`, `TEACHER_TRANSITION_INVALID` | tên tự giải thích |
| 422 | `ELIGIBILITY_CONFIRMATION_REQUIRED`, `ASSIGNMENT_TOO_LARGE`, `ASSIGNMENT_ITEMS_IMMUTABLE`, `DUE_DATE_INVALID`, `VALIDATION_ERROR` | |
| 429 | `CLASS_RATE_LIMITED`, `CLASS_CODE_RATE_LIMITED`, `TEACHER_APPLY_LIMIT` | |

Thêm các mã này vào `errorCodes.ts` hoặc dùng chuỗi trực tiếp như `notification.routes.ts` đang làm (không bắt buộc sửa `ErrorCodes`).

## 6. Tương thích với dữ liệu/route hiện có

**HWBE2 tích hợp WORD và SENTENCE, cameraRequired/A7**, binding phiên, bỏ khóa ngoài snapshot, thời gian/accuracy và provenance như delta đầu tài liệu. Mô tả P4 là lịch sử.

Thuật toán SRS và tiêu chí practice/mastery giữ nguyên; WordProgress/LearningEvent cần provenance tối thiểu và evaluator thưởng phải phân biệt mastery với camera thật theo6.1. **Không thể giữ nguyên toàn bộ route/service học tập** mà đáp ứng §22 #9: các thay đổi giới hạn dưới đây là dependency bắt buộc của feature task, chưa được triển khai trong task docs.

### 6.1 Ngữ cảnh học bài giao và camera (chọn hướng 1 của M1)
Backend hiện bật `CAMERA_GATE_ENABLED` mặc định; `assertCameraProgress` gọi `topicUnlocks/lessonGates` và có thể trả `LESSON_PAGE_LOCKED`, `CAMERA_LESSON_LOCKED`, `CAMERA_REQUIRED` trước khi ghi mastery. `cameraNotApplicable` nằm riêng trong assignment_progress hiện chưa thể mở cổng này. **Không chọn bỏ công tắc camera theo bài**, vì trái quyết định chủ dự án.

- Thêm `assignmentId?:ObjectId` vào query của word-list và body tạo phiên/ghi tiến độ/practice/camera được mở từ A3; route strict schema phải nhận nó rồi truyền xuống service. Phiên practice/quiz lưu binding assignmentId **do server xác minh**, các lần answer/complete dùng binding đó, không nhận context thay thế. Không có context dùng cổng toàn cục với ngoại lệ ôn mastery có provenance dưới đây.
- Resolver dùng user đang đăng nhập, assignment ACTIVE đã đến openAt, lớp ACTIVE/chủ lớp không bị đình chỉ hay chờ xóa, membership STUDENT ACTIVE, đồng ý hiện hành, account ACTIVE không chờ xóa. `entryId`/`unitId` và phiên bản câu phải nằm trong snapshot còn khả dụng; topic phải đúng entry. Sai context/khác HS/khác bài/assignment đã hủy →404 NOT_FOUND, không fallback sang miễn camera. Kiểm tra lại trong transaction ở mọi write và camera receipt, kể cả lúc hoàn tất phiên.
- Trong **đúng user + assignment + item**, camera bắt buộc cho WORD iff `requirements.cameraRequired && !cameraNotApplicable && !isCameraExempt(entry) && có template khả dụng`. Dùng `withSignTemplates/signTemplateForVideo`, `cameraStatus()` thật, threshold/scorer hiện có. Chính sách theo bài thay boolean toàn cục trong context: tắt mặc định/không áp dụng/miễn/không mẫu không đòi camera; bật+có mẫu cần PASSED hoặc NOT_APPLICABLE hợp lệ theo T11 dù global flag tắt. SENTENCE không có pipeline camera nên tự không áp dụng, chỉ kiểm stage/version.
- Tất cả mục được giao còn khả dụng được học trực tiếp: list DTO, `assertCameraProgress`, `recordCameraAttempt`, tạo/complete practice đều bỏ **khóa trang/prefix ngoài snapshot** trong context này. Không bắt hoàn thành các từ trước offset hay ngoài COLLECTION; cũng không thêm khóa tuần tự trong snapshot. Camera của chính mục vẫn theo dòng trên. `lessonGates/topicUnlocks` có resolver context tường minh, không biến cờ global/AsyncLocalStorage tồn tại qua request thành miễn chung.
- A7 ghi cờ riêng, không ghi `WordProgress.camera.bypass`, không đổi stage, không tạo LearningEvent/thưởng. Sau A7, lần học/complete hợp lệ có thể đạt REMEMBERED qua tiêu chí practice hiện có và bảng tính DONE. Nhiều bài cùng từ dùng context riêng, không lấy miễn camera từ bài khác. A4 đổi camera được áp lại ở lần đọc/write kế tiếp.
- **Ôn/SRS sau mastery không camera:** khi một write practice/quiz hợp lệ trong context bài đạt REMEMBERED mà camera không bắt buộc (`cameraRequired=false` hoặc A7), server ghi cùng transaction `WordProgress.assignmentMasteryWithoutCameraAt:Date` (chỉ đặt khi chưa có) và LearningEvent `assignmentId`, `cameraRequirement:'NOT_REQUIRED'|'NOT_APPLICABLE'|'REQUIRED'`. Đây là provenance server, không nhận từ client; không giả NO_CAMERA/PERMISSION_DENIED, không đặt passedAt/bypass/điểm camera. A7 hoặc tạo bài không tự tạo provenance. Các trường mới chỉ nội bộ/xuất dữ liệu chính chủ, không DTO GV.
- Trong hàng đợi/start/answer/complete **ôn cá nhân không có assignment context**, stored stage REMEMBERED hoặc REVIEW cùng assignmentMasteryWithoutCameraAt cho phép hiển thị, chọn câu và áp dụng kết quả ôn/SRS mà không bị CAMERA_REQUIRED hay khóa trang/prefix; trả lời sai chuyển REVIEW vẫn được ôn tiếp. Không tìm lại lớp/bài để miễn: provenance vẫn có hiệu lực sau A4 bật camera, hủy/archive/rời/purge lớp; reset học tập/purge tài khoản xóa WordProgress và provenance. Không áp dụng để học mới entry khác hay miễn yêu cầu bài khác bật camera. Không có provenance vẫn theo global gate và chính sách T11 hiện tại. Nếu record legacy thiếu provenance thì không đoán từ stage; cần backfill có bằng chứng server hoặc QA xử lý trước release.
- **Thống nhất T11:** backend hiện nhận cameraStatus NOT_APPLICABLE khi bypass.at tồn tại và reason NO_CAMERA/PERMISSION_DENIED; trạng thái đó cho học/ôn nhưng không phải PASSED. Trong bài bật camera, cameraSatisfied cũng nhận NOT_APPLICABLE này (cùng A7/exempt/no-template); không ép HS khai lại. Tắt camera theo bài không phải khai báo thiếu thiết bị nên giữ cameraStatus NONE nếu chưa có camera record.
- **Thưởng:** mastery/SRS thông thường vẫn được ghi nhận, nhưng không đủ cho bất kỳ mốc/voucher/badge chỉ dành camera. Evaluator camera-only phải kiểm sự kiện CAMERA outcome PASS, passed=true và receipt server hợp lệ (CAMERA event hiện applied=false; không yêu cầu applied=true cho camera); không suy từ stage REMEMBERED, assignment DONE, assignmentMasteryWithoutCameraAt, NOT_APPLICABLE/BYPASSED hay sự kiện practice/quiz. Không tạo camera PASS/event giả khi miễn. Rà evaluator và mọi bộ đếm camera-only khi triển khai; một PASS thật sau đó chỉ tính một lần theo idempotency hiện có. Rủi ro tài khoản phụ/GV VERIFIED vẫn tồn tại với mastery/thưởng thông thường, không được mở camera-only rewards.
- Cần rà toàn bộ callers của `assertCameraProgress`, `lessonUnlocks/lessonPageUnlocks/isLessonUnlocked`, `recordCameraAttempt` và practice/quiz route schemas để không còn cổng cũ trên luồng assignment; cập nhật OpenAPI route học tương ứng. Không thêm route học song song hay sửa sign-collection.routes.ts.

### 6.2 Các điểm tích hợp còn lại
File mới lớp học/services/models/router; `AuditLog.model.ts` thêm action; `Notification.model.ts` + `notification-copy.ts` + `notification.service.ts` thêm in-app kind và **loại kind lớp khỏi batch push**; `user-data.service.ts`, `account-deletion-request.service.ts` (cả import đăng ký model và purgeDue), `user-export.service.ts` theo mục9; `app.ts` mount đúng phạm vi; `server.ts` đăng ký job retention/stop và kiểm index; `backend/docs/openapi.yaml` mô tả đầy đủ. Quyền duyệt GV vẫn dùng `users:write`, không thêm UserRole/permission. Mọi thay đổi source là feature task sau khi hợp đồng được review/owner duyệt, không thuộc task docs R1.

## 7. Cách tính tiến độ bài tập (tái dùng dữ liệu có sẵn)

**HWBE1 có WORD, bảng giáo viên và ngưỡng từ khó.** Công thức nền dưới đây được bổ sung bởi timing/accuracy/DONE_LATE/consent 2026-12-16 ở delta đầu tài liệu; SENTENCE và cameraNotApplicable chưa triển khai.

Tính khi đọc; không ghi vào `WordProgress`/`SentenceProgress`; không tạo bài kiểm tra thứ hai.

### 7.0 Tập đủ điều kiện chung (mọi truy vấn phía GV)
`eligible set = membership.role STUDENT ∧ state ACTIVE ∧ consentVersion == phiên bản hiện hành server ∧ User.status ACTIVE ∧ không tồn tại deletionPendingAt`. Lookup/batch join `User` là bắt buộc, không chỉ lọc membership. User không còn tồn tại cũng bị loại. Dùng **cùng tập** cho P1/P2 CSV/P3, A2 counts, M1 ACTIVE, C2/C3 studentCount/dueSoonCount/memorisedDistinct, summary, hardWords và mọi thống kê lớp đã archive; không lấy tổng cũ hoặc counter memberCount rồi trừ để suy ra người bị loại. `memorisedDistinct` là union refId WORD DONE trên tập và các bài ACTIVE; `dueSoonCount` chỉ đếm bài ACTIVE đến hạn trong 24h có ít nhất một HS đủ điều kiện chưa DONE. `pendingCount` và M1 PENDING là ngoại lệ quản lý yêu cầu: cùng kiểm consent/User nhưng state PENDING và pendingExpiresAt > now, không đọc progress, không cộng vào số liệu học.

Chủ lớp phải có User ACTIVE, không deletionPendingAt, hồ sơ hợp lệ như ma trận và owner/membership khớp. Authenticate hiện chỉ chặn non-GET khi chờ xóa; vì vậy service lớp phải chặn thêm **GET GV** (P1/P2/C2/C3/M1/A2…) bằng `423 ACCOUNT_DELETION_PENDING`, không chỉ dựa middleware. GV SUSPENDED account do authenticate chặn; teacher profile SUSPENDED trả TEACHER_SUSPENDED. Account HS SUSPENDED/DELETED hoặc pending deletion không hiện hàng hay đóng góp bất kỳ số tổng hợp nào; hủy yêu cầu xóa/đồng ý lại chỉ hiện trở lại sau lần đọc kiểm điều kiện mới.

### 7.1 Trạng thái từng mục của một HS
- Đầu tiên kiểm khả dụng: WORD không còn PUBLISHED, SENTENCE không còn PUBLISHED **hoặc current contentVersion (number) khác snapshot** → UNAVAILABLE cho mọi HS, bỏ cả tử/mẫu số. Không dùng progress v1 khi chỉ có thể học v2; muốn giao v2 phải hủy/giao bài mới. Khi total=0 → percent=100/status DONE, hardWords rỗng.
- WORD lấy `WordProgress{userId,entryId}` bằng unique index. Dùng **stage lưu trong DB**, không dùng displayStage/nextReviewAt: stored REVIEW do trả lời sai khi ôn khác REVIEW hiển thị do tới lịch. Stored REMEMBERED tới hạn vẫn DONE nếu camera đủ; stored REVIEW → NEEDS_REVIEW, không khóa DONE.
- `cameraSatisfied = !requirements.cameraRequired || cameraNotApplicable || isCameraExempt(entry) || !signTemplateForVideo(entry.videoUrl) || ['PASSED','NOT_APPLICABLE'].includes(cameraStatus(progress,entry))`, tính trong withSignTemplates. cameraStatus BYPASSED chỉ hợp lệ với bypass.at + NO_TEMPLATE và hiện không mẫu; bản ghi reason đơn thuần không phải pass. Không mẫu/miễn tự đủ kể cả chưa có record bypass. Provenance6.1 chỉ mở ôn cá nhân, không làm bài khác bật camera thành DONE khi chưa đủ cameraSatisfied.
- WORD DONE iff stored stage REMEMBERED và cameraSatisfied; stored REVIEW → NEEDS_REVIEW; mọi trường hợp còn lại (kể cả REMEMBERED nhưng camera chưa đạt) → TODO. A7 chỉ gỡ camera, không biến LEARNING thành DONE. Resolver 6.1 phải cho phép học tới REMEMBERED trong đúng context để không kẹt.
- SENTENCE lấy `SentenceProgress{userId,unitId,contentVersion:number}` đúng snapshot đang khả dụng: REMEMBERED→DONE, REVIEW→NEEDS_REVIEW, còn lại→TODO. Camera tự không áp dụng.
- Có tính tiến độ trước ngày giao/khi tự học cùng refId; phải nói rõ trong đồng ý (Q6). Reset học tập xóa progress → số liệu có thể về 0, UI GV/HS ghi rõ đây là giá trị hiện tại, không bảng chứng nhận đã hoàn thành bất biến.

### 7.2 Số liệu một HS trong một bài
`done = #DONE`, `total = items − #UNAVAILABLE`, `percent = floor(100·done/total)`, `needsReview = #NEEDS_REVIEW`.
`status` HWBE1: nếu `done==total` → `DONE_LATE` khi completedAt>dueAt, còn lại `DONE`; nếu chưa xong và `dueAt < now` → `LATE`; nếu có progress hoặc startedAt trong context → `IN_PROGRESS`; ngược lại `NOT_STARTED`. completedAt không bị xóa khi stored progress giảm. Thời gian trong bài được phép theo consent 2026-12-16; không thời gian hoạt động ngoài bài.

### 7.3 Bảng GV (P1)
1. Kiểm quyền và lấy **toàn eligible set** mục7.0 (≤60), không lấy một trang rồi mới tổng hợp.
2. Batch `WordProgress.find({userId:{$in:ids},entryId:{$in:wordRefs}})` chọn userId,entryId,stage,camera.passedAt,camera.bypass.at,camera.bypass.reason; SentenceProgress tương tự với unitId/contentVersion/stage. Batch entry/unit/template để tính khả dụng/miễn camera, ghép cờ riêng assignment_progress rồi áp7.1–7.2.
3. summary/status và hardWords trên toàn tập; chỉ phân trang `students` (default/max60). Sort alias rồi memberId để ổn định, không sort theo điểm. Không cache trước đo; nếu p95>1s thì cache bộ nhớ TTL≤15s theo assignment+version membership/consent/account/content, phải invalidate khi thay điều kiện riêng tư hoặc recheck eligible set mỗi lần; không hook vào học tập (Q8).
4. hardWords chỉ trên refId còn khả dụng của bài và eligible set. "Sai" được chốt là LearningEvent QUIZ_REVIEWED/PRACTICE/SENTENCE_REVIEWED `score===0` (writers hiện ghi 0 hoặc10), hoặc CAMERA `camera.outcome==='FAIL'`; null/score khác không tính. Chỉ sự kiện `createdAt >= openAt`, câu đúng snapshot version. Một HS gặp khó nếu ≥2 sự kiện sai, **hoặc** stored stage REVIEW kèm ít nhất một sự kiện sai sau openAt có stage REVIEW; stored REVIEW từ trước không đủ. Nếu reset đã xóa events thì không suy từ dữ liệu cũ.
5. Chỉ khi eligible set≥5 và mục có≥5 HS gặp khó mới trả **danh sách từ, không strugglingCount/dải số chính xác**, tối đa10, sort title/refId. `visible:false,items:[]` nếu không còn mục đạt ngưỡng. Không danh sách HS, không điểm/timestamps. Threshold/list presence vẫn có rủi ro suy luận ở biên khi GV thay membership/đồng ý; không tuyên bố ẩn danh tuyệt đối, không cung cấp filter theo nhóm con hay so sánh lịch sử.
6. WORD dùng index `{userId,entryId,createdAt}`; câu không có index unitId hiện hữu, dùng `{userId,createdAt:-1,_id:-1}` rồi lọc unitId/version trong khoảng openAt; đo explain/p95 trước đề xuất index riêng. Không scan mọi sự kiện ngoài lớp để trả DTO; không bịa index câu.

### 7.4 HS thấy của mình (A3/A6)
Cùng 7.1–7.2 cho một `userId`: 1–2 truy vấn nhỏ.

### 7.5 Giới hạn riêng tư cứng
Các trường **không bao giờ** xuất hiện trong DTO GV: email, `userId`, thời gian/lần hoạt động cuối ngoài bài, `lastReviewAt/nextReviewAt`, camera.*, video/ảnh, tiến độ ngoài `items` của bài, thông tin lớp khác, dữ liệu HS `LEFT/REMOVED`. HWBE1 chỉ cho startedAt/completedAt/activeSeconds/accuracy trong bài theo consent mới; HWBE2 có CSV và cameraNotApplicable theo delta runtime đầu tài liệu. Test contract kiểm tra bằng **whitelist** khóa DTO (mục 12), không bằng blacklist.

## 8. Thông báo (chỉ trong app)

**HWBE2:** ASSIGNMENT_NEW/DUE/NUDGE chỉ in-app theo bảng dưới; thông báo mời/duyệt/gỡ thành viên ở [class.service.ts](../../backend/src/services/class.service.ts) (`classNotice`).

Dùng `UserNotification` hiện có (`user_notifications`, TTL theo `expiresAt`, key duy nhất `{userId,key}`); kind lớp đặt expiresAt=now+30 ngày (schema không có TTL cố định30 ngày; reward hiện90 ngày); **không** gửi email/push (batch hiện đọc mọi kind, phải thêm filter loại `ASSIGNMENT_*`/`CLASS_*` cả khi batch được gọi cho notification khác; quyết định #14: chỉ trong app; hạ tầng push `deliverNotificationBatch` không được gọi cho kind lớp — **[Q9]**).

| `kind` mới | Khi nào | `key` (idempotent) | `route` |
|---|---|---|---|
| `ASSIGNMENT_NEW` | A1 với `notifyStudents` (HS `ACTIVE`) | `ASSIGNMENT_NEW:<aid>` | `/assignments/<aid>` |
| `ASSIGNMENT_DUE` | trước hạn 24 h, chưa `DONE` | `ASSIGNMENT_DUE:<aid>` | `/assignments/<aid>` |
| `ASSIGNMENT_NUDGE` | P3 | `ASSIGNMENT_NUDGE:<aid>:<YYYYMMDD>` | `/assignments/<aid>` |
| `CLASS_JOIN_APPROVED` | M2 | `CLASS_JOIN_APPROVED:<classId>` | `/classes` |

- Tạo bằng `insertOne` có bắt trùng key (không tạo trùng khi retry).
- `ASSIGNMENT_DUE` **không dùng scheduler mới**: sinh lười khi HS mở danh sách thông báo hoặc hộp bài tập (cùng mẫu `refreshNotifications`) đã xác minh `notification.service.ts`: refresh đọc settings/user, bỏ inactive/guest/deletionPendingAt, kiểm notificationsEnabled và upsert idempotent trong userTransaction. Mở rộng cùng guard cho ASSIGNMENT_DUE, kể cả sinh lười khi mở A6; không gọi push.
- Tôn trọng `UserSettings.notificationsEnabled` (tắt → không tạo, vẫn thấy bài ở hộp bài tập) và `language` (VI/EN copy trong `notification-copy.ts`; GV và HS có thể khác ngôn ngữ). Copy không dùng âm thanh; chữ + hình đủ nghĩa (trợ năng).
- Nội dung thông báo **không** chứa dữ liệu tiến độ của người khác.

## 9. Xuất, xóa dữ liệu và lưu giữ

**HWBE2 đã nối assignments/assignment_progress vào export, detach và retention hiện có.** D1 là xuất chính chủ, CSV P2 dành cho GV có eligible set; chi tiết runtime và giới hạn bằng chứng ở đầu tài liệu.

### 9.1 Khi HS rời/bị gỡ (M3/M4/M5)
Trong cùng transaction: xóa assignment_progress của HS/lớp và UserNotification kind lớp liên quan; giảm memberCount nếu ACTIVE hoặc pendingCount nếu PENDING. M3/M5 xóa membership ngay. M4 chỉ còn marker REMOVED tối thiểu mục2.3; M7 bỏ marker để HS join/đồng ý mới. Không động WordProgress/SentenceProgress/LearningEvent. Mọi truy vấn GV loại ngay người rời/gỡ/chưa đồng ý, gồm tổng hợp. Không thể thu hồi CSV đã tải (copy đồng ý ghi rõ).

### 9.2 Lưu trữ và hết hạn lưu giữ
- C5 archive, tắt cả hai mã, hủy bài ACTIVE, retentionUntil=archivedAt+90d; giảm activeClassCount một lần. Không xóa cá nhân đột ngột. P1 students=[]; summary/hardWords vẫn tính live trên eligible set, không snapshot PII; P2 không xuất hàng HS sau archive (409 CLASS_ARCHIVED). HS còn C8 và quyền rời. Lớp ACTIVE không tự hết hạn/không tự archive khi không hoạt động; GV/owner phải kết thúc lớp, đây là retention có chủ đích.
- Job class-retention.service.ts xóa theo lô/transaction: assignment_progress→assignments→class_memberships→classes của lớp ARCHIVED retentionUntil≤now; idempotent, audit CLASS_DATA_PURGE chỉ đếm. Dùng mẫu **startAccountDeletionJob** thật: chạy khi startup, setInterval6h + unref, một running promise chống overlap trong process, budget30s/lượt/batch≤20, stop/await trong shutdown server.ts. Thêm job riêng cùng mẫu, không đổi nhịp hay làm cạn ngân sách purge tài khoản. Chỉ triển khai **1 instance**; trước scale-out cần DB lease, không coi khóa bộ nhớ là xuyên instance. Không cần cron Render mới.
- CLASS_RETENTION_DAYS=90 là policy dự án; AuditLog hiện TTL365 ngày theo timestamp, có ipAddress/userAgent, **không bị rút về90 ngày** khi purge lớp. Audit không lưu alias/tên/email/mã; export consent nêu retention audit khác. Khi purge tài khoản, log actor/target theo cơ chế hiện có bị xóa (9.3).
- name/instructions do GV nhập còn tới90 ngày sau archive/purge GV; UI nhắc không nhập PII HS. Không giữ teacherName snapshot để khôi phục tên tài khoản đã xóa.

### 9.3 Xóa tài khoản và reset học tập (đủ bốn đường)
Backend hiện có các đường **khác nhau**, không coi clearOwnedData là hook chung sẵn có:
1. Self-service request: requestAccountDeletion đặt deletionPendingAt, grace **7 ngày**; sweepAccountDeletions→purgeDue xóa mọi **model đã đăng ký có schema path userId** qua deletionOwnedCollections. Không gọi clearOwnedData. Phải import model lớp trong account-deletion-request.service.ts để quét class_memberships/assignment_progress/teacher_profiles ngay cả khi router chưa mount; cập nhật danh sách mong đợi trong account-deletion-request.test.ts.
2. Admin purgeAccount→clearOwnedData(userId,session,true): thêm ba model trên vào nhánh **deletingAccount true**, không mảng reset chung. purgeAccount sau đó xóa User/AuthSession/AuditLog actor hoặc target User.
3. Guest purge ở guest-data.service.ts→clearOwnedData(...,true): cùng hook idempotent dù guest vốn bị cấm tham gia; phải dọn cả dữ liệu legacy/fixture.
4. Legacy deleteOwnAccount chỉ đặt User.status DELETED, giữ dữ liệu để admin có thể reopen, không hard-purge/không gọi clearOwnedData. **Không đổi legacy thành purge**; 7.0 ẩn cả HS/GV và chặn preview/join khi owner DELETED. Khi admin purge sau đó mới detach/archive. Nếu owner muốn xóa dữ liệu ngay ở legacy phải thành task thay chính sách riêng.

Feature phải thêm hàm dùng chung `detachClassroomAccount(userId,session,now,budget?)` gọi **cả purgeDue (trước quét userId) và clearOwnedData(...,true)**, trong chính transaction/fence tài khoản và budget đang chạy, retry idempotent:
- Các lớp ownerUserId=userId → ARCHIVED, giữ retention cũ nếu đã archive (không gia hạn90 ngày mỗi retry), còn lại now+90d; tắt cả mã; ownerUserId=ObjectId zero `000000000000000000000000`; mọi assignment lớp đó CANCELLED. Xử lý activeClassCount đúng transition nếu profile còn.
- Zero assignments.createdBy=userId trên mọi lớp và teacher_profiles.reviewedBy=userId trên hồ sơ người khác; không bỏ sót admin bị xóa. Không xóa lớp có HS chỉ vì GV purge. teacherName sau zero như C8; J1 invalid.
- Giảm memberCount nếu ACTIVE hoặc pendingCount nếu PENDING trước khi xóa membership; xóa notification lớp/cờ assignment_progress theo userId ở hai đường; quét không còn tham chiếu userId/ownerUserId/createdBy/reviewedBy bằng test.
- Grace purge hiện tự quét AuditLog.userId và xóa target User; admin purge cũng xóa actor/target. Không hứa giữ audit nhận diện sau purge tài khoản.

Reset học tập `clearOwnedData(...,false)` không gọi detach, không xóa teacher_profiles/membership/assignment_progress (cờ miễn camera vẫn giữ); WordProgress/SentenceProgress/LearningEvent bị xóa nên tiến độ lớp tính lại có thể0. UserNotification hiện bị xóa cả khi reset, gồm thông báo lớp; chấp nhận, A6 vẫn có bài và lazy due có thể tạo lại theo settings. Copy UI phải nói rõ.

### 9.4 Xuất dữ liệu (chỉ dữ liệu chính mình)
streamUserExport hiện mọi group đều `.find({userId})`; `select` mặc định `-userId -__v` **nhưng** group learningProgress không whitelist trường nội bộ. Không tuyên bố toàn bộ export cũ đã whitelist. Các group lớp mới phải whitelist + DTO chủ động bỏ `_id,userId,__v`/tham chiếu người khác:

| Group | Filter bắt buộc | Trường xuất |
|---|---|---|
| classMemberships | userId người gọi | classId,className,role,state,classAlias,consentAt,consentVersion,eligibilityConfirmedAt,joinedAt,pendingExpiresAt (REMOVED chỉ classId,state) |
| assignmentProgress | userId người gọi | assignmentId,cameraNotApplicable,cameraNotApplicableReason,lastNudgeAt,startedAt,completedAt,activeSeconds,attempts,answered,correct |
| teacherProfile | userId người gọi | status,organization,contactNote,reviewedAt,reviewReason; không reviewedBy/counter |
| classesOwned | ownerUserId người gọi | classId,name,level,joinMode,status,createdAt; không hash/code/memberCount/ownerUserId |
| assignmentsCreated | createdBy người gọi | assignmentId,classId,title,kind,dueAt,itemCount; itemCount tính từ items, không có field lưu sẵn |

Đổi Group config thành hỗ trợ filter server theo ownership field (mặc định userId, riêng ownerUserId/createdBy), không nhận field/filter từ client. Batch className lookup từ membership của chính user; không join roster HS khác. Không chỉ thêm group vào mảng rồi giữ find({userId}) vì sẽ xuất rỗng với classesOwned/assignmentsCreated. Giữ cursor batch10, maxTimeMS/budget, abort/backpressure và destroy transport khi đã stream lỗi như hiện có. D1 dùng cùng group/DTO nhưng chỉ lớp, GET /users/data/export thêm các group này; group WordProgress/LearningEvent chính chủ bổ sung assignmentMasteryWithoutCameraAt/assignmentId/cameraRequirement theo6.1, không mở rộng DTO GV; không sửa DTO group cũ khác ngoài scope. CSV P2 là báo cáo lớp đã đồng ý tải, không export cá nhân; chỉ eligible set.

## 10. Sự kiện audit

Thêm vào `AuditAction` (và dùng `AuditLog.create`/hàm ghi hiện có; `severity:INFO` trừ khi ghi chú):
`TEACHER_APPLY`, `TEACHER_REVIEW`, `CLASS_CREATE`, `CLASS_UPDATE`, `CLASS_ARCHIVE`, `CLASS_CODE_ROTATE`, `CLASS_CODE_DISABLE`, `CLASS_JOIN_REQUEST`, `CLASS_CONSENT`, `CLASS_MEMBER_APPROVE`, `CLASS_MEMBER_REJECT`, `CLASS_MEMBER_REMOVE`, `CLASS_MEMBER_LEAVE`, `CLASS_ALIAS_UPDATE`, `CLASS_MEMBER_RESTORE`, `ASSIGNMENT_CREATE`, `ASSIGNMENT_UPDATE`, `ASSIGNMENT_CANCEL`, `CLASS_PROGRESS_EXPORT`, `CLASS_NUDGE`, `CLASS_DATA_PURGE`.
Truy cập trái phép giữa lớp (`404` do sai lớp trong khi `classId` có thật) → `SECURITY_ALERT` (`WARNING`) với `details:{route, classId}`; chỉ ghi khi lớp **tồn tại** nhưng người gọi không phải thành viên (tránh log spam do đoán id); giới hạn 1 bản ghi/phút/người.
Mỗi bản ghi: `userId` (người thực hiện), `actorRole` (`TEACHER|STUDENT|ADMIN`), `resourceType` (`Class|Assignment|TeacherProfile|Membership`), `resourceId`, `details` **không chứa** email, mã lớp, hoặc tên HS (chỉ id/đếm/trạng thái). Mã lớp không bao giờ vào `details` (`AuditLog.pre('save')` chỉ che vài khóa — không dựa vào đó).
Xem bảng tiến độ (P1) **không** ghi audit (số lượng lớn, dữ liệu tổng hợp). Xuất CSV và nhắc có audit. Màn "ai đã xem tiến độ của tôi" của HS: v2.

## 11. OpenAPI

**Mẫu đề xuất, không phải OpenAPI hiện hành:** schema bài giao/tiến độ/CSV dưới đây chưa có chức năng tương ứng. Không chép toàn bộ mẫu thành tài liệu API đã phát hành.

`backend/docs/openapi.yaml` được kiểm bởi `backend/scripts/validate-openapi.ts` và `check-api-coverage.ts`: **mọi route thật phải có path tương ứng** — task triển khai phải thêm đủ các path trong mục 4. Đoạn dưới là phần cố định để dán (components) và đại diện cho từng nhóm; các path còn lại theo cùng khuôn (`security`, `parameters`, `$ref` response) và bảng mục 4–5.

```yaml
# --- components/schemas (thêm vào backend/docs/openapi.yaml) ---
ClassRole: { type: string, enum: [TEACHER, STUDENT] }
MembershipState: { type: string, enum: [PENDING, ACTIVE, REMOVED] }
AssignmentKind: { type: string, enum: [TOPIC, COLLECTION, SENTENCES] }
AssignmentProgressStatus: { type: string, enum: [NOT_STARTED, IN_PROGRESS, DONE, LATE] }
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
        shows: { type: array, items: { type: string, enum: [DISPLAY_NAME, COMPLETION_PERCENT, SIGNS_MEMORISED, HARD_WORDS, CSV_EXPORT, PRIOR_ASSIGNED_ITEM_PROGRESS] } }
        neverShows: { type: array, items: { type: string, enum: [EMAIL, CAMERA_VIDEO, ACTIVITY_TIME, UNASSIGNED_ITEM_PROGRESS, OTHER_CLASSES] } }
JoinRequest:
  type: object
  additionalProperties: false
  required: [code, consentVersion, eligibilityConfirmed, classAlias]
  properties:
    code: { type: string, minLength: 8, maxLength: 12 }
    consentVersion: { type: string }
    eligibilityConfirmed: { type: boolean, enum: [true] }
    classAlias: { type: string, minLength: 1, maxLength: 40 }
AssignmentItem:
  type: object
  additionalProperties: false
  required: [kind, refId]
  oneOf:
    - properties: { kind: { enum: [WORD] } }
      not: { required: [contentVersion] }
    - properties: { kind: { enum: [SENTENCE] } }
      required: [contentVersion]
  properties:
    kind: { type: string, enum: [WORD, SENTENCE] }
    refId: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
    contentVersion: { type: integer, minimum: 1, description: 'Required for SENTENCE; absent for WORD. Different current version means UNAVAILABLE.' }
MembershipAliasUpdate:
  type: object
  additionalProperties: false
  required: [classAlias]
  properties:
    classAlias: { type: string, nullable: true, minLength: 1, maxLength: 40 }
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
    status: { $ref: '#/components/schemas/AssignmentProgressStatus' }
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
    students: { type: array, maxItems: 60, items: { $ref: '#/components/schemas/ProgressStudentRow' } }
    hardWords: { type: object, required: [visible, items],
      properties: { visible: {type: boolean}, items: { type: array, maxItems: 10,
        items: { type: object, required: [refId, title, kind],
          properties: { refId: {type: string}, title: {type: string}, kind: {type: string, enum: [WORD, SENTENCE]} } } } } }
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
      '423': { description: ACCOUNT_DELETION_PENDING (POST preview cũng bị auth chặn) }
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
      '409': { description: CLASS_FULL, CLASS_PENDING_LIMIT, CONSENT_VERSION_MISMATCH hoặc OWNER_ALREADY_MEMBER }
      '422': { description: ELIGIBILITY_CONFIRMATION_REQUIRED }
      '423': { description: ACCOUNT_DELETION_PENDING }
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
      - { name: limit, in: query, schema: { type: integer, minimum: 1, maximum: 60, default: 60 } }
    responses:
      '200': { description: OK, content: { application/json: { schema:
        { type: object, properties: { success: { type: boolean }, data: { $ref: '#/components/schemas/ClassProgress' } } } } } }
      '403': { description: TEACHER_NOT_VERIFIED hoặc TEACHER_SUSPENDED }
      '404': { description: Không phải chủ lớp }
      '423': { description: ACCOUNT_DELETION_PENDING (service chặn cả GET GV) }
```

Tag mới `Classes` (và `Teachers` cho T1–T4) thêm vào mục `tags`. Cập nhật nhóm vai trò trong phần mô tả đầu file: "Giáo viên" = user thường có hồ sơ GV `VERIFIED`, **không** phải role `STAFF/ADMIN`.

## 12. Kế hoạch kiểm thử khi triển khai (lịch sử R1)

Đây là acceptance thiết kế, **không phải kết quả test đã chạy**. Source lớp/thành viên đã có ở R4C; acceptance bài giao/tiến độ/CSV vẫn chờ feature task.

Backend dùng `node scripts/test-isolated.cjs` (Mongo isolated), không DB thật; viết test trước source. Các ca acceptance dưới đây là bắt buộc, không phải kết quả test đã chạy ở task docs.

**A. Quyền/route:** ma trận mục3 với hai GV/hai lớp, guest/admin/staff, assignmentId/memberId chéo lớp→404, HS gọi route GV→403; A3/A6 chỉ trả bài của lớp HS, không đọc tiến độ HS khác; ownerUserId và TEACHER membership lệch thì fail closed. M2–M4/M7 không thể sửa/gỡ TEACHER; join mã chính GV→OWNER_ALREADY_MEMBER. Middleware class router không bắt route công khai mount sau nó; `/me/classes` và `/me/assignments` không đụng `/users/me/*`. GV pending deletion gọi cả GET P1/P2/C2/C3/M1/A2→423 ACCOUNT_DELETION_PENDING; J1 POST cũng423 theo auth hiện có. Admin đình chỉ GV/tắt mã đúng policy, HS vẫn rời lớp; admin sửa progress qua route cũ được phản ánh lần đọc kế.

**B. Riêng tư/tập đủ điều kiện:** snapshot whitelist DTO P1/P2/M1/A2/A3/C2/C3, không email/userId/hoạt động/điểm-video camera. Cùng fixture HS ACTIVE, PENDING, LEFT, REMOVED, consent cũ, User SUSPENDED/DELETED/mất User/pending deletion: assert vắng ở roster ACTIVE/CSV/hardWords và **mọi** summary/count/studentCount/dueSoonCount/memorisedDistinct; pending chỉ danh sách duyệt đủ điều kiện, không số liệu học. Cursor/limit thay đổi không đổi summary/hardWords; 60 HS đủ trả và page max60. Archived không trả hàng/CSV, tổng hợp vẫn dùng eligible set. HardWords <5 eligible hoặc <5 gặp khó→ẩn; không strugglingCount và không filter nhóm con.

**C. Join/đồng ý/lifecycle/race:** J1 không ghi DB; mã sai/hết hạn/tắt/archive/GV đình chỉ/DELETED/zero→cùng404; 5 sai/người không khóa HS khác cùng NAT trước100 sai/IP, chỉ CLASS_CODE_INVALID tính thất bại, Retry-After; success join class limiter; thiếu proxy IP fail theo middleware. CSPRNG/alphabet/entropy/HMAC/pepper fail closed, không mã rõ DB/log. Rotate mã cũ dùng được≤10 phút/hạn cũ, xoay lần2 chỉ một mã cũ, disable/archive loại cả hai; OPEN không quá7 ngày. Thiếu alias hoặc email/URL/control→422; null M6 sinh alias an toàn, không account displayName; eligibilityConfirmed thiếu/false→422. LEFT xóa hàng+vào lại; REMOVED marker không PII và còn sau90 ngày; M7 không tự cấp consent/ACTIVE. Hai join chỗ60 và hai create lớp10 race đúng một thắng; approve chuyển pendingCount sang memberCount nguyên tử (xem acceptance C bổ sung mục16); retry remove/archive/purge không giảm hai lần.

**D. Học tập/camera/version:** snapshot TOPIC đúng sort/offset; COLLECTION ownership và thay bộ không đổi snapshot; TOPIC/COLLECTION/SENTENCES lọc PUBLISHED/skipped đúng, bộ người khác→404, >200 mục→422, NEEDS_EXPERT_REVIEW cần acknowledgeUnreviewed; A4 không đổi items, A5 hủy/ẩn và dọn thông báo chưa đọc. Câu numeric version đổi→UNAVAILABLE, bài chỉ unavailable→total0/percent100/DONE và hardWords rỗng ở P1/A3/CSV. Stored REMEMBERED tới hạn vẫn DONE, stored REVIEW thành NEEDS_REVIEW; LATE ưu tiên hơn IN_PROGRESS/NOT_STARTED nhưng DONE ưu tiên LATE; score events trước openAt không tính hardWords. Camera với global bật/tắt: bài mặc định tắt vẫn học đạt REMEMBERED; bài bật có mẫu chưa PASS và không NOT_APPLICABLE→TODO/cổng chặn; A7 xong học đạt→DONE, không ghi bypass hay tự tăng stage/thưởng; exempt/không mẫu (chưa có record bypass) vẫn DONE nếu REMEMBERED. Mục TOPIC offset sau trang khóa và COLLECTION ngoài prefix học/record camera/practice complete được qua assignment context. Context khác user/item/assignment/phiên version/hủy/archive→404, không miễn lan sang bài khác/học mới; ôn cá nhân có provenance theo6.1/16. Rà mọi caller trong6.1 để không còn cổng khóa cũ. Chốt score0/10/null và camera FAIL; câu dùng index userId/createdAt, đo explain/p95 P1 60×200 bằng20 lần thực đo; không đoán p95, không cache trước đo.

**E. Xóa/reset/export/retention:** rời lớp xóa progress lớp/notification/membership hoặc marker theo9.1, băm WordProgress/SentenceProgress/LearningEvent trước/sau không đổi. Cả grace7d→sweep/purgeDue và admin purgeAccount→clearOwnedData(true), guest legacy data cleanup: archive/zero owner, cancel bài, zero createdBy/reviewedBy, không kéo dài retention khi retry, không xóa lớp còn HS, giảm counter, không còn userId ở ba model mới; cập nhật assertion deletionOwnedCollections. Legacy deleteOwnAccount chỉ DELETED và dữ liệu vẫn giữ nhưng không lộ; admin reopen không làm sống lại dữ liệu đã hard purge. Reset false giữ lớp/cờ camera, xóa học tập + UserNotification, bảng có thể0. Export filter userId/ownerUserId/createdBy đúng người, itemCount tính thật, không hash/PII HS khác/internal fields; stream abort/backpressure vẫn đúng. Retention startup/6h/budget/stop/idempotent và chỉ xóa ARCHIVED quá hạn; không tự purge ACTIVE, AuditLog TTL365 ngày được ghi nhận.

**F. Notifications/audit/CSV:** schema nhận kind mới, retry idempotent; notificationsEnabled=false không tạo cả ASSIGNMENT_DUE sinh lười; kind lớp **không được push bởi background batch** dù có kind khác cùng user; nudge1/ngày/bài/eligibleHS, language đúng. Audit action đúng/một lần, không alias/email/mã. CSV BOM, dòng watermark một ô, header dòng2, CRLF/quote và escape =+-@ sau whitespace, tab/CR/LF đầu ô, không id/email. Copy đồng ý nói trước/sau học cùng từ, CSV ngoài hệ thống, alias, rút đồng ý=M5; reset UI giải thích tụt số liệu.

**G. Checks feature:** typecheck/lint/test backend + validate-openapi/check-api-coverage đầy đủ mọi route mục4 (gồm M6/M7), AssignmentItem number version, context learning schemas và whitelist additionalProperties=false. **R1 docs:** kiểm markdown links, `git diff --check`, README download-link guard trước commit; không cần backend full suite vì không source/schema/runtime thay đổi.

**H. Release/owner:** QA keyboard/screen reader và người Điếc/HoH thật, thông báo không dựa âm thanh; consent VI/EN đã được owner duyệt 2026-12-11 (chat, mục 4.3); vẫn cần tư vấn pháp lý trước bất kỳ sử dụng nào với học viên dưới16, không deploy prod trong task này.

## 13. Q1–Q14: khuyến nghị đã nhận sau review

| Q | Quyết định dùng cho triển khai | Điều kiện còn lại |
|---|---|---|
| Q1 | HMAC, mã rõ chỉ hiện C1/C6, một mã cũ ân hạn10 phút (không quá hạn cũ) | Không lưu mã rõ/mã mã hóa |
| Q2 | Chủ dự án soạn consent VI/EN gồm tự học cùng mục/CSV/rút=M5/alias an toàn | **Owner approved 2026-12-11 (chat)**; tư vấn pháp lý trước sử dụng dưới16 vẫn là cổng release |
| Q3 | LEFT xóa ngay; REMOVED marker tối thiểu tới khi purge lớp hoặc M7; account purge xóa mọi hàng | Không TTL90 ngày cho marker |
| Q4 | Mẫu startAccountDeletionJob: startup+6h, unref, budget/idempotent/shutdown | 1 instance; shared lease trước scale-out |
| Q5 | Cảnh báo nội dung chưa duyệt + acknowledgeUnreviewed | Không tự publish/đổi review status |
| Q6 | Có tính tiến độ trước giao/tự học cùng mục | Consent nói rõ; không lộ mục ngoài bài |
| Q7 | Không khóa DONE; dùng **stored** stage | REVIEW hiển thị vì đến lịch không làm tụt DONE |
| Q8 | Không cache trước đo; p95>1s mới TTL ngắn trong bộ nhớ theo bài, không hook học | P1 20/phút; điều kiện riêng tư phải recheck/invalidate |
| Q9 | Chỉ in-app; loại kind lớp khỏi mọi push batch | Đúng §22 |
| Q10 | Purge GV archive/zero/cancel qua cả purgeDue và clearOwnedData true | Chuyển quyền v2; legacy soft-delete giữ chính sách |
| Q11 | Ngưỡng5 eligible/5 gặp khó; chỉ danh sách từ, không số chính xác | Score0 ở event lỗi; quy tắc thời gian cụ thể7.3; còn rủi ro threshold inference |
| Q12 | GV PENDING một lớp nháp/≤5 chỗ HS/không giao bài, không tiến độ | Counter tuần tự hóa |
| Q13 | Tự khai **từ16 tuổi hoặc học viên trung tâm** bằng eligibilityConfirmed, đúng owner §22 | Owner lấy tư vấn phù hợp trước nhận học viên dưới16; không tự đổi thành chỉ18+ hay thêm luồng giám hộ |
| Q14 | Không màn khiếu nại ở Pha1; admin T4 đình chỉ GV làm vô hiệu mã/lớp, chỉ mở lại khi VERIFIED | Báo cáo/xem progress có lý do để v2 |

Không có **OWNER QUESTION** mới do xung đột: M1 chọn sửa ngữ cảnh học để giữ camera tắt mặc định theo bài; M4/Q13 giữ nguyên tiêu chí16 tuổi hoặc học viên trung tâm. Consent đã được owner duyệt như mục 4.3; tư vấn trước nhận dưới16 vẫn là điều kiện mở phát hành, chưa được hoàn tất bởi task docs này.

## 14. Thứ tự triển khai gợi ý (cho Lead chia task)

**Thứ tự thiết kế gốc, không phải backlog hiện tại:** lớp/thành viên đã có. Chỉ lập task tiếp theo sau quyết định của chủ dự án; không làm lại các bước đã có hay tự mở bài giao/CSV.

1. Model + index + `AuditAction` + `Notification` kind + `notification-copy` (không route).
2. Dịch vụ quyền (`class-access.service.ts`) + teacher profile + admin duyệt (T1–T4) kèm test A.
3. Lớp + mã + join/consent + thành viên (C*, J*, M*) kèm test A/C.
4. Ngữ cảnh học/camera 6.1 + bài tập + eligible set/tiến độ HS/GV + CSV + nudge (A*, P*) kèm test B/D/F.
5. Xuất/xóa/retention (hook chung ở **purgeDue + clearOwnedData true**, import model quét userId, ownership filter export, job/start-stop, D1) kèm test E.
6. OpenAPI đầy đủ + `check-api-coverage`; sau đó mới giao UI (web GV do Neon; HS Flutter/web) bám hợp đồng này.

Hai vòng review tối đa/task theo quy định dự án; không triển khai prod (đang tạm dừng) — chỉ local/test.

## 15. Review round 1 changes

R1 sửa tài liệu sau verdict FAIL của REV-CLASSROOM-API; giữ nguyên toàn bộ quyết định owner TEACH-DESIGN §22. Đây chưa phải review PASS hay xác nhận feature chạy được.

| Finding | Chỗ sửa / acceptance |
|---|---|
| M1 | 0/6.1/7.1/12D: context user+assignment qua cổng camera/page, NA/exempt/no-template; không bỏ công tắc owner |
| M2 | 2/9.3/12E: đủ grace/admin/guest/legacy, shared detach, zero owner/createdBy/reviewedBy, import quét model |
| M3 | 7.0/7.3/12B: User lookup + eligible set cho cả hàng và tất cả aggregates, chặn GET GV pending deletion |
| M4 | 1/4.3/M6/P4/13: alias bắt buộc, consent tiến độ cùng mục + CSV ngoài hệ thống + rút=M5, eligibility đúng16/trung tâm |
| M5 | 1/P1/OpenAPI/12B: limit/maxItems60, summary toàn eligible set độc lập trang |
| M6 | 2.4/7.1/AssignmentItem/12D: numeric contentVersion, đổi version thành UNAVAILABLE |
| M7 | 4/9.2/9.4/Q4: ACCOUNT_DELETION_PENDING, scheduler6h có thật, export ownership filter/whitelist rõ |
| S1–S3 | 4.3/2.3/1: NAT100+user5, OPEN7d/pepper/single instance; conditional counters; middleware theo route và mount order |
| S4–S5 | 7.3/4.4/9.1: không số hardWords, score0/post-open/index câu; restore marker, không sửa TEACHER, join mã mình |
| S6–S7/NIT | 9/12 và schema: retention ACTIVE/audit365d/free text, reset notifications/progress, alias/restore/CSV/NA/version/purge/counter tests, consentVersion nguồn server, ownership, tên AssignmentProgressStatus |
| Q1–Q14 | Mục13 nhận toàn bộ khuyến nghị tương thích owner; còn điều kiện release Q2/Q13 |

Nguồn đối chiếu tại846d32ed (đường dẫn từ tài liệu này):

- [Camera policy/status, lessonGates và assertCameraProgress](../../backend/src/services/camera-practice.service.ts), [miễn camera](../../backend/src/services/camera-exemption.ts), [bypass enum/WordProgress](../../backend/src/models/Learning.model.ts), [word-list thứ tự và display REVIEW](../../backend/src/services/learning.service.ts), [route schemas/callers](../../backend/src/routes/learning.routes.ts).
- [Grace7d, purgeDue/deletionOwnedCollections, job6h](../../backend/src/services/account-deletion-request.service.ts), [admin purge và legacy soft delete](../../backend/src/services/account-deletion.service.ts), [clearOwnedData/reset](../../backend/src/services/user-data.service.ts), [guest purge](../../backend/src/services/guest-data.service.ts), [assertion danh sách purge](../../backend/tests/account-deletion-request.test.ts), [auth pending deletion](../../backend/src/common/middlewares/auth.middleware.ts).
- [Export group/filter/stream budgets](../../backend/src/services/user-export.service.ts), [SentenceProgress numeric version](../../backend/src/models/SentenceProgress.model.ts), [LearningEvent fields/index](../../backend/src/models/LearningEvent.model.ts), [quiz score/stored REVIEW](../../backend/src/services/review-quiz.service.ts), [practice score/stage](../../backend/src/services/learning-practice.service.ts), [sentence score](../../backend/src/services/sentence-learning.service.ts).
- [Notification schema/expiresAt](../../backend/src/models/Notification.model.ts), [lazy notifications/push batch](../../backend/src/services/notification.service.ts), [AuditLog TTL365 ngày](../../backend/src/models/AuditLog.model.ts), [proxy IP/limiter](../../backend/src/common/middlewares/auth-rate-limit.ts), [index/job bootstrap](../../backend/src/server.ts), [autoIndex môi trường](../../backend/src/config/database.ts), [router mounts](../../backend/src/app.ts).

## 16. Review round 2 changes

Ghi nhận lịch sử: APIDOCFIX sửa bốn SHOULD FIX của REV-CLASSROOM-API-R2, giữ nguyên TEACH-DESIGN §22 và cổng pilot tại thời điểm đó. Không coi ghi nhận này là verdict review P4, trạng thái runtime R4C hay cho phép phát hành.

| Finding | Quy tắc và acceptance bổ sung |
|---|---|
| S-A | 6.1/7.1: provenance mastery không camera do server ghi, ôn/SRS cá nhân tiếp tục qua global gate; NOT_APPLICABLE theo T11 không phải PASSED; camera-only rewards chỉ nhận camera PASS thật |
| S-B | P3: chỉ assignmentId, biên nhận202 accepted cố định, không selector/count/reason để suy preference kể cả lớp một HS |
| S-C | 2.2/2.3/J2/M2: ACTIVE60 và PENDING30 độc lập (nháp5/5), yêu cầu hết hạn7 ngày, counter nguyên tử và cleanup idempotent |
| S-D | Quy trình dưới đây và P4: nâng consent có thông báo trước, alias không xác minh danh tính, marker REMOVED ở lớp ACTIVE không hết sau90 ngày |

**Quy trình nâng consentVersion:** owner duyệt nội dung VI/EN và version mới trước rollout; thông báo trước trong app cho HS/GV bằng copy chung, không danh sách ai chưa đồng ý. Rollout bằng một thời điểm kích hoạt/version cấu hình chung cho tất cả instance (không tự tăng theo deploy); J1/J3 dùng cùng version hiện hành. Trước kích hoạt vẫn dùng bản cũ, sau kích hoạt loại ngay mọi consent cũ khỏi toàn eligible set theo7.0, không grace đọc dữ liệu cũ. UI GV luôn có thông báo chung rằng thay đổi consent có thể làm số liệu giảm tạm thời, không hiện số người/alias trạng thái chưa đồng ý; UI HS yêu cầu J3, không coi bản đã duyệt trước là đồng ý thay người dùng. J3 không đổi ACTIVE/PENDING, không gia hạn pendingExpiresAt, không tự mở lại REMOVED/LEFT. Rollback không tự phục hồi consent cũ sau khi đổi ý nghĩa chia sẻ, cần owner chốt lại version/nội dung và xin lại đồng ý.

**Acceptance D bổ sung:** với global gate bật và từ có template chưa PASS, practice hợp lệ của bài camera OFF đạt REMEMBERED → có provenance server → queue/start/answer/complete cá nhân cập nhật SRS/applied bình thường; trả lời sai thành REVIEW rồi ôn lại vẫn qua gate. A7 rồi học đạt cho cùng kết quả; chỉ A7 không tạo provenance. A4 bật lại camera, hủy/archive/rời/purge lớp không phá ôn cá nhân đã đạt; bài camera ON khác vẫn TODO nếu chưa đủ cameraSatisfied. Reset/purge tài khoản xóa provenance, entry khác và client giả cờ không được miễn. T11 NO_CAMERA/PERMISSION_DENIED có bypass.at → NOT_APPLICABLE vẫn học/ôn và DONE; reason thiếu at không đủ. Camera OFF/A7/NOT_APPLICABLE/BYPASSED/mastery/SRS không tăng bộ đếm hoặc cấp camera-only reward; PASS thật sau đó tính đúng một lần. Kiểm tra normal mastery/streak rewards riêng, không khóa toàn bộ thưởng thông thường.

**Acceptance B/C/F bổ sung:** P3 memberIds/filter thừa→422; cùng response202 accepted cho enabled/disabled/recent/empty/DONE kể cả một HS, không kết quả delivery trong DTO/audit GV. 30 PENDING không chiếm60 ACTIVE, yêu cầu thứ31→CLASS_PENDING_LIMIT; nháp5/5; hết7 ngày không hiện/không duyệt, J2 retry không gia hạn; job và J2 dọn đồng thời không giảm hai lần. Hai approve ở chỗ ACTIVE cuối chỉ một thắng, chuyển hai counter nguyên tử; đầy giữ PENDING tới hạn. Consent bump loại toàn bộ hàng và mọi aggregate/CSV/nudge bản cũ ngay tại activation, J3 phục hồi đúng người; instance/version mismatch fail closed, không lộ alias/đếm người chờ. P4/UI copy nói alias có thể trùng/đổi, marker tồn tại khi lớp ACTIVE quá90 ngày. Các acceptance là yêu cầu cho feature task, chưa phải test runtime đã chạy.

**Kiểm tra tài liệu:** markdown local links và git diff --check; README guard trước commit. Không cần backend/Flutter full suite cho thay đổi duy nhất là Markdown.
