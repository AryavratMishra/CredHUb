/** Extract the credential ID (and any #s=… / #k=… fragment) from a scanned verify URL or a raw 0x… string. */
export function idFromScan(text) {
  try {
    const u = new URL(text);
    return { id: u.searchParams.get("id") || u.pathname.split("/").pop(), fragment: u.hash };
  } catch {
    return { id: text.trim(), fragment: "" };
  }
}
