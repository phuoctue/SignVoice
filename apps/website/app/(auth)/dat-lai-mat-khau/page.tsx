import { ResetPasswordShell } from "../../../components/reset-password-shell";
import { authMetadata } from "../auth-page";

export function generateMetadata() {
  return authMetadata("reset");
}

export default function Page() {
  return <ResetPasswordShell />;
}
