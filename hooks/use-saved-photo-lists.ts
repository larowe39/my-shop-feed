import { useRef, useState } from "react";
import { savedPhotoLists } from "../lib/savedPhotoLists";
import type { SavedPhotoList } from "../lib/savedPhotoListStore";

const messages = {
  invalid: "Use a different list name or retry the action.",
  duplicate: "You already have a list with that name.",
  limit: "You’ve reached the space limit for lists on this device.",
  unavailable: "Couldn’t change your private lists on this device. Try again.",
};

export function useSavedPhotoLists(accountId: string) {
  const [expanded, setExpanded] = useState(false);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [lists, setLists] = useState<SavedPhotoList[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const lock = useRef(false);
  const load = async () => {
    if (lock.current) return;
    lock.current = true;
    setPhase("loading");
    setMessage(null);
    try {
      setLists(await savedPhotoLists.load(accountId));
      setPhase("ready");
    } catch {
      setPhase("error");
      setMessage("Couldn’t open your private lists on this device.");
    } finally { lock.current = false; }
  };
  const toggle = () => {
    setExpanded(!expanded);
    if (!expanded && phase === "idle") void load();
  };
  const change = async (action: Parameters<typeof savedPhotoLists.change>[1]) => {
    if (lock.current || phase !== "ready") return false;
    lock.current = true;
    setPending(true);
    setMessage(null);
    try {
      const result = await savedPhotoLists.change(accountId, action);
      if (!result.ok) {
        setMessage(messages[result.reason]);
        return false;
      }
      setLists(result.lists);
      if (result.selected !== undefined) setSelected(result.selected);
      else if (action.kind === "delete") setSelected((prev) => prev === action.listId ? null : prev);
      return true;
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  return {
    expanded, toggle, phase, load, lists, selected, setSelected,
    activeList: lists.find((l) => l.id === selected) ?? null, pending, message, change,
  };
}
