import { useEffect, useRef } from 'react';
import axios from 'axios';

// Reader analytics for article pages. Counting happens on the server with a
// daily visitor hash: no cookie, nothing stored on readers' devices.

// The owner's own devices never count. Once an admin signs in on a device it
// is marked for good: signing out clears `isAdmin`, but not this.
const OWNER_DEVICE_KEY = 'hc_owner_device';

export function markOwnerDevice() {
  try { localStorage.setItem(OWNER_DEVICE_KEY, '1'); } catch { /* private mode */ }
}

export function isOwnerDevice() {
  try { return localStorage.getItem(OWNER_DEVICE_KEY) === '1'; } catch { return false; }
}

let landed = false;

// The SPA keeps the landing page's document.referrer for the whole visit, so
// only the first article viewed reports it; later ones came from this site.
function visitReferrer() {
  if (landed) return 'internal';
  landed = true;
  return typeof document !== 'undefined' ? document.referrer || '' : '';
}

export function trackArticleEvent(articleId, type, extra = {}) {
  if (!articleId || isOwnerDevice()) return;
  axios.post('/api/analytics/event', { articleId, type, ...extra }).catch(() => {});
}

export function trackArticleView(articleId) {
  trackArticleEvent(articleId, 'view', { referrer: visitReferrer() });
}

const MILESTONES = [25, 50, 75, 100];

// Reports 25/50/75/100% read depth of the element in `ref`, once each per
// article. "100" means the end of the article body reached the screen.
export function useReadDepth(ref, articleId, enabled) {
  const sent = useRef(new Set());

  useEffect(() => {
    sent.current = new Set();
  }, [articleId]);

  useEffect(() => {
    if (!enabled || !articleId) return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return;
      const seen = Math.min(1, Math.max(0, (window.innerHeight - rect.top) / rect.height));
      for (const m of MILESTONES) {
        if (seen * 100 >= m && !sent.current.has(m)) {
          sent.current.add(m);
          trackArticleEvent(articleId, 'read', { depth: m });
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    // Short articles can be fully on screen without any scrolling; wait a
    // moment so a bounce doesn't count as a read.
    const timer = window.setTimeout(check, 4000);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [ref, articleId, enabled]);
}
