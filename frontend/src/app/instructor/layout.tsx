import { AppShell } from "@/components/layout/AppShell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppShell area="instructor">{children}</AppShell>;
}
