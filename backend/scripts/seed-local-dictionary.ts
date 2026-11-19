import mongoose, { Types } from 'mongoose';
import { localMongoClient } from '../src/config/local-mongo';
import { Category } from '../src/models/Category.model';
import { DictionaryEntry, EntryStatus } from '../src/models/DictionaryEntry.model';

const groups = [
  ['Giao tiếp', [
    ['Xin chào', 'Lời chào khi gặp hoặc bắt đầu nói chuyện với ai đó.', 'Dùng khi bắt đầu cuộc trò chuyện hoặc gặp người mới.'],
    ['Cảm ơn', 'Lời bày tỏ sự biết ơn khi nhận được điều tốt từ người khác.', 'Dùng khi ai đó giúp bạn, trả lời câu hỏi hoặc tặng bạn một món quà.'],
    ['Xin lỗi', 'Lời nhận lỗi hoặc lời mở đầu lịch sự khi cần làm phiền ai đó.', 'Có thể dùng để xin phép đi qua một chỗ đông người.'],
    ['Tạm biệt', 'Lời chào khi kết thúc cuộc gặp hoặc cuộc trò chuyện.', 'Dùng khi ra về hoặc khi kết thúc cuộc gọi.'],
    ['Đồng ý', 'Chấp nhận một lời đề nghị hoặc tán thành một ý kiến.', 'Thử đặt từ trong câu “Mình đồng ý đi cùng bạn”.'],
    ['Giúp đỡ', 'Góp sức để người khác làm được việc họ đang cần.', 'Khi nhờ giúp đỡ, hãy nói rõ bạn cần hỗ trợ việc gì.'],
    ['Chúc mừng', 'Lời chia vui khi người khác có thành tích hoặc tin tốt.', 'Có thể dùng khi bạn bè tốt nghiệp hoặc đạt một mục tiêu.'],
    ['Hẹn gặp lại', 'Lời chào dành cho lúc chia tay và mong sẽ gặp nhau lần nữa.', 'Có thể dùng khi đã có hoặc chưa có lịch hẹn lần sau.'],
    ['Mời vào', 'Lời mời một người bước vào nhà, phòng hoặc khu vực đang đứng.', 'Dùng ở cửa hoặc lối vào để đón khách.'],
    ['Rất vui', 'Cảm thấy vui mừng hoặc hài lòng về một việc vừa xảy ra.', 'Một cách dùng thường gặp là “Rất vui được gặp bạn”.'],
  ]],
  ['Gia đình', [
    ['Ông', 'Cha của bố hoặc mẹ.', 'Dùng “ông nội” hoặc “ông ngoại” để nói rõ quan hệ.'],
    ['Bà', 'Mẹ của bố hoặc mẹ.', 'Dùng “bà nội” hoặc “bà ngoại” để nói rõ quan hệ.'],
    ['Bố', 'Người cha trong gia đình.', 'Trong tiếng Việt, bạn cũng có thể nghe cách gọi “ba” hoặc “cha”.'],
    ['Mẹ', 'Người mẹ trong gia đình.', 'Cách gọi trong tiếng Việt có thể là “mẹ”, “má” hoặc “mạ”, tùy vùng.'],
    ['Anh trai', 'Người con trai lớn tuổi hơn mình trong cùng gia đình.', 'Có thể thêm tên khi nói đến một người anh cụ thể.'],
    ['Chị gái', 'Người con gái lớn tuổi hơn mình trong cùng gia đình.', 'Có thể thêm tên khi nói đến một người chị cụ thể.'],
    ['Em trai', 'Người con trai nhỏ tuổi hơn mình trong cùng gia đình.', 'Từ “em” xác định quan hệ dựa trên tuổi so với người đang nói.'],
    ['Em gái', 'Người con gái nhỏ tuổi hơn mình trong cùng gia đình.', 'Có thể thêm tên nếu trong nhà có nhiều em gái.'],
    ['Con trai', 'Người con mang giới tính nam, xét trong quan hệ với cha mẹ.', 'Trong chủ đề gia đình, người nói thường thêm “của tôi” để chỉ quan hệ.'],
    ['Con gái', 'Người con mang giới tính nữ, xét trong quan hệ với cha mẹ.', 'Trong chủ đề gia đình, người nói thường thêm “của tôi” để chỉ quan hệ.'],
  ]],
  ['Trường học', [
    ['Lớp học', 'Phòng dùng để dạy và học hoặc nhóm học sinh học cùng nhau.', 'Xác định theo ngữ cảnh đang nói về phòng hay nhóm học sinh.'],
    ['Giáo viên', 'Người đảm nhiệm việc giảng dạy và hướng dẫn học sinh.', 'Có thể thêm môn học để nói rõ vai trò.'],
    ['Học sinh', 'Người đang học ở trường phổ thông.', 'Từ này thường đi với tên trường hoặc khối lớp.'],
    ['Vở', 'Tập giấy đóng lại, dùng để viết hoặc làm bài.', 'Có thể phân biệt vở ghi chép, vở bài tập và vở nháp.'],
    ['Sách', 'Tập hợp các trang viết hoặc in, thường dùng để đọc và học.', 'Trong lớp, “sách giáo khoa” chỉ sách dùng để học một môn.'],
    ['Bút chì', 'Bút có lõi chì dùng để viết hoặc vẽ và thường có thể tẩy được.', 'Dùng cụm “một cây bút chì” khi nói về số lượng.'],
    ['Bảng', 'Bề mặt dùng để viết hoặc trình bày trước lớp.', 'Có thể nói rõ “bảng trắng” hoặc “bảng đen” khi cần.'],
    ['Thư viện', 'Nơi lưu giữ sách và tài liệu để đọc, tra cứu hoặc mượn.', 'Thử đặt từ trong câu “Mình đến thư viện mượn sách”.'],
    ['Bài tập', 'Việc học được giao để luyện hoặc áp dụng kiến thức.', '“Bài tập về nhà” dùng cho bài cần làm ngoài giờ học.'],
    ['Giờ ra chơi', 'Khoảng nghỉ giữa các tiết để học sinh thư giãn hoặc vui chơi.', 'Có thể dùng khi hẹn gặp bạn ở sân trường giữa hai tiết.'],
  ]],
] as const;

