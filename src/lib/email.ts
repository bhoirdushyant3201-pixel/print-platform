import { Resend } from "resend";

// Never throws: an email problem must not block an order.
// It returns { ok, error } so a caller (and the admin test route) can see what happened.
// Note: the Resend library does NOT throw when the API rejects a message, it returns
// an `error` object, so that has to be checked explicitly.
export async function sendEmail(to: string, subject: string, html: string) {
  if (!process.env.RESEND_API_KEY) {
    console.error("email skipped: RESEND_API_KEY is not set");
    return { ok: false as const, error: "RESEND_API_KEY is not set" };
  }
  if (!to) return { ok: false as const, error: "No recipient address" };

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "Print Platform <onboarding@resend.dev>",
      to,
      subject,
      html,
    });
    if (error) {
      console.error("email failed:", error);
      return { ok: false as const, error: error.message };
    }
    return { ok: true as const };
  } catch (e) {
    console.error("email failed:", e);
    return { ok: false as const, error: e instanceof Error ? e.message : "Unknown error" };
  }
}
