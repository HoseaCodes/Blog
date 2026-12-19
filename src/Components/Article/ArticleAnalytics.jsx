import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { FiArrowDownRight, FiArrowUpRight, FiRefreshCw } from 'react-icons/fi';

// Editor "Analytics" tab: views, how far people read, where they came from,
// and how the paywall converts. Data comes from /api/analytics/overview.

const c = {
  text: '#f4f6f8',
  muted: '#a3acb2',
  line: 'rgba(255, 255, 255, 0.1)',
  grid: 'rgba(255, 255, 255, 0.07)',
  card: 'rgba(255, 255, 255, 0.03)',
  accent: '#5bb39e',
  wash: 'rgba(91, 179, 158, 0.12)',
  ink: '#0f1216',
  error: '#f87171',
};

const RANGES = [7, 30, 90];

const fmt = (n) => (n || 0).toLocaleString();
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const money = (cents) =>
  (cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
const shortDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

// ---------------------------------------------------------------------------
// Layout

const Wrap = styled.div`
  color: ${c.text};
  padding: 4px 2px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  font-size: 14px;
`;

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
`;

const Segmented = styled.div`
  display: inline-flex;
  border: 1px solid ${c.line};
  border-radius: 999px;
  padding: 3px;
  gap: 2px;
`;

const Seg = styled.button`
  border: 0;
  border-radius: 999px;
  padding: 7px 14px;
  min-height: 36px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  color: ${(p) => (p.$on ? c.ink : c.text)};
  background: ${(p) => (p.$on ? c.accent : 'transparent')};
  &:disabled { opacity: 0.4; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid ${c.accent}; outline-offset: 2px; }
`;

const IconBtn = styled.button`
  border: 1px solid ${c.line};
  background: transparent;
  color: ${c.text};
  border-radius: 999px;
  width: 36px;
  height: 36px;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  &:focus-visible { outline: 2px solid ${c.accent}; outline-offset: 2px; }
`;

const Tiles = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
`;

const Tile = styled.div`
  background: ${c.card};
  border: 1px solid ${c.line};
  border-radius: 12px;
  padding: 14px 16px;
  min-width: 0;
`;

const TileLabel = styled.div`
  color: ${c.muted};
  font-size: 12px;
  letter-spacing: 0.02em;
`;

const TileValue = styled.div`
  font-size: 28px;
  font-weight: 700;
  margin-top: 4px;
  font-variant-numeric: tabular-nums;
`;

const TileNote = styled.div`
  color: ${c.muted};
  font-size: 12px;
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
`;

const Card = styled.section`
  background: ${c.card};
  border: 1px solid ${c.line};
  border-radius: 12px;
  padding: 16px;
  min-width: 0;
`;

const CardHead = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 12px;
  h3 { margin: 0; font-size: 15px; font-weight: 600; color: ${c.text}; }
  span { color: ${c.muted}; font-size: 12px; }
`;

const Grid2 = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
`;

const Muted = styled.p`
  color: ${c.muted};
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
`;

const TableToggle = styled.details`
  margin-top: 10px;
  summary { color: ${c.muted}; font-size: 12px; cursor: pointer; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
  th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid ${c.grid}; }
  td:last-child, th:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  th { color: ${c.muted}; font-weight: 500; }
`;

// Dims the numbers while a new range or scope loads.
const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  opacity: ${(p) => (p.$stale ? 0.5 : 1)};
  transition: opacity 0.15s;
`;

// ---------------------------------------------------------------------------
// Views over time: one series, so no legend; the card title names it.

const ChartBox = styled.div`
  position: relative;
  touch-action: pan-y;
`;

const Tip = styled.div`
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  background: #1b2027;
  border: 1px solid ${c.line};
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
  b { font-variant-numeric: tabular-nums; }
`;

function ViewsChart({ series }) {
  const [hover, setHover] = useState(null);
  // Draw at the container's real width so axis text stays 11px on phones
  // instead of shrinking with a scaled viewBox.
  const boxRef = useRef(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => setW(Math.max(260, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 180;
  const pad = { l: 34, r: 8, t: 34, b: 22 };
  const max = Math.max(4, ...series.map((d) => d.views));
  const niceMax = Math.ceil(max / 4) * 4;
  const x = (i) => pad.l + (series.length <= 1 ? 0 : (i / (series.length - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - v / niceMax) * (H - pad.t - pad.b);
  const line = series.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.views).toFixed(1)}`).join('');
  const area = `${line}L${x(series.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  const ticks = [0, niceMax / 2, niceMax];
  const labelEvery = Math.ceil(series.length / Math.max(2, Math.floor(W / 110)));

  const pick = (clientX, rect) => {
    const px = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (series.length - 1));
    return Math.min(series.length - 1, Math.max(0, i));
  };
  const onMove = (e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect()));
  const onKey = (e) => {
    if (e.key === 'ArrowRight') setHover((h) => Math.min(series.length - 1, (h ?? -1) + 1));
    if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? series.length) - 1));
  };
  const h = hover != null ? series[hover] : null;

  return (
    <ChartBox ref={boxRef}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label="Views per day"
        tabIndex={0}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(series.length - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={onKey}
        style={{ display: 'block', outline: 'none' }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={c.grid} strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={c.muted}>{fmt(t)}</text>
          </g>
        ))}
        {series.map((d, i) =>
          i % labelEvery === 0 || i === series.length - 1 ? (
            <text key={d.day} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'} fontSize="11" fill={c.muted}>
              {shortDay(d.day)}
            </text>
          ) : null
        )}
        <path d={area} fill={c.wash} />
        <path d={line} fill="none" stroke={c.accent} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} stroke={c.muted} strokeWidth="1" />
            <circle cx={x(hover)} cy={y(h.views)} r="5" fill={c.accent} stroke="#14171c" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && (
        <Tip style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}>
          {shortDay(h.day)} · <b>{fmt(h.views)}</b> {h.views === 1 ? 'view' : 'views'}
        </Tip>
      )}
    </ChartBox>
  );
}

// ---------------------------------------------------------------------------
// Horizontal bars with the label and value in text ink beside the bar.

const Rows = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const Row = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
  align-items: baseline;
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .val { font-variant-numeric: tabular-nums; color: ${c.text}; }
  .val small { color: ${c.muted}; margin-left: 6px; font-size: 12px; }
  .track { grid-column: 1 / -1; height: 8px; border-radius: 4px; background: ${c.grid}; overflow: hidden; }
  .fill { height: 100%; background: ${c.accent}; border-radius: 0 4px 4px 0; min-width: ${(p) => (p.$any ? '3px' : '0')}; }
`;

