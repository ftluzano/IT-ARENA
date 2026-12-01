import { auth, currentUser } from "@clerk/nextjs/server";

export type UserIdentity = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
};

export async function getUserIdentity(): Promise<UserIdentity | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const user = await currentUser();
  const displayName =
    user?.fullName?.trim() ||
    user?.username?.trim() ||
    user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
    "Player";

  return { userId, displayName, avatarUrl: user?.imageUrl ?? null };
}

export function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}
