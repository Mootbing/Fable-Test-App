import type { Metadata } from "next";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in | Study Forge",
  description: "Sign in to your Study Forge account.",
};

/** Human-readable copy for Auth.js error codes passed back via ?error=. */
function describeAuthError(code: string | undefined): string | null {
  if (!code) return null;
  if (code === "OAuthAccountNotLinked") {
    return "An account with this email already exists. Sign in with your email and password instead — Google sign-in is not linked to it.";
  }
  return "Sign-in failed. Please try again.";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const googleEnabled = Boolean(
    process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
  );

  return (
    <LoginForm
      googleEnabled={googleEnabled}
      urlError={describeAuthError(error)}
    />
  );
}
