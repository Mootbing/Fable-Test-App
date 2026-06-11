import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { NextResponse } from "next/server";

/**
 * Edge-safe Auth.js configuration.
 *
 * This file is imported by the middleware, which runs on the Edge runtime,
 * so it must not import Prisma, bcrypt, or any other Node-only module.
 * The Credentials provider (which needs both) lives in `src/lib/auth.ts`.
 */

const PROTECTED_PREFIXES = ["/dashboard", "/documents", "/exports", "/settings"];
const AUTH_PAGES = ["/login", "/register"];

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      // Deliberately NO allowDangerousEmailAccountLinking: credentials
      // accounts are created without email verification, so auto-linking a
      // Google sign-in to an existing same-email user would let an attacker
      // pre-register a victim's email and keep password access to the
      // victim's account. Auth.js instead raises OAuthAccountNotLinked,
      // which the login page surfaces with guidance.
    })
  );
}

export const authConfig: NextAuthConfig = {
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  providers,
  callbacks: {
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      const isProtected = PROTECTED_PREFIXES.some(
        (prefix) =>
          pathname === prefix || pathname.startsWith(`${prefix}/`)
      );
      const isAuthPage = AUTH_PAGES.some(
        (page) => pathname === page || pathname.startsWith(`${page}/`)
      );

      // Send authenticated users away from the login/register pages.
      if (isAuthPage && isLoggedIn) {
        return NextResponse.redirect(new URL("/dashboard", request.nextUrl));
      }

      // Returning false on a protected route makes Auth.js redirect to
      // the configured sign-in page ("/login") with a callbackUrl.
      if (isProtected && !isLoggedIn) {
        return false;
      }

      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id && session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
};

export default authConfig;
