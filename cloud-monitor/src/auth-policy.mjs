// Cloudflare Workers rejects a single PBKDF2 invocation above 100,000 rounds.
// The iteration count remains stored per account. Existing incompatible accounts
// can use their one-time recovery code to choose a new password.
export const PASSWORD_ITERATIONS = 100_000;
// Validate on create/change/reset only; existing users can log in with their old password.
export const passwordMeetsPolicy = value =>
  typeof value === 'string' && value.length >= 8 && value.length <= 128
  && /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value)
  && /\p{Nd}/u.test(value) && /[^\p{L}\p{N}\s]/u.test(value);

