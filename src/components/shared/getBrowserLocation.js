"use client";

/** Best-effort device location for session/workshop creation — resolves
 * to null (never rejects) on denial, timeout, or an unsupported browser,
 * so a missing/declined location never blocks creating a session.
 * enableHighAccuracy forces GPS over the fast-but-coarse network/cell
 * fix, maximumAge:0 refuses a stale cached position, and the longer
 * default timeout gives a real GPS fix (often slower than 4s, especially
 * indoors) time to resolve before falling back to null. */
export function getBrowserLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}
