import { getServerSession } from "next-auth";
import { headers } from "next/headers";
import { authOptions } from "./auth";
import { mobileSessionUser, mobileToken } from "./mobile-auth";

// The signed-in user: the website's cookie session, or the iPhone app's
// bearer token (lib/mobile-auth.ts).
export async function currentUserId(): Promise<string | undefined> {
  let authorization: string | null = null;
  try {
    authorization = headers().get("authorization");
  } catch {
    // Not inside a request (shouldn't happen for API routes).
  }
  const token = mobileToken(authorization);
  if (token) return mobileSessionUser(token);
  const session = await getServerSession(authOptions);
  return session?.user?.id;
}
