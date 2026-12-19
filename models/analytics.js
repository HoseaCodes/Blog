import mongoose from 'mongoose';

// One row per reader event on an article. Readers are counted with a daily
// visitor hash (see utils/analytics.js): no cookie, no IP stored, and the
// hash can't be linked across days. Rows expire after about 13 months.
export const EVENT_TYPES = [
    'view',            // article opened (once per visitor per article per day)
    'read',            // read depth reached; value = 25 | 50 | 75 | 100
    'paywall_view',    // reader hit the paywall
    'signup_request',  // reader asked for the subscriber link from the paywall
    'checkout_start',  // reader started a Stripe checkout; meta.plan
    'purchase',        // checkout completed; value = amount in cents; meta.plan
    'pass_open',       // a valid pass link opened the article
];

const analyticsSchema = new mongoose.Schema({
    articleId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Articles',
        required: true
    },
    eventType: {
        type: String,
        enum: EVENT_TYPES,
        required: true
    },
    visitor: String,
    day: String, // YYYY-MM-DD, UTC
    // Set on events that count once; a unique index drops the repeats.
    dedupeKey: String,
    value: Number,
    referrer: String, // host only, or "Direct"
    device: { type: String, enum: ['mobile', 'tablet', 'desktop'] },
    meta: { plan: String },
    timestamp: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: false
});

analyticsSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
analyticsSchema.index({ timestamp: -1, eventType: 1 });
analyticsSchema.index({ articleId: 1, timestamp: -1 });
analyticsSchema.index({ timestamp: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

const Analytics = mongoose.model('Analytics', analyticsSchema);

export default Analytics;
