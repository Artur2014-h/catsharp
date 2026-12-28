/** Encodes terminal keyboard/paste input as UTF-8 base64 for `terminal_write`. */
export function encodeTerminalInput(data: string): string {
  if (data.length === 0) return "";
  const bytes = new TextEncoder().encode(data);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
