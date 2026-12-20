import mongoose from "mongoose";
import Articles from "../models/article.js";

// The one rule for what readers can see, used for articles and projects:
// not a draft and not archived. (Most live articles don't have
// `published: true`, so don't test that.) Spread it into queries; don't copy it.
export const PUBLIC_FILTER = Object.freeze({ draft: { $ne: true }, archived: { $ne: true } });

// Finds a public article by Mongo id or slug.
export async function findPublicArticle(idOrSlug, projection) {
  const key = String(idOrSlug || "").trim();
  if (!key) return null;
  if (mongoose.isValidObjectId(key)) {
    const byId = await Articles.findOne({ _id: key, ...PUBLIC_FILTER }, projection).lean();
    if (byId) return byId;
  }
  return Articles.findOne({ slug: key, ...PUBLIC_FILTER }, projection).lean();
}
