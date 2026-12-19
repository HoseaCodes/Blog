import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { trackArticleEvent } from '../../Utils/articleAnalytics';
import { FiLock, FiMail, FiCheck } from 'react-icons/fi';

// Shown under the free preview of a members article. The server only sent
// the preview, so this is the whole "rest of the article" experience: what's
// still inside, and the ways to read it (subscribers free, or Stripe).

const c = {
  text: '#f4f6f8',
  muted: '#a3acb2',
  line: 'rgba(255, 255, 255, 0.1)',
  card: 'rgba(255, 255, 255, 0.035)',
  accent: '#5bb39e',
  accentInk: '#0f1216',
  error: '#f87171',
};

const Wrap = styled.section`
  margin: 8px 0 48px;
  border: 1px solid ${c.line};
  border-radius: 20px;
  padding: 32px;
  background: rgba(255, 255, 255, 0.025);
  font-family: "Lato", sans-serif;
  color: ${c.text};

  @media (max-width: 600px) {
    padding: 22px 18px;
    border-radius: 16px;
  }
`;

const Eyebrow = styled.div`
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${c.accent};
`;

const Heading = styled.h2`
  font-family: charter, Georgia, Cambria, "Times New Roman", serif;
  font-size: 30px;
  line-height: 1.2;
  margin: 8px 0 6px;
  color: ${c.text};

  @media (max-width: 600px) {
    font-size: 24px;
  }
`;

const Lead = styled.p`
  margin: 0 0 20px;
  font-size: 16px;
  line-height: 1.5;
  color: ${c.muted};
`;

const Sections = styled.ol`
  list-style: none;
  margin: 0 0 24px;
  padding: 0;
  border-top: 1px solid ${c.line};

  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 0;
    border-bottom: 1px solid ${c.line};
    font-size: 15px;
    font-weight: 700;
  }

  li span.n {
    color: ${c.accent};
    min-width: 22px;
    font-variant-numeric: tabular-nums;
  }

  li span.t {
    flex: 1;
  }

  li svg {
    color: ${c.muted};
    flex: none;
  }
`;

const Plans = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const Plan = styled.button`
  flex: 1 1 170px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  text-align: left;
  padding: 16px;
  min-height: 108px;
  border-radius: 14px;
  cursor: pointer;
  font-family: inherit;
  color: ${c.text};
  background: ${(p) => (p.$on ? 'rgba(91, 179, 158, 0.12)' : c.card)};
  border: ${(p) => (p.$on ? `2px solid ${c.accent}` : `1px solid ${c.line}`)};
  padding: ${(p) => (p.$on ? '15px' : '16px')};

  .name {
    font-weight: 700;
    font-size: 14px;
    color: ${c.muted};
  }

  .price {
    font-weight: 900;
    font-size: 24px;
  }

  .note {
    font-size: 13px;
    line-height: 1.35;
    color: ${c.muted};
  }

  &:focus-visible {
    outline: 2px solid ${c.accent};
    outline-offset: 2px;
  }
`;

const Form = styled.form`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
`;

const Input = styled.input`
  flex: 1 1 240px;
  min-height: 50px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(0, 0, 0, 0.25);
  color: ${c.text};
  padding: 0 16px;
  font-size: 16px;
  font-family: inherit;

  &::placeholder {
    color: #6b7479;
  }

  &:focus {
    outline: none;
    border-color: ${c.accent};
  }
`;

const Primary = styled.button`
  min-height: 50px;
  padding: 0 22px;
  border: 0;
  border-radius: 12px;
  background: ${c.accent};
  color: ${c.accentInk};
  font-weight: 900;
  font-size: 16px;
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: ${(p) => (p.$full ? '100%' : 'auto')};
  margin-top: ${(p) => (p.$full ? '18px' : '0')};

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const Fine = styled.p`
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: ${(p) => (p.$error ? c.error : c.muted)};
  text-align: ${(p) => (p.$center ? 'center' : 'left')};
`;

const Sent = styled.div`
  margin-top: 18px;
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 16px;
  border-radius: 12px;
  background: rgba(91, 179, 158, 0.1);
  font-size: 15px;
  line-height: 1.45;

  svg {
    color: ${c.accent};
    flex: none;
    margin-top: 2px;
  }
`;

const Foot = styled.div`
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid ${c.line};
  font-size: 14px;
  color: ${c.muted};
