import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/l10n/l10n.dart';

void main() {
  final en = lookupAppLocalizations(const Locale('en'));
  final vi = lookupAppLocalizations(const Locale('vi'));
  for (final count in [0, 1, 2]) {
    test('all remaining count messages agree for $count', () {
      expect(
        en.restP0P1WordsPerSessionUpTo10("example", count),
        "example: $count ${count == 1 ? 'word' : 'words'} per session · up to 10 words.",
      );
      expect(
        vi.restP0P1WordsPerSessionUpTo10("example", count),
        "example: $count từ/lượt · tối đa 10 từ.",
      );
      expect(
        en.restP0SentencesDueForReview(count),
        "$count ${count == 1 ? 'sentence' : 'sentences'} due for review",
      );
      expect(
        vi.restP0SentencesDueForReview(count),
        "$count câu đến hạn ôn tập",
      );
      expect(
        en.restP0WordsDueForReview(count),
        "$count ${count == 1 ? 'word' : 'words'} due for review",
      );
      expect(vi.restP0WordsDueForReview(count), "$count từ đến hạn ôn tập");
      expect(
        en.restP0DaysAgo(count),
        "$count ${count == 1 ? 'day' : 'days'} ago",
      );
      expect(vi.restP0DaysAgo(count), "$count ngày trước");
      expect(
        en.restP0P1MilestonesUnlocked("example", count),
        "example/$count ${count == 1 ? 'milestone' : 'milestones'} unlocked",
      );
      expect(
        vi.restP0P1MilestonesUnlocked("example", count),
        "example/$count mốc đã mở",
      );
      expect(
        en.restP0MoreNewRewards(count),
        "$count more new ${count == 1 ? 'reward' : 'rewards'}",
      );
      expect(vi.restP0MoreNewRewards(count), "Còn $count phần thưởng mới");
      expect(
        en.restP0MinutesAgo(count),
        "$count ${count == 1 ? 'minute' : 'minutes'} ago",
      );
      expect(vi.restP0MinutesAgo(count), "$count phút trước");
      expect(
        en.restDeleteAllP0NotificationsThisCannotBeUndone(count),
        "Delete all $count ${count == 1 ? 'notification' : 'notifications'}? This cannot be undone.",
      );
      expect(
        vi.restDeleteAllP0NotificationsThisCannotBeUndone(count),
        "Xóa toàn bộ $count thông báo? Không thể hoàn tác.",
      );
      expect(
        en.restP0P1Characters("example", count),
        "example/$count ${count == 1 ? 'character' : 'characters'}",
      );
      expect(vi.restP0P1Characters("example", count), "example/$count ký tự");
      expect(
        en.restP0SignsP1Saves(count, count),
        "$count ${count == 1 ? 'sign' : 'signs'} · $count ${count == 1 ? 'save' : 'saves'}",
      );
      expect(
        vi.restP0SignsP1Saves(count, count),
        "$count ký hiệu · $count lượt lưu",
      );
      expect(
        en.restP0P1Milestones("example", count),
        "example/$count ${count == 1 ? 'milestone' : 'milestones'}",
      );
      expect(vi.restP0P1Milestones("example", count), "example/$count mốc");
      expect(
        en.restP0P1P2Rewards("example", "example", count),
        "example, example, $count ${count == 1 ? 'reward' : 'rewards'}",
      );
      expect(
        vi.restP0P1P2Rewards("example", "example", count),
        "example, example, $count phần thưởng",
      );
      expect(
        en.restP0HoursAgo(count),
        "$count ${count == 1 ? 'hour' : 'hours'} ago",
      );
      expect(vi.restP0HoursAgo(count), "$count giờ trước");
      expect(
        en.restP0P1P2SignsP3("example", "example", count, "example"),
        "example–example / $count ${count == 1 ? 'sign' : 'signs'}example",
      );
      expect(
        vi.restP0P1P2SignsP3("example", "example", count, "example"),
        "example–example / $count ký hiệuexample",
      );
      expect(
        en.restP0PublicSigns(count),
        "$count public ${count == 1 ? 'sign' : 'signs'}",
      );
      expect(vi.restP0PublicSigns(count), "$count ký hiệu công khai");
      expect(
        en.restThisDeletesAllP0ConversationsInYourAccount(count),
        "This deletes all $count ${count == 1 ? 'conversation' : 'conversations'} in your account, including other pages. This cannot be undone.",
      );
      expect(
        vi.restThisDeletesAllP0ConversationsInYourAccount(count),
        "Thao tác này xóa tất cả $count hội thoại trong tài khoản, kể cả các trang khác. Không thể hoàn tác.",
      );
      expect(
        en.restP0ReachedP1OfP2Milestones("example", "example", count),
        "example, reached example of $count ${count == 1 ? 'milestone' : 'milestones'}",
      );
      expect(
        vi.restP0ReachedP1OfP2Milestones("example", "example", count),
        "example, đã đạt example trên $count mốc",
      );
      expect(
        en.restP0ItemsPageP1P2(count, "example", "example"),
        "$count ${count == 1 ? 'item' : 'items'} · Page example/example",
      );
      expect(
        vi.restP0ItemsPageP1P2(count, "example", "example"),
        "$count mục · Trang example/example",
      );
      expect(
        en.restP0PersonalWordsOnlyYouCanSeeThem(count),
        "$count personal ${count == 1 ? 'word' : 'words'} · only you can see them",
      );
      expect(
        vi.restP0PersonalWordsOnlyYouCanSeeThem(count),
        "$count từ riêng · chỉ bạn nhìn thấy",
      );
      expect(
        en.restP0P1Days("example", count),
        "example–$count ${count == 1 ? 'day' : 'days'}",
      );
      expect(vi.restP0P1Days("example", count), "example–$count ngày");
      expect(
        en.restDeleteAllP0Conversations(count),
        "Delete all $count ${count == 1 ? 'conversation' : 'conversations'}?",
      );
      expect(
        vi.restDeleteAllP0Conversations(count),
        "Xóa toàn bộ $count hội thoại?",
      );
      expect(
        en.restP0P1WordsRemembered("example", count),
        "example/$count ${count == 1 ? 'word' : 'words'} remembered",
      );
      expect(
        vi.restP0P1WordsRemembered("example", count),
        "Đã nhớ example/$count từ",
      );
      expect(
        en.restYouEarnedP0Rewards(count),
        "You earned $count ${count == 1 ? 'reward' : 'rewards'}!",
      );
      expect(
        vi.restYouEarnedP0Rewards(count),
        "Bạn đã nhận $count phần thưởng!",
      );
      expect(
        en.restCompletedP0P1Milestones("example", count),
        "Completed example/$count ${count == 1 ? 'milestone' : 'milestones'}",
      );
      expect(
        vi.restCompletedP0P1Milestones("example", count),
        "Đã hoàn thành example/$count mốc",
      );
      expect(
        en.restLearnNowP0P1Words("example", count),
        "Learn now: example ($count ${count == 1 ? 'word' : 'words'})",
      );
      expect(
        vi.restLearnNowP0P1Words("example", count),
        "Học ngay: example ($count từ)",
      );
      expect(
        en.restAddP0Signs(count),
        "Add $count ${count == 1 ? 'sign' : 'signs'}",
      );
      expect(vi.restAddP0Signs(count), "Thêm $count ký hiệu");
      expect(
        en.restP0SignsP1DueForReview(count, "example"),
        "$count ${count == 1 ? 'sign' : 'signs'} · example due for review",
      );
      expect(
        vi.restP0SignsP1DueForReview(count, "example"),
        "$count ký hiệu · example cần ôn",
      );
      expect(
        en.restReviewP0Sentences(count),
        "Review $count ${count == 1 ? 'sentence' : 'sentences'}",
      );
      expect(vi.restReviewP0Sentences(count), "Ôn $count câu");
      expect(
        en.restP0DaysToGo(count),
        "$count ${count == 1 ? 'day' : 'days'} to go",
      );
      expect(vi.restP0DaysToGo(count), "Còn $count ngày");
      expect(
        en.restYourAccountWillBePermanentlyDeletedOnP0("example", count),
        "Your account will be permanently deleted on example ($count ${count == 1 ? 'day' : 'days'} remaining). You can only view data or cancel the request.",
      );
      expect(
        vi.restYourAccountWillBePermanentlyDeletedOnP0("example", count),
        "Tài khoản sẽ bị xóa vĩnh viễn vào example (còn $count ngày). Tài khoản chỉ có thể xem dữ liệu hoặc hủy yêu cầu.",
      );
      expect(
        en.restP0WordsInProgress(count),
        "$count ${count == 1 ? 'word' : 'words'} in progress",
      );
      expect(vi.restP0WordsInProgress(count), "$count từ đang học");
      expect(
        en.restDeleteP0Conversations(count),
        "Delete $count ${count == 1 ? 'conversation' : 'conversations'}",
      );
      expect(vi.restDeleteP0Conversations(count), "Xóa $count hội thoại");
      expect(
        en.restP0CollectionsLoaded(count),
        "$count ${count == 1 ? 'collection' : 'collections'} loaded",
      );
      expect(vi.restP0CollectionsLoaded(count), "Đã tải $count bộ");
      expect(
        en.restIncludesP0OfYourPersonalWords(count),
        "Includes $count of your personal words",
      );
      expect(
        vi.restIncludesP0OfYourPersonalWords(count),
        "Gồm $count từ riêng của bạn",
      );
      expect(
        en.restP0MoreDaysToEarnP1(count, "example"),
        "$count more ${count == 1 ? 'day' : 'days'} to earn example",
      );
      expect(
        vi.restP0MoreDaysToEarnP1(count, "example"),
        "Còn $count ngày để nhận example",
      );
      expect(
        en.restNextMilestoneInP0Days(count),
        "next milestone in $count ${count == 1 ? 'day' : 'days'}",
      );
      expect(
        vi.restNextMilestoneInP0Days(count),
        "mốc tiếp theo, còn $count ngày",
      );
      expect(
        en.restStreakProgressDays("example", count),
        "example/$count ${count == 1 ? 'day' : 'days'}",
      );
      expect(
        vi.restStreakProgressDays("example", count),
        "example/$count ngày",
      );
    });
  }
}
