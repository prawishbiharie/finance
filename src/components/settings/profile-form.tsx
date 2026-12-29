"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";

import { FormError, TextField } from "@/components/form/fields";
import { AvatarPicker } from "@/components/settings/avatar-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { profileSchema, type ProfileValues } from "@/lib/schemas";
import { updateProfile } from "@/server/profile-actions";

export function ProfileForm({
  defaults,
  email,
  image,
  pictures,
}: {
  defaults: ProfileValues;
  email: string;
  image?: string | null;
  /** Whether pictures can be stored. */
  pictures: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema) as Resolver<ProfileValues>,
    defaultValues: defaults,
  });

  async function onSubmit(values: ProfileValues) {
    setServerError(undefined);
    const result = await updateProfile(values);
    if (!result.ok) return setServerError(result.error);
    toast.success("Profile updated");
    reset(values); // the saved values become the new baseline for `isDirty`
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <AvatarPicker name={defaults.name} image={image} enabled={pictures} />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <TextField label="Full name" autoComplete="name" error={errors.name?.message} {...register("name")} />
          <TextField
            label="Display name"
            autoComplete="nickname"
            description="What the app calls you. Leave empty to use your first name."
            error={errors.displayName?.message}
            {...register("displayName")}
          />
          <TextField name="email" label="Email" type="email" value={email} readOnly disabled />
          <FormError message={serverError} />
          <Button type="submit" disabled={isSubmitting || !isDirty} className="w-full">
            {isSubmitting ? "Saving…" : "Update profile"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
