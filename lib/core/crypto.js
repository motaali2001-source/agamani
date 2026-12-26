// Web Crypto works the same in Node 20+ and in browsers, so sign-in code runs in both.
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const unhex = s => new Uint8Array((s.match(/../g) || []).map(x => parseInt(x, 16)));
export const sha256 = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
export function sameText(a, b) {
  a = String(a || "");
  b = String(b || "");
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function randomToken(bytes = 32) {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer);
}
function pick(alphabet, n) {
  let out = "";
  const cap = 256 - (256 % alphabet.length);
  while (out.length < n)
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2)))
      if (b < cap && out.length < n) out += alphabet[b % alphabet.length];
  return out;
}
export const newId = (n = 12) => pick("23456789abcdefghjkmnpqrstuvwxyz", n);
export const newCode = (n = 6) => pick("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", n);
export const digits = n => pick("0123456789", n);
export const newPassword = () =>
  `${pick("abcdefghjkmnpqrstuvwxyz", 4)}-${pick("23456789", 4)}-${pick("abcdefghjkmnpqrstuvwxyz", 4)}`;

const ROUNDS = 210000; // PBKDF2-HMAC-SHA512
async function derive(password, salt, rounds) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt, iterations: rounds }, key, 256)
  );
}
export async function hashPass(password, rounds = ROUNDS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `p2$${rounds}$${hex(salt.buffer)}$${await derive(password, salt, rounds)}`;
}
export async function checkPass(password, stored) {
  const [tag, rounds, salt, want] = String(stored || "").split("$");
  if (tag !== "p2" || !want) return false;
  return sameText(await derive(password, unhex(salt), Number(rounds)), want);
}
