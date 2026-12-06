// Bonfire has no hosted Bonfire Connect: sign-in stays off without a Clerk key, and `.invalid`
// never resolves, so the relay is never reached.
export const CLERK_PUBLISHABLE_KEY = "";
export const CLERK_RELAY_JWT_TEMPLATE = "t3-relay";
export const RELAY_URL = "https://relay.bonfire.invalid";
