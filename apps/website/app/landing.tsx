import type { PublicDictionaryEntry } from "@signvoice/api-client";
import type { ReactNode } from "react";
import { ActionLink, guestEntry, guestLabel } from "../components/ui/action-link";
import { EntryCards } from "../components/ui/entry-cards";
import { Icon } from "../components/ui/icon";
import { HandDemo } from "./hand-demo";
import { LandingMotion } from "./landing-motion";
import cameraCapture from "../public/website-assets/flutter-camera.webp";
import quizCapture from "../public/website-assets/flutter-quiz.webp";
import studyPhoto from "../public/website-assets/study-together.webp";
import studyPhotoMobile from "../public/website-assets/study-together-640.webp";

const steps = [
  { icon: "search", tone: "blue", title: "Tra cứu", description: "Tìm một lời chào hoặc duyệt chủ đề bạn quan tâm." },
  { icon: "play", tone: "teal", title: "Quan sát", description: "Xem video để chú ý hình tay, vị trí và hướng di chuyển." },
  { icon: "cards", tone: "purple", title: "Luyện tập", description: "Thử nhớ nghĩa của từ rồi đối chiếu với mẫu trong bài ôn tập." },
] as const;
const strip = ["Tra cứu", "Quan sát", "Luyện tập", "Giao tiếp", "Từ điển ký hiệu"];

const questions: [string, ReactNode][] = [
  ["Tra từ điển có cần đăng nhập không?", "Bạn có thể tìm và đọc các mục từ công khai mà không cần tài khoản."],
  ["Làm sao để dùng thử bằng tài khoản khách?", <>Chọn <a href={guestEntry}>{guestLabel}</a> để mở ứng dụng, sau đó đọc và xác nhận điều kiện dùng thử. Phiên khách kéo dài 10 phút kể từ lúc xác nhận.</>],
  ["Khi nào ứng dụng dùng camera?", "Ứng dụng chỉ yêu cầu quyền camera khi bạn mở công cụ nhận diện. Bạn vẫn có thể đọc từ điển nếu từ chối cấp quyền."],
  ["Tôi có thể học khi mất mạng không?", "Bạn có thể xem lại nội dung đã lưu trên thiết bị ở những màn hình có hỗ trợ. Tra cứu mục từ mới và nhận diện qua máy chủ cần kết nối."],
];

function LandingActions() {
  return <div className="actions">
    <ActionLink href={guestEntry} primary arrow="↗">{guestLabel}</ActionLink>
    <ActionLink href="/tu-dien">Tra từ điển</ActionLink>
  </div>;
}

