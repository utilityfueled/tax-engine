"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function HostedSignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("Sign-out request failed.");
      router.replace("/account?mode=sign-in");
      router.refresh();
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return <>
    <button className="site-nav-link site-nav-link-small site-nav-sign-out" type="button" onClick={signOut} disabled={pending}>
      Sign Out
    </button>
    {failed && <span role="alert">Could not sign out. Try again.</span>}
  </>;
}
