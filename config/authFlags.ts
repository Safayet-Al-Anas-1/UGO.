/**
 * Feature flags for the authentication screens.
 *
 * Google is no longer offered when creating an account: the first step now
 * proves the @ulab.edu.bd address with a 6-digit email code instead. The old
 * Google implementation is kept in the repository behind this flag, turned off,
 * so it can only be restored deliberately.
 */
export const GOOGLE_SIGNUP_ENABLED = false;