function BarRows({ rows, total, empty }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (!max) return <Muted>{empty}</Muted>;
  return (
    <Rows>
      {rows.map((r) => (
        <Row key={r.key} $any={r.value > 0} title={`${r.label}: ${fmt(r.value)}`}>
          <span className="name">{r.label}</span>
          <span className="val">
            {fmt(r.value)}
            {total ? <small>{pct(r.value, total)}%</small> : null}
          </span>
          <div className="track" aria-hidden="true">
            <div className="fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </Row>
      ))}
    </Rows>
  );
}

// ---------------------------------------------------------------------------

const ArticleAnalytics = ({ article, mongoId, token }) => {
  const [scope, setScope] = useState(mongoId ? 'article' : 'all');
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | error

  useEffect(() => {
    if (!mongoId && scope === 'article') setScope('all');
  }, [mongoId, scope]);

  const load = useCallback(async () => {
    if (!token) return;
    setStatus('loading');
    try {
      const params = { range };
      if (scope === 'article' && mongoId) params.articleId = mongoId;
      const res = await axios.get('/api/analytics/overview', { params, headers: { Authorization: token } });
      setData(res.data);
      setStatus('ok');
    } catch {
      setStatus('error');
    }
  }, [token, range, scope, mongoId]);

  useEffect(() => {
    load();
  }, [load]);

  const t = data?.totals;
  const isMembers = article?.paywall?.access === 'members';
  const showPaywall = !data?.articleId || isMembers || (t && (t.paywallViews || t.passOpens || t.purchases));

  const change = useMemo(() => {
    if (!t) return null;
    if (!t.prevViews) return t.views ? 'New this period' : null;
    const d = Math.round(((t.views - t.prevViews) / t.prevViews) * 100);
    return { d, up: d >= 0 };
  }, [t]);

  const funnel = t
    ? [
        { key: 'pw', label: 'Saw the paywall', value: t.paywallViews },
        { key: 'sr', label: 'Asked for the subscriber link', value: t.signupRequests },
        { key: 'cs', label: 'Started checkout', value: t.checkoutStarts },
        { key: 'pu', label: 'Paid', value: t.purchases },
      ]
    : [];

  return (
    <Wrap>
      <Bar>
        <Segmented role="group" aria-label="Scope">
          <Seg type="button" $on={scope === 'article'} aria-pressed={scope === 'article'} disabled={!mongoId} onClick={() => setScope('article')}>
            This article
          </Seg>
          <Seg type="button" $on={scope === 'all'} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
            All articles
          </Seg>
        </Segmented>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Segmented role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <Seg key={r} type="button" $on={range === r} aria-pressed={range === r} onClick={() => setRange(r)}>
                {r}d
              </Seg>
            ))}
          </Segmented>
          <IconBtn type="button" onClick={load} aria-label="Refresh">
            <FiRefreshCw size={15} />
          </IconBtn>
        </div>
      </Bar>

      {!mongoId && <Muted>Save this article to see its own numbers. Showing all articles.</Muted>}
      {status === 'error' && <Muted style={{ color: c.error }}>Analytics couldn't load. Try refresh.</Muted>}
      {status === 'loading' && !data && <Muted>Loading…</Muted>}

      {t && (
        <div style={{ display: 'contents' }} aria-busy={status === 'loading'}>
        <Body $stale={status === 'loading'}>
          <Tiles>
            <Tile>
              <TileLabel>Views</TileLabel>
              <TileValue>{fmt(t.views)}</TileValue>
              <TileNote>
                {change && typeof change === 'object' ? (
                  <>
                    {change.up ? <FiArrowUpRight aria-hidden="true" /> : <FiArrowDownRight aria-hidden="true" />}
                    {change.up ? '+' : ''}{change.d}% vs previous {range}d
                  </>
                ) : (
                  change || `Last ${range} days`
                )}
              </TileNote>
            </Tile>
            <Tile>
              <TileLabel>Read to the end</TileLabel>
              <TileValue>{pct(t.readToEnd, t.views)}%</TileValue>
              <TileNote>{fmt(t.readToEnd)} of {fmt(t.views)} views</TileNote>
            </Tile>
            {showPaywall && (
              <Tile>
                <TileLabel>Paywall conversion</TileLabel>
                <TileValue>{pct(t.signupRequests + t.purchases, t.paywallViews)}%</TileValue>
                <TileNote>{fmt(t.signupRequests + t.purchases)} of {fmt(t.paywallViews)} who hit it</TileNote>
              </Tile>
            )}
            {showPaywall && (
              <Tile>
                <TileLabel>Pass link opens</TileLabel>
                <TileValue>{fmt(t.passOpens)}</TileValue>
                <TileNote>{t.revenue ? `${money(t.revenue)} earned` : 'Once per reader per day'}</TileNote>
              </Tile>
            )}
          </Tiles>

          <Card>
            <CardHead>
              <h3>Views per day</h3>
              <span>UTC days</span>
            </CardHead>
            {t.views ? (
              <ViewsChart series={data.series} />
            ) : (
              <Muted>No views in this period yet. Each reader counts once a day per article; you aren't counted.</Muted>
            )}
            <TableToggle>
              <summary>Show as table</summary>
              <table>
                <thead><tr><th>Day</th><th>Views</th></tr></thead>
                <tbody>
                  {data.series.map((d) => (
                    <tr key={d.day}><td>{shortDay(d.day)}</td><td>{fmt(d.views)}</td></tr>
                  ))}
                </tbody>
              </table>
            </TableToggle>
          </Card>

          <Grid2>
            <Card>
              <CardHead>
                <h3>How far people read</h3>
                <span>% of views</span>
              </CardHead>
              <BarRows
                total={t.views}
                empty="No reads yet. Members previews count at the paywall instead."
                rows={data.depth.map((d) => ({
                  key: d.depth,
                  label: d.depth === 100 ? 'Reached the end' : `Read ${d.depth}%`,
                  value: d.readers,
                }))}
              />
            </Card>

            {showPaywall && (
              <Card>
                <CardHead>
                  <h3>Paywall</h3>
                  <span>% of paywall views</span>
                </CardHead>
                <BarRows total={t.paywallViews} rows={funnel} empty="Nobody has hit the paywall in this period." />
              </Card>
            )}

            <Card>
              <CardHead>
                <h3>Where readers came from</h3>
                <span>% of views</span>
              </CardHead>
              <BarRows
                total={t.views}
                empty="No views yet."
                rows={data.referrers.map((r) => ({
                  key: r.source,
                  label: r.source === 'Internal' ? 'Another page on your site' : r.source,
                  value: r.views,
                }))}
              />
            </Card>

            <Card>
              <CardHead>
                <h3>Devices</h3>
                <span>% of views</span>
              </CardHead>
              <BarRows
                total={t.views}
                empty="No views yet."
                rows={data.devices.map((d) => ({
                  key: d.device,
                  label: d.device[0].toUpperCase() + d.device.slice(1),
                  value: d.views,
                }))}
              />
            </Card>
          </Grid2>

          {!data.articleId && (
            <Card>
              <CardHead>
                <h3>Top articles</h3>
                <span>views, last {range}d</span>
              </CardHead>
              <BarRows
                empty="No views yet."
                rows={data.topArticles.map((a) => ({
                  key: a.id,
                  label: `${a.title}${a.members ? '  · Members' : ''}`,
                  value: a.views,
                }))}
              />
            </Card>
          )}

          <Muted>
            Counted without cookies: each reader counts once a day per article, and bots and
            your own visits are left out. Data is kept for 13 months.
          </Muted>
        </Body>
        </div>
      )}
    </Wrap>
  );
};

export default ArticleAnalytics;
