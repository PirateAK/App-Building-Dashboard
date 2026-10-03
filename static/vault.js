/* Client-side vault crypto: AES-256-GCM + PBKDF2-SHA256 (WebCrypto).
   The passphrase never leaves the browser — the server only stores
   opaque ciphertext + IV + salt. */
"use strict";

const PBKDF2_ITERATIONS = 310000;

function bytesToB64(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const VaultCrypto = {
  /** Random salt for key derivation (16 bytes, base64). */
  newSaltB64() {
    return bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
  },

  /** Derive an AES-GCM key from passphrase + base64 salt. */
  async deriveKey(passphrase, saltB64) {
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase.normalize("NFKC")),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: b64ToBytes(saltB64),
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256",
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  },

  /** Encrypt a JSON-serializable value; returns { ciphertext, iv } in base64. */
  async encryptJSON(key, value) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(JSON.stringify(value))
    );
    return { ciphertext: bytesToB64(new Uint8Array(ct)), iv: bytesToB64(iv) };
  },

  /** Decrypt { ciphertext, iv } back to the original value. Throws on wrong key. */
  async decryptJSON(key, ciphertextB64, ivB64) {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(ivB64) },
      key,
      b64ToBytes(ciphertextB64)
    );
    return JSON.parse(new TextDecoder().decode(pt));
  },
};

if (typeof window !== "undefined") window.VaultCrypto = VaultCrypto;
if (typeof module !== "undefined" && module.exports) module.exports = VaultCrypto;
