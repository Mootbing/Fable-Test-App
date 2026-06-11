import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  /**
   * The shape of the session returned by `auth()`, `useSession()`, etc.
   * Augmented so `session.user.id` is always available (populated from the
   * JWT in the `session` callback).
   */
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}
