import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export const metadata = authMetadata("Đăng nhập");

export default function Page(props: AuthPageProps) {
  return renderAuthPage("login", props);
}
