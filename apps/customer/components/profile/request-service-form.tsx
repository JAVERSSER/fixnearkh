"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, Loader2, LocateFixed, MapPin, Mic, Send, Trash2, X } from "lucide-react";
import { PREFERRED_TIME_LABEL, getCategory, parseCoordinates, type OutgoingMessage, type PreferredTime, type Technician } from "@fixnear/core";
import { Button, CategoryIcon, FileUpload, IconButton, Input, Modal, Textarea, VoicePlayer, VoiceRecorderBar, cn, useToast, useVoiceRecorder } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useSendToTechnician } from "@fixnear/comms";
import { serviceRequestSchema, type ServiceRequestInput } from "@/lib/request-schema";
import { createServiceRequest } from "@/lib/actions";

const TIMES: PreferredTime[] = ["asap", "morning", "afternoon", "evening"];
type Voice = { blob: Blob; durationMs: number; url: string };

/** Big tappable tile; used for service type and time. */
function Tile({ selected, onClick, children, className }: { selected: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "relative flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
        selected ? "border-brand bg-mint-soft text-brand-deep" : "border-line-strong bg-surface text-ink enabled:hover:border-brand",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      {children}
      {selected && <Check className="ml-auto size-4 shrink-0 text-brand" aria-hidden />}
    </button>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">
        {title} {hint && <span className="font-normal text-ink-subtle">{hint}</span>}
      </h3>
      {children}
    </section>
  );
}

/**
 * Request form built for phones: only the location is required; everything
 * else is optional. Photos and a voice note go to the technician through chat
 * (needs a signed-in customer).
 */
