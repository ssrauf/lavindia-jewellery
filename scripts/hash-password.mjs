// Usage: node scripts/hash-password.mjs "<password>"  → prints pbkdf2$100000$salt$hash for ADMIN_PASSWORD_HASH
import { webcrypto as c } from 'node:crypto';
const pw = process.argv[2]; if (!pw) { console.error('usage: node scripts/hash-password.mjs <password>'); process.exit(1); }
const salt = c.getRandomValues(new Uint8Array(16)); const it = 100000;
const key = await c.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
const bits = await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, key, 256);
console.log(`pbkdf2$${it}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`);
