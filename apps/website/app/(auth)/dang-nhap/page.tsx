import { BrandIntro } from "../../../components/ui/brand-intro";
import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export const metadata = authMetadata("Đăng nhập");

export default async function Page(props: AuthPageProps) {
  return <>
    <BrandIntro scope="login" />
    {await renderAuthPage("login", props)}
  </>;
}
