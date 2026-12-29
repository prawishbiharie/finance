import { ProfileForm } from "@/components/settings/profile-form";
import { VerifyEmailNotice } from "@/components/settings/security";
import { emailEnabled } from "@/lib/mailer";
import { requireSession } from "@/lib/session";
import { storageEnabled } from "@/server/s3";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { user } = await requireSession();
  return (
    <>
      {emailEnabled && !user.emailVerified && <VerifyEmailNotice email={user.email} />}
      <ProfileForm
        defaults={{ name: user.name, displayName: user.displayName ?? "" }}
        email={user.email}
        image={user.image}
        pictures={storageEnabled}
      />
    </>
  );
}
