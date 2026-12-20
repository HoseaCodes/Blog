import React, { useContext, useState, useEffect } from 'react';
import { useParams, useHistory, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import styled from 'styled-components';
import { GlobalState, useLoaded } from '../../../GlobalState';
import moment from 'moment';
import axios from 'axios';
import { trackArticleView } from '../../../Utils/articleAnalytics';
import SideBar from '../../../Components/NavBar/SideBar';
import MainContainer from '../../../Components/Article/MainContainer';
import RightColumn from '../../../Components/Article/RightColumn';

const SITE_URL = 'https://www.hoseacodes.com';

// Pass links (?pass=...) are remembered per article on this device, so the
// reader keeps access after the URL is cleaned up or the tab is reopened.
const passKey = (id) => `hc:pass:${id}`;
const readPass = (id) => {
  try { return localStorage.getItem(passKey(id)) || ''; } catch { return ''; }
};
const writePass = (id, token) => {
  try {
    if (token) localStorage.setItem(passKey(id), token);
    else localStorage.removeItem(passKey(id));
  } catch { /* private mode: the pass still works for this page view */ }
};
const DEFAULT_OG_IMAGE = 'https://www.hoseacodes.com/logo.png';

const stripMarkdown = (md = '') =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_>#~-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const buildDescription = (article) => {
  if (article.description) return article.description.slice(0, 160);
  if (article.subtitle) return article.subtitle.slice(0, 160);
  return stripMarkdown(article.markdown).slice(0, 160);
};

// =============================================
// MEDIUM DESIGN TOKENS
// =============================================
const mediumTheme = {
  colors: {
    background: {
      white: '#0f1216'
    }
  },
  breakpoints: {
    tablet: '1024px'
  }
};

// =============================================
// LAYOUT COMPONENTS
// =============================================
const ArticlePageContainer = styled.div`
  min-height: 100vh;
  background-color: ${mediumTheme.colors.background.white};
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
  overflow-x: clip;
`;

const BlogContent = styled.main`
  display: flex;
  gap: 0;
  width: 100%;
  min-height: 100vh;

  @media (max-width: ${mediumTheme.breakpoints.tablet}) {
    flex-direction: column;
  }
`;

const Notice = styled.div`
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 1000;
  max-width: calc(100vw - 32px);
  padding: 14px 20px;
  border-radius: 12px;
  background: #5bb39e;
  color: #0f1216;
  font-weight: 700;
  font-size: 15px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
`;

