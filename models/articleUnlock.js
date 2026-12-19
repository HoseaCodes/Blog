import mongoose from 'mongoose';

// A one-time purchase of a single members article, keyed by the buyer's
// email (readers don't need an account). Written by the Stripe webhook and by
// the post-checkout claim, whichever lands first; stripeSessionId keeps it
// idempotent.
const articleUnlockSchema = new mongoose.Schema({
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    article: { type: mongoose.Schema.Types.ObjectId, ref: 'Articles', required: true },
    stripeSessionId: { type: String, required: true, unique: true },
    amount: { type: Number, default: 0 },
    currency: { type: String, default: 'usd' },
}, { timestamps: true });

articleUnlockSchema.index({ email: 1, article: 1 });

export default mongoose.model('ArticleUnlocks', articleUnlockSchema);
