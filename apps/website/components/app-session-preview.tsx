import type { ReactNode } from "react";
import { appIntros, appTitle, isCommunicatePath } from "../lib/app-routes";

/** Static introductions without account data, in the markup of their page, so the main text is in the first paint. */
const intros: Record<string, ReactNode> = {
  "/app": <div className="app-home"><h2 className="home-mobile-prompt">{appIntros.home}</h2></div>,
  "/app/tu-dien": <div className="app-learning-hub">
    <div className="hub-page-heading"><h1>{appIntros.dictionaryTitle}</h1></div>
    <p className="hub-intro">{appIntros.dictionary}</p>
  </div>,
};

const communicateIntro = <div className="comm-page"><div className="comm-intro">
  <h1>{appIntros.communicateTitle}</h1><p>{appIntros.communicate}</p>
</div></div>;

/** Shown until the session is verified. Also rendered on the server. */
export function SessionPreview({ path }: { path: string }) {
  const title = appTitle(path, true);
  const communicate = isCommunicatePath(path);
  const ownsHeading = communicate || path === "/app/tu-dien";
  return <div className="app-ui-scope app-session-preview">
    <header>{ownsHeading ? <span>{title}</span> : <h1>{title}</h1>}</header>
    <main aria-busy="true" data-testid="app-loading">
      <p role="status">Đang xác minh phiên đăng nhập…</p>
      {communicate ? communicateIntro : intros[path] ?? <p className="app-session-note">{appIntros.other}</p>}
    </main>
  </div>;
}
