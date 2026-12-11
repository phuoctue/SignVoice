import type { ReactNode } from "react";
import AppDictionarySectionLayout from "../../../../lib/i18n/app-dictionary-layout";
import { TeacherGate } from "../../../../components/teacher-workspace";

export default function Layout({ children }: { children: ReactNode }) {
  return <AppDictionarySectionLayout><TeacherGate>{children}</TeacherGate></AppDictionarySectionLayout>;
}
