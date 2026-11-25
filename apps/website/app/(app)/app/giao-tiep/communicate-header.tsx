import { Camera, Mic } from "lucide-react";
import { AppLink } from "../../../../components/app-link";
import { appIntros, signToSpeechPath, speechToSignPath } from "../../../../lib/app-routes";
import "./giao-tiep.css";

const modes = [
  {
    id: "camera",
    href: signToSpeechPath,
    icon: Camera,
    title: "Ký hiệu → Giọng nói",
    ariaLabel: "Ký hiệu → Giọng nói Nhận diện ký hiệu bằng Camera",
    text: "Nhận diện ký hiệu bằng Camera",
    testId: "communicate-card-sign-to-speech",
  },
  {
    id: "micro",
    href: speechToSignPath,
    icon: Mic,
    title: "Giọng nói → Ký hiệu",
    ariaLabel: "Giọng nói → Ký hiệu Nói qua Micro hoặc nhập văn bản",
    text: "Nói qua Micro hoặc nhập văn bản",
    testId: "communicate-card-speech-to-sign",
  },
] as const;

export function CommunicateHeader({ mode }: { mode: "camera" | "micro" }) {
  return <>
    <div className="comm-intro">
      <h1>{appIntros.communicateTitle}</h1>
      <p>{appIntros.communicate}</p>
    </div>
    <nav className="comm-modes" aria-label="Chế độ giao tiếp">
      {modes.map(({ id, href, icon: Icon, title, ariaLabel, text, testId }) => {
        const selected = id === mode;
        return <AppLink key={id} href={href} className="comm-mode" data-mode={id} data-testid={testId} aria-label={selected ? `${ariaLabel} Đang chọn` : ariaLabel} aria-current={selected ? "true" : undefined}
          onClick={(event) => {
            // The selected card is already on screen; a new tab still opens it.
            if (selected && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}>
          <span className="comm-mode-icon"><Icon size={22} aria-hidden="true" /></span>
          <span className="comm-mode-text"><strong>{title}</strong>{" "}<small>{text}</small></span>
          {selected && <>{" "}<span className="comm-mode-selected">Đang chọn</span></>}
        </AppLink>;
      })}
    </nav>
  </>;
}
