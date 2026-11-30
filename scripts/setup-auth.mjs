#!/usr/bin/env node
/**
 * Prints the three secrets HQ's login needs. Nothing is written to disk or sent anywhere.
 *   npm run setup:auth            → asks for a password (hidden), adds an authenticator code
 *   npm run setup:auth -- --no-totp   → password only
 * Paste the output into Vercel (Project → Settings → Environment Variables) and/or .env.local.
 */
import { randomBytes, scrypt as scryptCb } from "node:crypto";
import { stdin, stdout } from "node:process";

const N = 2 ** 15, r = 8, p = 1, KEYLEN = 64;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function hash(password) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, KEYLEN, { N, r, p, maxmem: 256 * N * r }, (err, key) =>
      err ? reject(err) : resolve(["scrypt", N, r, p, salt.toString("base64url"), key.toString("base64url")].join(":"))));
}

function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    let input = "";
    const isTTY = stdin.isTTY;
    if (isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          if (isTTY) stdin.setRawMode(false);
          stdin.pause(); stdin.off("data", onData); stdout.write("\n");
          return resolve(input);
        }
        if (c === "\u0003") process.exit(1);
        if (c === "\u007f") input = input.slice(0, -1); else input += c;
      }
    };
    stdin.on("data", onData);
  });
}

const withTotp = !process.argv.includes("--no-totp");
const pw = await askHidden("Choose a password (12+ characters): ");
if (pw.length < 12) { console.error("Too short. Use 12 or more characters."); process.exit(1); }
const again = await askHidden("Type it again: ");
if (pw !== again) { console.error("They don't match."); process.exit(1); }

const lines = [
  `OWNER_PASSWORD_HASH=${await hash(pw)}`,
  `SESSION_SECRET=${randomBytes(32).toString("base64url")}`,
];
let otpauth = "";
if (withTotp) {
  const secret = base32(randomBytes(20));
  lines.push(`OWNER_TOTP_SECRET=${secret}`);
  otpauth = `otpauth://totp/${encodeURIComponent("tomgehling.com HQ:Tom")}?secret=${secret}&issuer=${encodeURIComponent("tomgehling.com HQ")}&algorithm=SHA1&digits=6&period=30`;
}

console.log("\nAdd these as environment variables (Production) in Vercel, and to .env.local for local dev:\n");
console.log(lines.join("\n"));
if (withTotp) {
  console.log("\nAuthenticator: in 1Password / Google Authenticator choose 'enter a setup key' and paste");
  console.log("the OWNER_TOTP_SECRET value, or open this link on your phone:\n");
  console.log(otpauth);
}
console.log("\nKeep these out of chat and out of git.");
