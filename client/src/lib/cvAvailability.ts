/** An older API, missing configuration or failed check must not expose a broken
 * server-upload action. Local file analysis remains available independently. */
export async function getVideoServiceAvailability(
  apiBase: string,
  token: string,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const response = await fetch(`${apiBase}/availability`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
      cache: "no-store",
    });
    if (!response.ok) return false;
    const data: unknown = await response.json();
    return (
      typeof data === "object" &&
      data !== null &&
      "configured" in data &&
      data.configured === true
    );
  } catch {
    return false;
  }
}
