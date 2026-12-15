/// Accept current public/app links and links sent before the Next.js migration.
String? parseCollectionLink(String input) {
  final value = input.trim();
  if (value.length > 4096) return null;
  final code = RegExp(r'^[a-f0-9]{32}$');
  if (code.hasMatch(value)) return value;
  final uri = Uri.tryParse(value);
  if (uri == null ||
      (uri.hasScheme && uri.scheme != 'https' && uri.scheme != 'http')) {
    return null;
  }
  final path = uri.fragment.startsWith('/')
      ? Uri.tryParse(uri.fragment)?.path
      : uri.path;
  return RegExp(
    r'^(?:/collections/shared/|(?:/en)?(?:/app/tu-dien)?/bo-suu-tap/chia-se/)([a-f0-9]{32})$',
  ).firstMatch(path ?? '')?.group(1);
}