export function Landing({ samples, total, topics, greeting }: {
  samples: PublicDictionaryEntry[] | null; total?: number; topics?: number; greeting?: PublicDictionaryEntry;
}) {
  const sample = [greeting, ...(samples ?? [])].find(entry => entry?.videoPath && (entry.posterPath || entry.imagePaths[0]));
  const preview = sample && { id: sample.id, word: sample.word, image: sample.posterPath ?? sample.imagePaths[0] };

  return <>
    <div className="reading-progress" aria-hidden="true" />
    <section className="hero">
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-grid" aria-hidden="true" />
      <svg className="hero-trail" viewBox="0 0 840 470" fill="none" aria-hidden="true">
        <path d="M-50 320C150 60 254 480 426 261S642 87 884 130" />
        <path d="M-50 352C150 92 254 512 426 293S642 119 884 162" />
        <g>
          <circle cx="78" cy="227" r="5" /><circle cx="168" cy="245" r="6" />
          <circle cx="251" cy="313" r="4" /><circle cx="339" cy="322" r="6" />
          <circle cx="426" cy="261" r="8" /><circle cx="503" cy="174" r="5" />
          <circle cx="585" cy="127" r="8" /><circle cx="681" cy="116" r="5" />
          <circle cx="787" cy="121" r="6" />
        </g>
      </svg>
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true" /> Học ngôn ngữ ký hiệu</p>
          <h1><span className="hero-line"><span>Hiểu nhau hơn</span></span>{" "}
            <span className="hero-line hero-accent"><span>từ một ký hiệu.</span></span></h1>
          <p className="intro">Tra từ, xem cách ký và tập giao tiếp bằng ngôn ngữ ký hiệu với SignVoice.</p>
          <LandingActions />
        </div>
        <div className="demo-slot"><HandDemo preview={preview} /></div>
      </div>
    </section>

    <ul className="wrap proof" aria-label="Từ điển và phiên dùng thử">
      <li><Icon name="book" /><div><strong data-count={total}>{total === undefined ? "Từ điển mở" : total.toLocaleString("vi")}</strong><p>{total === undefined ? "Tra cứu công khai" : "Mục từ công khai"}</p></div></li>
      <li><Icon name="layers" /><div><strong data-count={topics}>{topics === undefined ? "Theo chủ đề" : topics.toLocaleString("vi")}</strong><p>{topics === undefined ? "Duyệt nhóm từ" : "Chủ đề tra cứu"}</p></div></li>
      <li><Icon name="clock" /><div><strong>10 phút</strong><p>Dùng thử với tư cách khách</p></div></li>
    </ul>

    <div className="motion-strip" aria-hidden="true"><div className="motion-strip-track">
      {[...strip, ...strip].map((word, index) => <span key={`${index < strip.length ? "start" : "end"}-${word}`}>{word}</span>)}
    </div></div>

    <section className="band wrap story" id="cach-bat-dau" aria-labelledby="start-title">
      <div className="story-panel">
        <div className="section-head">
          <h2 id="start-title">Bắt đầu với một từ quen thuộc</h2>
          <p>Tra nghĩa, quan sát động tác, rồi thử nhớ lại.</p>
        </div>
        <div className="steps">
          {steps.map(({ icon, tone, title, description }) => <article key={icon}>
            <div className={`step-art ${tone}`} aria-hidden="true"><Icon name={icon} /></div>
            <h3>{title}</h3><p>{description}</p>
          </article>)}
        </div>
      </div>
    </section>

    <section className="feature-band" id="tinh-nang" aria-labelledby="feature-title" data-reveal>
      <div className="band wrap">
        <div className="section-head"><h2 id="feature-title">Từ tra cứu đến luyện tập</h2></div>
        <div className="feature-grid">
          <article className="feature lead-feature">
            <div className="feature-copy"><Icon name="book" /><h3>Từ điển theo chủ đề</h3>
              <p>Duyệt từ quen thuộc theo từng nhóm. Mỗi mục từ có nghĩa và có thể kèm ví dụ hoặc video.</p>
              <a href="/tu-dien">Khám phá từ điển <span aria-hidden="true">↗</span></a>
            </div>
            <figure className="feature-art">
              {/* biome-ignore lint/performance/noImgElement: Pre-sized hashed WebP sources avoid a runtime image optimizer. */}
              <img src={studyPhoto.src} srcSet={`${studyPhotoMobile.src} 640w, ${studyPhoto.src} 960w`}
                alt="Hai nhân vật cách điệu cùng học trên máy tính bảng, bên cạnh các thẻ từ vựng."
                width={960} height={640} sizes="(max-width: 720px) 90vw, (max-width: 1340px) 48vw, 650px" loading="lazy" fetchPriority="low" />
              <figcaption>Hình minh họa tạo bằng AI</figcaption>
            </figure>
          </article>
          <div className="feature-pair">
            <article className="feature feature-camera">
              <div className="feature-copy"><Icon name="camera" /><h3>Thử nhận diện qua camera</h3>
                <p>Cấp quyền camera khi bạn sẵn sàng và xem kết quả nhận diện từ vựng được hỗ trợ.</p>
              </div>
              <figure className="feature-art">
                {/* biome-ignore lint/performance/noImgElement: Optimized local Flutter capture. */}
                <img src={cameraCapture.src} alt="Màn hình nhận diện camera trong SignVoice" width={420} height={247} loading="lazy" />
              </figure>
            </article>
            <article className="feature feature-quiz">
              <div className="feature-copy"><Icon name="cards" /><h3>Nhớ từ qua bài ôn tập</h3>
                <p>Xem mẫu, chọn nghĩa và kiểm tra lại những từ bạn đang học.</p>
              </div>
              <figure className="feature-art">
                {/* biome-ignore lint/performance/noImgElement: Optimized local Flutter capture. */}
                <img src={quizCapture.src} alt="Màn hình ôn tập ký hiệu trong SignVoice" width={420} height={247} loading="lazy" />
              </figure>
            </article>
          </div>
          <article className="feature small-feature">
            <div className="feature-copy"><Icon name="download" /><h3>Xem lại nội dung đã lưu</h3>
              <p>Một số màn hình giữ nội dung đã tải gần đây để bạn vẫn có thể xem lại khi mất kết nối.</p>
            </div>
            <div className="feature-copy"><Icon name="clock" /><h3>Dùng thử với tư cách khách</h3>
              <p>Mở ứng dụng và xác nhận để bắt đầu phiên thử 10 phút.</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section className="sample-band" aria-labelledby="sample-title" data-reveal>
      <div className="wrap band">
        <div className="section-head split">
          <div><h2 id="sample-title">Khám phá từ điển ký hiệu</h2><p>Chọn một từ để đọc nghĩa và xem mẫu nếu có.</p></div>
          <ActionLink href="/tu-dien">Xem tất cả mục từ</ActionLink>
        </div>
        <search aria-label="Tìm trong từ điển"><form className="preview-search" action="/tu-dien" method="get">
          <div className="search-field">
            <label htmlFor="preview-search">Từ cần tra</label>
            <div className="search-box"><Icon name="search" />
              <input id="preview-search" name="search" type="search" maxLength={200} placeholder="Ví dụ: cảm ơn" />
            </div>
          </div>
          <button className="button primary" type="submit">Tìm kiếm</button>
        </form></search>
        {samples?.length ? <EntryCards entries={samples} /> :
          <p className="notice">{samples ? "Chưa có mục từ công khai." : "Chưa tải được mục từ. Bạn có thể mở từ điển để thử lại."}</p>}
      </div>
    </section>

    <section className="wrap band" id="hoi-dap" aria-labelledby="faq-title" data-reveal>
      <div className="faq">
        <h2 id="faq-title">Câu hỏi thường gặp</h2>
        <div>{questions.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary><p>{answer}</p>
        </details>)}</div>
      </div>
    </section>
    <div className="wrap last-wrap">
      <section className="last-cta" aria-labelledby="last-title">
        <div><h2 id="last-title">Bạn muốn thử ký hiệu nào?</h2><p>Chọn một từ quen thuộc và bắt đầu ngay hôm nay.</p></div>
        <LandingActions />
      </section>
    </div>
    <LandingMotion />
  </>;
}
