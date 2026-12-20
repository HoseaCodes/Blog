import React, { useState, useEffect, useCallback, useRef, useContext } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import styled from "styled-components";
import axios from "axios";
import { 
  FiEdit3, FiEye, FiSave, FiClock, FiSettings, FiUsers, FiTrendingUp,
  FiImage, FiCode, FiBookOpen, FiZap, FiRefreshCw, FiTarget, FiGlobe,
  FiShield, FiBarChart2, FiCpu, FiStar, FiLayout, FiSearch,
  FiMessageSquare, FiCalendar, FiTag, FiLink, FiShare2, FiUpload, FiExternalLink, FiLock
} from "react-icons/fi";
import { v4 as uuidv4 } from "uuid";
import moment from "moment";
import { GlobalState, useNotification } from "../../GlobalState";

import EditorCore from "./EditorCore";
import AIAssistant from "./AIAssistant";
import MediaLibrary from "./MediaLibrary";
import AccessPanel from "./AccessPanel";
import MetadataPanel from "./MetadataPanel";
import PublishingWorkflow from "./PublishingWorkflow";
import SEOAnalyzer from "./SEOAnalyzer";
import VersionHistory from "./VersionHistory";
import ArticleAnalytics from "./ArticleAnalytics";
import AdvancedBlocks from "./AdvancedBlocks";
import PublishSuccess from "./PublishSuccess";
import CollaborationPanel from "./CollaborationPanel";
import useWindowSize from "../../Utils/useWindowSize";
import { media, isCompactWidth, isPhoneWidth, PHONE_MAX } from "./responsive";
import { publishDraft, LIVE_PREVIEW_PATH, LIVE_PREVIEW_WINDOW } from "./livePreview";

const EnterpriseContainer = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  background: linear-gradient(135deg, #0f1216 0%, #14191e 50%, #0f1216 100%);
  color: #ffffff;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  /* clip, not hidden: hidden would make this a scroll container and break the
     sticky HeaderBar. */
  overflow-x: clip;

  /* The app has no global border-box reset, so panel fields declared as
     width:100% + padding (AI prompt, comments, metadata inputs) rendered
     wider than their container and ran off the right edge. */
  input,
  textarea,
  select {
    box-sizing: border-box;
  }

  /* iOS Safari zooms the page into any field whose text is under 16px and
     never zooms back out. Every panel in this editor uses 12-14px inputs, so
     normalise them here once instead of in each component. */
  ${media.phone} {
    input:not([type='checkbox']):not([type='radio']):not([type='range']),
    textarea,
    select {
      font-size: 16px !important;
    }
  }
`;

const HeaderBar = styled(motion.header)`
  background: rgba(15, 15, 35, 0.95);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  padding: 1rem 2rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  position: sticky;
  top: 0;
  z-index: 1000;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);

  ${media.compact} {
    padding: 0.75rem 1rem;
    flex-wrap: wrap;
  }

  ${media.phone} {
    padding: 0.5rem 0.75rem;
    padding-top: max(0.5rem, env(safe-area-inset-top));
    gap: 0.5rem;
  }
