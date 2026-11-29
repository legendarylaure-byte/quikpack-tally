"use client";

import { signOut } from "firebase/auth";
import { useRouter } from "next/navigation";
import { getAuthClient } from "@/lib/firebase";

export function SignOutButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={async () => {
        const current = getAuthClient().currentUser;
        const token = await current?.getIdToken().catch(() => null);
        if (current) {
          void fetch("/api/activity/auth", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              action: "auth.sign_out",
              email: current.email ?? "",
            }),
          }).catch(() => undefined);
        }
        await signOut(getAuthClient());
        router.replace("/login");
      }}
      className="ui-btn ui-btn--primary rounded-full px-4 py-2 text-sm"
    >
      Sign out
    </button>
  );
}
