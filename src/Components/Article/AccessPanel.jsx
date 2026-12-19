import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { FiCopy, FiCheck, FiLink, FiRotateCcw, FiSlash } from 'react-icons/fi';

// Editor "Access" tab: who can read this article (free or members), how much
// is free to read, the one-time price, and pass links that unlock it for a
// set time. Access settings save with the article; pass links save at once.

const c = {
  text: '#f4f6f8',
  muted: '#a3acb2',
  line: 'rgba(255, 255, 255, 0.1)',
  card: 'rgba(255, 255, 255, 0.03)',
  accent: '#5bb39e',
  ink: '#0f1216',
  error: '#f87171',
};

const Wrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: flex-start;
  color: ${c.text};
  font-family: "Lato", sans-serif;
`;

const Card = styled.section`
  flex: ${(p) => p.$grow || '1 1 340px'};
  min-width: 0;
  background: ${c.card};
  border: 1px solid ${c.line};
  border-radius: 16px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 18px;

  h3 {
    margin: 0 0 4px;
    font-size: 18px;
    color: ${c.text};
  }
  p.sub {
    margin: 0;
    font-size: 14px;
    color: ${c.muted};
    line-height: 1.45;
  }
`;

const Choices = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
`;

const Choice = styled.button`
  text-align: left;
  padding: ${(p) => (p.$on ? '13px' : '14px')};
  min-height: 80px;
  border-radius: 12px;
  cursor: pointer;
  font-family: inherit;
  color: ${c.text};
  background: ${(p) => (p.$on ? 'rgba(91, 179, 158, 0.12)' : 'transparent')};
  border: ${(p) => (p.$on ? `2px solid ${c.accent}` : `1px solid ${c.line}`)};
  display: flex;
  flex-direction: column;
  gap: 4px;

  strong { font-size: 15px; }
  span { font-size: 13px; color: ${c.muted}; line-height: 1.35; }
`;

const Label = styled.label`
  display: block;
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 6px;
`;

const Field = styled.input`
  width: 100%;
  box-sizing: border-box;
  min-height: 44px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(0, 0, 0, 0.25);
  color: ${c.text};
  padding: 0 12px;
  font-size: 16px;
  font-family: inherit;

  &:focus { outline: none; border-color: ${c.accent}; }
`;

const Hint = styled.p`
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: ${(p) => (p.$error ? c.error : c.muted)};
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
`;

const Chip = styled.button`
  min-height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  font-family: inherit;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  color: ${(p) => (p.$on ? c.ink : c.text)};
  background: ${(p) => (p.$on ? c.accent : 'transparent')};
  border: 1px solid ${(p) => (p.$on ? c.accent : c.line)};
`;

const Button = styled.button`
  min-height: 44px;
  padding: 0 16px;
  border-radius: 10px;
  border: ${(p) => (p.$primary ? '0' : `1px solid ${c.line}`)};
  background: ${(p) => (p.$primary ? c.accent : 'transparent')};
  color: ${(p) => (p.$primary ? c.ink : c.text)};
  font-family: inherit;
  font-weight: ${(p) => (p.$primary ? 900 : 700)};
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  &:disabled { opacity: 0.55; cursor: default; }
`;

const TableBox = styled.div`
  overflow-x: auto;
`;

const Table = styled.table`
  width: 100%;
  min-width: 560px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;

  th, td {
    text-align: left;
    padding: 10px 12px;
    border-bottom: 1px solid ${c.line};
    vertical-align: middle;
  }
  th[scope='col'] {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: ${c.muted};
  }
  tbody tr:last-child td, tbody tr:last-child th { border-bottom: 0; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  td.actions { text-align: right; white-space: nowrap; }
  td.actions button { min-height: 36px; padding: 0 10px; margin-left: 6px; }
`;

const Status = styled.span`
  display: inline-block;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  background: ${(p) => (p.$active ? 'rgba(91, 179, 158, 0.14)' : 'rgba(255, 255, 255, 0.06)')};
  color: ${(p) => (p.$active ? c.accent : c.muted)};
`;

