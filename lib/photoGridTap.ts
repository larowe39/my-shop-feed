export type PhotoGridContact = { controlId: string; beganAt: number };

export function nativePhotoGridContact(controlId: string, contacts: number | undefined, now: number): PhotoGridContact | null {
  return contacts === 1 && Number.isFinite(now) ? { controlId, beganAt: now } : null;
}

export function isQuickPhotoGridTouch(
  contact: PhotoGridContact | null, controlId: string, now: number, webClickDetail?: number,
): boolean {
  if (!contact || contact.controlId !== controlId || webClickDetail === 0) return false;
  const elapsed = now - contact.beganAt;
  return elapsed >= 0 && elapsed <= 380;
}