`;

const Logo = styled.div`
  font-size: 1.5rem;
  font-weight: 700;
  background: linear-gradient(45deg, #5bb39e 0%, #206a5d 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  white-space: nowrap;

  ${media.phone} {
    font-size: 1.125rem;
  }
`;

const ActionBar = styled.div`
  display: flex;
  gap: 1rem;
  align-items: center;

  ${media.compact} {
    gap: 0.5rem;
  }
`;

const QuickAction = styled(motion.button)`
  background: ${props => props.primary ? 'linear-gradient(45deg, #5bb39e 0%, #206a5d 100%)' : 'rgba(255, 255, 255, 0.1)'};
  border: none;
  padding: 0.75rem 1.5rem;
  min-height: 44px;
  border-radius: 12px;
  color: white;
  font-weight: 500;
  cursor: ${props => props.disabled ? 'not-allowed' : 'pointer'};
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  white-space: nowrap;
  backdrop-filter: blur(10px);
  transition: all 0.3s ease;
  opacity: ${props => props.disabled ? 0.6 : 1};
  touch-action: manipulation;

  ${media.hover} {
    &:hover {
      transform: ${props => props.disabled ? 'none' : 'translateY(-2px)'};
      box-shadow: ${props => props.disabled ? 'none' : '0 8px 25px rgba(102, 126, 234, 0.4)'};
    }
  }

  ${media.compact} {
    padding: 0.625rem 1rem;
  }

  /* Phones: secondary actions collapse to 44px icon buttons (they keep an
     aria-label); the primary Publish action keeps its text. */
  ${media.phone} {
    min-width: 44px;
    padding: 0.625rem ${props => props.primary ? '1rem' : '0.75rem'};

    .qa-label {
      display: ${props => props.primary ? 'inline' : 'none'};
    }
  }
`;

const MainLayout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  min-height: calc(100vh - 80px);
  gap: 1px;
  background: rgba(255, 255, 255, 0.05);

  ${media.compact} {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }
`;

const EditorArea = styled.div`
  background: rgba(15, 15, 35, 0.8);
  display: flex;
  flex-direction: column;
  min-width: 0;

  ${media.compact} {
    min-height: calc(100dvh - 120px);
  }
`;

const SidePanel = styled(motion.div)`
  background: rgba(10, 10, 20, 0.9);
  backdrop-filter: blur(20px);
  border-left: 1px solid rgba(255, 255, 255, 0.1);
  overflow-y: auto;

  ${media.compact} {
    border-left: none;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    padding-bottom: env(safe-area-inset-bottom);
  }
`;

const TabContainer = styled.div`
  display: flex;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(0, 0, 0, 0.3);

  /* Compact: the tabs sit above the editor as a swipeable strip instead of
     seven 50px-wide buttons squeezed into the side panel. */
  ${media.compact} {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scroll-snap-type: x proximity;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }
`;

const Tab = styled(motion.button)`
  flex: 1;
  padding: 1rem;
  background: ${props => props.active ? 'rgba(102, 126, 234, 0.3)' : 'transparent'};
  border: none;
  border-bottom: 2px solid ${props => props.active ? '#5bb39e' : 'transparent'};
  color: ${props => props.active ? '#5bb39e' : '#6b7479'};
  font-weight: ${props => props.active ? '600' : '400'};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  transition: all 0.3s ease;
  touch-action: manipulation;

  ${media.hover} {
    &:hover {
      background: rgba(102, 126, 234, 0.2);
      color: #5bb39e;
    }
  }

  ${media.compact} {
    flex: 0 0 auto;
    min-height: 44px;
    padding: 0.625rem 1rem;
    white-space: nowrap;
    scroll-snap-align: start;
  }
`;

const StatusIndicator = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 8px;
  font-size: 0.85rem;
  min-width: 0;

  /* Compact: drop to its own full-width row under the logo and actions. */
  ${media.compact} {
    order: 3;
    flex: 1 1 100%;
    justify-content: center;
    flex-wrap: wrap;
    padding: 0.375rem 0.75rem;
    font-size: 0.75rem;
  }
`;

const StatusDot = styled.div`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${props => {
    switch (props.status) {
      case 'draft': return '#fcd34d';
      case 'review': return '#5bb39e';
      case 'approved': return '#5bb39e';
      case 'scheduled': return '#5bb39e';
      case 'published': return '#4ade80';
      default: return '#a3acb2';
    }
  }};
`;

// Live = not a draft and not archived (the same rule as the public site;
// most live articles don't have `published: true`).
const STATUS_FROM_BE = (be) => {
  if (be.archived) return "draft";
  if (be.published || be.draft === false) return "published";
  if (be.scheduled) return "scheduled";
  return "draft";
};

// The draft body the API expects; shared by Save Draft and autosave.
const buildDraftPayload = (article) => ({
  article_id: article.id,
  title: article.title || 'Untitled',
  subtitle: article.subtitle || '',
  description: article.description || '',
  markdown: article.content || '',
  slug: article.slug || article.id,
  images: article.media?.featuredImage || { url: "https://i.imgur.com/19i5Whc.png" },
  categories: article.metadata?.category ? [article.metadata.category] : [],
  tags: article.metadata?.tags || [],
  metaTitle: article.publishing?.seo?.metaTitle || '',
  metaDescription: article.publishing?.seo?.metaDescription || '',
  canonicalUrl: article.publishing?.seo?.canonicalUrl || '',
  draft: true,
  // A scheduled article keeps its schedule on every save; the server's
  // scheduler makes it live at that time and sends the newsletter if ticked.
  ...(article.status === 'scheduled' && article.scheduledAt
    ? {
        scheduled: true,
        scheduledDateTime: moment(article.scheduledAt).toISOString(),
        notifySubscribers: Boolean(article.publishing?.platforms?.newsletter?.enabled),
      }
    : {}),
  ...paywallPayload(article),
});

// Access settings as the API expects them (price in cents).
const paywallPayload = (article) => ({
  access: article.paywall?.access === "members" ? "members" : "free",
  previewPercent: article.paywall?.previewPercent || 30,
  price: article.paywall?.price || 0,
});

const beArticleToEditorShape = (be) => {
  const content = be.markdown || "";
  const wordCount = content.split(/\s+/).filter((w) => w.length > 0).length;
  const readingTime = Math.max(1, Math.round(wordCount / 238));

  return {
  id: be.article_id || be._id,
  title: be.title || "",
  subtitle: be.subtitle || "",
  slug: be.slug || "",
  description: be.description || "",
  content,
  excerpt: "",
  status: STATUS_FROM_BE(be),
  author: be.postedBy || "",
  createdAt: be.createdAt ? moment(be.createdAt) : moment(),
  updatedAt: be.updatedAt ? moment(be.updatedAt) : moment(),
  publishedAt: be.published ? moment(be.updatedAt || be.createdAt) : null,
  scheduledAt: be.scheduledDateTime ? moment(be.scheduledDateTime) : null,
  metadata: {
    category: be.categories?.[0] || "",
    subcategory: "",
    tags: be.tags || [],
    skillsTags: [],
    personaTarget: [],
    industryTarget: [],
    geoTarget: "",
    readingTime,
    wordCount,
    seoScore: 0,
    difficulty: "intermediate"
  },
  media: {
    featuredImage: be.images || null,
    gallery: [],
    attachments: []
  },
  publishing: {
    platforms: {
      linkedin: { enabled: !!be.linkedin, content: be.linkedinContent || "", published: false },
      medium: { enabled: false, content: "", published: false },
      devto: { enabled: false, content: "", published: false },
      ghost: { enabled: false, content: "", published: false }
    },
    seo: {
      metaTitle: be.metaTitle || "",
      metaDescription: be.metaDescription || "",
      canonicalUrl: be.canonicalUrl || "",
      openGraph: {},
      twitterCard: {}
    }
  },
  collaboration: {
    comments: be.comments || [],
    reviewers: [],
    approvers: [],
    shares: []
  },
  paywall: {
    access: be.access === "members" ? "members" : "free",
    previewPercent: be.previewPercent || 30,
    price: be.price || 0
  },
  analytics: {
    views: be.views || 0,
    engagement: 0,
    shares: 0,
    comments: 0,
    predictions: {}
  },
  versions: []
  };
};

function EnterpriseCreateArticle() {
  // Access GlobalState APIs
  const state = useContext(GlobalState);
  const notify = useNotification();
  const params = useParams();
  const editId = params.id;

  // Destructure APIs from GlobalState
  const { aiAPI, mediaAPI, seoAPI, collaborationAPI, articlesAPI } = state;
  const [token] = state.token;
  const [mongoId, setMongoId] = useState(null);
  const [editLoading, setEditLoading] = useState(!!editId);
  const { width: viewportWidth } = useWindowSize();
  const isCompact = isCompactWidth(viewportWidth);
  const isPhone = isPhoneWidth(viewportWidth);
  
  // Core article state
  const [article, setArticle] = useState({
    id: uuidv4(),
    title: "",
    subtitle: "",
    slug: "",
    description: "",
    content: "",
    excerpt: "",
    status: "draft",
    author: "",
    createdAt: moment(),
    updatedAt: moment(),
    publishedAt: null,
    scheduledAt: null,
    metadata: {
      category: "",
      subcategory: "",
      tags: [],
      skillsTags: [],
      personaTarget: [],
      industryTarget: [],
      geoTarget: "",
      readingTime: 0,
      wordCount: 0,
      seoScore: 0,
      difficulty: "intermediate"
    },
    media: {
      featuredImage: null,
      gallery: [],
      attachments: []
    },
    publishing: {
      platforms: {
        linkedin: { enabled: false, content: "", published: false },
        medium: { enabled: false, content: "", published: false },
        devto: { enabled: false, content: "", published: false },
        ghost: { enabled: false, content: "", published: false }
      },
      seo: {
        metaTitle: "",
        metaDescription: "",
        canonicalUrl: "",
        openGraph: {},
        twitterCard: {}
      }
    },
    collaboration: {
      comments: [],
      reviewers: [],
      approvers: [],
      shares: []
    },
    paywall: {
      access: "free",
      previewPercent: 30,
      price: 0
    },
    analytics: {
      views: 0,
      engagement: 0,
      shares: 0,
      comments: 0,
      predictions: {}
    },
    versions: []
  });

  // UI State
  const [activeTab, setActiveTab] = useState("editor");
  const [editorMode, setEditorMode] = useState("markdown");
  const [previewMode, setPreviewMode] = useState("desktop");
  // Editor layout: write | split | preview. Phones open in write, since split
  // is two ~190px columns there. Lives here so the header Preview button and
  // EditorCore's own toolbar share it.
  const [viewMode, setViewMode] = useState(() =>
    typeof window !== "undefined" && window.innerWidth <= PHONE_MAX ? "write" : "split"
  );
  // Where header Preview returns to when toggled off.
  const lastEditViewRef = useRef(viewMode === "preview" ? "write" : viewMode);
  useEffect(() => {
    if (viewMode !== "preview") lastEditViewRef.current = viewMode;
  }, [viewMode]);
  const isPreviewing = activeTab === "editor" && viewMode === "preview";
  const handleTogglePreview = () => {
    if (isPreviewing) {
      setViewMode(lastEditViewRef.current);
    } else {
      setActiveTab("editor");
      setViewMode("preview");
    }
  };
  // Live preview tab: send the draft as it changes (debounced so fast typing
  // doesn't serialize the whole article on every keystroke).
  useEffect(() => {
    const t = setTimeout(() => publishDraft(article), 250);
    return () => clearTimeout(t);
  }, [article]);
  const openLivePreview = () => {
    publishDraft(article);
    // Named window: tapping again focuses the same tab instead of opening more.
    const win = window.open(LIVE_PREVIEW_PATH, LIVE_PREVIEW_WINDOW);
    win?.focus?.();
  };
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [autoSaveError, setAutoSaveError] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showSuccessPage, setShowSuccessPage] = useState(false);
  const [publishedPath, setPublishedPath] = useState('');

  // Performance state - FIXED to properly update
  const [performanceScore, setPerformanceScore] = useState({
    seo: 0,
    readability: 0,
    engagement: 0,
    technical: 0
  });

  // Refs
  const autoSaveRef = useRef();
  const editorCoreRef = useRef();
  const performanceTimer = useRef(null);
  
  // Text selection handler
  const handleTextSelection = useCallback((text, range) => {
    console.log('Text selected in editor:', { text: text.substring(0, 50) + '...', length: text.length });
    setSelectedText(text);
  }, []);

  // ----- Saving -----
  // mongoId lives in a ref too: a save that finishes mid-closure must make
  // the next save an update, not a second create.
  const mongoIdRef = useRef(null);
  const saveInFlight = useRef(null);
  const lastSavedJson = useRef(null);
  useEffect(() => { mongoIdRef.current = mongoId; }, [mongoId]);

  // Saves the draft body: creates the article the first time, updates it
  // after. One save at a time.
  const persistDraft = useCallback(async (current) => {
    if (saveInFlight.current) {
      try { await saveInFlight.current; } catch { /* the next save retries */ }
    }
    const payload = buildDraftPayload(current);
    const run = (async () => {
      const id = mongoIdRef.current;
      const res = id
        ? await axios.put(`/api/articles/${id}`, payload, { headers: { Authorization: token } })
        : await axios.post('/api/articles', payload, { headers: { Authorization: token } });
      const newId = res.data?.article?._id;
      if (!id && newId) {
        mongoIdRef.current = newId;
        setMongoId(newId);
      }
      lastSavedJson.current = JSON.stringify(payload);
      setLastSaved(moment());
      return res;
    })();
    saveInFlight.current = run;
    try {
      return await run;
    } finally {
      if (saveInFlight.current === run) saveInFlight.current = null;
    }
  }, [token]);

  const isDirty = lastSavedJson.current !== JSON.stringify(buildDraftPayload(article));
  // Autosave only touches drafts: saving a live article as a draft would
  // unpublish it, and saving it live would publish half-finished edits.
  const canAutoSave = article.status !== 'published' && article.status !== 'scheduled';

  const handleAutoSave = useCallback(async () => {
    if (!article.title && !article.content) return;
    if (!canAutoSave || saveInFlight.current) return;
    if (lastSavedJson.current === JSON.stringify(buildDraftPayload(article))) return;
    setIsAutoSaving(true);
    try {
      await persistDraft(article);
      setAutoSaveError(false);
    } catch (error) {
      console.error('Auto-save failed:', error);
      setAutoSaveError(true);
    } finally {
      setIsAutoSaving(false);
    }
  }, [article, canAutoSave, persistDraft]);

  // Autosave 30s after the last change.
  useEffect(() => {
    clearTimeout(autoSaveRef.current);
    autoSaveRef.current = setTimeout(() => {
      handleAutoSave();
    }, 30000);

    return () => clearTimeout(autoSaveRef.current);
  }, [article.title, article.content, article.description, handleAutoSave]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!isDirty || (!article.title && !article.content)) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty, article.title, article.content]);

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await axios.get(`/api/admin/articles/${editId}`, {
          headers: { Authorization: token },
        });
        if (cancelled) return;
        const be = res.data?.article;
        if (!be) throw new Error("Article not found");
        const loaded = beArticleToEditorShape(be);
        setArticle(loaded);
        setMongoId(be._id);
        // What the server has now, so opening an article isn't a change.
        lastSavedJson.current = JSON.stringify(buildDraftPayload(loaded));
        if (be.updatedAt) setLastSaved(moment(be.updatedAt));
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to load article for editing:", err);
      } finally {
        if (!cancelled) setEditLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editId, token]);

  const updateArticle = useCallback((updates) => {
    setArticle(prev => ({
      ...prev,
      ...updates,
      updatedAt: moment()
    }));
  }, []);

  // Save as draft
  const handleSaveDraft = useCallback(async () => {
    if (!article.title && !article.content) {
      notify({ type: 'error', message: 'Please add a title or content before saving' });
      return;
    }

    setIsAutoSaving(true);
    try {
      const res = await persistDraft(article);
      const ok = res.data?.success || res.data?.msg;
      if (ok) {
        setAutoSaveError(false);
        // Save Draft takes a live article off the site (draft: true). A
        // scheduled article stays scheduled: the schedule isn't in this body.
        if (article.status === 'published') updateArticle({ status: 'draft' });
        notify({ type: 'success', message: 'Draft saved successfully!' });
      }
    } catch (error) {
      console.error('Save draft failed:', error);
      notify({ type: 'error', message: 'Failed to save draft: ' + (error.response?.data?.msg || error.message) });
    } finally {
      setIsAutoSaving(false);
    }
  }, [article, notify, persistDraft, updateArticle]);

  // Publish article
  const handlePublish = useCallback(async (publishOpts = {}) => {
    // Validation
    if (!article.title || article.title.trim().length < 5) {
      notify({ type: 'error', message: 'Please add a title (at least 5 characters)' });
      return;
    }

    if (!article.content || article.content.trim().length < 100) {
      notify({ type: 'error', message: 'Please add content (at least 100 characters)' });
      return;
    }

    // Auto-generate description if missing
    let description = article.description || article.subtitle || '';
    
    if (!description || description.trim().length < 50) {
      // Generate description from first 150 characters of content
      const cleanContent = article.content
        .replace(/#{1,6}\s/g, '') // Remove markdown headers
        .replace(/[*_`]/g, '') // Remove markdown formatting
        .replace(/\n+/g, ' ') // Replace newlines with spaces
        .trim();
      
      description = cleanContent.substring(0, 150);
      if (cleanContent.length > 150) {
        description += '...';
      }
      
      // Update article with generated description
      updateArticle({ description });
    }

    setIsAutoSaving(true);
    try {
      // Prefer the freshly-passed publishOpts (from PublishingWorkflow.publishArticle)
      // because article.publishing might still be the pre-update value here —
      // updateArticle batches and handlePublish would otherwise capture stale state.
      const platforms = publishOpts.platforms || article.publishing?.platforms;
      const linkedinEnabled = Boolean(platforms?.linkedin?.enabled);
      const linkedinIntroText =
        publishOpts.linkedinIntro ?? article.publishing?.linkedinIntro ?? null;
      const notifySubscribers = Boolean(platforms?.newsletter?.enabled);

      const publishData = {
        article_id: article.id,
        title: article.title,
        subtitle: article.subtitle || '',
        description: description,
        markdown: article.content,
        slug: article.slug || article.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        images: article.media?.featuredImage || { url: "https://i.imgur.com/19i5Whc.png" },
        categories: article.metadata?.category ? [article.metadata.category] : [],
        tags: article.metadata?.tags || [],
        metaTitle: article.publishing?.seo?.metaTitle || '',
        metaDescription: article.publishing?.seo?.metaDescription || '',
        canonicalUrl: article.publishing?.seo?.canonicalUrl || '',
        draft: false,
        linkedin: linkedinEnabled,
        linkedinIntro: linkedinEnabled ? linkedinIntroText : null,
        notifySubscribers,
        scheduled: false,
        ...paywallPayload(article),
      };

      // Let an autosave finish first, so a new article is updated rather
      // than created twice.
      if (saveInFlight.current) {
        try { await saveInFlight.current; } catch { /* publish below decides */ }
      }
      const id = mongoIdRef.current;
      const res = id
        ? await axios.put(`/api/articles/${id}`, publishData, {
            headers: { Authorization: token }
          })
        : await axios.post('/api/articles', publishData, {
            headers: { Authorization: token }
          });
      const newId = res.data?.article?._id;
      if (!id && newId) {
        mongoIdRef.current = newId;
        setMongoId(newId);
      }
      // The slug the article now lives at: the server makes its own on
      // create; an update stores the one sent.
      const liveSlug = (!id && res.data?.article?.slug) || publishData.slug;

      const ok = res.data?.success || res.data?.msg;
      if (ok) {
        updateArticle({
          status: 'published',
          publishedAt: moment(),
          slug: liveSlug,
          article_id: res.data.article?.article_id || article.id
        });
        setPublishedPath(`/blog/${encodeURIComponent(liveSlug || mongoIdRef.current || '')}`);
        lastSavedJson.current = JSON.stringify(buildDraftPayload(article));
        setLastSaved(moment());
        notify({ type: 'success', message: 'Article published successfully!' });

        // Surface LinkedIn cross-post result if it was attempted.
        // posted=true → success toast. error → warning toast (article still saved).
        const li = res.data?.linkedin;
        if (li?.posted) {
          notify({ type: 'success', message: 'Cross-posted to LinkedIn.' });
        } else if (li?.error) {
          notify({ type: 'warning', message: `Article published, but LinkedIn cross-post failed: ${li.error}` });
        }

        // Newsletter send happens fire-and-forget on the server, so we don't
        // get sent/failed counts in the response. Surface a toast so the user
        // knows it was queued.
        if (notifySubscribers) {
          notify({ type: 'success', message: 'Sending newsletter to subscribers in the background.' });
        }

        setShowSuccessPage(true);
      } else {
        console.error('Publish failed: no success/msg in response');
        notify({ type: 'error', message: 'Publish failed: ' + (res.data.msg || 'Unknown error') });
      }
    } catch (error) {
      console.error('Publish failed:', error);
      notify({ type: 'error', message: 'Failed to publish: ' + (error.response?.data?.msg || error.message) });
    } finally {
      setIsAutoSaving(false);
    }
  }, [article, token, notify, updateArticle, mongoId]);
  
  // Explicit "Post to LinkedIn now" — independent from the main publish flow.
  // Article must already exist (mongoId set) and be published (not draft).
  const handlePostToLinkedIn = useCallback(async (intro) => {
    if (!mongoId) {
      notify({ type: 'error', message: 'Save and publish the article first.' });
      return { posted: false };
    }
    try {
      const res = await axios.post(
        `/api/admin/linkedin/post/${mongoId}`,
        { intro: typeof intro === 'string' ? intro : null },
        { headers: { Authorization: token } }
      );
      if (res.data?.posted) {
        notify({ type: 'success', message: 'Posted to LinkedIn.' });
        // Mirror the stamp in editor state so the workflow UI shows
        // "Last posted X ago" without waiting for a reload.
        updateArticle({
          linkedinPostedAt: new Date().toISOString(),
          linkedinPostUrn: res.data.postUrn || null,
        });
        return { posted: true };
      }
      notify({
        type: 'warning',
        message: 'LinkedIn post did not complete: ' + (res.data?.error || res.data?.skipped || 'unknown'),
      });
      return { posted: false };
    } catch (err) {
      const msg = err.response?.data?.msg || err.response?.data?.error || err.message;
      notify({ type: 'error', message: 'LinkedIn post failed: ' + msg });
      return { posted: false, error: msg };
    }
  }, [mongoId, token, notify]);

  // Handle schedule
  const handleSchedule = useCallback(async (scheduledDate) => {
    if (!article.title || !article.content) {
      notify({ type: 'error', message: 'Please add title and content before scheduling' });
      return;
    }

    const when = moment(scheduledDate);
    if (!when.isValid() || when.isBefore(moment())) {
      notify({ type: 'error', message: 'Pick a time in the future.' });
      return false;
    }
    if (article.status === 'published') {
      notify({ type: 'error', message: 'This article is already live.' });
      return false;
    }

    setIsAutoSaving(true);
    try {
      // Saved as a draft with a schedule; the server's scheduler makes it
      // live at that time (checked every 5 minutes).
      await persistDraft({ ...article, status: 'scheduled', scheduledAt: when });
      updateArticle({ status: 'scheduled', scheduledAt: when });
      notify({ type: 'success', message: `Scheduled for ${when.format('MMM D [at] h:mm A')}.` });
      return true;
    } catch (error) {
      console.error('Schedule failed:', error);
      notify({ type: 'error', message: 'Failed to schedule: ' + (error.response?.data?.msg || error.message) });
      return false;
    } finally {
      setIsAutoSaving(false);
    }
  }, [article, notify, updateArticle, persistDraft]);

  // FIXED: Calculate performance scores with proper error handling and rate limiting
  const calculatePerformance = useCallback(async () => {
    if (!article.content || !seoAPI) return;

    try {
      console.log('Calculating performance scores...');

      let seoScore = 0;
      let readabilityScore = 0;

      // Only call SEO API if we have substantial content (reduces API calls)
      if (article.content.length > 100) {
        try {
          console.log('Calling SEO API for analysis...');
          
          // FIXED: Use correct method signature
          const seoAnalysis = await seoAPI.analyzeSEO(
            article.title || '',
            article.content || '',
            article.description || '',
            article.metadata?.tags || []
          );
          
          console.log('SEO Analysis Result:', seoAnalysis);
          
          seoScore = Math.min(100, seoAnalysis?.score || 0);

          // Get readability score separately if needed
          if (seoAPI.checkReadability && article.content.length > 200) {
            try {
              const readabilityResult = await seoAPI.checkReadability(article.content);
              readabilityScore = Math.min(100, readabilityResult?.readability || 0);
            } catch (readabilityError) {
              console.warn('Readability check failed:', readabilityError);
              readabilityScore = 50; // Default fallback
            }
          }
        } catch (seoError) {
          console.warn('SEO analysis failed, using fallback calculation:', seoError);
          
          // Fallback SEO calculation if API fails
          const titleScore = article.title?.length >= 30 && article.title?.length <= 60 ? 25 : 10;
          const descScore = article.description?.length >= 120 ? 20 : 0;
          const contentScore = article.content?.length >= 800 ? 25 : article.content?.length >= 300 ? 15 : 5;
          const tagScore = article.metadata?.tags?.length > 0 ? 15 : 0;
          const structureScore = article.content?.includes('##') ? 15 : 5;
          
          seoScore = titleScore + descScore + contentScore + tagScore + structureScore;
          readabilityScore = 60; // Default fallback
        }
      }

      // Calculate engagement score based on content characteristics
      const wordCount = article.content.split(/\s+/).filter(w => w.length > 0).length;
      const hasImages = article.media?.gallery?.length > 0 || article.media?.featuredImage;
      const hasTags = article.metadata?.tags?.length > 0;
      const hasTitle = article.title?.length >= 30;
      const hasDescription = article.description?.length >= 100;
      const hasHeadings = article.content?.includes('##');
      const hasLists = article.content?.includes('- ') || article.content?.includes('* ');
      
      let engagementScore = 0;
      if (wordCount >= 300) engagementScore += 20;
      if (wordCount >= 800) engagementScore += 20;
      if (hasImages) engagementScore += 15;
      if (hasTags) engagementScore += 15;
      if (hasTitle) engagementScore += 10;
      if (hasDescription) engagementScore += 10;
      if (hasHeadings) engagementScore += 5;
      if (hasLists) engagementScore += 5;

      // Calculate technical score
      let technicalScore = 0;
      if (article.slug) technicalScore += 25;
      if (article.metadata?.category) technicalScore += 25;
      if (article.description) technicalScore += 25;
      if (article.publishing?.seo?.metaDescription) technicalScore += 25;

      const newPerformanceScore = {
        seo: Math.min(100, seoScore),
        readability: Math.min(100, readabilityScore),
        engagement: Math.min(100, engagementScore),
        technical: Math.min(100, technicalScore)
      };

      console.log('Performance calculated:', newPerformanceScore);

      // Shown in the header only. Writing it back into the article changed
      // article.metadata, which re-ran this every 10 s for as long as the
      // editor was open (two SEO API calls each time).
      setPerformanceScore(newPerformanceScore);

    } catch (error) {
      console.error('Performance calculation failed:', error);
      
      // Fallback to basic calculation
      setPerformanceScore({
        seo: 50,
        readability: 60,
        engagement: 40,
        technical: 30
      });
    }
  }, [article, seoAPI]);

  // The latest calculatePerformance, so the timer below doesn't restart
  // whenever its identity changes (seoAPI is rebuilt each time the shared
  // provider re-renders, including after every SEO call).
  const calculatePerformanceRef = useRef(calculatePerformance);
  calculatePerformanceRef.current = calculatePerformance;

  // Performance calculation effect with longer debouncing (10 seconds)
  useEffect(() => {
    if (performanceTimer.current) {
      clearTimeout(performanceTimer.current);
    }

    // Only calculate if we have meaningful content
    if (article.content?.length > 50) {
      performanceTimer.current = setTimeout(() => {
        calculatePerformanceRef.current();
      }, 10000); // 10 seconds after the text stops changing
    }

    return () => {
      if (performanceTimer.current) {
        clearTimeout(performanceTimer.current);
      }
    };
  }, [article.title, article.content, article.description, article.metadata]);

  // AI Assistant handler with proper text capture
  const handleAIAssistantOpen = () => {
    console.log('Opening AI Assistant...');
    
    // Capture selected text from editor
    let capturedText = '';
    if (editorCoreRef.current && editorCoreRef.current.getSelectedText) {
      capturedText = editorCoreRef.current.getSelectedText().trim();
      console.log('Captured text from editor:', capturedText);
    }
    
    // Set selected text state
    setSelectedText(capturedText);
    
    // Open AI Assistant
    setAiAssistantOpen(true);
    
    console.log('AI Assistant opened with selectedText:', capturedText);
  };

  const tabs = [
    { id: "editor", label: "Editor", icon: FiEdit3 },
    { id: "media", label: "Media", icon: FiImage },
    { id: "metadata", label: "Metadata", icon: FiTag },
    { id: "seo", label: "SEO", icon: FiTrendingUp },
    { id: "access", label: "Access", icon: FiLock },
    { id: "collaboration", label: "Collaboration", icon: FiUsers },
    { id: "analytics", label: "Analytics", icon: FiBarChart2 },
    { id: "versions", label: "Versions", icon: FiClock }
  ];

  const tabBar = (
    <TabContainer role="tablist" aria-label="Editor sections">
      {tabs.map(tab => (
        <Tab
          key={tab.id}
          role="tab"
          aria-selected={activeTab === tab.id}
          active={activeTab === tab.id}
          onClick={() => setActiveTab(tab.id)}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
        >
          <tab.icon size={16} />
          <span style={{ fontSize: isCompact ? '0.8125rem' : '0.75rem' }}>{tab.label}</span>
        </Tab>
      ))}
    </TabContainer>
  );

  const renderTabContent = () => {
    switch (activeTab) {
      case "editor":
        return <EditorCore 
          ref={editorCoreRef}
          article={article} 
          updateArticle={updateArticle}
          editorMode={editorMode}
          setEditorMode={setEditorMode}
          previewMode={previewMode}
          setPreviewMode={setPreviewMode}
          aiAPI={aiAPI}
          mediaAPI={mediaAPI}
          onTextSelection={handleTextSelection}
          viewMode={viewMode}
          setViewMode={setViewMode}
        />;
      case "media":
        return <MediaLibrary
          article={article}
          updateArticle={updateArticle}
          mediaAPI={mediaAPI}
          onInserted={() => setActiveTab("editor")}
        />;
      case "metadata":
        return <MetadataPanel
          article={article}
          updateArticle={updateArticle}
          seoAPI={seoAPI}
          mediaAPI={mediaAPI}
        />;
      case "seo":
        return <SEOAnalyzer 
          article={article} 
          updateArticle={updateArticle}
          performanceScore={performanceScore}
          seoAPI={seoAPI}
        />;
      case "access":
        return <AccessPanel
          article={article}
          updateArticle={updateArticle}
          mongoId={mongoId}
          token={token}
        />;
      case "collaboration":
        return <CollaborationPanel
          article={article}
          updateArticle={updateArticle}
          collaborationAPI={collaborationAPI}
          mongoId={mongoId}
          token={token}
        />;
      case "analytics":
        return <ArticleAnalytics
          article={article}
          mongoId={mongoId}
          token={token}
        />;
      case "versions":
        return <VersionHistory 
          article={article} 
          updateArticle={updateArticle}
        />;
      default:
        return null;
    }
  };

  if (editLoading) {
    return (
      <EnterpriseContainer style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ opacity: 0.7 }}>Loading article…</div>
      </EnterpriseContainer>
    );
  }

  // Show success page after publishing
  if (showSuccessPage) {
    console.log('Rendering PublishSuccess page with article:', article);
    return (
      <PublishSuccess
        article={article}
        path={publishedPath}
        onClose={() => setShowSuccessPage(false)}
        onViewAnalytics={() => {
          setShowSuccessPage(false);
          setActiveTab('analytics');
        }}
      />
    );
  }

  console.log('Rendering main editor, showSuccessPage:', showSuccessPage);

  return (
    <EnterpriseContainer>
      <HeaderBar
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
      >
        <Logo>HoseaCodes Enterprise</Logo>
        
        <StatusIndicator>
          <StatusDot status={article.status} />
          {article.status.charAt(0).toUpperCase() + article.status.slice(1)}
          {isAutoSaving
            ? " • Saving..."
            : autoSaveError
              ? " • Autosave failed: save manually"
              : isDirty && (article.title || article.content)
                ? (canAutoSave ? " • Unsaved changes" : " • Unsaved changes (live: save or publish to keep them)")
                : lastSaved
                  ? ` • Saved ${lastSaved.fromNow()}`
                  : " • Not saved yet"}
          {performanceScore.seo > 0 && (
            <span style={{ marginLeft: '0.5rem', opacity: 0.7 }}>
              • SEO: {performanceScore.seo}/100
            </span>
          )}
        </StatusIndicator>

        <ActionBar>
          <QuickAction
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handleAIAssistantOpen}
            aria-label="AI Assistant"
          >
            <FiStar />
            <span className="qa-label">AI Assistant</span>
            {selectedText && (
              <span style={{ 
                background: 'rgba(255,255,255,0.2)', 
                borderRadius: '4px', 
                padding: '0.125rem 0.25rem', 
                fontSize: '0.625rem',
                marginLeft: '0.25rem'
              }}>
                {selectedText.length}
              </span>
            )}
          </QuickAction>
          
          <QuickAction
            onClick={handleSaveDraft}
            disabled={isAutoSaving}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            aria-label={isAutoSaving ? 'Saving' : 'Save draft'}
          >
            <FiSave />
            <span className="qa-label">{isAutoSaving ? 'Saving...' : 'Save Draft'}</span>
          </QuickAction>

          <QuickAction
            onClick={handleTogglePreview}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            aria-label={isPreviewing ? "Back to editing" : "Preview"}
            aria-pressed={isPreviewing}
          >
            {isPreviewing ? <FiEdit3 /> : <FiEye />}
            <span className="qa-label">{isPreviewing ? "Edit" : "Preview"}</span>
          </QuickAction>

          <QuickAction
            onClick={openLivePreview}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            aria-label="Live preview in new tab"
            title="Open the full article page in a new tab; it updates as you type"
          >
            <FiExternalLink />
            <span className="qa-label">Live Preview</span>
          </QuickAction>

          <QuickAction
            primary
            onClick={() => setShowPublishModal(true)}
            disabled={isAutoSaving}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <FiUpload />
            <span className="qa-label">
              {isAutoSaving
                ? 'Publishing...'
                : isPhone
                ? 'Publish'
                : article.status === 'published'
                ? 'Publishing options'
                : article.status === 'scheduled'
                ? 'Manage schedule'
                : 'Publish'}
            </span>
          </QuickAction>
        </ActionBar>
      </HeaderBar>

      <MainLayout>
        <EditorArea>
          {/* Compact screens get the tabs above the editor; the side panel is
              below the fold there and would hide the navigation. */}
          {isCompact && tabBar}
          {renderTabContent()}
        </EditorArea>

        {/* On compact screens the panel only holds the Editor tab's Quick
            Tools, so skip it elsewhere rather than leave an empty block. */}
        {(!isCompact || activeTab === "editor") && (
        <SidePanel
          initial={isCompact ? false : { x: 350 }}
          animate={{ x: !isCompact && sidebarCollapsed ? 300 : 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
        >
          {!isCompact && tabBar}

          <div style={{ padding: '1rem' }}>
            {activeTab === "editor" && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
              >
                <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Quick Tools</h3>
                <AdvancedBlocks 
                  article={article} 
                  updateArticle={updateArticle}
                />
                
                {/* Performance Preview */}
                {performanceScore.seo > 0 && (
                  <div style={{ 
                    marginTop: '1rem', 
                    padding: '1rem', 
                    background: 'rgba(255,255,255,0.05)',
                    borderRadius: '8px'
                  }}>
                    <h4 style={{ marginBottom: '0.5rem', fontSize: '0.875rem' }}>Performance</h4>
                    <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>
                      <div>SEO: {performanceScore.seo}/100</div>
                      <div>Readability: {performanceScore.readability}/100</div>
                      <div>Engagement: {performanceScore.engagement}/100</div>
                      <div>Technical: {performanceScore.technical}/100</div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

          </div>
        </SidePanel>
        )}
      </MainLayout>

      <AnimatePresence>
        {aiAssistantOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(10px)',
              zIndex: 10000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onClick={() => setAiAssistantOpen(false)}
          >
            <motion.div
              initial={isPhone ? { y: '100%' } : { scale: 0.8, opacity: 0 }}
              animate={isPhone ? { y: 0 } : { scale: 1, opacity: 1 }}
              exit={isPhone ? { y: '100%' } : { scale: 0.8, opacity: 0 }}
              style={{
                background: 'linear-gradient(135deg, #14191e 0%, #0f1216 100%)',
                border: isPhone ? 'none' : '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: isPhone ? 0 : '20px',
                // Phones: take the whole screen. 90% x 80% leaves a sliver of
                // backdrop that's easy to tap by accident, closing the panel.
                width: isPhone ? '100%' : '90%',
                maxWidth: '1200px',
                height: isPhone ? '100dvh' : '80%',
                paddingTop: isPhone ? 'env(safe-area-inset-top)' : 0,
                paddingBottom: isPhone ? 'env(safe-area-inset-bottom)' : 0,
                boxSizing: 'border-box',
                overflow: 'hidden'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <AIAssistant 
                article={article} 
                updateArticle={updateArticle}
                isOpen={aiAssistantOpen}
                setIsOpen={setAiAssistantOpen}
                fullscreen={true}
                aiAPI={aiAPI}
                selectedText={selectedText}
                setSelectedText={setSelectedText}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPublishModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setShowPublishModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.7)',
              zIndex: 1000,
              display: 'flex',
              // Phones: a bottom sheet, reachable with a thumb.
              alignItems: isPhone ? 'flex-end' : 'center',
              justifyContent: 'center',
              padding: isPhone ? 0 : '2rem'
            }}
          >
            <motion.div
              initial={isPhone ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={isPhone ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
              exit={isPhone ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: isPhone ? 0.25 : 0.18 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#0f0f23',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: isPhone ? '16px 16px 0 0' : '16px',
                width: '100%',
                maxWidth: '720px',
                maxHeight: isPhone ? '92dvh' : '90vh',
                paddingBottom: isPhone ? 'env(safe-area-inset-bottom)' : 0,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
              }}
            >
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1rem 1.5rem',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                color: 'white'
              }}>
                <h2 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600 }}>
                  Publish article
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  aria-label="Close"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#a3acb2',
                    cursor: 'pointer',
                    fontSize: '1.25rem',
                    lineHeight: 1,
                    minWidth: '44px',
                    minHeight: '44px',
                    margin: '-0.5rem -0.75rem -0.5rem 0',
                    padding: '0.25rem'
                  }}
                >
                  ×
                </button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto' }}>
                <PublishingWorkflow
                  article={article}
                  updateArticle={updateArticle}
                  onPublish={async (opts) => {
                    await handlePublish(opts);
                    setShowPublishModal(false);
                  }}
                  onSchedule={async (date) => {
                    // Stay open on a refused time so the message is seen.
                    if (await handleSchedule(date)) setShowPublishModal(false);
                  }}
                  onPostToLinkedIn={handlePostToLinkedIn}
                  mongoId={mongoId}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </EnterpriseContainer>
  );
}

export default EnterpriseCreateArticle;