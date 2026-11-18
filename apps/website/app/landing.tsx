import type { PublicDictionaryEntry } from "@signvoice/api-client";
import { ActionLink } from "../components/ui/action-link";
import { EntryCards } from "../components/ui/entry-cards";
import { Icon } from "../components/ui/icon";
import { HandDemo } from "./hand-demo";

const steps = [
  { icon: "search", title: "Tra từ bạn cần", description: "Tìm theo từ hoặc mở một chủ đề quen thuộc." },
  { icon: "play", title: "Xem cách ký hiệu", description: "Mở chi tiết để đọc nghĩa, xem ví dụ và video khi có." },
  { icon: "shield", title: "Luyện theo nhịp của bạn", description: "Mở SignVoice để thử các tính năng học và luyện tập." },
] as const;

const questions = [
  ["Tra từ điển có cần đăng nhập không?", "Bạn có thể tìm và đọc các mục từ công khai mà không cần tài khoản."],
  ["Làm sao để dùng thử SignVoice?", "Chọn “Dùng thử SignVoice” để mở ứng dụng. Bạn có thể đọc và xác nhận điều kiện dùng thử tại đó."],
  ["Tôi có thể tra theo chủ đề không?", "Có. Mở từ điển rồi chọn chủ đề ở phần tìm kiếm."],
];

function LandingActions() {
  return <div className="actions">
    <ActionLink href="/legacy-web#/home" primary arrow="↗">Dùng thử SignVoice</ActionLink>
    <ActionLink href="/tu-dien">Tra từ điển</ActionLink>
  </div>;
}

export function Landing({ samples, greetingId }: { samples: PublicDictionaryEntry[] | null; greetingId?: string }) {
  return <>
    <section className="hero">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="eyebrow">Ngôn ngữ ký hiệu</p>
          <h1>Bắt đầu từ một <span>ký hiệu.</span></h1>
          <p className="intro">Tra cứu từ, xem cách ký hiệu và luyện tập theo nhịp của bạn với SignVoice.</p>
          <LandingActions />
          <p className="fine">Bạn có thể tra từ điển mà không cần tài khoản.</p>
        </div>
        <figure className="showcase">
          <HandDemo />
          <figcaption>
            <ActionLink href={greetingId ? `/tu-dien/${greetingId}` : "/tu-dien?search=xin+ch%C3%A0o"}>
              Xem ký hiệu “Xin chào”
            </ActionLink>
          </figcaption>
        </figure>
      </div>
    </section>
    <section className="sample-band" aria-labelledby="sample-title">
      <div className="wrap band">
        <div className="section-head split">
          <div><h2 id="sample-title">Một vài từ để bắt đầu</h2><p>Tìm lời chào và các từ quen thuộc trong từ điển.</p></div>
          <ActionLink href="/tu-dien">Tra từ điển</ActionLink>
        </div>
        {samples?.length ? <EntryCards entries={samples} showThumbnails={false} /> :
          <p className="notice">{samples ? "Chưa có mục từ mẫu để hiển thị." : "Chưa tải được mục từ mẫu."}</p>}
      </div>
    </section>
    <section className="band wrap" aria-labelledby="start-title">
      <div className="section-head">
        <h2 id="start-title">Từ tra cứu đến luyện tập</h2>
        <p>Bắt đầu với một từ bạn muốn dùng trong cuộc trò chuyện hằng ngày.</p>
      </div>
      <div className="steps">
        {steps.map(({ icon, title, description }) => <article key={icon}>
          <div className="step-icon"><Icon name={icon} /></div><h3>{title}</h3><p>{description}</p>
        </article>)}
      </div>
    </section>
    <section className="wrap band" aria-labelledby="faq-title">
      <div className="faq">
        <h2 id="faq-title">Câu hỏi thường gặp</h2>
        <div>{questions.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary><p>{answer}</p>
        </details>)}</div>
      </div>
    </section>
    <div className="wrap last-wrap">
      <section className="last-cta" aria-labelledby="last-title">
        <div><h2 id="last-title">Bạn muốn thử ký hiệu nào?</h2><p>Mở từ điển hoặc vào SignVoice để luyện tập.</p></div>
        <LandingActions />
      </section>
    </div>
  </>;
}
