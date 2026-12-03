import Stripe from "stripe";

// Server only. Test-mode key from .env.local / Vercel.
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);