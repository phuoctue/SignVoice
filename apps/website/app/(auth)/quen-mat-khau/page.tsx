import { authMetadata, type AuthPageProps, renderAuthPage } from "../auth-page";

export function generateMetadata() {
  return authMetadata("forgot");
}

export default function Page(props: AuthPageProps) {
  return renderAuthPage("forgot", props);
}
