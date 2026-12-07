// Generates static tools/rewards-art/preview.html that opens directly from file://
// Shows every badge, frame, avatar, and avatar+frame combination on dark navy #0b1020 and light backgrounds.

export function generatePreviewHtml(manifest) {
  const badgeCards = (themeClass) =>
    manifest.badges
      .map(
        (b) => `
      <div class="card badge-card">
        <img src="../../apps/website/public/rewards/badges/${b.key}.svg" alt="${b.key}" width="92" height="92" />
        <div class="meta"><strong>${b.key}</strong><span>${b.tier} · ${b.motif}</span></div>
      </div>`,
      )
      .join('');

  const frameComboCards = manifest.frames
    .map((fr, i) => {
      const avKey = manifest.avatars[(i * 3) % manifest.avatars.length].key;
      return `
      <div class="card frame-card">
        <div class="combo-wrap">
          <img class="combo-avatar" src="../../apps/website/public/avatars/${avKey}.svg" alt="${avKey}" />
          <img class="combo-frame" src="../../apps/website/public/rewards/frames/${fr.key}.svg" alt="${fr.key}" />
        </div>
        <div class="meta"><strong>${fr.key}</strong><span>${fr.tier} · ${fr.name}</span></div>
      </div>`;
    })
    .join('');

  const frameSoloCards = manifest.frames
    .map(
      (fr) => `
      <div class="card frame-card">
        <div class="solo-wrap">
          <img src="../../apps/website/public/rewards/frames/${fr.key}.svg" alt="${fr.key}" width="136" height="136" />
        </div>
        <div class="meta"><strong>${fr.key}</strong><span>${fr.tier}</span></div>
      </div>`,
    )
    .join('');

  const avatarCards = manifest.avatars
    .map(
      (a) => `
      <div class="card avatar-card">
        <img src="../../apps/website/public/avatars/${a.key}.svg" alt="${a.key}" width="96" height="96" />
        <div class="meta"><strong>${a.key}</strong><span>${a.theme}</span></div>
      </div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>SignVoice Rewards Art Preview (A1)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #0b1020;
    color: #e2e8f0;
    line-height: 1.4;
  }
  .section {
    padding: 28px 32px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  }
  .section.dark {
    background: #0b1020;
    color: #f1f5f9;
  }
  .section.light {
    background: #f8fafc;
    color: #0f172a;
  }
  h1 { font-size: 24px; font-weight: 800; margin-bottom: 6px; }
  h2 { font-size: 18px; font-weight: 700; margin-bottom: 16px; display: flex; align-items: center; gap: 10px; }
  .pill {
    font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px;
    letter-spacing: 0.04em; text-transform: uppercase;
  }
  .dark .pill { background: rgba(99, 102, 241, 0.25); color: #c7d2fe; }
  .light .pill { background: #e2e8f0; color: #334155; }
  .subtitle { font-size: 13px; opacity: 0.78; margin-bottom: 18px; }

  .hero-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 20px;
    margin-top: 12px;
  }
  .profile-card {
    border-radius: 20px;
    padding: 20px 22px;
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .dark .profile-card {
    background: linear-gradient(135deg, #131c38 0%, #1a1740 100%);
    border: 1px solid rgba(167, 139, 250, 0.28);
  }
  .light .profile-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
  }
  .hero-avatar-box {
    position: relative;
    width: 120px;
    height: 120px;
    flex-shrink: 0;
  }
  .hero-avatar-box .combo-avatar {
    position: absolute;
    width: 70%;
    height: 70%;
    top: 15%;
    left: 15%;
    border-radius: 50%;
    object-fit: cover;
  }
  .hero-avatar-box .combo-frame {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .hero-info h3 { font-size: 16px; font-weight: 800; }
  .hero-info p { font-size: 12px; opacity: 0.75; margin: 2px 0 10px; }
  .hero-badges { display: flex; gap: 6px; align-items: center; }
  .hero-badges img { width: 38px; height: 38px; }

  .grid-badges {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 14px;
  }
  .grid-frames {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
  }
  .grid-avatars {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 14px;
  }
  .card {
    border-radius: 16px;
    padding: 14px 10px 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
  }
  .dark .card {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(148, 163, 184, 0.14);
  }
  .light .card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
  }
  .meta { display: flex; flex-direction: column; gap: 2px; }
  .meta strong { font-size: 12px; font-weight: 700; }
  .meta span { font-size: 11px; opacity: 0.72; }

  .combo-wrap {
    position: relative;
    width: 148px;
    height: 148px;
  }
  .combo-wrap .combo-avatar {
    position: absolute;
    width: 70%;
    height: 70%;
    top: 15%;
    left: 15%;
    border-radius: 50%;
    display: block;
  }
  .combo-wrap .combo-frame {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
  .solo-wrap {
    width: 136px;
    height: 136px;
    border-radius: 12px;
    background-image:
      linear-gradient(45deg, rgba(148, 163, 184, 0.16) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(148, 163, 184, 0.16) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(148, 163, 184, 0.16) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(148, 163, 184, 0.16) 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
</style>
</head>
<body>

<section id="sec-hero" class="section dark">
  <h1>SignVoice Rewards v2 — Bộ Nghệ Thuật Phần Thưởng (A1)</h1>
  <p class="subtitle">24 Huy hiệu phân hạng (COMMON · RARE · EPIC · LEGEND) · 16 Khung ảnh đại diện 512×512 (tâm trong suốt 70%, r=179) · 24 Ảnh đại diện 256×256</p>
  <div class="hero-row">
    <div class="profile-card">
      <div class="hero-avatar-box">
        <img class="combo-avatar" src="../../apps/website/public/avatars/avatar-24.svg" alt="avatar-24" />
        <img class="combo-frame" src="../../apps/website/public/rewards/frames/legend.svg" alt="legend" />
      </div>
      <div class="hero-info">
        <h3>Hồ sơ Huyền Thoại · Legend</h3>
        <p>Khung Vương Miện Huyền Thoại + Thần Hộ Mệnh</p>
        <div class="hero-badges">
          <img src="../../apps/website/public/rewards/badges/badge-19.svg" alt="b19" />
          <img src="../../apps/website/public/rewards/badges/badge-20.svg" alt="b20" />
          <img src="../../apps/website/public/rewards/badges/badge-22.svg" alt="b22" />
          <img src="../../apps/website/public/rewards/badges/badge-24.svg" alt="b24" />
        </div>
      </div>
    </div>
    <div class="profile-card">
      <div class="hero-avatar-box">
        <img class="combo-avatar" src="../../apps/website/public/avatars/avatar-22.svg" alt="avatar-22" />
        <img class="combo-frame" src="../../apps/website/public/rewards/frames/phoenix.svg" alt="phoenix" />
      </div>
      <div class="hero-info">
        <h3>Hồ sơ Phượng Hoàng · Phoenix</h3>
        <p>Khung Phượng Hoàng Tái Sinh + Phượng Hoàng Nhí</p>
        <div class="hero-badges">
          <img src="../../apps/website/public/rewards/badges/badge-17.svg" alt="b17" />
          <img src="../../apps/website/public/rewards/badges/badge-23.svg" alt="b23" />
          <img src="../../apps/website/public/rewards/badges/badge-16.svg" alt="b16" />
          <img src="../../apps/website/public/rewards/badges/badge-12.svg" alt="b12" />
        </div>
      </div>
    </div>
    <div class="profile-card">
      <div class="hero-avatar-box">
        <img class="combo-avatar" src="../../apps/website/public/avatars/avatar-19.svg" alt="avatar-19" />
        <img class="combo-frame" src="../../apps/website/public/rewards/frames/dragon.svg" alt="dragon" />
      </div>
      <div class="hero-info">
        <h3>Hồ sơ Long Vương · Dragon</h3>
        <p>Khung Long Vương Huyền Thoại + Rồng Con Hoàng Kim</p>
        <div class="hero-badges">
          <img src="../../apps/website/public/rewards/badges/badge-01.svg" alt="b01" />
          <img src="../../apps/website/public/rewards/badges/badge-08.svg" alt="b08" />
          <img src="../../apps/website/public/rewards/badges/badge-15.svg" alt="b15" />
          <img src="../../apps/website/public/rewards/badges/badge-21.svg" alt="b21" />
        </div>
      </div>
    </div>
  </div>
</section>

<section id="sec-badges-dark" class="section dark">
  <h2>24 Huy hiệu phân hạng <span class="pill">Dark Navy #0b1020</span></h2>
  <div class="grid-badges">${badgeCards('dark')}</div>
</section>

<section id="sec-badges-light" class="section light">
  <h2>24 Huy hiệu phân hạng <span class="pill">Light #f8fafc</span></h2>
  <div class="grid-badges">${badgeCards('light')}</div>
</section>

<section id="sec-frames-dark" class="section dark">
  <h2>16 Khung ảnh + Ghép Ảnh đại diện (tâm 70%, không cắt viền) <span class="pill">Dark Navy #0b1020</span></h2>
  <div class="grid-frames">${frameComboCards}</div>
</section>

<section id="sec-frames-light" class="section light">
  <h2>16 Khung ảnh + Ghép Ảnh đại diện <span class="pill">Light #f8fafc</span></h2>
  <div class="grid-frames">${frameComboCards}</div>
</section>

<section id="sec-frames-solo" class="section dark">
  <h2>16 Khung ảnh tách rời (kiểm tra tâm trong suốt) <span class="pill">Checkerboard Transparency</span></h2>
  <div class="grid-frames">${frameSoloCards}</div>
</section>

<section id="sec-avatars-dark" class="section dark">
  <h2>24 Ảnh đại diện minh họa 256×256 <span class="pill">Dark Navy #0b1020</span></h2>
  <div class="grid-avatars">${avatarCards}</div>
</section>

<section id="sec-avatars-light" class="section light">
  <h2>24 Ảnh đại diện minh họa 256×256 <span class="pill">Light #f8fafc</span></h2>
  <div class="grid-avatars">${avatarCards}</div>
</section>

</body>
</html>
`;
}
