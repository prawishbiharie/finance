import "server-only";

/** Where a user's profile picture is stored. */
export const avatarKey = (userId: string) => `avatars/${userId}`;
