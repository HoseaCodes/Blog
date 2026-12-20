import React, { useContext, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import styled from 'styled-components';
import moment from 'moment';
import { GlobalState, useLoaded } from '../../GlobalState';
import SideBar from '../../Components/NavBar/SideBar';
import MainContainer from '../../Components/Article/MainContainer';
import RightColumn from '../../Components/Article/RightColumn';
import { subscribeDraft, toDetailArticle } from '../../Components/Article/livePreview';

// Route: /admin/blog/preview, opened in its own tab by the editor's
// "Live preview" button. Renders the real article page (same components and
// layout as /blog/:id) from the draft the editor broadcasts, so what you see
// is what readers will see. Nothing here talks to the server.

const PageContainer = styled.div`
  min-height: 100vh;
  background-color: #0f1216;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
  overflow-x: clip;
`;

const Layout = styled.main`
  display: flex;
  width: 100%;
  min-height: 100vh;

  @media (max-width: 1024px) {
    flex-direction: column;
  }
`;

const Banner = styled.div`
  position: sticky;
  top: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  padding-top: max(0.5rem, env(safe-area-inset-top));
  background: #1b2a26;
  border-bottom: 1px solid #2f5d50;
  color: #cfe9e1;
  font-size: 0.8125rem;
  line-height: 1.3;
  text-align: center;

  .dot {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 50%;
    background: #5bb39e;
    animation: hc-live-pulse 2s ease-in-out infinite;
  }

  @keyframes hc-live-pulse {
    50% { opacity: 0.35; }
  }
`;

const Empty = styled.div`
  max-width: 32rem;
  margin: 20vh auto 0;
  padding: 0 1.5rem;
  color: #cfd8dc;
  text-align: center;
  line-height: 1.6;
`;

const noop = () => {};

const LivePreview = () => {
  const state = useContext(GlobalState);
  useLoaded("articlesAPI");
  const [user] = state.userAPI.user;
  const [loadedArticles] = state.articlesAPI.articles;
  // Related posts spread this; it is undefined until the list loads.
  const articles = Array.isArray(loadedArticles) ? loadedArticles : [];
  const [draft, setDraft] = useState(null);

  useEffect(() => subscribeDraft(({ article, sentAt }) => setDraft({ article, sentAt })), []);

  if (!draft) {
    return (
      <PageContainer>
        <Helmet><title>Live preview | Hosea Codes</title><meta name="robots" content="noindex" /></Helmet>
        <Empty>
          <h2>Nothing to preview yet</h2>
          <p>Open an article in the editor and tap <strong>Live preview</strong>. This tab updates as you type.</p>
        </Empty>
      </PageContainer>
    );
  }

  const detailArticle = toDetailArticle(draft.article);
  const wordCount = detailArticle.markdown.split(/\s+/).filter(Boolean).length;
  const readTime = Math.max(1, Math.round(wordCount / 238));
  const timeFormater = moment.utc(detailArticle.createdAt).format('MMMM Do, YYYY');

  return (
    <PageContainer>
      <Helmet>
        <title>{`Preview: ${detailArticle.title} | Hosea Codes`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <Banner role="status">
        <span className="dot" aria-hidden="true" />
        <span>Live preview, not published. Updated {moment(draft.sentAt).format('h:mm:ss a')}</span>
      </Banner>
      <Layout>
        {/* No article: SideBar's save would store the placeholder id on the user. */}
        {user.name && <SideBar user={user} article={null} />}
        <MainContainer
          preview
          detailArticle={detailArticle}
          user={user}
          articles={articles}
          timeFormater={timeFormater}
          readTime={readTime}
          viewComment={false}
          setViewComment={noop}
          isAdmin={false}
          isLoggedIn={!!user.name}
          deleteArticle={noop}
          handleCheck={noop}
        />
        <RightColumn user={user} articles={articles} viewComment={false} setViewComment={noop} />
      </Layout>
    </PageContainer>
  );
};

export default LivePreview;
