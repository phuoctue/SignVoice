typedef LearningJson = Map<String, dynamic>;

class AdminLearningPage<T> {
  const AdminLearningPage(this.items, this.total);
  final List<T> items;
  final int total;
}

class AdminLearningOverview {
  const AdminLearningOverview({
    required this.learners,
    required this.activeLast7Days,
    required this.wordsRemembered,
    required this.cameraPassRate,
    required this.topTopics,
    this.cameraNoCamera = 0,
    this.cameraPermissionDenied = 0,
  });
  factory AdminLearningOverview.fromJson(
    LearningJson json,
  ) => AdminLearningOverview(
    learners: (json['learners'] as num).toInt(),
    activeLast7Days: (json['activeLast7Days'] as num).toInt(),
    wordsRemembered: (json['wordsRemembered'] as num).toInt(),
    cameraPassRate: (json['cameraPassRate'] as num).toDouble(),
    cameraNoCamera:
        ((json['cameraNotApplicable'] as Map?)?['NO_CAMERA'] as num?)
            ?.toInt() ??
        0,
    cameraPermissionDenied:
        ((json['cameraNotApplicable'] as Map?)?['PERMISSION_DENIED'] as num?)
            ?.toInt() ??
        0,
    topTopics: (json['topTopics'] as List)
        .map(
          (row) =>
              AdminLearningTopTopic.fromJson(Map<String, dynamic>.from(row)),
        )
        .toList(),
  );
  final int learners, activeLast7Days, wordsRemembered;
  final double cameraPassRate;
  final int cameraNoCamera, cameraPermissionDenied;
  final List<AdminLearningTopTopic> topTopics;
}

class AdminLearningTopTopic {
  const AdminLearningTopTopic(
    this.id,
    this.title,
    this.learners,
    this.completionRate,
  );
  factory AdminLearningTopTopic.fromJson(LearningJson json) =>
      AdminLearningTopTopic(
        json['topicId'] as String,
        json['title'] as String,
        (json['learners'] as num).toInt(),
        (json['completionRate'] as num).toDouble(),
      );
  final String id, title;
  final int learners;
  final double completionRate;
}

class AdminLearningTopic {
  const AdminLearningTopic({
    required this.id,
    required this.title,
    required this.description,
    required this.wordCount,
    required this.learners,
    required this.completionRate,
    required this.status,
    required this.order,
  });
  factory AdminLearningTopic.fromJson(LearningJson json) => AdminLearningTopic(
    id: json['id'] as String,
    title: json['title'] as String,
    description: json['description'] as String? ?? '',
    wordCount: (json['wordCount'] as num).toInt(),
    learners: (json['learners'] as num).toInt(),
    completionRate: (json['completionRate'] as num).toDouble(),
    status: json['status'] as String,
    order: (json['order'] as num).toInt(),
  );
  final String id, title, description, status;
  final int wordCount, learners, order;
  final double completionRate;
  bool get visible => status == 'PUBLISHED';
  AdminLearningTopic changed({
    String? title,
    String? description,
    String? status,
    int? order,
  }) => AdminLearningTopic(
    id: id,
    title: title ?? this.title,
    description: description ?? this.description,
    wordCount: wordCount,
    learners: learners,
    completionRate: completionRate,
    status: status ?? this.status,
    order: order ?? this.order,
  );
}

class AdminLearningLearner {
  const AdminLearningLearner({
    required this.userId,
    required this.displayName,
    this.email,
    this.emailMasked = false,
    required this.wordsRemembered,
    required this.streak,
    this.lastActiveAt,
    required this.topicsCompleted,
  });
  factory AdminLearningLearner.fromJson(LearningJson json) =>
      AdminLearningLearner(
        userId: json['userId'] as String,
        displayName: json['displayName'] as String,
        email: json['email'] as String?,
        emailMasked: json['emailMasked'] == true,
        wordsRemembered: (json['wordsRemembered'] as num).toInt(),
        streak: (json['streak'] as num).toInt(),
        topicsCompleted: (json['topicsCompleted'] as num).toInt(),
        lastActiveAt: DateTime.tryParse(json['lastActiveAt'] as String? ?? ''),
      );
  final String userId, displayName;
  final String? email;
  final bool emailMasked;
  final int wordsRemembered, streak, topicsCompleted;
  final DateTime? lastActiveAt;
}

class AdminLearningProgress {
  const AdminLearningProgress({
    required this.topicId,
    required this.title,
    required this.wordCount,
    required this.remembered,
    required this.progress,
    required this.status,
  });
  factory AdminLearningProgress.fromJson(LearningJson json) =>
      AdminLearningProgress(
        topicId: json['topicId'] as String,
        title: json['title'] as String,
        wordCount: (json['wordCount'] as num).toInt(),
        remembered: (json['remembered'] as num).toInt(),
        progress: (json['progress'] as num).toDouble(),
        status: json['status'] as String,
      );
  final String topicId, title, status;
  final int wordCount, remembered;
  final double progress;
}

class AdminLearningDetail {
  const AdminLearningDetail(this.learner, this.topics);
  factory AdminLearningDetail.fromJson(
    LearningJson json,
  ) => AdminLearningDetail(
    AdminLearningLearner.fromJson(Map<String, dynamic>.from(json['learner'])),
    (json['topics'] as List)
        .map(
          (row) =>
              AdminLearningProgress.fromJson(Map<String, dynamic>.from(row)),
        )
        .toList(),
  );
  final AdminLearningLearner learner;
  final List<AdminLearningProgress> topics;
}