`;

export const formatMoney = (cents, currency = 'usd') =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format((cents || 0) / 100);

const PASS_COPY = {
  expired: 'The pass link you opened has expired.',
  revoked: 'The pass link you opened is no longer active.',
  invalid: "The pass link you opened isn't valid for this article.",
};

const Paywall = ({ article, defaultEmail = '', track = false }) => {
  const sectionRef = useRef(null);
  const [config, setConfig] = useState({ payments: false, membership: null });
  const [plan, setPlan] = useState('subscriber');
  const [email, setEmail] = useState(defaultEmail);
  const [state, setState] = useState('idle'); // idle | working | sent | error
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    axios
      .get('/api/paywall/config')
      .then((res) => live && setConfig(res.data || {}))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (defaultEmail) setEmail(defaultEmail);
  }, [defaultEmail]);

  // Count the paywall once it's actually on screen.
  useEffect(() => {
    const el = sectionRef.current;
    if (!track || !el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        trackArticleEvent(article._id, 'paywall_view');
        io.disconnect();
      }
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [track, article._id]);

  const canBuy = !!config.payments && article.price > 0;
  const membership = config.payments ? config.membership : null;

  const plans = [
    { id: 'subscriber', name: 'Newsletter subscriber', price: 'Free', note: 'Subscribers read every members article.' },
    canBuy && { id: 'article', name: 'This article', price: formatMoney(article.price), note: 'One-time. Yours to keep.' },
    membership && {
      id: 'membership',
      name: 'Membership',
      price: `${formatMoney(membership.amount, membership.currency)}/${membership.interval === 'year' ? 'yr' : 'mo'}`,
      note: 'Every members article. Cancel any time.',
    },
  ].filter(Boolean);

  const next = `/blog/${article.slug || article._id}`;

  const requestLink = async (e) => {
    e.preventDefault();
    setState('working');
    setMessage('');
    try {
      const res = await axios.post('/api/paywall/subscriber-access', { email, next, articleId: article._id });
      setState('sent');
      setMessage(res.data?.msg || 'Check your inbox for a link to keep reading.');
    } catch (err) {
      setState('error');
      setMessage(err.response?.data?.msg || 'Something went wrong. Try again.');
    }
  };

  const checkout = async () => {
    setState('working');
    setMessage('');
    try {
      const res = await axios.post('/api/paywall/checkout', { articleId: article._id, plan });
      if (!res.data?.url) throw new Error('no url');
      window.location.assign(res.data.url);
    } catch (err) {
      setState('error');
      setMessage(err.response?.data?.msg || "Checkout couldn't start. Try again.");
    }
  };

  const sections = Array.isArray(article.lockedSections) ? article.lockedSections : [];

  return (
    <Wrap ref={sectionRef} className="paywalled" aria-labelledby="paywall-heading">
      <Eyebrow>{PASS_COPY[article.passStatus] ? 'Pass ended' : "You've read the free preview"}</Eyebrow>
      <Heading id="paywall-heading">Keep reading</Heading>
      <Lead>
        {PASS_COPY[article.passStatus]
          ? `${PASS_COPY[article.passStatus]} Pick a way to keep reading.`
          : sections.length
          ? 'Still inside this article:'
          : 'The rest of this article is for members.'}
      </Lead>

      {sections.length > 0 && (
        <Sections>
          {sections.map((s, i) => (
            <li key={`${i}-${s}`}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span>
              <span className="t">{s}</span>
              <FiLock aria-label="Locked" size={15} />
            </li>
          ))}
        </Sections>
      )}

      {plans.length > 1 && (
        <Plans role="radiogroup" aria-label="Ways to keep reading">
          {plans.map((p) => (
            <Plan
              key={p.id}
              type="button"
              role="radio"
              aria-checked={plan === p.id}
              $on={plan === p.id}
              onClick={() => {
                setPlan(p.id);
                setState('idle');
                setMessage('');
              }}
            >
              <span className="name">{p.name}</span>
              <span className="price">{p.price}</span>
              <span className="note">{p.note}</span>
            </Plan>
          ))}
        </Plans>
      )}

      {plan === 'subscriber' ? (
        state === 'sent' ? (
          <Sent role="status">
            <FiCheck size={20} />
            <div>
              <strong>{message}</strong>
              <div style={{ color: c.muted, marginTop: 4 }}>
                The link brings you back here with the full article. You can close this tab.
              </div>
            </div>
          </Sent>
        ) : (
          <>
            <Form onSubmit={requestLink}>
              <label htmlFor="paywall-email" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                Email
              </label>
              <Input
                id="paywall-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Primary type="submit" disabled={state === 'working'}>
                <FiMail size={17} />
                {state === 'working' ? 'Sending…' : 'Email me a link'}
              </Primary>
            </Form>
            <Fine $error={state === 'error'}>
              {state === 'error'
                ? message
                : "Already subscribed? Use the same email. New here? This subscribes you, and confirming unlocks the article."}
            </Fine>
          </>
        )
      ) : (
        <>
          <Primary type="button" $full onClick={checkout} disabled={state === 'working'}>
            <FiLock size={17} />
            {state === 'working'
              ? 'Opening checkout…'
              : plan === 'membership'
              ? 'Start membership'
              : `Unlock for ${formatMoney(article.price)}`}
          </Primary>
          <Fine $error={state === 'error'} $center>
            {state === 'error' ? message : 'Secure checkout by Stripe. Apple Pay and Google Pay where available.'}
          </Fine>
        </>
      )}

      <Foot>
        <span>Got a pass link? Just open it and the article unlocks.</span>
      </Foot>
    </Wrap>
  );
};

export default Paywall;
