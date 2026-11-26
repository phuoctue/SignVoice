import type { LibraryEntry } from "./library.ts";

export type StudyWord = LibraryEntry & { stage: "LEARNING" | "REMEMBERED" | "REVIEW" };

export function studyQuestions(words: readonly StudyWord[]) {
  const videos = words.filter((word) => word.videoPath);
  // One video cannot represent two different choices in the same question.
  const unique = videos.filter((word, index) => videos.findIndex((other) => other.videoPath === word.videoPath) === index);
  if (unique.length < 2) return [];
  return unique.slice(0, 5).map((target, index) => {
    const others = unique.filter((word) => word.id !== target.id).slice(0, 3);
    const choices = [...others];
    choices.splice((index + 1) % (others.length + 1), 0, target);
    return { target, choices };
  });
}

export function firstStudyWord(words: readonly StudyWord[]) {
  return words.find((word) => word.stage === "LEARNING")?.id ?? words[0]?.id ?? "";
}

export function isStudyWordOpen(words: readonly StudyWord[], index: number) {
  return index >= 0 && index < words.length && (words[index].stage !== "LEARNING" || words.slice(0, index).every((word) => word.stage !== "LEARNING"));
}

export function lessonCopy(word: StudyWord) {
  return {
    objective: `Nhận biết và tự thực hiện ký hiệu “${word.word}” theo video mẫu; phối hợp hình tay, vị trí, chuyển động và biểu cảm khi sử dụng trong chủ đề ${word.categoryName}.`,
    application: `Vận dụng ký hiệu “${word.word}” khi trao đổi về ${word.categoryName.toLocaleLowerCase("vi")} với người sử dụng ngôn ngữ ký hiệu.${word.usageExample ? ` Tình huống áp dụng: ${word.usageExample}` : " Khi trò chuyện, chọn tình huống phù hợp với nghĩa của ký hiệu và kết hợp hướng nhìn, biểu cảm theo mẫu để người đối diện hiểu rõ ý bạn."}`,
    // The API supplies free-form notes, not verified movement steps. Do not invent hand positions from the Vietnamese word.
    steps: [
      { title: "Quan sát toàn bộ mẫu", text: `Xem hết video “${word.word}” một lần. Chú ý người làm mẫu dùng một hay hai tay và biểu cảm đi kèm.` },
      { title: "Làm theo tư thế bắt đầu", text: "Dừng video ở đầu ký hiệu. Đặt tay theo mẫu, đối chiếu hình dạng các ngón tay, hướng lòng bàn tay và vị trí tay so với cơ thể." },
      { title: "Tập chuyển động từng đoạn", text: "Phát chậm từng đoạn, dừng lại và làm theo đúng hướng di chuyển, điểm chạm và số lần lặp xuất hiện trong video. Sau đó nối các đoạn lại." },
      { title: "Kết hợp biểu cảm và kiểm tra lại", text: `Thực hiện trọn ký hiệu “${word.word}” cùng nét mặt và hướng nhìn của người làm mẫu. Xem lại video để đối chiếu, rồi tập lại phần chưa giống.` },
    ],
  };
}
