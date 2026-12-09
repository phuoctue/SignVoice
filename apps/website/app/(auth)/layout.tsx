import type { ReactNode } from "react";
import { DisplaySettings } from "../../components/ui/site-navigation";
import "./auth.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-viewport">
      <div className="auth-backdrop-glow" aria-hidden="true" />
      <a className="skip" href="#noi-dung">Đến nội dung chính</a>
      <header className="site-header auth-header">
        <div className="wrap mast">
          <a className="brand" href="/">
            {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
            <img src="/website-assets/signvoice-mark.svg" width={38} height={38} alt="" />
            <span>SignVoice</span>
          </a>
          <div className="mast-actions">
            <a className="auth-nav-link" href="/tu-dien">Từ điển</a>
            <DisplaySettings />
          </div>
        </div>
      </header>
      {children}
      <footer className="auth-footer">
        <div className="wrap auth-footer-inner">
          <div className="auth-footer-copy">
            <span>SignVoice · Học ngôn ngữ ký hiệu Việt Nam.</span>
            <p className="footer-sources">Nguồn video tham khảo: QIPEDC, KhangCN/Video_VSL (Apache 2.0) và namwu/ViSignLanguage-Video (CC BY 4.0).</p>
          </div>
          <nav className="auth-footer-links" aria-label="Liên kết hỗ trợ">
            <a href="/tu-dien">Từ điển</a>
            <a href="/privacy">Quyền riêng tư</a>
            <a href="/data-deletion">Xóa dữ liệu</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
