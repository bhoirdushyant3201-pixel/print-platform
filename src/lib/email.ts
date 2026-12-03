import { Resend } from "resend";

// Fails quietly: an email problem must never block an order.
export async function sendEmail(to: string, subject: string, html: string) {
  try {
    if (!process.env.RESEND_API_KEY || !to) return;
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({
      from: "Print Platform <onboarding@resend.dev>",
      to,
      subject,
      html,
    });
  } catch (e) {
    console.error("email failed", e);
  }
}