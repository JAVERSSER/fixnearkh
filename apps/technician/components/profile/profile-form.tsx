"use client";

import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save } from "lucide-react";
import { DEFAULT_CATEGORIES, type Technician } from "@fixnear/core";
import { Button, Card, CardHeader, CategoryIcon, Input, Textarea, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { saveProfile } from "@/lib/profile-actions";
import { profileSchema, type ProfileInput } from "@/lib/profile-schema";

/** The fields a technician may change themselves. Name, verification and ratings are FixNear's. */
export function ProfileForm({ technician: t0 }: { technician: Technician }) {
  const { t, locale } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      nameKm: t0.nameKm ?? "",
      bio: t0.bio,
      district: t0.district,
      categories: t0.categories,
      skills: t0.skills.join(", "),
      serviceAreas: t0.serviceAreas.join(", "),
      workingHours: t0.workingHours,
      yearsExperience: t0.yearsExperience,
      startingPrice: t0.startingPrice ?? "",
    },
  });
  const bad = (e: unknown) => (e ? t("prof.invalid") : undefined);

  const onSubmit = async (v: ProfileInput) => {
    const r = await saveProfile(v);
    if (!r.ok) return toast({ tone: "error", title: t("prof.saveFailed"), description: r.error });
    reset(v);
    toast({ tone: "success", title: t("prof.saved"), description: t("prof.savedBody") });
    router.refresh();
  };

  return (
    <Card>
      <CardHeader title={t("prof.edit")} description={t("prof.editBody")} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4 border-t border-line px-4 py-4 sm:px-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t("prof.nameKm")} hint={t("prof.nameHint")} error={bad(errors.nameKm)} {...register("nameKm")} />
          <Input label={t("prof.district")} required error={bad(errors.district)} {...register("district")} />
        </div>
        <Textarea label={t("prof.bio")} rows={4} maxLength={600} placeholder={t("prof.bioPlaceholder")} error={bad(errors.bio)} {...register("bio")} />

        <Controller
          control={control}
          name="categories"
          render={({ field }) => (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t("prof.categories")}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEFAULT_CATEGORIES.map((c) => {
                  const on = field.value.includes(c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      aria-pressed={on}
                      onClick={() => field.onChange(on ? field.value.filter((x) => x !== c.slug) : [...field.value, c.slug])}
                      className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${on ? "border-brand bg-mint-soft font-medium text-brand-deep" : "border-line bg-surface hover:border-brand"}`}
                    >
                      <CategoryIcon slug={c.slug} className="size-4 shrink-0 text-brand" />
                      {locale === "km" ? c.km : c.en}
                    </button>
                  );
                })}
              </div>
              {errors.categories && <p role="alert" className="mt-1.5 text-xs text-danger">{t("prof.categoriesError")}</p>}
            </fieldset>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t("prof.skills")} hint={t("prof.listHint")} error={bad(errors.skills)} {...register("skills")} />
          <Input label={t("prof.areas")} hint={t("prof.listHint")} error={bad(errors.serviceAreas)} {...register("serviceAreas")} />
          <Input label={t("prof.hours")} placeholder={t("prof.hoursPlaceholder")} error={bad(errors.workingHours)} {...register("workingHours")} />
          <div className="grid grid-cols-2 gap-3">
            <Input label={t("prof.yearsField")} type="number" inputMode="numeric" min={0} max={60} error={bad(errors.yearsExperience)} {...register("yearsExperience")} />
            <Input label={t("prof.price")} type="number" inputMode="decimal" step="0.01" min={0} hint={t("prof.priceHint")} error={bad(errors.startingPrice)} {...register("startingPrice")} />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty} leftIcon={<Save className="size-4" />}>{t("prof.save")}</Button>
        </div>
      </form>
    </Card>
  );
}
