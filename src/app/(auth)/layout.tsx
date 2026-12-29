import { ForgetWorkspace } from "@/components/forget-workspace";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-6 py-12">
      <ForgetWorkspace />
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Logo className="mb-8 text-lg" />
      <div className="w-full max-w-sm rounded-xl border border-border bg-popover p-6 shadow-sm">
        {children}
      </div>
    </main>
  );
}
