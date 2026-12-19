import mongoose from 'mongoose';

// A shareable, time-limited link that unlocks one members article for anyone
// who holds it: /blog/<slug>?pass=<token>. Created by the admin from the
// editor's Access tab. Expired or revoked passes stop working immediately
// because every article fetch re-checks them here.
const articlePassSchema = new mongoose.Schema({
    token: { type: String, required: true, unique: true },
    article: { type: mongoose.Schema.Types.ObjectId, ref: 'Articles', required: true, index: true },
    label: { type: String, trim: true, default: '', maxlength: 80 },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    opens: { type: Number, default: 0 },
    lastOpenedAt: { type: Date, default: null },
    createdBy: { type: String, default: null },
}, { timestamps: true });

export default mongoose.model('ArticlePasses', articlePassSchema);
