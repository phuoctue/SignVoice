import mongoose, { Types } from 'mongoose';
import { localMongoClient } from '../src/config/local-mongo';
import { Category } from '../src/models/Category.model';
import { DictionaryEntry, EntryStatus } from '../src/models/DictionaryEntry.model';

const groups = [
  ['Giao tiếp', ['Xin chào', 'Cảm ơn', 'Xin lỗi', 'Tạm biệt', 'Đồng ý', 'Nhờ giúp', 'Chúc mừng', 'Hẹn gặp lại', 'Mời vào', 'Rất vui']],
  ['Gia đình', ['Ông', 'Bà', 'Bố', 'Mẹ', 'Anh trai', 'Chị gái', 'Em trai', 'Em gái', 'Con trai', 'Con gái']],
  ['Trường học', ['Lớp học', 'Giáo viên', 'Học sinh', 'Vở', 'Sách', 'Bút chì', 'Bảng', 'Thư viện', 'Bài tập', 'Giờ ra chơi']],
] as const;

function fixtureId(index: number) {
  return new Types.ObjectId(`51a110ca1d1c7${index.toString(16).padStart(11, '0')}`);
}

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
    await mongoose.connection.transaction(async session => {
      for (const [group, [name, words]] of groups.entries()) {
        const categoryId = fixtureId(group + 1);
        await Category.updateOne({ _id: categoryId }, { $setOnInsert: {
          name: `Mẫu local · ${name}`, slug: `signvoice-local-demo-${group + 1}`, wordCount: words.length,
          createdAt: now, updatedAt: now,
        } }, { upsert: true, runValidators: true, timestamps: false, session });
        await DictionaryEntry.bulkWrite(words.map((word, index) => ({ updateOne: {
          filter: { _id: fixtureId(10 + group * 10 + index) },
          update: { $setOnInsert: {
            word: `Mẫu local · ${word}`, definition: `Mục từ minh hoạ local cho “${word}”.`,
            categoryId, createdBy: fixtureId(0), status: EntryStatus.PUBLISHED,
            videoUrl: 'https://example.invalid/local-dictionary.mp4', difficulty: 'BEGINNER',
            publishedAt: now, createdAt: now, updatedAt: now,
          } },
          upsert: true, timestamps: false,
        } })), { session });
      }
    });
  } finally {
    await client.close();
  }
  console.log('30 local dictionary fixtures in 3 categories are ready.');
}

seed().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : '';
  // Driver failures can include connection details. Print only known setup messages.
  console.error(/^(Local dictionary seed|Set MONGODB_URI|MONGODB_URI must)/.test(message)
    ? message : 'Local dictionary seed failed. Check that the local rs0 replica set is ready and writable.');
  process.exitCode = 1;
});
