import React, { useEffect, useState } from 'react';

// Temporary diagnostics for "Listen plays nothing on iPhone Safari".
// Only renders with ?ttsdebug=1 in the URL. Phones have no console, so this
// shows on screen what the Web Speech engine does. Remove once fixed.

const BUILD = 'ttsdebug-2026-12-19a';
const lines = [];
const listeners = new Set();

export const ttsDebugEnabled = () =>
  typeof window !== 'undefined' && /[?&]ttsdebug=1\b/.test(window.location.search);

export const ttsLog = (msg) => {
  if (!ttsDebugEnabled()) return;
  const t = new Date().toISOString().slice(11, 23);
  lines.push(`${t} ${msg}`);
  listeners.forEach((fn) => fn([...lines]));
};

const synthState = () => {
  const s = window.speechSynthesis;
  return s ? `speaking=${s.speaking} pending=${s.pending} paused=${s.paused}` : 'no speechSynthesis';
};

// Attach logging to an utterance and poll the engine for a few seconds.
export const traceUtterance = (u, label) => {
  if (!ttsDebugEnabled()) return;
  ttsLog(`${label}: speak() chars=${u.text.length} lang=${u.lang || '(none)'} voice=${u.voice ? u.voice.name : '(default)'}`);
  const prev = { start: u.onstart, end: u.onend, error: u.onerror };
  let boundaries = 0;
  u.addEventListener('start', () => ttsLog(`${label}: onstart`));
  u.addEventListener('end', () => ttsLog(`${label}: onend (boundaries=${boundaries})`));
  u.addEventListener('error', (e) => ttsLog(`${label}: onerror error=${e.error}`));
  u.addEventListener('boundary', () => { boundaries += 1; if (boundaries === 1) ttsLog(`${label}: first word boundary`); });
  [250, 1000, 3000].forEach((ms) => setTimeout(() => ttsLog(`${label}: +${ms}ms ${synthState()}`), ms));
  return prev;
};

const panel = {
  position: 'fixed', left: 8, right: 8, bottom: 8, zIndex: 12000, maxHeight: '45vh', overflow: 'auto',
  background: '#000', color: '#7CFC9A', font: '11px/1.4 ui-monospace, Menlo, monospace',
  padding: 8, borderRadius: 8, border: '1px solid #2f5d50', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
};
const btn = { font: '12px system-ui', margin: '0 6px 6px 0', padding: '6px 8px', borderRadius: 6, border: 0 };

export default function TtsDebugPanel({ articleText }) {
  const [log, setLog] = useState([...lines]);
  useEffect(() => {
    listeners.add(setLog);
    const s = window.speechSynthesis;
    ttsLog(`${BUILD} ua=${navigator.userAgent}`);
    ttsLog(`speechSynthesis=${!!s} SpeechSynthesisUtterance=${typeof window.SpeechSynthesisUtterance}`);
    ttsLog(`article chars=${(articleText || '').length}`);
    const reportVoices = (why) => {
      const v = s ? s.getVoices() : [];
      const en = v.filter((x) => /^en/i.test(x.lang));
      const def = v.find((x) => x.default);
      ttsLog(`voices(${why}) total=${v.length} en=${en.length} default=${def ? `${def.name} ${def.lang}` : 'none'}`);
    };
    if (s) {
      reportVoices('mount');
      s.addEventListener?.('voiceschanged', () => reportVoices('voiceschanged'));
    }
    return () => listeners.delete(setLog);
  }, [articleText]);

  // Each test calls speak() directly inside the tap, which iOS requires.
  const speak = (text, label, withVoice) => {
    const s = window.speechSynthesis;
    if (!s) return ttsLog(`${label}: no speechSynthesis`);
    const u = new SpeechSynthesisUtterance(text);
    if (withVoice) {
      const v = s.getVoices().find((x) => x.lang === 'en-US') || s.getVoices().find((x) => /^en/i.test(x.lang));
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'en-US'; }
    }
    traceUtterance(u, label);
    s.speak(u);
  };

  return (
    <div style={panel} role="log" aria-label="Audio diagnostics">
      <div>
        <button style={btn} onClick={() => speak('Testing, one, two, three.', 'T1 short')}>T1 short phrase</button>
        <button style={btn} onClick={() => speak('Testing, one, two, three.', 'T2 short+voice', true)}>T2 short + en-US voice</button>
        <button style={btn} onClick={() => speak((articleText || '').slice(0, 400), 'T3 400 chars')}>T3 article 400 chars</button>
        <button style={btn} onClick={() => speak(articleText || '', 'T4 full')}>T4 full article</button>
        <button style={btn} onClick={() => { window.speechSynthesis?.cancel(); ttsLog(`cancel() ${synthState()}`); }}>Cancel</button>
        <button style={btn} onClick={() => navigator.clipboard?.writeText(log.join('\n')).then(() => ttsLog('copied log'), () => ttsLog('copy failed'))}>Copy log</button>
      </div>
      {log.join('\n')}
    </div>
  );
}