export function RequestServiceModal({ technician, open, onClose }: { technician: Technician; open: boolean; onClose: () => void }) {
  const { t, locale } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const chat = useSendToTechnician();
  const [files, setFiles] = useState<File[]>([]);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [locating, setLocating] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const recorder = useVoiceRecorder((message) => toast({ tone: "error", title: t("req.voiceError"), description: message }));
  const today = new Date().toISOString().slice(0, 10);

  const { register, handleSubmit, setValue, watch, reset, formState: { errors, isSubmitting } } = useForm<ServiceRequestInput>({
    resolver: zodResolver(serviceRequestSchema),
    defaultValues: { category: technician.categories[0], time: "asap", date: today, address: "" },
  });
  const [category, time, address, date, lat, lng] = watch(["category", "time", "address", "date", "lat", "lng"]);
  // GPS sits next to the typed address; an old-style coordinates address counts too.
  const pinned = lat != null && lng != null ? { lat, lng } : parseCoordinates(address);
  const busy = isSubmitting;
  const recording = recorder.state !== "idle";

  function clearMedia() {
    if (voice) URL.revokeObjectURL(voice.url);
    setVoice(null);
    setFiles([]);
    recorder.reset();
  }
  function close() {
    if (busy) return;
    clearMedia();
    onClose();
  }

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      toast({ tone: "error", title: t("req.noGps") });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setValue("lat", Number(p.coords.latitude.toFixed(6)));
        setValue("lng", Number(p.coords.longitude.toFixed(6)), { shouldValidate: true });
      },
      () => {
        setLocating(false);
        toast({ tone: "error", title: t("req.gpsDenied"), description: t("req.gpsDeniedBody") });
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  const onSubmit = async (data: ServiceRequestInput) => {
    const media: OutgoingMessage[] = [
      ...files.map((file): OutgoingMessage => ({ kind: file.type.startsWith("video/") ? "video" : "image", file })),
      ...(voice ? [{ kind: "voice", blob: voice.blob, durationMs: voice.durationMs } as const] : []),
    ];
    const withMedia = chat.signedIn && media.length > 0;

    const result = await createServiceRequest(technician.id, { ...data, mediaInChat: withMedia });
    if (!result.ok) {
      toast({ tone: "error", title: t("req.failed"), description: result.error });
      return;
    }

    if (withMedia) {
      try {
        await chat.send(technician.id, [{ kind: "text", body: t("req.mediaIntro", { code: result.data.code }) }, ...media]);
      } catch (e) {
        toast({ tone: "info", title: t("req.mediaFailed"), description: e instanceof Error ? e.message : undefined });
      }
    }

    toast({ tone: "success", title: t("req.sent", { name: technician.name }), description: t("req.sentBody", { code: result.data.code }) });
    reset();
    clearMedia();
    setMoreOpen(false);
    onClose();
    router.refresh();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("req.title")}
      description={t("req.subtitle", { name: technician.name })}
      footer={
        <Button type="submit" form="request-form" size="lg" fullWidth loading={busy} leftIcon={<Send className="size-5" />} disabled={recording}>
          {busy ? t("req.sending") : t("req.send")}
        </Button>
      }
    >
      <form id="request-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5">
          <p className="rounded-xl bg-mint-soft px-3 py-2.5 text-sm text-brand-deep">{t("req.allOptional")}</p>

          {technician.categories.length > 1 && (
            <Section title={t("req.service")}>
              <div className="grid grid-cols-2 gap-2">
                {technician.categories.map((c) => {
                  const meta = getCategory(c);
                  return (
                    <Tile key={c} selected={category === c} onClick={() => setValue("category", c)}>
                      <CategoryIcon slug={c} className="size-5 shrink-0 text-brand" />
                      <span className="min-w-0 truncate">{locale === "km" ? meta.km : meta.en}</span>
                    </Tile>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title={t("req.problem")} hint={t("req.optional")}>
            <Textarea aria-label={t("req.problem")} rows={3} placeholder={t("req.problemPlaceholder")} error={errors.description?.message} {...register("description")} />
            {chat.signedIn ? (
              recording ? (
                <div className="overflow-hidden rounded-xl border border-line">
                  <VoiceRecorderBar
                    recorder={recorder}
                    onSend={(blob, durationMs) => setVoice({ blob, durationMs, url: URL.createObjectURL(blob) })}
                  />
                </div>
              ) : voice ? (
                <div className="flex items-center gap-2 rounded-xl border border-line p-2">
                  <VoicePlayer load={async () => voice.url} durationMs={voice.durationMs} className="min-w-0 flex-1" />
                  <IconButton label={t("req.removeVoice")} icon={<Trash2 />} className="text-danger" onClick={() => { URL.revokeObjectURL(voice.url); setVoice(null); }} />
                </div>
              ) : (
                <Button variant="outline" size="lg" fullWidth leftIcon={<Mic className="size-5" />} onClick={() => void recorder.start()}>
                  {t("req.recordVoice")}
                </Button>
              )
            ) : null}
          </Section>

          {chat.signedIn ? (
            <Section title={t("req.photos")} hint={t("req.optional")}>
              <FileUpload accept={["image/*", "video/*"]} maxFiles={4} maxSizeMB={25} value={files} onChange={setFiles} hint={t("req.photosHint")} />
            </Section>
          ) : !chat.loading ? (
            <p className="rounded-xl border border-dashed border-line px-3 py-2.5 text-xs text-ink-muted">
              {t("req.signInForMedia")} <Link href="/messages" className="font-medium text-brand hover:underline">{t("req.signIn")}</Link>
            </p>
          ) : null}

          <Section title={t("req.where")} hint={t("req.required")}>
            {pinned ? (
              <div className="flex items-center gap-3 rounded-xl border border-brand bg-mint-soft px-3 py-2.5">
                <MapPin className="size-5 shrink-0 text-brand" aria-hidden />
                <span className="min-w-0 flex-1 text-sm font-medium text-brand-deep">{t("req.pinned")}</span>
                <IconButton label={t("req.removePin")} icon={<X />} onClick={() => { setValue("lat", undefined); setValue("lng", undefined); if (parseCoordinates(address)) setValue("address", ""); }} />
              </div>
            ) : null}
            {pinned ? (
              <>
                <Input aria-label={t("req.addressDetails")} placeholder={t("req.addressDetails")} {...register("address")} />
                <p className="text-xs text-ink-muted">{t("req.pinOnMap", { name: technician.name })}</p>
              </>
            ) : (
              <>
                <Button variant="outline" size="lg" fullWidth loading={locating} leftIcon={<LocateFixed className="size-5" />} onClick={useMyLocation}>
                  {locating ? t("req.locating") : t("req.useLocation")}
                </Button>
                <Input aria-label={t("req.typeAddress")} placeholder={t("req.typeAddress")} error={errors.address ? t("req.whereRequired") : undefined} {...register("address")} />
              </>
            )}
            <p className="text-xs text-ink-muted">{t("req.privacy", { name: technician.name })}</p>
          </Section>

          <Section title={t("req.when")}>
            <div className="grid grid-cols-2 gap-2">
              {TIMES.map((v) => (
                <Tile key={v} selected={time === v} onClick={() => setValue("time", v)} className="text-xs">
                  {PREFERRED_TIME_LABEL[v][locale]}
                </Tile>
              ))}
            </div>
            {time !== "asap" && (
              <Input type="date" label={t("req.day")} min={today} value={date ?? today} onChange={(e) => setValue("date", e.target.value || today)} />
            )}
          </Section>

          <div>
            <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} className="inline-flex items-center gap-1 text-sm font-medium text-brand">
              <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} aria-hidden /> {t("req.more")}
            </button>
            {moreOpen && (
              <Textarea wrapperClassName="mt-2" aria-label={t("req.more")} rows={2} placeholder={t("req.notesPlaceholder")} error={errors.notes?.message} {...register("notes")} />
            )}
          </div>

          {busy && (
            <p role="status" className="flex items-center gap-2 text-xs text-ink-muted"><Loader2 className="size-3.5 animate-spin" aria-hidden /> {t("req.sending")}</p>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