// =============================================
// MAIN COMPONENT
// =============================================
const ArticleItem = () => {
  const params = useParams();
  const state = useContext(GlobalState);
  useLoaded("articlesAPI");
  const [isLoggedIn] = state.userAPI.isLoggedIn;
  const [isAdmin] = state.userAPI.isAdmin;
  const [authLoading] = state.userAPI.loading;
  const [user] = state.userAPI.user;
  const [articles] = state.articlesAPI.articles;
  const [callback, setCallback] = state.articlesAPI.callback;
  const [token] = state.token;
  
  const [detailArticle, setDetailArticle] = useState({});
  const [viewComment, setViewComment] = useState(false);
  const history = useHistory();
  const location = useLocation();
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [arrivedWithPass] = useState(() => new URLSearchParams(location.search).has('pass'));
  // In-memory copy too, for browsers where localStorage is blocked.
  const [sessionPass, setSessionPass] = useState(
    () => new URLSearchParams(location.search).get('pass') || ''
  );

  // One-time URL params: a pass link, a subscriber sign-in link, or the
  // return from Stripe checkout. Handle each, then clean the URL so the
  // address bar shows the canonical article URL.
  useEffect(() => {
    if (!params.id) return;
    const qs = new URLSearchParams(location.search);
    const pass = qs.get('pass');
    const reader = qs.get('reader');
    const checkout = qs.get('checkout');
    if (!pass && !reader && !checkout) return;

    if (pass) {
      writePass(params.id, pass);
      setSessionPass(pass);
    }
    ['pass', 'reader', 'checkout'].forEach((k) => qs.delete(k));
    const rest = qs.toString();
    history.replace({ pathname: location.pathname, search: rest ? `?${rest}` : '' });

    const claim = async () => {
      try {
        if (reader) {
          await axios.post('/api/paywall/reader/claim', { token: reader });
          setNotice("You're signed in as a subscriber. Enjoy the full article.");
        }
        if (checkout) {
          const res = await axios.post('/api/paywall/checkout/claim', { sessionId: checkout });
          setNotice(
            res.data?.kind === 'membership'
              ? "Welcome, member. Every members article is unlocked."
              : 'Thanks! This article is yours.'
          );
        }
      } catch (err) {
        setNotice(err.response?.data?.msg || "We couldn't unlock this yet. Refresh in a moment.");
      }
      setReloadKey((k) => k + 1);
    };
    if (reader || checkout) claim();
  }, [params.id]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // The countdown hit zero: ask the server again. It answers with the
  // preview and passStatus "expired", so the paywall explains what happened.
  const handlePassExpired = () => {
    setReloadKey((k) => k + 1);
  };

  // Article management functions
  const deleteArticle = async (id, public_id) => {
    try {
      const destroyImg = axios.post('/api/destory', { public_id });
      const deleteArticle = axios.delete(`/api/articles/${id}`);
      await destroyImg;
      await deleteArticle;
      setCallback(!callback);
    } catch (err) {
      alert(err.response?.data?.msg || 'Error deleting article');
    }
  };

  const handleCheck = async (id) => {
    try {
      await axios.patch(`/api/articles/${id}`, { checked: true });
      setCallback(!callback);
    } catch (err) {
      alert(err.response?.data?.msg || 'Error updating article');
    }
  };

  // Load article data
  useEffect(() => {
    if (!params.id) return;

    let cancelled = false;

    // Members articles always come from the detail endpoint: the list only
    // carries their preview, and access is decided per reader.
    const foundArticle = articles.find(article => article._id === params.id);
    if (foundArticle && foundArticle.access !== 'members') {
      setDetailArticle(foundArticle);
      return;
    }

    const fetchArticle = async () => {
      try {
        // Pass auth header when present so the response includes per-viewer
        // `liked` and `saved` flags. Anonymous viewers get the article with
        // both fields defaulting to false.
        const headers = token ? { Authorization: token } : {};
        const pass = readPass(params.id) || sessionPass;
        if (pass) headers['X-Article-Pass'] = pass;
        const response = await axios.get(`/api/articles/${params.id}`, { headers });
        if (cancelled) return;
        const a = response.data.article;
        // A dead pass: forget it on this device for future visits. Keep it
        // for this page view so the paywall can say the pass ended.
        if (pass && a?.passStatus) writePass(params.id, '');
        setDetailArticle(a);
      } catch (err) {
        if (!cancelled) console.error('Error fetching article:', err);
      }
    };
    fetchArticle();

    return () => {
      cancelled = true;
    };
  }, [params.id, articles, token, reloadKey, sessionPass]);

  // Reader analytics. Wait for the sign-in check so the owner's own visits
  // aren't counted; a device that has signed in as admin is skipped too.
  const viewedId = detailArticle._id;
  const isOwnerDevice = (() => {
    try { return localStorage.getItem('isAdmin') === 'true'; } catch { return false; }
  })();
  const track = !authLoading && !isAdmin && !isOwnerDevice &&
    !!viewedId && !detailArticle.draft && !detailArticle.archived;
  useEffect(() => {
    if (track) trackArticleView(viewedId);
  }, [track, viewedId]);

  if (!detailArticle._id) return null;
  if (detailArticle.draft || detailArticle.archived) return null;

  const { createdAt, markdown } = detailArticle;
  const timeFormater = moment.utc(createdAt).format('MMMM Do, YYYY');
  const avgWordsMinRead = 238;
  // Members previews carry the full article's word count from the server.
  const wordCount =
    detailArticle.wordCount ||
    (markdown || "").split(/\s+/).filter((w) => w.length > 0).length;
  const readTime = Math.max(1, Math.round(wordCount / avgWordsMinRead));

  const canonicalSlug = detailArticle.slug || detailArticle._id;
  const canonicalUrl = `${SITE_URL}/blog/${canonicalSlug}`;
  const pageTitle = `${detailArticle.title} | Hosea Codes`;
  const pageDescription = buildDescription(detailArticle);
  const ogImage = detailArticle.images?.secure_url || detailArticle.images?.url || DEFAULT_OG_IMAGE;
  const tags = Array.isArray(detailArticle.tags) ? detailArticle.tags : [];
  const categories = Array.isArray(detailArticle.categories) ? detailArticle.categories : [];
  const keywords = [...tags, ...categories].join(', ');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
    headline: detailArticle.title,
    description: pageDescription,
    image: ogImage,
    datePublished: detailArticle.createdAt,
    dateModified: detailArticle.updatedAt || detailArticle.createdAt,
    author: { '@type': 'Person', name: 'Dominique Hosea', url: SITE_URL },
    publisher: {
      '@type': 'Organization',
      name: 'Hosea Codes',
      logo: { '@type': 'ImageObject', url: DEFAULT_OG_IMAGE },
    },
    keywords: keywords || undefined,
    // Paywalled content markup, so Google treats the preview + paywall as a
    // paywall rather than cloaking.
    ...(detailArticle.access === 'members'
      ? {
          isAccessibleForFree: false,
          hasPart: {
            '@type': 'WebPageElement',
            isAccessibleForFree: false,
            cssSelector: '.paywalled',
          },
        }
      : {}),
  };

  return (
    <ArticlePageContainer>
      <Helmet>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDescription} />
        {keywords && <meta name="keywords" content={keywords} />}
        <link rel="canonical" href={canonicalUrl} />
        {arrivedWithPass && <meta name="robots" content="noindex" />}

        <meta property="og:type" content="article" />
        <meta property="og:title" content={detailArticle.title} />
        <meta property="og:description" content={pageDescription} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:image" content={ogImage} />
        <meta property="og:site_name" content="Hosea Codes" />
        <meta property="article:published_time" content={detailArticle.createdAt} />
        {detailArticle.updatedAt && (
          <meta property="article:modified_time" content={detailArticle.updatedAt} />
        )}
        {tags.map((tag) => (
          <meta key={`tag-${tag}`} property="article:tag" content={tag} />
        ))}

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={detailArticle.title} />
        <meta name="twitter:description" content={pageDescription} />
        <meta name="twitter:image" content={ogImage} />

        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>
      <BlogContent>
        {/* Left Sidebar - Only show if user is logged in */}
        {user.name && (
          <SideBar 
            user={user} 
            article={detailArticle} 
          />
        )}

        {/* Main Content */}
        <MainContainer 
          detailArticle={detailArticle}
          user={user}
          articles={articles}
          timeFormater={timeFormater}
          readTime={readTime}
          viewComment={viewComment}
          setViewComment={setViewComment}
          isAdmin={isAdmin}
          isLoggedIn={isLoggedIn}
          deleteArticle={deleteArticle}
          handleCheck={handleCheck}
          onPassExpired={handlePassExpired}
          track={track}
        />

        {/* Right Sidebar */}
        <RightColumn 
          user={user}
          articles={articles}
          viewComment={viewComment}
          setViewComment={setViewComment}
        />
      </BlogContent>
      {notice && <Notice role="status">{notice}</Notice>}
    </ArticlePageContainer>
  );
};

export default ArticleItem;