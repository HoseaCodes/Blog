import Stripe from "stripe";

// Lazy so the app boots (and tests run) without Stripe configured. Callers
// treat null as "payments not set up yet" and hide the paid options.
let client = null;
export function getStripe() {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  client = new Stripe(key);
  return client;
}

// Test hook: lets integration tests swap in a fake client.
export function __setStripeForTests(fake) {
  client = fake;
}
