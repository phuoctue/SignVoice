import {redirect} from "next/navigation";
import { getLocale } from "../../../../../lib/i18n/server";
import { localePath } from "../../../../../lib/i18n/types";

export default async function Page() {
  redirect(localePath("/dang-ky", await getLocale()));
}