const DURATIONS = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
];

const relTime = (date) => {
  const ms = new Date(date) - Date.now();
  const abs = Math.abs(ms);
  const days = Math.round(abs / 86400000);
  const hours = Math.round(abs / 3600000);
  const span = days >= 1 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.max(1, hours)} hour${hours === 1 ? '' : 's'}`;
  return ms >= 0 ? `in ${span}` : `${span} ago`;
};

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}

const AccessPanel = ({ article, updateArticle, mongoId, token }) => {
  const paywall = article.paywall || { access: 'free', previewPercent: 30, price: 0 };
  const members = paywall.access === 'members';
  const setPaywall = (patch) => updateArticle({ paywall: { ...paywall, ...patch } });

  const [priceText, setPriceText] = useState(paywall.price ? (paywall.price / 100).toFixed(2) : '');
  useEffect(() => {
    setPriceText(paywall.price ? (paywall.price / 100).toFixed(2) : '');
    // Only when another source changes the price (e.g. the article loads).
  }, [mongoId]);

  const onPrice = (text) => {
    setPriceText(text);
    const n = Number(String(text).replace(/[^0-9.]/g, ''));
    setPaywall({ price: Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0 });
  };

  // ---- pass links ----
  const [passes, setPasses] = useState([]);
  const [label, setLabel] = useState('');
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', error: false });
  const [copiedId, setCopiedId] = useState(null);
  const headers = { Authorization: token };

  const load = useCallback(async () => {
    if (!mongoId) return;
    try {
      const res = await axios.get(`/api/paywall/passes/${mongoId}`, { headers: { Authorization: token } });
      setPasses(res.data?.passes || []);
    } catch {
      setMsg({ text: "Couldn't load pass links.", error: true });
    }
  }, [mongoId, token]);

  useEffect(() => {
    load();
  }, [load]);

  const flashCopied = (id) => {
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
  };

  const create = async () => {
    setBusy(true);
    setMsg({ text: '', error: false });
    try {
      const res = await axios.post('/api/paywall/passes', { articleId: mongoId, label, days }, { headers });
      const pass = res.data.pass;
      setPasses((p) => [pass, ...p]);
      setLabel('');
      const ok = await copy(pass.url);
      if (ok) flashCopied(pass._id);
      setMsg({ text: ok ? 'Link created and copied. Paste it anywhere.' : 'Link created. Use Copy in the list below.', error: false });
    } catch (err) {
      setMsg({ text: err.response?.data?.msg || "Couldn't create the link.", error: true });
    } finally {
      setBusy(false);
    }
  };

  const act = async (pass, action) => {
    try {
      const res = await axios.post(`/api/paywall/passes/${pass._id}/${action}`, action === 'extend' ? { days: 30 } : {}, { headers });
      setPasses((list) => list.map((p) => (p._id === pass._id ? res.data.pass : p)));
    } catch (err) {
      setMsg({ text: err.response?.data?.msg || 'That didn\'t work. Try again.', error: true });
    }
  };

  return (
    <Wrap>
      <Card aria-labelledby="access-h">
        <div>
          <h3 id="access-h">Who can read this</h3>
          <p className="sub">Saved with the article. Everything is free unless you change it.</p>
        </div>
        <Choices role="radiogroup" aria-label="Access">
          <Choice type="button" role="radio" aria-checked={!members} $on={!members} onClick={() => setPaywall({ access: 'free' })}>
            <strong>Free</strong>
            <span>Anyone can read the whole article.</span>
          </Choice>
          <Choice type="button" role="radio" aria-checked={members} $on={members} onClick={() => setPaywall({ access: 'members' })}>
            <strong>Members only</strong>
            <span>Free preview, then the paywall. Subscribers read free.</span>
          </Choice>
        </Choices>

        {members && (
          <>
            <div>
              <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Label htmlFor="preview-pct" style={{ margin: 0 }}>Free preview</Label>
                <strong style={{ color: c.accent }}>{paywall.previewPercent}%</strong>
              </Row>
              <input
                id="preview-pct"
                type="range"
                min="10"
                max="60"
                step="5"
                value={paywall.previewPercent}
                onChange={(e) => setPaywall({ previewPercent: Number(e.target.value) })}
                style={{ width: '100%', accentColor: c.accent, marginTop: 10 }}
              />
              <Hint>Google and link previews see this part too. A longer preview brings more search traffic.</Hint>
            </div>
            <div>
              <Label htmlFor="unlock-price">Price to unlock this article (USD)</Label>
              <Field
                id="unlock-price"
                inputMode="decimal"
                placeholder="e.g. 3.00"
                value={priceText}
                onChange={(e) => onPrice(e.target.value)}
              />
              <Hint>Leave empty to offer only the free subscriber option (and membership, if it's set up).</Hint>
            </div>
          </>
        )}
      </Card>

      <Card $grow="999 1 520px" aria-labelledby="pass-h">
        <div>
          <h3 id="pass-h">Pass links</h3>
          <p className="sub">Give anyone the full article for a set time. No account, no payment. The page shows them a countdown.</p>
        </div>

        {!mongoId ? (
          <Hint>Save the article first, then you can create pass links for it.</Hint>
        ) : (
          <>
            {!members && <Hint>This article is free right now, so pass links aren't needed until you switch it to Members only.</Hint>}
            <Row>
              <div style={{ flex: '1 1 200px' }}>
                <Label htmlFor="pass-label">Label (only you see it)</Label>
                <Field id="pass-label" placeholder="e.g. LinkedIn post" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
              </div>
              <fieldset style={{ border: 0, padding: 0, margin: 0, flex: '1 1 260px' }}>
                <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, padding: 0 }}>Lasts</legend>
                <Row>
                  {DURATIONS.map((d) => (
                    <Chip key={d.days} type="button" aria-pressed={days === d.days} $on={days === d.days} onClick={() => setDays(d.days)}>
                      {d.label}
                    </Chip>
                  ))}
                </Row>
              </fieldset>
              <Button type="button" $primary onClick={create} disabled={busy}>
                <FiLink size={16} />
                {busy ? 'Creating…' : 'Create and copy link'}
              </Button>
            </Row>
            {msg.text && <Hint role="status" $error={msg.error}>{msg.text}</Hint>}

            {passes.length > 0 && (
              <TableBox>
                <Table>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '30%' }}>Label</th>
                      <th scope="col" style={{ width: '22%' }}>Expires</th>
                      <th scope="col" style={{ width: '10%', textAlign: 'right' }}>Opens</th>
                      <th scope="col" style={{ width: '14%' }}>Status</th>
                      <th scope="col" style={{ width: '24%' }}><span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {passes.map((p) => {
                      const active = !p.revokedAt && new Date(p.expiresAt) > new Date();
                      return (
                        <tr key={p._id}>
                          <th scope="row" style={{ fontWeight: 700 }}>{p.label || 'Untitled link'}</th>
                          <td title={new Date(p.expiresAt).toLocaleString()}>{relTime(p.expiresAt)}</td>
                          <td className="num">{p.opens || 0}</td>
                          <td>
                            <Status $active={active}>{p.revokedAt ? 'Revoked' : active ? 'Active' : 'Expired'}</Status>
                          </td>
                          <td className="actions">
                            {active && (
                              <Button type="button" aria-label={`Copy link ${p.label || ''}`} onClick={async () => { if (await copy(p.url)) flashCopied(p._id); }}>
                                {copiedId === p._id ? <FiCheck size={14} /> : <FiCopy size={14} />}
                                {copiedId === p._id ? 'Copied' : 'Copy'}
                              </Button>
                            )}
                            {active ? (
                              <Button type="button" onClick={() => act(p, 'revoke')}>
                                <FiSlash size={14} /> Revoke
                              </Button>
                            ) : (
                              <Button type="button" onClick={() => act(p, 'extend')}>
                                <FiRotateCcw size={14} /> Extend 30 days
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableBox>
            )}
          </>
        )}
      </Card>
    </Wrap>
  );
};

export default AccessPanel;
