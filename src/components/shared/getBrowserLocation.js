"use client";

/** Best-effort device location for session/workshop creation — resolves
 * to null (never rejects) on denial, timeout, or an unsupported browser,
 * so a missing/declined location never blocks creating a session. */
export function getBrowserLocation(timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}
