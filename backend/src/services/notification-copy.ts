/** Render once at creation; stored notifications remain in their original language. */
export function notificationCopy(language?: string) {
  const en = language === 'en';
  return {
    assignment: (kind: 'ASSIGNMENT_NUDGE' | 'ASSIGNMENT_DUE', title: string) => ({
      title: kind === 'ASSIGNMENT_DUE' ? (en ? 'Assignment due soon' : 'Bài tập sắp đến hạn') : (en ? 'Assignment reminder' : 'Nhắc làm bài tập'),
      body: en ? `Continue your assignment: ${title}` : `Tiếp tục bài tập: ${title}`,
    }),
    reminder: {title: en ? 'Time to learn signs' : 'Đến giờ học ký hiệu',
      body: en ? 'Take a few minutes to learn and review signs with SignVoice.' : 'Dành vài phút học và ôn lại ký hiệu cùng SignVoice nhé.'},
    test: {title: en ? 'SignVoice notification test' : 'Kiểm tra thông báo SignVoice',
      body: en ? 'This is a test notification. You can find it in your notification inbox.' : 'Đây là thông báo kiểm tra. Bạn có thể xem lại trong mục chuông.'},
    newWords: (count: number) => ({title: en ? 'New signs available' : 'Có ký hiệu mới',
      body: en ? `${count} new ${count === 1 ? 'word' : 'words'} in the dictionary ${count === 1 ? 'is' : 'are'} waiting for you to explore.` : `${count} từ mới trong từ điển đang chờ bạn khám phá.`}),
    review: (count: number) => ({title: en ? 'Time to review' : 'Đến lúc ôn lại',
      body: en ? `You have ${count} ${count === 1 ? 'word' : 'words'} to review. Strengthen the signs you have learned.` : `Bạn có ${count} từ cần ôn tập. Cùng củng cố ký hiệu đã học nhé.`}),
    reward: (days: number, name: string, message: string) => ({title: en ? 'You received a new reward' : 'Bạn nhận được phần thưởng mới',
      // Reward names/messages are editorial data without an English translation field.
      body: en ? `You reached a ${days}-day streak and received ${name}.` : message || `Bạn đạt chuỗi ${days} ngày - nhận ${name}.`}),
  };
}
