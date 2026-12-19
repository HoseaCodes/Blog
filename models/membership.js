import mongoose from 'mongoose';

// A paid reader membership (Stripe subscription), keyed by email. Kept in
// step with Stripe by the webhook: status and currentPeriodEnd decide access.
const membershipSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    stripeCustomerId: { type: String, default: null, index: true },
    stripeSubscriptionId: { type: String, default: null, index: true },
    status: { type: String, default: 'incomplete' },
    currentPeriodEnd: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model('Memberships', membershipSchema);
