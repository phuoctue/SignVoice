/// Native links are reduced to this internal route before navigation.
String? validatedClassroomRoute(Object? value) {
  if (value is! String || value.length > 2048) return null;
  try {
    final uri = Uri.parse(value);
    if (uri.hasScheme ||
        uri.hasAuthority ||
        uri.hasFragment ||
        uri.path != '/app/lop-cua-toi' ||
        uri.queryParametersAll.keys.any((key) => key != 'code')) {
      return null;
    }
    final codes = uri.queryParametersAll['code'];
    if (codes == null) return '/app/lop-cua-toi';
    if (codes.length != 1 ||
        !RegExp(r'^[a-zA-Z0-9 -]{1,24}$').hasMatch(codes.single)) {
      return null;
    }
    return Uri(
      path: uri.path,
      queryParameters: {'code': codes.single},
    ).toString();
  } on FormatException {
    return null;
  }
}
