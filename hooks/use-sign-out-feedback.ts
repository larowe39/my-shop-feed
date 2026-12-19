import { useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";

export function useSignOutFeedback() {
  const { user, signOut } = useAuth();
  const viewerId = user?.id;
  const currentViewer = useRef(viewerId);
  const pending = useRef<object | null>(null);
  const [feedback, setFeedback] = useState<{ viewer: string; status: "busy" | "error" } | null>(null);

  useLayoutEffect(() => {
    currentViewer.current = viewerId;
    setFeedback(null);
    return () => {
      currentViewer.current = undefined;
      pending.current = null;
    };
  }, [viewerId]);

  const requestSignOut = async () => {
    if (!viewerId || pending.current || currentViewer.current !== viewerId) return;
    const attempt = {};
    pending.current = attempt;
    setFeedback({ viewer: viewerId, status: "busy" });
    let failed = false;
    try {
      await signOut();
    } catch {
      failed = true;
    } finally {
      if (pending.current === attempt) {
        pending.current = null;
        setFeedback(failed ? { viewer: viewerId, status: "error" } : null);
      }
    }
  };

  return {
    requestSignOut,
    signingOut: !!viewerId && feedback?.viewer === viewerId && feedback.status === "busy",
    signOutError: !!viewerId && feedback?.viewer === viewerId && feedback.status === "error",
  };
}
