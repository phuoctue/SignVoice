import { ActionLink } from "../../../components/ui/action-link";
import { SiteFrame } from "../../../components/ui/site-frame";

export default function MissingSign() {
  return <SiteFrame current="detail">
    <section className="wrap band">
      <h1>Không tìm thấy ký hiệu</h1>
      <p className="intro">Mục từ có thể đã được chuyển hoặc không còn công khai.</p>
      <div className="actions"><ActionLink href="/tu-dien">Quay lại từ điển</ActionLink></div>
    </section>
  </SiteFrame>;
}
