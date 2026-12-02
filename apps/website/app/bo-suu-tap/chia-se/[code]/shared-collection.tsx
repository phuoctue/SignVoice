"use client";

import { useEffect, useRef, useState } from "react";
import { SignVideo } from "../../../../components/ui/sign-video";
import { readSharedCollection, type SharedCollectionData, type SharedProblem, type SharedResult } from "./shared-data";

const problems: Record<SharedProblem, { text: string; retry: boolean }> = {
  gone: { text: "Mã chia sẻ không còn hiệu lực.", retry: false },
  busy: { text: "Có quá nhiều lượt xem từ mạng của bạn. Hãy đợi một phút rồi thử lại.", retry: true },
  failed: { text: "Chưa tải được bộ sưu tập. Hãy kiểm tra kết nối và thử lại.", retry: true },
};

/** The page CSP allows self-hosted image URLs only, so the validated inline raster is drawn instead of linked. */
function Avatar({ source, label }: { source: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<string>();
  useEffect(() => {
    let active = true;
    const [header, base64] = source.split(",");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    void createImageBitmap(new Blob([bytes], { type: header.slice(5, -7) })).then((image) => {
      const context = canvas.current?.getContext("2d");
      if (active && context) {
        const scale = Math.min(128 / image.width, 128 / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.clearRect(0, 0, 128, 128);
        context.drawImage(image, (128 - width) / 2, (128 - height) / 2, width, height);
        setPainted(source);
      }
      image.close();
    }).catch(() => {});
    return () => { active = false; };
  }, [source]);
  return <canvas ref={canvas} className="shared-avatar" width={128} height={128} role="img" aria-label={label} hidden={painted !== source} />;
}

function Word({ item }: { item: SharedCollectionData["items"][number] }) {
  const cover = item.posterPath ?? item.imagePaths[0];
  return <li>
    <details className="shared-word">
      <summary>
        {cover
          // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
          ? <img src={cover} alt="" width={72} height={54} loading="lazy" decoding="async" />
          : <span className="shared-word-blank" aria-hidden="true" />}
        <span className="shared-word-name">{item.word}</span>
      </summary>
      <div className="shared-word-body">
        {item.videoPath && <SignVideo src={item.videoPath} poster={item.posterPath} label={`Video ${item.word}`} />}
        {item.imagePaths.length > 0 && <div className="sign-gallery">{item.imagePaths.map((src, index) =>
          // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
          <img key={src} src={src} alt={`Ảnh minh họa ${index + 1} cho ký hiệu ${item.word}`} loading="lazy" />)}</div>}
        {item.definition && <><h3>Nghĩa</h3><p>{item.definition}</p></>}
        {item.usageExample && <><h3>Ví dụ</h3><p>{item.usageExample}</p></>}
        <a href={`/tu-dien/${item.id}`}>Xem trong từ điển</a>
      </div>
    </details>
  </li>;
}

export function SharedCollection({ code, login }: { code: string; login: string }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string } & SharedResult>();
  const moved = useRef(false);
  const list = useRef<HTMLHeadingElement>(null);
  const busy = result?.key !== `${page}:${attempt}`;
  const data = result?.data;

  useEffect(() => {
    const controller = new AbortController();
    void readSharedCollection(code, page, controller.signal).then((value) => {
      if (!controller.signal.aborted) setResult({ key: `${page}:${attempt}`, ...value });
    });
    return () => controller.abort();
  }, [code, page, attempt]);

  useEffect(() => {
    if (!data) return;
    // Words removed from the library can leave the requested page past the end.
    if (page > data.pages) setPage(data.pages);
    else if (moved.current) {
      moved.current = false;
      list.current?.focus();
    }
  }, [data, page]);

  function move(next: number) {
    moved.current = true;
    setPage(next);
  }

  const problem = !busy && result?.problem ? problems[result.problem] : undefined;
  return <div aria-busy={busy}>
    <section className="shared-intro">
      {data?.collection.avatar && <Avatar source={data.collection.avatar} label={`Ảnh đại diện bộ ${data.collection.name}`} />}
      <div className="shared-intro-copy">
        <h1>{data?.collection.name ?? "Bộ sưu tập được chia sẻ"}</h1>
        {data?.collection.description && <p className="shared-description">{data.collection.description}</p>}
        <p role="status" className="shared-count">{busy ? "Đang tải bộ sưu tập…" : data ? `${data.total} ký hiệu công khai` : ""}</p>
        {data && <div className="shared-actions">
          {data.total > 0 && <a className="button primary" href={login} data-testid="shared-public-login">Đăng nhập để lưu bản sao</a>}
          <a className="shared-report" href={login}>Đăng nhập để báo cáo bộ này</a>
        </div>}
        <p className="shared-note">Bản sao gồm các từ thư viện. Từ riêng, ghi chú và tiến độ của người chia sẻ không được hiển thị hay sao chép.</p>
      </div>
    </section>

    {problem && <div className="notice shared-problem">
      <p role="alert">{problem.text}</p>
      {problem.retry
        ? <button type="button" className="button secondary" onClick={() => setAttempt((value) => value + 1)}>Thử lại</button>
        : <a href="/tu-dien">Mở từ điển ký hiệu</a>}
    </div>}

    {data && (data.items.length === 0
      ? <div className="notice shared-problem" data-testid="shared-public-empty"><p>Bộ chưa có từ khả dụng. Các từ có thể đã được gỡ khỏi thư viện.</p></div>
      : <>
        <h2 ref={list} tabIndex={-1} className="shared-list-title">Ký hiệu trong bộ</h2>
        <ul className="shared-words" data-testid="shared-public-words">{data.items.map((item) => <Word key={item.id} item={item} />)}</ul>
        {data.pages > 1 && <nav className="pagination" aria-label="Phân trang ký hiệu">
          <p>Trang {data.page}/{data.pages}</p>
          <button type="button" className="button secondary" disabled={busy || page <= 1} onClick={() => move(page - 1)}>Trang trước</button>
          <button type="button" className="button secondary" disabled={busy || page >= data.pages} onClick={() => move(page + 1)}>Trang sau</button>
        </nav>}
      </>)}
  </div>;
}
