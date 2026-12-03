import { PageTransition } from "@/components/motion/PageTransition";

/** A template re-mounts on every navigation, so each page gets the short entrance. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
