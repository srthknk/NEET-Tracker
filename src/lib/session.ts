import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";

declare module "iron-session" {
  interface IronSessionData {
    isLoggedIn?: boolean;
  }
}

type TrackerSession = {
  isLoggedIn: boolean;
};

function getSessionOptions(): SessionOptions {
  const password = process.env.SESSION_PASSWORD;

  if (!password || password.length < 32) {
    throw new Error("SESSION_PASSWORD must be at least 32 characters long.");
  }

  return {
    cookieName: "neet-tracker-session",
    password,
    ttl: 60 * 60 * 24 * 30,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  };
}

export async function getSession() {
  return getIronSession<TrackerSession>(await cookies(), getSessionOptions());
}
