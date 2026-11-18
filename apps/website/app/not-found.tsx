import { ActionLink } from "../components/ui/action-link";
import { SiteFrame } from "../components/ui/site-frame";

export default function MissingPage() {
  return <SiteFrame>
    <section className="wrap band">
      <h1>Không tìm thấy trang</h1>
      <div className="actions">
        <ActionLink href="/" primary>Về trang chủ</ActionLink><ActionLink href="/tu-dien">Tra từ điển</ActionLink>
      </div>
    </section>
  </SiteFrame>;
}
