import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export const metadata = authMetadata("Quên mật khẩu");

export default function Page(props: AuthPageProps) {
  return renderAuthPage("forgot", props);
}
