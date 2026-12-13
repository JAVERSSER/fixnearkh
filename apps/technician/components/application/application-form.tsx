"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LocateFixed, Send } from "lucide-react";
import { DEFAULT_CATEGORIES } from "@fixnear/core";
import { Button, CategoryIcon, Input, Textarea, useToast } from "@fixnear/ui";
import { submitApplication } from "@/lib/application-actions";
import { applicationSchema, type ApplicationInput } from "@/lib/application-schema";

/** A new technician's request to join. FixNear reviews it before the account can be used. */
export function ApplicationForm({ initial, resubmit }: { initial: ApplicationInput; resubmit: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [locating, setLocating] = useState(false);
  const { register, control, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm<ApplicationInput>({
    resolver: zodResolver(applicationSchema),
    defaultValues: initial,
  });
  const lat = watch("lat");

  function locate() {
    if (!navigator.geolocation) return toast({ tone: "error", title: "Location isn't available on this device" });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setValue("lat", Number(p.coords.latitude.toFixed(6)), { shouldDirty: true });
        setValue("lng", Number(p.coords.longitude.toFixed(6)), { shouldDirty: true });
        setLocating(false);
      },
      () => { setLocating(false); toast({ tone: "error", title: "Couldn't get your location", description: "Allow location access, or leave it — FixNear can set it later." }); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const onSubmit = async (v: ApplicationInput) => {
    const r = await submitApplication(v);
    if (!r.ok) return toast({ tone: "error", title: "Couldn't send your application", description: r.error });
    toast({ tone: "success", title: "Application sent", description: "FixNear will review it and contact you." });
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Full name" required autoComplete="name" error={errors.fullName ? "2–80 characters" : undefined} {...register("fullName")} />
        <Input label="Name in Khmer (optional)" error={errors.nameKm ? "Up to 80 characters" : undefined} {...register("nameKm")} />
        <Input label="Phone" required type="tel" inputMode="tel" autoComplete="tel" placeholder="012 345 678" hint="FixNear calls this number to check your application" error={errors.phone ? "Enter a valid phone number" : undefined} {...register("phone")} />
        <Input label="District" required placeholder="e.g. Toul Kork" error={errors.district ? "Enter your district" : undefined} {...register("district")} />
      </div>

      <Controller
        control={control}
        name="categories"
        render={({ field }) => (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">What work do you do?</legend>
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
                    {c.en} <span className="font-khmer text-xs text-ink-subtle">{c.km}</span>
                  </button>
                );
              })}
            </div>
            {errors.categories && <p role="alert" className="mt-1.5 text-xs text-danger">Choose at least one.</p>}
          </fieldset>
        )}
      />

      <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-end">
        <Input label="Years of experience" type="number" inputMode="numeric" min={0} max={60} error={errors.yearsExperience ? "0–60" : undefined} {...register("yearsExperience")} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" loading={locating} leftIcon={<LocateFixed className="size-4" />} onClick={locate}>
            {lat != null ? "Update my location" : "Use my current location"}
          </Button>
          <span className="text-xs text-ink-muted">{lat != null ? "Location saved ✓ — customers nearby will find you" : "Optional: where customers will see you on the map"}</span>
        </div>
      </div>
      <Textarea label="About you (optional)" rows={4} maxLength={600} placeholder="Your experience, tools, certificates, the areas you cover…" error={errors.bio ? "Up to 600 characters" : undefined} {...register("bio")} />

      <Button type="submit" size="lg" fullWidth loading={isSubmitting} leftIcon={<Send className="size-4" />}>
        {resubmit ? "Send again for review" : "Send application"}
      </Button>
    </form>
  );
}
