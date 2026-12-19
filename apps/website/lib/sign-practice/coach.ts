import type { AttemptComponents } from "./types.ts";
export interface CoachMeasurements {
 components?: Partial<AttemptComponents>;
 previousComponents?: Partial<AttemptComponents>;
 adviceVariant?: number;
 reasons?: readonly string[];
}
/** Variant comes from the per-sign attempt counter, never randomness or the score. */
export function componentAdvice(m: CoachMeasurements): string[] {
 const c=m.components;if(!c || Object.keys(c).length===0)return [];
 const v=(m.adviceVariant??0)%2;
 const candidates: {weakness:number;lines:[string,string]}[]=[];
 const add=(weakness:number,a:string,b:string)=>candidates.push({weakness,lines:[a,b]});
 if(c.missingHand){const hand=c.missingHand==='left'?'Tay trái':'Tay phải';const fix=`${hand} chưa vào đủ khung camera: đưa cả hai tay vào khung camera; ngồi lùi ra để thấy cả hai tay.`;add(2,`${fix} Chưa đủ bằng chứng để đạt 50%.`,`${fix} Giữ tay này rõ suốt động tác để đủ bằng chứng đạt 50%.`);}
 if(c.lighting!==undefined&&c.lighting<.5)add(1.9,'Ánh sáng thấp; hãy thêm nguồn sáng phía trước camera.','Quay mặt về nguồn sáng để camera thấy rõ các ngón tay.');
 if(m.reasons?.includes('LOW_LIGHT'))add(1.9,'Ánh sáng thấp; hãy thêm nguồn sáng phía trước camera.','Quay mặt về nguồn sáng để camera thấy rõ các ngón tay.');
 if(c.visibility!==undefined&&c.visibility<.8)add(1.5,`Camera thấy tay trong ${Math.round(c.visibility*100)} phần trăm đoạn mẫu cần tay; hãy tránh che khuất.`,`Giữ tay rõ trong toàn bộ động tác; độ thấy tay hiện là ${Math.round(c.visibility*100)} phần trăm.`);
 if(c.handShape!==undefined)add(1-c.handShape,c.handShape<.5?'Dạng tay còn khác mẫu nhiều; hãy dừng ở tư thế chính và đối chiếu các ngón.':'Dạng tay gần mẫu; hãy chỉnh độ mở và co của các ngón ở tư thế chính.',c.handShape<.5?'Tập riêng tư thế bàn tay trước, rồi ghép vào chuyển động theo mẫu.':'Quan sát kỹ cấu hình ngón trong mẫu rồi giữ dạng tay đó khi di chuyển.');
 if(c.pathShape!==undefined)add(1-c.pathShape,c.pathShape<.5?'Đường tay đi còn khác mẫu nhiều; hãy tập chậm từng hướng chuyển động.':'Đường chuyển động gần mẫu; hãy giữ đúng hướng và độ cong của đường tay.',c.pathShape<.5?'Theo dõi cổ tay trong video và tập lại đường đi từ đầu đến cuối.':'Tập nối các đoạn đường tay liền mạch theo video mẫu.');
 if(c.tempo!==1&&c.speedRatio!==undefined&&c.speedRatio>0){
  const fast=c.speedRatio<1,percent=Math.round(Math.abs(1/c.speedRatio-1)*100);
  if(percent>=10)add(Math.max(.15,1-(c.tempo??1)),fast?`Bạn làm nhanh hơn mẫu khoảng ${percent} phần trăm; thử chậm lại.`:`Bạn làm chậm hơn mẫu khoảng ${percent} phần trăm; thử tăng nhịp.`,fast?`Giảm tốc độ tay; nhịp hiện nhanh hơn mẫu khoảng ${percent} phần trăm.`:`Giữ động tác gọn hơn; nhịp hiện chậm hơn mẫu khoảng ${percent} phần trăm.`);
 }
 if(c.start!==undefined&&c.start<.75)add(1-c.start,'Nhịp đầu còn khác mẫu; hãy đặt tay ở tư thế bắt đầu rồi mới chuyển động.','Dừng một nhịp ở tư thế mở đầu trong mẫu trước khi thực hiện.');
 if(c.end!==undefined&&c.end<.75)add(1-c.end,'Nhịp cuối chưa khớp; hãy hoàn thành đường tay và giữ tư thế kết thúc.','Thực hiện hết động tác rồi dừng tay tại tư thế cuối của mẫu.');
 if(c.heightOffset!==undefined&&Math.abs(c.heightOffset)>.25)add(.3,`Tay đang ${c.heightOffset>0?'thấp':'cao'} hơn vị trí tương đối trong mẫu; hãy đối chiếu vị trí tay so với vai.`,`Thử đưa tay ${c.heightOffset>0?'lên':'xuống'} nhẹ theo vị trí trong mẫu, không cần đổi tư thế ngồi.`);
 if(c.sizeOffset!==undefined&&Math.abs(c.sizeOffset)>.25)add(.29,'Biên độ tay khác mẫu; hãy đối chiếu khoảng cách tay với thân trên.','Giữ biên độ động tác gần mẫu sau khi đã đặt camera ổn định.');
 candidates.sort((a,b)=>b.weakness-a.weakness);
 const out=[candidates.length&&candidates[0].weakness>.12?candidates[0].lines[v]:['Các thành phần đang gần mẫu; hãy giữ dạng tay và nhịp chuyển động ổn định.','Tiếp tục giữ đường tay liền mạch và kết thúc trọn động tác theo mẫu.'][v]];
 const previous=m.previousComponents;
 if(previous)for(const [key,label] of [['handShape','dạng tay'],['pathShape','đường chuyển động'],['tempo','nhịp độ']] as const){
  if(c[key]!==undefined&&previous[key]!==undefined&&c[key]-previous[key]>.03){out.push(`Tốt hơn lần trước: ${label} tăng ${Math.round((c[key]-previous[key])*100)} điểm thành phần.`);break;}
 }
 return out;
}
