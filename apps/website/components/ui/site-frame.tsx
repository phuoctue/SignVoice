import type { ReactNode } from "react";
import { guestEntry, guestLabel } from "./action-link";
import { SiteNavigation, ThemeToggle } from "./site-navigation";

function Brand() {
  return <a className="brand" href="/">
    {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
    <img src="/website-assets/signvoice-mark.svg" width={32} height={32} alt="" /><span>SignVoice</span>
  </a>;
}

export function SiteFrame({ children, current, mainId = "noi-dung" }: {
  children: ReactNode; current?: "home" | "dictionary" | "detail"; mainId?: string;
}) {
  return <>
    <a className="skip" href={`#${mainId}`}>Đến nội dung chính</a>
    <header className="site-header">
      <div className="wrap mast">
        <Brand />
        <SiteNavigation current={current} />
        <div className="mast-actions">
          <ThemeToggle />
          <a className="mast-login" href="/legacy-web#/login">Đăng nhập</a>
        </div>
      </div>
    </header>
    <main id={mainId} tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <div className="footer-brand">
          <Brand />
          <p>Tra cứu từ vựng, quan sát động tác và luyện giao tiếp ngôn ngữ ký hiệu Việt Nam.</p>
        </div>
        <nav className="footer-links" aria-label="Liên kết cuối trang">
          <div>
            <h2>Khám phá</h2>
            <a href="/tu-dien">Từ điển ký hiệu</a>
            <a href="/#cach-bat-dau">Cách bắt đầu</a>
            <a href={guestEntry}>{guestLabel}</a>
          </div>
          <div>
            <h2>Hỗ trợ &amp; dữ liệu</h2>
            <a href="/#hoi-dap">Câu hỏi thường gặp</a>
            <a href="/privacy">Quyền riêng tư và liên hệ</a>
            <a href="/data-deletion">Xóa dữ liệu</a>
          </div>
        </nav>
      </div>
      <div className="wrap footer-bottom">
        <p>SignVoice · Học ngôn ngữ ký hiệu Việt Nam.</p>
        <p className="footer-sources">Nguồn video tham khảo: QIPEDC, KhangCN/Video_VSL (Apache 2.0) và namwu/ViSignLanguage-Video (CC BY 4.0).</p>
      </div>
    </footer>
  </>;
}
