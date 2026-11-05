import { timingSafeEqual } from "node:crypto";
export function workerAuthorized(
  header: string | null,
  secret: string | undefined,
) {
  if (!secret || secret.length < 32 || !header?.startsWith("Bearer "))
    return false;
  const received = Buffer.from(header.slice(7)),
    expected = Buffer.from(secret);
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}
