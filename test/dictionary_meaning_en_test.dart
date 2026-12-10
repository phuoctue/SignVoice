import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/models/dictionary_entry_model.dart';

void main() {
  test('English meaning survives JSON, copy and older entries without it', () {
    final json = <String, dynamic>{
      '_id': 'entry',
      'word': 'Xin chào',
      'definition': 'Lời chào',
      'videoUrl': 'https://example.test/sign.mp4',
      'categoryId': 'category',
      'status': 'PUBLISHED',
      'viewCount': 0,
      'favoriteCount': 0,
      'createdBy': 'owner',
      'createdAt': '2026-12-10T00:00:00.000Z',
      'updatedAt': '2026-12-10T00:00:00.000Z',
    };
    expect(DictionaryEntryModel.fromJson(json).meaningEn, isNull);
    final meaning = <String, dynamic>{
      'text': 'Hello',
      'source': 'EDITOR',
      'status': 'APPROVED',
      'updatedAt': '2026-12-10T00:00:00.000Z',
    };
    final entry = DictionaryEntryModel.fromJson({
      ...json,
      'meaningEn': meaning,
    });
    expect(entry.meaningEn!.text, 'Hello');
    expect(entry.copyWith().meaningEn!.status, 'APPROVED');
    expect(entry.toJson()['meaningEn'], meaning);
    expect(entry.word, 'Xin chào');
  });
}
