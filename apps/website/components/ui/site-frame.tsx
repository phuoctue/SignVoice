import type { ReactNode } from "react";
import { ThemeSelect } from "./theme-select";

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
        <nav aria-label="Điều hướng chính">
          <a href="/" aria-current={current === "home" ? "page" : undefined}>Giới thiệu</a>
          <a href="/tu-dien" className={current === "detail" ? "section-current" : undefined}
            aria-current={current === "dictionary" ? "page" : undefined}>Từ điển</a>
          <a className="mast-try" href="/legacy-web#/home">Dùng thử</a>
        </nav>
        <ThemeSelect />
      </div>
    </header>
    <main id={mainId} tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <div><Brand /><p>Tra cứu và học ngôn ngữ ký hiệu.</p>
          {current === "home" && <p className="image-credit">Nguồn hình ảnh · Ảnh giao diện SignVoice và hình minh họa tạo bằng AI.</p>}</div>
        <nav className="footer-links" aria-label="Liên kết cuối trang">
          <div><h2>Khám phá</h2><a href="/tu-dien">Từ điển ký hiệu</a>
            <a href="/#cach-bat-dau">Cách bắt đầu</a><a href="/legacy-web#/home">Dùng thử SignVoice</a></div>
          <div><h2>Hỗ trợ và dữ liệu</h2><a href="/#hoi-dap">Câu hỏi thường gặp</a>
            <a href="/privacy">Quyền riêng tư và liên hệ</a><a href="/data-deletion">Xóa dữ liệu</a></div>
        </nav>
      </div>
    </footer>
  </>;
}
