// A guest has set up a wedding without an email: a Supabase anonymous user, signed in on one phone.
// They can use everything that's free. Inviting someone and paying wait until they add an email.
export const isGuest = (user: { is_anonymous?: boolean } | null | undefined): boolean => user?.is_anonymous === true;

// Where a guest adds their email to keep their wedding.
export const keepPath = (weddingId: string) => `/w/${weddingId}/keep`;

export const GUEST_RISK = "Your wedding is only in this browser on this phone. If you clear your browser or lose your phone, it can't be got back.";

// Turning a guest into an account with an email.
export function addEmailError(code: string | undefined, status?: number): string {
  if (code === "email_exists" || code === "user_already_exists") {
    return "That email already has a Tondolo account. Use a different email to keep this wedding. (Signing in with that email here would leave this wedding behind.)";
  }
  if (status === 429 || code === "over_email_send_rate_limit") return "We've just sent you an email. Wait a minute, then try again.";
  return "We couldn't send the email just now. Check the address and try again.";
}

// Starting as a guest.
export function guestStartError(code: string | undefined, status?: number): string {
  if (code === "anonymous_provider_disabled") return "Starting without an email isn't switched on yet. Add your email above instead.";
  if (status === 429 || code === "over_request_rate_limit") return "Too many people have started from here in the last hour. Try again later, or add your email above.";
  return "We couldn't start your wedding just now. Try again, or add your email above.";
}

// The name a guest types when they add their email: none (or the same) means leave it as it is.
// Someone who started without an email is called "You", so the field starts empty for them.
export function nameToSave(typed: string, current: string): string | null {
  const name = typed.trim().slice(0, 60);
  return name && name !== current ? name : null;
}
export const startingName = (current: string): string => (current.trim().toLowerCase() === "you" ? "" : current);
