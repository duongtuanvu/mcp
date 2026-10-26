// Cloudflare Workers rejects a single PBKDF2 invocation above 100,000 rounds.
// The iteration count remains stored per account. Existing incompatible accounts
// can use their one-time recovery code to choose a new password.
export const PASSWORD_ITERATIONS = 100_000;
