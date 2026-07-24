/** SHA-256 (hex) of a UTF-8 string via WebCrypto — available in browsers and Node 18+. */
export async function sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Build a snapshot manifest (path -> content hash) from a file map. */
export async function buildManifest(
  files: Record<string, string>,
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    Object.entries(files).map(
      async ([path, content]) => [path, await sha256(content)] as const,
    ),
  );
  return Object.fromEntries(entries);
}
