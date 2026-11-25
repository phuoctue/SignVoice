"use client";

import { FileText, Shield } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { privacyPath } from "../../../../../lib/app-routes";
import { ModalDialog } from "../../tu-dien/library-controls";
import { AccountTile } from "../account-ui";

const from = encodeURIComponent("/app/ho-so?muc=thong-tin");

export function AboutPanel() {
  const [terms, setTerms] = useState(false);
  return <div className="account-prefs">
    <div className="account-about-head">
      <span className="account-tile-icon"><MaterialIcon name="sign_language" className="size-7" /></span>
      <div>
        <strong>SignVoice</strong>
        <p>Phiên bản 1.0.0</p>
      </div>
    </div>
    <p className="account-about-desc">
      Hỗ trợ giao tiếp hai chiều bằng ngôn ngữ ký hiệu tiếng Việt giữa người điếc, khiếm thính và người nghe.
    </p>
    <div className="account-tile-stack">
      <AccountTile href={`${privacyPath}?from=${from}`} label="Chính sách quyền riêng tư" icon={Shield} />
      <AccountTile onClick={() => setTerms(true)} label="Điều khoản sử dụng" icon={FileText} />
    </div>
    {terms && <ModalDialog open ariaLabel="Điều khoản sử dụng" onClose={() => setTerms(false)} panelClassName="learn-goal-form account-confirm">
      <h2>Điều khoản sử dụng</h2>
      <p>SignVoice hỗ trợ giao tiếp và tham khảo ngôn ngữ ký hiệu. Hãy kiểm tra lại kết quả nhận diện trước khi sử dụng trong giao tiếp quan trọng.</p>
      <div className="learn-dialog-actions"><Button type="button" onClick={() => setTerms(false)}>Đóng</Button></div>
    </ModalDialog>}
  </div>;
}