function fixtureId(index: number) {
  return new Types.ObjectId(`51a110ca1d1c7${index.toString(16).padStart(11, '0')}`);
}

const seedOwner = 'signvoice-local-dictionary';
const fixtureVideo = 'https://example.invalid/local-dictionary.mp4';

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Local dictionary seed is unavailable in production.');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Set MONGODB_URI explicitly to the local development database.');
  const client = localMongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 3000 });
  if (!client.options.dbName || /^(admin|config|local)$/i.test(client.options.dbName)) {
    throw new Error('MONGODB_URI must name a development database.');
  }
  try {
    await client.connect();
    mongoose.connection.setClient(client);
    const now = new Date();
    const refresh = process.argv.includes('--refresh');
    await mongoose.connection.transaction(async session => {
      for (const [group, [name, words]] of groups.entries()) {
        const categoryId = fixtureId(group + 1);
        const slug = `signvoice-local-demo-${group + 1}`;
        if (refresh) {
          // Older seeds lacked a marker. Claim only the reserved ID and exact previous seed payload.
          await Category.collection.updateOne({ _id: categoryId, slug, $or: [
            { signVoiceLocalSeed: seedOwner },
            { signVoiceLocalSeed: { $exists: false }, name: { $in: [name, `Mẫu local · ${name}`] }, wordCount: words.length },
          ] }, { $set: { name, signVoiceLocalSeed: seedOwner } }, { session });
          await DictionaryEntry.collection.bulkWrite(words.map(([word, definition, notes], index) => {
            const oldWord = group === 0 && index === 5 ? 'Nhờ giúp' : word;
            return { updateOne: {
              filter: {
                _id: fixtureId(10 + group * 10 + index), categoryId, createdBy: fixtureId(0), videoUrl: fixtureVideo,
                $or: [
                  { signVoiceLocalSeed: seedOwner },
                  { signVoiceLocalSeed: { $exists: false }, word, definition, notes },
                  {
                    signVoiceLocalSeed: { $exists: false }, notes: { $exists: false },
                    word: `Mẫu local · ${oldWord}`, definition: `Mục từ minh hoạ local cho “${oldWord}”.`,
                  },
                ],
              },
              update: { $set: { word, definition, notes, signVoiceLocalSeed: seedOwner } },
            } };
          }), { session });
          continue;
        }
        await Category.updateOne({ _id: categoryId }, { $setOnInsert: {
          name, slug, wordCount: words.length, signVoiceLocalSeed: seedOwner,
          createdAt: now, updatedAt: now,
        } }, { upsert: true, runValidators: true, timestamps: false, strict: false, session });
        await DictionaryEntry.bulkWrite(words.map(([word, definition, notes], index) => ({ updateOne: {
          filter: { _id: fixtureId(10 + group * 10 + index) },
          update: { $setOnInsert: {
            word, definition, notes, signVoiceLocalSeed: seedOwner,
            categoryId, createdBy: fixtureId(0), status: EntryStatus.PUBLISHED,
            videoUrl: fixtureVideo, difficulty: 'BEGINNER',
            publishedAt: now, createdAt: now, updatedAt: now,
          } },
          upsert: true, timestamps: false,
        } })), { strict: false, session });
      }
    });
  } finally {
    await client.close();
  }
  console.log(process.argv.includes('--refresh')
    ? 'Matched local dictionary fixtures refreshed; unrelated documents were left unchanged.'
    : '30 local dictionary fixtures in 3 categories are ready.');
}

seed().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : '';
  // Driver failures can include connection details. Print only known setup messages.
  console.error(/^(Local dictionary seed|Set MONGODB_URI|MONGODB_URI must)/.test(message)
    ? message : 'Local dictionary seed failed. Check that the local rs0 replica set is ready and writable.');
  process.exitCode = 1;
});
