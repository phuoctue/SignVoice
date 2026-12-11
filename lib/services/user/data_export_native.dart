import 'dart:io';

import 'package:share_plus/share_plus.dart';
import 'package:flutter/services.dart';

/// A saved path, or a completed handoff to the share sheet.
class DataExportResult {
  const DataExportResult.saved(String this.path);
  const DataExportResult.shared() : path = null;
  final String? path;
}

/// Saves independently of the share sheet in Android's persistent app documents.
Future<DataExportResult> saveUserData(String content) async {
  final path = await const MethodChannel('signvoice/data-export')
      .invokeMethod<String>('documentsDirectory');
  if (path == null || path.isEmpty) {
    throw const FileSystemException('Không mở được thư mục lưu dữ liệu.');
  }
  final date = DateTime.now().toIso8601String().replaceAll(':', '-');
  final name = 'signvoice-du-lieu-$date.json';
  final file = File.fromUri(Directory(path).uri.resolve(name));
  await file.writeAsString(content, flush: true);
  return DataExportResult.saved(file.path);
}

Future<void> _shareFile(XFile file) async {
  // ignore: deprecated_member_use
  await Share.shareXFiles(
    [file],
    subject: 'Dữ liệu cá nhân SignVoice',
    fileNameOverrides: [file.name],
  );
}

Future<DataExportResult> exportUserData(
  String content, {
  Future<void> Function(XFile) shareFile = _shareFile,
}) async {
  final date = DateTime.now().toIso8601String().substring(0, 10);
  final name = 'signvoice-du-lieu-$date.json';
  final file = File.fromUri(Directory.systemTemp.uri.resolve(name));
  await file.writeAsString(content, flush: true);
  await shareFile(XFile(file.path, name: name, mimeType: 'application/json'));
  return const DataExportResult.shared();
}
