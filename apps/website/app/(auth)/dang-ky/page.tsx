import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export const metadata = authMetadata("Tạo tài khoản");

export default function Page(props: AuthPageProps) {
  return renderAuthPage("register", props);
}
