String componentAdvice(
  Map<String, dynamic> c, {
  Map<String, dynamic>? previous,
  int variant = 0,
  List<String> reasons = const [],
}) {
  final candidates = <({double weakness, List<String> lines})>[];
  void add(double weakness, String a, String b) =>
      candidates.add((weakness: weakness, lines: [a, b]));
  double? number(String key) => (c[key] as num?)?.toDouble();
  final missing = c['missingHand'];
  if (missing != null) {
    final hand = missing == 'left' ? 'Tay trái' : 'Tay phải';
    add(
      2,
      '$hand chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay. Chưa đủ bằng chứng để đạt 50%.',
      '$hand chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay. Giữ tay này rõ suốt động tác để đủ bằng chứng đạt 50%.',
    );
  }
  if ((number('lighting') ?? 1) < .5 || reasons.contains('LOW_LIGHT')) {
    add(
      1.9,
      'Ánh sáng thấp; hãy thêm nguồn sáng phía trước camera.',
      'Quay mặt về nguồn sáng để camera thấy rõ các ngón tay.',
    );
  }
  final visibility = number('visibility');
  if (visibility != null && visibility < .8) {
    add(
      1.5,
      'Camera thấy tay trong ${(visibility * 100).round()} phần trăm đoạn mẫu cần tay; hãy tránh che khuất.',
      'Giữ tay rõ trong toàn bộ động tác; độ thấy tay hiện là ${(visibility * 100).round()} phần trăm.',
    );
  }
  final hand = number('handShape');
  if (hand != null) {
    add(
      1 - hand,
      hand < .5
          ? 'Dạng tay còn khác mẫu nhiều; hãy dừng ở tư thế chính và đối chiếu các ngón.'
          : 'Dạng tay gần mẫu; hãy chỉnh độ mở và co của các ngón ở tư thế chính.',
      hand < .5
          ? 'Tập riêng tư thế bàn tay trước, rồi ghép vào chuyển động theo mẫu.'
          : 'Quan sát kỹ cấu hình ngón trong mẫu rồi giữ dạng tay đó khi di chuyển.',
    );
  }
  final path = number('pathShape');
  if (path != null) {
    add(
      1 - path,
      path < .5
          ? 'Đường tay đi còn khác mẫu nhiều; hãy tập chậm từng hướng chuyển động.'
          : 'Đường chuyển động gần mẫu; hãy giữ đúng hướng và độ cong của đường tay.',
      path < .5
          ? 'Theo dõi cổ tay trong video và tập lại đường đi từ đầu đến cuối.'
          : 'Tập nối các đoạn đường tay liền mạch theo video mẫu.',
    );
  }
  final ratio = number('speedRatio');
  if (number('tempo') != 1 && ratio != null && ratio > 0) {
    final fast = ratio < 1, percent = ((1 / ratio - 1).abs() * 100).round();
    if (percent >= 10) {
      add(
        (1 - (number('tempo') ?? 1)).clamp(.15, 1).toDouble(),
        fast
            ? 'Bạn làm nhanh hơn mẫu khoảng $percent phần trăm; thử chậm lại.'
            : 'Bạn làm chậm hơn mẫu khoảng $percent phần trăm; thử tăng nhịp.',
        fast
            ? 'Giảm tốc độ tay; nhịp hiện nhanh hơn mẫu khoảng $percent phần trăm.'
            : 'Giữ động tác gọn hơn; nhịp hiện chậm hơn mẫu khoảng $percent phần trăm.',
      );
    }
  }
  final start = number('start'), end = number('end');
  if (start != null && start < .75) {
    add(
      1 - start,
      'Nhịp đầu còn khác mẫu; hãy đặt tay ở tư thế bắt đầu rồi mới chuyển động.',
      'Dừng một nhịp ở tư thế mở đầu trong mẫu trước khi thực hiện.',
    );
  }
  if (end != null && end < .75) {
    add(
      1 - end,
      'Nhịp cuối chưa khớp; hãy hoàn thành đường tay và giữ tư thế kết thúc.',
      'Thực hiện hết động tác rồi dừng tay tại tư thế cuối của mẫu.',
    );
  }
  final height = number('heightOffset'), size = number('sizeOffset');
  if (height != null && height.abs() > .25) {
    add(
      .3,
      'Tay đang ${height > 0 ? 'thấp' : 'cao'} hơn vị trí tương đối trong mẫu; hãy đối chiếu vị trí tay so với vai.',
      'Thử đưa tay ${height > 0 ? 'lên' : 'xuống'} nhẹ theo vị trí trong mẫu, không cần đổi tư thế ngồi.',
    );
  }
  if (size != null && size.abs() > .25) {
    add(
      .29,
      'Biên độ tay khác mẫu; hãy đối chiếu khoảng cách tay với thân trên.',
      'Giữ biên độ động tác gần mẫu sau khi đã đặt camera ổn định.',
    );
  }
  candidates.sort((a, b) => b.weakness.compareTo(a.weakness));
  final v = variant % 2;
  final out = [
    candidates.isNotEmpty && candidates.first.weakness > .12
        ? candidates.first.lines[v]
        : [
            'Các thành phần đang gần mẫu; hãy giữ dạng tay và nhịp chuyển động ổn định.',
            'Tiếp tục giữ đường tay liền mạch và kết thúc trọn động tác theo mẫu.',
          ][v],
  ];
  if (previous != null) {
    for (final item in [
      ('handShape', 'dạng tay'),
      ('pathShape', 'đường chuyển động'),
      ('tempo', 'nhịp độ'),
    ]) {
      final now = number(item.$1),
          old = (previous[item.$1] as num?)?.toDouble();
      if (now != null && old != null && now - old > .03) {
        out.add(
          'Tốt hơn lần trước: ${item.$2} tăng ${((now - old) * 100).round()} điểm thành phần.',
        );
        break;
      }
    }
  }
  return out.join(' ');
}
