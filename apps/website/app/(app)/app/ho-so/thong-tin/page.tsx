"use client";

import { FileText, Shield, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { privacyPath } from "../../../../../lib/app-routes";
import { ModalDialog } from "../../tu-dien/library-controls";
import { AccountTile } from "../account-ui";

export default function AboutPage() {
  const [terms, setTerms] = useState(false);
  return <div className="account-page account-narrow account-prefs">
    <AppHeaderContent title="Thông tin ứng dụng" />
    <div className="account-about-head">
      <span className="account-tile-icon"><MaterialIcon name="sign_language" className="size-10" /></span>
      <h2>SignVoice</h2><p>Phiên bản 1.0.0</p>
    </div>
    <section className="account-card">
      <h2>Về ứng dụng</h2>
      <p>SignVoice hỗ trợ giao tiếp hai chiều giữa người sử dụng ngôn ngữ ký hiệu và người nghe thông thường, góp phần xóa bỏ rào cản giao tiếp.</p>
    </section>
    <p className="account-notice account-warning"><TriangleAlert size={20} aria-hidden="true" />
      <span>SignVoice đang sử dụng bộ model 181 từ. Chất lượng nhận diện và độ phủ video còn phụ thuộc dữ liệu và thiết bị.</span>
    </p>
    <div className="account-tile-stack">
    <AccountTile href={privacyPath} label="Chính sách quyền riêng tư" icon={Shield} />
    <AccountTile onClick={() => setTerms(true)} label="Điều khoản sử dụng" icon={FileText} />
    </div>
    {terms && <ModalDialog open ariaLabel="Điều khoản sử dụng" onClose={() => setTerms(false)} panelClassName="learn-goal-form account-confirm">
      <h2>Điều khoản sử dụng</h2>
      <p>SignVoice hỗ trợ giao tiếp và tham khảo ngôn ngữ ký hiệu. Hãy kiểm tra lại kết quả nhận diện trước khi sử dụng trong giao tiếp quan trọng.</p>
      <div className="learn-dialog-actions"><Button type="button" onClick={() => setTerms(false)}>Đóng</Button></div>
    </ModalDialog>}
  </div>;
}
