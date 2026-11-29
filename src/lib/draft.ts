/** The Write page's text, kept on this device so a reload or a later visit picks up where you left off. */
const DRAFT_KEY = "inkconvert.draft";

export function readDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

/** Remove the draft so the next person on a shared device can't read it. */
export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* private mode */
  }
}

export function writeDraft(text: string) {
  try {
    localStorage.setItem(DRAFT_KEY, text);
  } catch {
    /* private mode */
  }
}
