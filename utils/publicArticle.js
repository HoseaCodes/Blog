import mongoose from "mongoose";
import Articles from "../models/article.js";

// An article is public when it isn't a draft and isn't archived. (Most live
// articles don't have `published: true`, so don't test that.)
export const PUBLIC_ARTICLE_FILTER = { draft: { $ne: true }, archived: { $ne: true } };

// Finds a public article by Mongo id or slug.
export async function findPublicArticle(idOrSlug, projection) {
  const key = String(idOrSlug || "").trim();
  if (!key) return null;
  if (mongoose.isValidObjectId(key)) {
    const byId = await Articles.findOne({ _id: key, ...PUBLIC_ARTICLE_FILTER }, projection).lean();
    if (byId) return byId;
  }
  return Articles.findOne({ slug: key, ...PUBLIC_ARTICLE_FILTER }, projection).lean();
}
