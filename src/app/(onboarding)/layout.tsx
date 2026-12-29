import { SignOutButton } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/** First-run screens after sign-up: no sidebar yet, just the logo and one card. */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-6 py-12">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <SignOutButton />
        <ThemeToggle />
      </div>
      <Logo className="mb-8 text-lg" />
      <div className="w-full max-w-lg">{children}</div>
    </main>
  );
}
