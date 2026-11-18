import type { ReactNode } from "react";

function Brand() {
  return <a className="brand" href="/">
    {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
    <img src="/website-assets/signvoice-mark.svg" width={33} height={33} alt="" />SignVoice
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
        </nav>
      </div>
    </header>
    <main id={mainId} tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <Brand />
        <p>Tra cứu và học ngôn ngữ ký hiệu.</p>
        <nav className="footer-links" aria-label="Liên kết cuối trang">
          <a href="/tu-dien">Từ điển ký hiệu</a>
          <a href="/privacy">Quyền riêng tư</a>
          <a href="/data-deletion">Xóa dữ liệu</a>
        </nav>
      </div>
    </footer>
  </>;
}
