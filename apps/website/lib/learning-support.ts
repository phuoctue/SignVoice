import { componentAdvice, type CoachMeasurements } from "./sign-practice/coach.ts";
import type { SessionRequest } from "./camera-practice-api.ts";
export type SupportAnswer = { text: string; source: "ai" | "rules" };
export const tutorQuestions = [
	{ id: "difference", label: "Khác từ cùng chủ đề chỗ nào?" },
	{ id: "example", label: "Cho ví dụ câu dùng từ này" },
	{ id: "memory", label: "Mẹo nhớ ký hiệu này" },
	{ id: "usage", label: "Từ này dùng khi nào?" },
 { id: "related", label: "Từ trái nghĩa hoặc gần nghĩa?" },
 { id: "quick", label: "Ghi nhớ trong 30 giây bằng cách nào?" },
] as const;
export function decodeSupport(value: unknown): SupportAnswer | undefined {
	if (!value || typeof value !== "object") return;
	const v = value as Record<string, unknown>;
	if (
		typeof v.text !== "string" ||
		!v.text.trim() ||
		v.text.length > 540 ||
		!["ai", "rules"].includes(String(v.source))
	)
		return;
	return { text: v.text, source: v.source as "ai" | "rules" };
}
/** `translate` maps the Vietnamese rule text to the active language; the default keeps it unchanged. */
export function supportFallback(reasons: readonly string[], measurements: CoachMeasurements = {}, translate: (text: string) => string = text => text): SupportAnswer {
	const measured = componentAdvice({...measurements,reasons});
	if(measured.length)return {text:measured.map(translate).join(" "),source:"rules"};
	const text = reasons.includes("LOW_FPS")
		? "Tốc độ khung hình thấp; hãy đóng bớt ứng dụng và tăng ánh sáng phía trước."
		: reasons.some((r) =>
					["HAND_GAP", "OUT_OF_FRAME", "HAND_COVERAGE", "NO_HANDS"].includes(r),
				)
			? "Hãy giữ tay trong khung hình suốt động tác rồi thử lại."
			: reasons.includes("MISSING_PHASE")
				? "Hãy xem lại nhịp đầu và cuối trong video mẫu rồi thực hiện trọn động tác."
				: "Hãy xem lại video mẫu ở tốc độ chậm rồi thử lại.";
	return { text: translate(text), source: "rules" };
}
export function requestSupport(
	request: SessionRequest,
	path: string,
	body: Record<string, unknown>,
	signal: AbortSignal,
) {
	return request(`/api/v1/learning/support/${path}`, decodeSupport, {
		method: "POST",
		body,
		signal,
	});
}

export type TutorDictionary = {word?:string;topic?:string;siblings?:readonly {word:string;definition:string}[]};
export function tutorFallback(suggested:unknown,definition='',example='',context:TutorDictionary={},question='',L:(text:string)=>string=text=>text):SupportAnswer {
 const brief=(s:string)=>s.trim().split(/[.!?…]/u)[0].slice(0,100);
 const word=brief(context.word||'từ này'),meaning=brief(definition),topic=brief(context.topic||'');
 const usage=L(meaning?`“${word}” dùng với nghĩa: ${meaning}.`:'Từ điển chưa có nghĩa sử dụng; hãy xem video mẫu và hỏi giáo viên về ngữ cảnh.');
 let text='';
 if(suggested==='difference')text=context.siblings?.length?[usage,...context.siblings.slice(0,2).map(v=>L(`“${brief(v.word)}”: ${brief(v.definition)||'chưa lưu nghĩa'}.`))].join(' '):L('Chưa có thông tin về nghĩa của từ cùng chủ đề để so sánh.')+' '+usage;
 else if(suggested==='example')text=example.trim()||L(meaning?`Từ điển chưa lưu câu ví dụ. Để luyện nghĩa, hãy hoàn thành câu: “${word}” có nghĩa là ${meaning}.`:'Chưa có câu ví dụ hoặc nghĩa để dựng câu; hãy hỏi giáo viên một câu đúng ngữ cảnh.');
 else if(suggested==='memory')text=L(`Gắn “${word}” với ${topic?'chủ đề '+topic:'một tình huống quen thuộc'}. ${meaning?'Tự nhắc: '+meaning+'. ':''}Xem mẫu, luyện với camera rồi ôn lại vào ngày mai.`);
 else if(suggested==='related')text=L(`Chưa có dữ liệu từ trái nghĩa hoặc gần nghĩa của “${word}”. Hãy đối chiếu nghĩa trong chủ đề${topic?' '+topic:''}; cùng chủ đề không có nghĩa là đồng nghĩa.`);
 else if(suggested==='quick')text=L(`Trong 30 giây: đọc nghĩa của “${word}” (10 giây), xem video mẫu (10 giây), che mẫu và tự nhớ lại (10 giây). Ôn lại vào ngày mai.`);
 else if(question){
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();
  const tokens=normalize(question).split(/\W+/).filter(t=>t.length>2);
  const rows=[{word,definition},...(context.siblings||[])].filter(r=>tokens.some(t=>normalize(r.word+' '+r.definition).includes(t)));
  text=rows.length?rows.slice(0,2).map(r=>L(`“${brief(r.word)}”: ${brief(r.definition)||'chưa lưu nghĩa'}.`)).join(' '):L('Chưa tìm thấy dữ liệu khớp câu hỏi.')+' '+usage;
 }else text=usage;
 return {text:text.slice(0,540),source:'rules'};
}
