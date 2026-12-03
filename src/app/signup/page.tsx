import AuthForm from "@/components/AuthForm";
import FadeIn from "@/components/FadeIn";
import { safeNext } from "@/lib/auth";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:py-20">
      <FadeIn>
        <h1 className="font-display text-3xl font-bold tracking-tight">Create account</h1>
        <p className="mb-8 mt-2 text-muted">Order, approve proofs and reorder in one place.</p>
        <AuthForm mode="signup" next={safeNext(next)} />
      </FadeIn>
    </main>
  );
}
