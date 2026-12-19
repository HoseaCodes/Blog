// Hands the editor's draft to the live preview tab (/admin/blog/preview).
//
// Everything stays in this browser: localStorage holds the latest draft so a
// freshly opened (or reloaded) preview tab has something to show, and a
// BroadcastChannel pushes each change while both tabs are open. The 'storage'
// event and a re-read on visibilitychange cover browsers without
// BroadcastChannel and iOS Safari, which throttles a background tab.

export const LIVE_PREVIEW_PATH = '/admin/blog/preview';
export const LIVE_PREVIEW_WINDOW = 'hc-live-preview';
const STORAGE_KEY = 'hc:live-preview:v1';
const CHANNEL = 'hc-live-preview';

let channel = null;
const getChannel = () => {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL);
  }
  return channel;
};

export const publishDraft = (article) => {
  const payload = JSON.stringify({ article, sentAt: Date.now() });
  try {
    localStorage.setItem(STORAGE_KEY, payload);
  } catch (_) {
    // Quota or private mode: the channel below still updates an open tab.
  }
  getChannel()?.postMessage(payload);
};

export const readDraft = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
};

// Calls onDraft({ article, sentAt }) with each newer draft. Returns cleanup.
export const subscribeDraft = (onDraft) => {
  let lastSentAt = 0;
  const deliver = (data) => {
    if (data && data.article && data.sentAt > lastSentAt) {
      lastSentAt = data.sentAt;
      onDraft(data);
    }
  };
  const parse = (raw) => { try { return JSON.parse(raw); } catch (_) { return null; } };

  deliver(readDraft());

  const ch = getChannel();
  const onMessage = (e) => deliver(parse(e.data));
  const onStorage = (e) => { if (e.key === STORAGE_KEY && e.newValue) deliver(parse(e.newValue)); };
  const onVisible = () => { if (document.visibilityState === 'visible') deliver(readDraft()); };

  ch?.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    ch?.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisible);
  };
};

// The editor's draft shape -> the published-article shape MainContainer reads.
// Mirrors the save/publish payloads in EnterpriseCreateArticle.
export const toDetailArticle = (article = {}) => ({
  _id: 'live-preview',
  title: article.title || 'Untitled',
  subtitle: article.subtitle || '',
  description: article.description || '',
  markdown: article.content || '',
  images: article.media?.featuredImage
    ? { ...article.media.featuredImage, url: article.media.featuredImage.secure_url || article.media.featuredImage.url }
    : null,
  tags: article.metadata?.tags || [],
  categories: article.metadata?.category ? [article.metadata.category] : [],
  createdAt: article.publishedAt || article.createdAt || new Date().toISOString(),
  likes: 0,
  comments: [],
  commentCount: 0,
});
