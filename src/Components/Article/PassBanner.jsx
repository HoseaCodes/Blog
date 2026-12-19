import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { FiGift } from 'react-icons/fi';

// Shown at the top of a members article opened with a pass link: who it's
// from, when it ends, and a live countdown. When the countdown reaches zero
// it calls onExpired so the page re-checks access with the server.

const Bar = styled.div`
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
  margin: 0 0 24px;
  padding: 14px 18px;
  border-radius: 14px;
  background: rgba(91, 179, 158, 0.1);
  border: 1px solid rgba(91, 179, 158, 0.35);
  color: #f4f6f8;
  font-family: "Lato", sans-serif;

  .icon {
    color: #5bb39e;
    flex: none;
  }

  .text {
    flex: 1 1 220px;
    font-size: 14px;
    line-height: 1.45;
    color: #a3acb2;
  }

  .text strong {
    display: block;
    color: #f4f6f8;
    font-size: 15px;
  }
`;

const Clock = styled.div`
  display: flex;
  gap: 6px;
  font-variant-numeric: tabular-nums;

  span {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 44px;
    padding: 6px 4px;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.3);
    font-weight: 900;
    font-size: 18px;
    line-height: 1.1;
  }

  small {
    font-weight: 700;
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #a3acb2;
  }
`;

const pad = (n) => String(n).padStart(2, '0');

export function remaining(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  };
}

const PassBanner = ({ expiresAt, onExpired }) => {
  const end = new Date(expiresAt).getTime();
  const [now, setNow] = useState(Date.now());
  const fired = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = end - now;
  useEffect(() => {
    if (left <= 0 && !fired.current) {
      fired.current = true;
      onExpired && onExpired();
    }
  }, [left, onExpired]);

  if (!Number.isFinite(end)) return null;
  const r = remaining(left);
  const until = new Date(end).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <Bar role="status" aria-label={`Free pass, ends ${until}`}>
      <FiGift className="icon" size={22} aria-hidden="true" />
      <div className="text">
        <strong>Free pass from Dominique</strong>
        Full access on this device until {until}.
      </div>
      <Clock aria-hidden="true">
        <span>{r.days}<small>days</small></span>
        <span>{pad(r.hours)}<small>hrs</small></span>
        <span>{pad(r.minutes)}<small>min</small></span>
        <span>{pad(r.seconds)}<small>sec</small></span>
      </Clock>
    </Bar>
  );
};

export default PassBanner;
