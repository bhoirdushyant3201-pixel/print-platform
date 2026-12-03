import { Suspense } from "react";
import CheckoutForm from "./CheckoutForm";

export default function CheckoutPage() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="text-2xl font-bold">Checkout</h1>
      <Suspense fallback={<p className="mt-4">Loading...</p>}>
        <CheckoutForm />
      </Suspense>
    </main>
  );
}