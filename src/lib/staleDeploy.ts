// After an update, a page that was already open still calls the previous
// version's server actions, which the new server no longer knows. Those
// errors aren't the user's fault: the page just needs reloading.
export function isStaleDeploy(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /Server Action .*(not found|could not be found|Failed to find)|Failed to find Server Action|UnrecognizedActionError|older or newer deployment/i.test(msg);
}

// Reload once (not in a loop if something else is wrong).
export function reloadForUpdate(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(sessionStorage.getItem("synaptic-reloaded") || 0);
    if (Date.now() - last < 30000) return false;
    sessionStorage.setItem("synaptic-reloaded", String(Date.now()));
  } catch {}
  window.location.reload();
  return true;
}
