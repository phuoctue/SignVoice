import type { ReactNode } from "react";
import { guestEntry, guestLabel } from "./action-link";
import { LandingNavigation, ThemeToggle } from "./site-navigation";

function Brand() {
  return <a className="brand" href="/">
    {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
    <img src="/website-assets/signvoice-mark.svg" width={33} height={33} alt="" /><span>SignVoice</span>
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
        {current === "home" && <LandingNavigation />}
        <nav aria-label="Điều hướng chính" className="mast-actions">
          {current !== "home" && <a className="mast-home" href="/">Giới thiệu</a>}
          <a href="/tu-dien"
            className={`mast-dictionary${current === "detail" ? " section-current" : ""}`}
            aria-current={current === "dictionary" ? "page" : undefined}>Từ điển</a>
          <ThemeToggle />
          <a className="mast-login" href="/legacy-web#/login">Đăng nhập</a>
        </nav>
      </div>
    </header>
    <main id={mainId} tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <div><Brand /><p>Tra cứu và học ngôn ngữ ký hiệu Việt Nam.</p>
          {current === "home" && <p className="image-credit">Nguồn hình ảnh · Hình minh họa tạo bằng AI và ảnh mẫu từ điển ký hiệu.</p>}</div>
        <nav className="footer-links" aria-label="Liên kết cuối trang">
          <div><h2>Khám phá</h2><a href="/tu-dien">Từ điển ký hiệu</a>
            <a href="/#cach-bat-dau">Cách bắt đầu</a><a href={guestEntry}>{guestLabel}</a></div>
          <div><h2>Hỗ trợ và dữ liệu</h2><a href="/#hoi-dap">Câu hỏi thường gặp</a>
            <a href="/privacy">Quyền riêng tư và liên hệ</a><a href="/data-deletion">Xóa dữ liệu</a></div>
        </nav>
      </div>
    </footer>
  </>;
}
