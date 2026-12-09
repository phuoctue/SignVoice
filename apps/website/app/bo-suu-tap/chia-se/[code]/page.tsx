import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteFrame } from "../../../../components/ui/site-frame";
import { collectionSharedHref } from "../../../../lib/app-routes";
import { authUrl } from "../../../../lib/auth-rules";
import { isShareCode } from "../../../(app)/app/tu-dien/bo-suu-tap/collection-data";
import { SharedCollection } from "./shared-collection";
import "./shared-collection.css";

// The collection's name stays out of the metadata: people with the link see it, link previews and indexes do not.
export const metadata: Metadata = {
  title: "Bộ sưu tập được chia sẻ | SignVoice",
  description: "Xem bộ sưu tập từ vựng ngôn ngữ ký hiệu được chia sẻ trên SignVoice.",
  robots: { index: false, follow: false },
};

export default async function SharedCollectionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isShareCode(code)) notFound();
  const login = authUrl("login", collectionSharedHref(code));
  return <SiteFrame>
    <div className="wrap shared-public" data-testid="shared-public">
      <nav className="crumb" aria-label="Đường dẫn trang">
        <a href="/tu-dien">Từ điển ký hiệu</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Bộ được chia sẻ</span>
      </nav>
      <SharedCollection code={code} login={login} />
      <div className="notice shared-problem shared-no-script">
        <p>Trang này cần JavaScript để tải bộ sưu tập.</p>
        <a href="/tu-dien">Mở từ điển ký hiệu</a>
      </div>
    </div>
  </SiteFrame>;
}
