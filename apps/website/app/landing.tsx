import type { PublicDictionaryEntry } from "@signvoice/api-client";
import type { ReactNode } from "react";
import { ActionLink, androidApkLabel, androidApkUrl, guestEntry, guestLabel } from "../components/ui/action-link";
import { EntryArtwork, EntryCards } from "../components/ui/entry-cards";
import { Arrow, Icon } from "../components/ui/icon";
import { entryDescription } from "../lib/dictionary-query";
import { HandDemo, SignSimulationSvg } from "./hand-demo";
import { LandingMotion } from "./landing-motion";
import "./landing.css";

const strip = ["Tra cứu", "Quan sát", "Luyện tập", "Giao tiếp", "Từ điển ký hiệu"];

const useCases = [
  ["Người mới học", "Tự tra và tập từng động tác"],
  ["Người thân", "Giao tiếp hằng ngày tại nhà"],
  ["Giáo viên", "Minh họa từ vựng trên lớp"],
] as const;

const questions: [string, ReactNode][] = [
  ["Tra từ điển có cần đăng nhập không?", "Bạn có thể tìm và đọc các mục từ công khai mà không cần tài khoản."],
  ["Làm sao để dùng thử bằng tài khoản khách?", <>Chọn <a href={guestEntry} style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>{guestLabel}</a> để mở trang đăng nhập, bấm “Khám phá bản dùng thử” rồi đọc và xác nhận điều kiện dùng thử. Phiên khách kéo dài 10 phút kể từ lúc xác nhận.</>],
  ["Khi nào ứng dụng dùng camera?", "Ứng dụng chỉ yêu cầu quyền camera khi bạn mở công cụ nhận diện. Bạn vẫn có thể đọc từ điển nếu từ chối cấp quyền."],
  ["Tôi có thể học khi mất mạng không?", "Bạn có thể xem lại nội dung đã lưu trong bộ nhớ đệm ở những màn hình có hỗ trợ. Tra cứu mục từ mới và nhận diện qua máy chủ cần kết nối mạng."],
];

