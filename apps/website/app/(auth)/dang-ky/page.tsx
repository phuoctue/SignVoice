import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export function generateMetadata() {
  return authMetadata("register");
}

export default function Page(props: AuthPageProps) {
  return renderAuthPage("register", props);
}
