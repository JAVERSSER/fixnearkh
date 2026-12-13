"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useComms } from "@fixnear/comms";
import { Button, IconButton } from "@fixnear/ui";

/** On /sign-in: once the browser has a session, let the server decide where to go. */
export function GoHomeWhenSignedIn() {
  const { userId } = useComms();
  const router = useRouter();
  useEffect(() => {
    if (!userId) return;
    router.replace("/");
    router.refresh();
  }, [userId, router]);
  return null;
}

/** Signs out of this app and returns to /sign-in. */
export function SignOutButton({ variant = "button" }: { variant?: "button" | "icon" }) {
  const { supabase } = useComms();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await supabase.auth.signOut();
    router.replace("/sign-in");
    router.refresh();
  }

  if (variant === "icon") return <IconButton label="Sign out" icon={<LogOut />} onClick={signOut} disabled={busy} />;
  return <Button variant="outline" leftIcon={<LogOut className="size-4" />} onClick={signOut} loading={busy}>Sign out</Button>;
}

/** While an application waits for approval: re-check every `seconds` so approval opens the app by itself. */
export function RefreshEvery({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [seconds, router]);
  return null;
}