function DictionaryMockup({ topics }: { topics?: number }) {
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-dict">
      <div className="mockup-dict-search">
        <Icon name="search" />
        <span>Tìm ký hiệu: xin chào...</span>
        <span className="mockup-dict-kbd">{topics ? `${topics} chủ đề` : "Theo chủ đề"}</span>
      </div>
      <div className="mockup-dict-chips">
        <span className="mockup-chip is-active">Giao tiếp</span>
        <span className="mockup-chip">Gia đình</span>
        <span className="mockup-chip">Trường học</span>
      </div>
      <div className="mockup-dict-cards">
        {[["Xin chào", "Giao tiếp"], ["Cảm ơn", "Giao tiếp"], ["Tạm biệt", "Giao tiếp"]].map(([word, topic]) => (
          <div className="mockup-dict-card" key={word}>
            <div className="mockup-dict-thumb"><Icon name="play" /></div>
            <div className="mockup-dict-meta">
              <strong>{word}</strong>
              <span>{topic} · Video</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>;
}

function CameraMockup() {
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-camera">
      <div className="mockup-bar">
        <span className="mockup-status"><i /> Camera · Sẵn sàng</span>
        <span className="mockup-conf">
          <span>Xin chào</span>
          <span className="mockup-conf-values">
            <span>88%</span><span>92%</span><span>96%</span>
          </span>
          <span className="mockup-demo-tag">Minh họa</span>
        </span>
      </div>
      <div className="mockup-viewport">
        <span className="mockup-corner tl" /><span className="mockup-corner tr" />
        <span className="mockup-corner bl" /><span className="mockup-corner br" />
        <div className="mockup-scanline" />
        <SignSimulationSvg className="mockup-hand" viewBox="16 14 328 242" />
      </div>
      <div className="mockup-meter"><span /></div>
    </div>
  </div>;
}

function QuizMockup() {
  return <div className="feature-art feature-mockup" aria-hidden="true">
    <div className="feature-mockup-inner mockup-quiz">
      <div className="mockup-bar">
        <span className="mockup-quiz-title">Ký hiệu này có nghĩa là gì?</span>
        <span className="mockup-quiz-pass">Chính xác</span>
      </div>
      <div className="mockup-quiz-body">
        <div className="mockup-quiz-preview">
          <div className="mockup-quiz-sim-box">
            <SignSimulationSvg className="mockup-quiz-sim" viewBox="24 16 312 238" />
          </div>
        </div>
        <div className="mockup-quiz-options">
          <div className="mockup-option mockup-option-first"><span>A. Cảm ơn</span></div>
          <div className="mockup-option mockup-option-answer">
            <span>B. Xin chào</span>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-6.5" />
            </svg>
          </div>
          <div className="mockup-option"><span>C. Tạm biệt</span></div>
        </div>
      </div>
    </div>
  </div>;
}

function LandingActions({ hero = false }: { hero?: boolean }) {
  return <div className="actions">
    {hero
      ? <ActionLink href={androidApkUrl} primary arrow="down" external label={`${androidApkLabel} (tệp APK)`}>{androidApkLabel}</ActionLink>
      : <ActionLink href={guestEntry} primary arrow="out">{guestLabel}</ActionLink>}
    <ActionLink href="/tu-dien">Tra từ điển</ActionLink>
  </div>;
}

function ProofCount({ value, fallback }: { value?: number; fallback: string }) {
  if (value === undefined) return <strong>{fallback}</strong>;
  const text = value.toLocaleString("vi-VN");
  return <strong><span className="sr-only">{text}</span><span data-count={value} aria-hidden="true">{text}</span></strong>;
}

export function Landing({ samples, total, topics, greeting, observe }: {
  samples: PublicDictionaryEntry[] | null; total?: number; topics?: number; greeting?: PublicDictionaryEntry; observe?: PublicDictionaryEntry;
}) {
  const sample = [observe, ...(samples ?? []).filter(entry => entry.word.toLocaleLowerCase("vi") !== "xin chào"), greeting, ...(samples ?? [])]
    .find(entry => entry?.videoPath && (entry.posterPath || entry.imagePaths[0]));
  const quickEntry = greeting ?? samples?.[0];

  return <>
    <section className="hero" id="gioi-thieu" aria-labelledby="hero-title" tabIndex={-1}>
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-grid" aria-hidden="true" />
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true" /> Ngôn ngữ ký hiệu Việt Nam</p>
          <h1 id="hero-title"><span className="hero-line"><span>Hiểu nhau hơn</span></span>{" "}
            <span className="hero-line hero-accent"><span>từ một ký hiệu.</span></span></h1>
          <p className="intro">Tra từ, xem video mẫu và luyện giao tiếp ngôn ngữ ký hiệu Việt Nam cho người mới học, người thân và giáo viên.</p>
          <LandingActions hero />
        </div>

        <div className="hero-stage">
          <div className="stage-chrome" aria-hidden="true">
            <div className="stage-dots"><i /><i /><i /></div>
            <span className="stage-title">SignVoice · Học và tra cứu</span>
            <span className="stage-badge">Minh họa</span>
          </div>
          <div className="stage-grid">
            <div className="demo-slot"><HandDemo /></div>
            <div className="stage-side">
              <div className="stage-card stage-recognition" aria-hidden="true">
                <div className="stage-card-head">
                  <span className="mockup-status"><i /> Nhận diện ký hiệu</span>
                  <span className="stage-demo-pill">Minh họa</span>
                </div>
                <div className="stage-rec-row">
                  <strong>Xin chào</strong>
                  <span className="stage-score">96%</span>
                </div>
                <div className="mockup-meter"><span /></div>
                <p className="stage-note">Khớp 21 điểm bàn tay qua camera · Giá trị minh họa</p>
              </div>
              <div className="stage-card stage-quick-dict">
                <div className="stage-card-head">
                  <span className="stage-card-label">Tra nhanh từ điển</span>
                  <span className="stage-topic-pill">{quickEntry?.category.name ?? "Giao tiếp"}</span>
                </div>
                <div className="stage-dict-entry">
                  <strong>{quickEntry?.word ?? "Xin chào"}</strong>
                  <p>{quickEntry ? entryDescription(quickEntry) : "Mở kho từ điển công khai để xem video mẫu."}</p>
                </div>
                <div className="stage-dict-links">
                  <a href={quickEntry ? `/tu-dien/${quickEntry.id}` : "/tu-dien"}>
                    Xem ký hiệu <span aria-hidden="true"><Arrow name="out" /></span>
                  </a>
                  <a href="/tu-dien?search=c%E1%BA%A3m+%C6%A1n">Cảm ơn</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div className="wrap proof-wrap">
      <ul className="proof" aria-label="Từ điển và phiên dùng thử" data-reveal-group>
        <li><Icon name="book" /><div><ProofCount value={total} fallback="Từ điển mở" /><p>{total === undefined ? "Tra cứu công khai" : "Ký hiệu công khai"}</p></div></li>
        <li><Icon name="layers" /><div><ProofCount value={topics} fallback="Theo chủ đề" /><p>{topics === undefined ? "Duyệt theo nhóm từ" : "Chủ đề tra cứu"}</p></div></li>
        <li><Icon name="clock" /><div><strong>10 phút</strong><p>Dùng thử, không cần đăng ký</p></div></li>
      </ul>
    </div>

    <div className="motion-strip">
      <div className="motion-strip-window"><div className="motion-strip-track">
        <div className="motion-strip-group">{strip.map(word => <span key={word}>{word}</span>)}</div>
        <div className="motion-strip-group" aria-hidden="true">{strip.map(word => <span key={word}>{word}</span>)}</div>
      </div></div>
      <label className="motion-strip-pause">
        <input type="checkbox" className="sr-only" aria-label="Tạm dừng chuyển động lặp" />
        <span className="strip-pause-icon" aria-hidden="true" />
        <Icon name="play" />
      </label>
    </div>

    <section className="band wrap story" id="cach-bat-dau" aria-labelledby="start-title" tabIndex={-1}>
      <div className="section-head" data-reveal>
        <h2 id="start-title">Bắt đầu với một từ quen thuộc</h2>
        <p>Tra nghĩa, quan sát động tác, rồi thử nhớ lại.</p>
      </div>
      <div className="steps" data-reveal-group>
        <article className="step step-find">
          <div className="step-rail" aria-hidden="true">
            <span className="step-num">01</span>
            <div className="step-icon"><Icon name="search" /></div>
          </div>
          <div><h3>Tra cứu</h3><p>Tìm một lời chào hoặc duyệt chủ đề bạn quan tâm.</p>
            <a href="/tu-dien">Mở từ điển <span className="step-arrow" aria-hidden="true"><Arrow name="out" /></span></a></div>
        </article>
        <article className="step step-watch">
          <div className="step-watch-copy">
            <div className="step-rail" aria-hidden="true">
              <span className="step-num">02</span>
              <div className="step-icon"><Icon name="play" /></div>
            </div>
            <div><h3>Quan sát</h3><p>Chú ý hình tay, vị trí và hướng di chuyển.</p></div>
          </div>
          {sample ? <a className="step-example" href={`/tu-dien/${sample.id}`}>
            <EntryArtwork entry={sample} />
            <span className="step-example-label"><span><small>Video ký hiệu</small><strong>{sample.word}</strong></span><Icon name="play" /></span>
          </a> : <a className="step-fallback" href="#tu-dien-mau">Xem mục từ mẫu <span className="step-arrow" aria-hidden="true"><Arrow name="down" /></span></a>}
        </article>
        <article className="step step-practice">
          <div className="step-rail" aria-hidden="true">
            <span className="step-num">03</span>
            <div className="step-icon"><Icon name="cards" /></div>
          </div>
          <div><h3>Luyện tập</h3><p>Thử nhớ nghĩa của từ và đối chiếu với mẫu trong bài ôn tập.</p>
            <a href={guestEntry}>{guestLabel} <span className="step-arrow" aria-hidden="true"><Arrow name="out" /></span></a></div>
        </article>
      </div>
    </section>

    <section className="feature-band" id="tinh-nang" aria-labelledby="feature-title" tabIndex={-1}>
      <div className="band wrap">
        <div className="section-head" data-reveal>
          <h2 id="feature-title">Từ tra cứu đến luyện tập</h2>
          <p>Tra nhanh trước buổi trò chuyện, tự ôn từ vựng hằng ngày hoặc minh họa trên lớp.</p>
          <ul className="use-cases" aria-label="Đối tượng và tình huống sử dụng">
            {useCases.map(([audience, scenario]) => <li className="use-case" key={audience}>
              <strong className="use-case-who">{audience}</strong><span className="use-case-note">{scenario}</span>
            </li>)}
          </ul>
        </div>
        <div className="feature-grid">
          <article className="feature feature-row feature-row-media-left" data-reveal>
            <DictionaryMockup topics={topics} />
            <div className="feature-copy">
              <Icon name="book" />
              <h3>Từ điển theo chủ đề</h3>
              <p>Duyệt từ vựng theo từng chủ đề đời sống, đọc nghĩa, xem 5 ảnh theo thứ tự thời gian và phát video ký hiệu.</p>
              <a href="/tu-dien">Khám phá từ điển <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
          </article>

          <article className="feature feature-row feature-camera" data-reveal>
            <div className="feature-copy">
              <Icon name="camera" />
              <h3>Nhận diện qua camera</h3>
              <p>Mở camera khi bạn sẵn sàng để hệ thống đọc khung hình qua máy chủ AI và trả về từ ký hiệu nhận diện được.</p>
              <a href={guestEntry}>Dùng thử camera <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
            <CameraMockup />
          </article>

          <article className="feature feature-row feature-row-media-left feature-quiz" data-reveal>
            <QuizMockup />
            <div className="feature-copy">
              <Icon name="cards" />
              <h3>Nhớ từ qua bài ôn tập</h3>
              <p>Xem lại video mẫu, chọn đáp án đúng và kiểm tra độ ghi nhớ từng từ bạn đang theo học.</p>
              <a href={guestEntry}>Thử bài ôn tập <span aria-hidden="true"><Arrow name="out" /></span></a>
            </div>
          </article>

          <article className="feature small-feature" data-reveal>
            <div className="feature-copy"><Icon name="download" /><h3>Xem lại nội dung đã lưu</h3>
              <p>Xem lại nội dung đã lưu trong bộ nhớ đệm ở những màn hình có hỗ trợ khi kết nối gián đoạn; tra cứu mục từ mới và nhận diện camera cần kết nối mạng.</p>
            </div>
            <div className="feature-copy"><Icon name="clock" /><h3>Dùng thử 10 phút với tài khoản khách</h3>
              <p>Mở ứng dụng, xác nhận điều kiện dùng thử và trải nghiệm phiên khách 10 phút mà không cần đăng ký tài khoản.</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section className="sample-band" id="tu-dien-mau" aria-labelledby="sample-title" tabIndex={-1}>
      <div className="wrap band">
        <div className="section-head split" data-reveal>
          <div><h2 id="sample-title">Khám phá từ điển ký hiệu</h2><p>Chọn một từ quen thuộc để xem video mẫu, ảnh động tác và hướng dẫn.</p></div>
          <ActionLink href="/tu-dien">Xem tất cả mục từ</ActionLink>
        </div>
        <search aria-label="Tìm trong từ điển" data-reveal><form className="preview-search" action="/tu-dien" method="get">
          <div className="search-field">
            <label htmlFor="preview-search">Từ cần tra</label>
            <div className="search-box"><Icon name="search" />
              <input id="preview-search" name="search" type="search" maxLength={200} placeholder="Ví dụ: cảm ơn" />
            </div>
          </div>
          <button className="button primary" type="submit">Tìm kiếm</button>
        </form></search>
        {samples?.length ? <div className="sample-entries"><EntryCards entries={samples} /></div> :
          <div className="notice" role="status"><p>{samples ? "Chưa có mục từ công khai." : "Chưa tải được mục từ. Bạn có thể mở từ điển để thử lại."}</p>
            <ActionLink href="/tu-dien">{samples ? "Mở từ điển" : "Thử lại trong từ điển"}</ActionLink>
          </div>}
      </div>
    </section>

    <section className="wrap band faq-band" id="hoi-dap" aria-labelledby="faq-title" tabIndex={-1}>
      <div className="section-head" data-reveal>
        <h2 id="faq-title">Câu hỏi thường gặp</h2>
        <p>Thông tin về tra cứu công khai, phiên dùng thử khách và quyền riêng tư.</p>
      </div>
      <div className="faq-grid" data-reveal-group>
        {questions.map(([question, answer]) => <details key={question}>
          <summary>
            <span>{question}</span>
            <svg className="faq-plusminus" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14" /><path className="plus-vertical" d="M12 5v14" />
            </svg>
          </summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>

    <div className="wrap last-wrap">
      <section className="last-cta" aria-labelledby="last-title" data-reveal>
        <div><h2 id="last-title">Bạn muốn thử ký hiệu nào?</h2><p>Chọn một từ quen thuộc và bắt đầu ngay hôm nay.</p></div>
        <LandingActions />
      </section>
    </div>
    <LandingMotion />
  </>;
}
