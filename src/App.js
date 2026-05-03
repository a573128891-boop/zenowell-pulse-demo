import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const jitter = (range) => (Math.random() * 2 - 1) * range;

const initialPartnerVitals = {
  bpm: 74,
  breathRate: 12,
  hrv: 61,
  signal: 94,
  packet: 1284,
  state: 'settled',
  updatedAt: new Date(),
};

const initialSelfVitals = {
  bpm: 68,
  breathRate: 8,
  hrv: 72,
  coherence: 86,
};

function gaussian(x, center, width) {
  return Math.exp(-Math.pow((x - center) / width, 2));
}

function smoothstep(value) {
  return value * value * (3 - 2 * value);
}

function formatTime(date) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function WaveformCanvas({
  type,
  bpm,
  breathRate,
  signal = 100,
  color,
  paused = false,
  label,
}) {
  const canvasRef = useRef(null);
  const settingsRef = useRef({ type, bpm, breathRate, signal, color, paused });
  const motionRef = useRef({
    bpm,
    breathRate,
    signal,
    lastDrawAt: 0,
  });

  useEffect(() => {
    settingsRef.current = { type, bpm, breathRate, signal, color, paused };
  }, [type, bpm, breathRate, signal, color, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let ctx;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return undefined;
    }

    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let frameId;
    const ratio = window.devicePixelRatio || 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const sampleHeart = (time, rate) => {
      const baseBeat = 60 / rate;

      // HRV: low-frequency oscillation in beat interval (LF band ~0.1 Hz)
      const hrvLfo = 0.07 * Math.sin(time * 0.63) + 0.03 * Math.sin(time * 1.1 + 1.2);

      // Per-beat morphology variation: subtle shape & timing drift
      const beatId = Math.floor(time / baseBeat);
      const morphJitter = 0.04 * Math.sin(beatId * 2.39) + 0.02 * Math.sin(beatId * 5.17 + 0.8);

      // Reconstruct beat-accurate phase using cumulative beat duration
      let t = 0;
      let beatStart = 0;
      for (let i = 0; i < 3; i++) {
        const bId = beatId - i;
        const bTime = beatStart;
        const bHrv = 0.07 * Math.sin(bTime * 0.63) + 0.03 * Math.sin(bTime * 1.1 + 1.2);
        const bDur = baseBeat * (1 + bHrv);
        if (bId === beatId) {
          t = time - beatStart;
        }
        beatStart += bDur;
      }
      const currentBeatDur = baseBeat * (1 + hrvLfo);
      const phase = (t % currentBeatDur) / currentBeatDur;

      // QT duration jitter — simulates beat-to-beat variability in repolarization timing
      const qtJitter = morphJitter * 0.08;
      const qtScale = 1 + qtJitter;

      // P wave — gentle dome before QRS
      const pPhase = (phase - 0.05 * qtScale) / (0.06 * qtScale);
      const pBase = pPhase > 0 && pPhase < 1 ? Math.sin(pPhase * Math.PI) : 0;
      const p = 0.12 * pBase * Math.max(0, 1 - pPhase * 0.35);

      // QRS complex — sharp spike with per-beat amplitude & width variation
      const rAmp = (1.0 + morphJitter * 0.5) * (0.95 + 0.05 * Math.sin(time * 3.2));
      const qrsWidth = 0.024 + morphJitter * 0.006;
      const q = -0.14 * gaussian(phase, 0.16 * qtScale, 0.018 * qtScale);
      const r = rAmp * gaussian(phase, 0.195 * qtScale, qrsWidth);
      const s = -0.22 * gaussian(phase, 0.235 * qtScale, 0.020 * qtScale);

      // ST segment & T wave — timing and shape vary per beat
      const stOn = 0.26 * qtScale;
      const tOn = 0.33 * qtScale;
      const tDur = 0.13 * qtScale;
      const stBase = phase > stOn && phase < tOn ? 0.018 : 0;
      const tPhase = (phase - tOn) / tDur;
      const tBase = tPhase > 0 && tPhase < 1 ? Math.sin(tPhase * Math.PI) : 0;
      const tAmp = 0.28 * (1 + morphJitter * 0.3);
      const tShape = tBase * (1 - tPhase * 0.25);
      const tWave = tAmp * tShape;

      // Baseline wander — low-frequency drift from respiration
      const baselineWander = 0.028 * Math.sin(time * 1.7) + 0.015 * Math.sin(time * 0.63 + 0.9);

      // Micro-jitter — simulates EMG noise and electrode motion
      const microNoise = 0.018 * Math.sin(time * 31.4) + 0.010 * Math.sin(time * 47.2 + 1.3);

      return p + q + r + s + stBase + tWave + baselineWander + microNoise;
    };

    const sampleBreath = (time, rate) => {
      const cycle = 60 / rate;
      const phase = ((time % cycle) + cycle) % cycle / cycle;

      // HRV-driven amplitude modulation — simulates beat-to-beat variation in breath depth
      const ampLfo = 0.85 + 0.18 * Math.sin(time * 0.45) + 0.08 * Math.sin(time * 1.1);

      // Subtle rate jitter — simulates natural irregularity in breathing rhythm
      const rateJitter = 1 + 0.04 * Math.sin(time * 0.22 + 0.7) + 0.02 * Math.sin(time * 0.63);

      const inhaleEnd = 0.38;
      const topPauseEnd = 0.45;
      const exhaleEnd = 0.9;
      let value;

      if (phase < inhaleEnd) {
        value = -0.82 + smoothstep(phase / inhaleEnd) * 1.64;
      } else if (phase < topPauseEnd) {
        const hold = (phase - inhaleEnd) / (topPauseEnd - inhaleEnd);
        value = 0.82 - Math.sin(hold * Math.PI) * 0.035;
      } else if (phase < exhaleEnd) {
        value = 0.82 - smoothstep((phase - topPauseEnd) / (exhaleEnd - topPauseEnd)) * 1.64;
      } else {
        const rest = (phase - exhaleEnd) / (1 - exhaleEnd);
        value = -0.82 + Math.sin(rest * Math.PI) * 0.025;
      }

      // Chest texture — fine ripple from respiratory muscle micro-activity
      const chestTexture = 0.025 * Math.sin(time * 2.2) + 0.012 * Math.sin(time * 5.1);

      // RSA hint — breath subtly swells with each heartbeat (approximated via breath rate * 1.4)
      const rsaSwells = 0.015 * Math.sin(time * rate * 1.4 * Math.PI / 30);

      return (value + chestTexture + rsaSwells) * ampLfo * rateJitter;
    };

    const drawGrid = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#f8fbfa';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(24, 43, 52, 0.08)';
      ctx.lineWidth = 1;

      for (let x = 0; x <= width; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      for (let y = 0; y <= height; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(24, 43, 52, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
    };

    const draw = (now) => {
      const current = settingsRef.current;
      const frameGap = current.type === 'breath' ? 42 : 58;

      if (now - motionRef.current.lastDrawAt < frameGap) {
        frameId = window.requestAnimationFrame(draw);
        return;
      }

      motionRef.current.lastDrawAt = now;
      motionRef.current.bpm += (current.bpm - motionRef.current.bpm) * 0.04;
      motionRef.current.breathRate += (current.breathRate - motionRef.current.breathRate) * 0.05;
      motionRef.current.signal += (current.signal - motionRef.current.signal) * 0.05;

      drawGrid();

      const seconds = now / 1000;
      const samples = Math.max(200, Math.floor(width / 1.5));
      const speedSeconds = current.type === 'breath' ? 15.5 : 20;
      const amplitude = height
        * (current.type === 'breath' ? 0.33 : 0.27)
        * (0.72 + motionRef.current.signal / 360);
      const visualBpm = motionRef.current.bpm;
      const visualBreathRate = motionRef.current.breathRate * 1.05;

      const points = [];
      for (let i = 0; i <= samples; i += 1) {
        const x = (i / samples) * width;
        const t = seconds - speedSeconds + (i / samples) * speedSeconds;
        const raw = current.type === 'breath'
          ? sampleBreath(t, visualBreathRate)
          : sampleHeart(t, visualBpm);
        points.push([x, height / 2 - raw * amplitude]);
      }

      ctx.save();
      ctx.globalAlpha = current.paused ? 0.18 : 0.28;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      ctx.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = current.color;
      ctx.lineWidth = 4;
      ctx.shadowBlur = 0;
      ctx.stroke();

      ctx.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.shadowBlur = 0;
      ctx.globalAlpha = current.paused ? 0.28 : 0.86;
      ctx.lineWidth = 1.9;
      ctx.strokeStyle = current.color;
      ctx.stroke();
      ctx.restore();

      if (current.paused) {
        ctx.fillStyle = 'rgba(24, 43, 52, 0.58)';
        ctx.font = '600 14px Inter, Segoe UI, sans-serif';
        ctx.fillText('Subscription paused', 22, 32);
      }

      frameId = window.requestAnimationFrame(draw);
    };

    resize();

    let observer;
    if ('ResizeObserver' in window) {
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
    } else {
      window.addEventListener('resize', resize);
    }

    frameId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frameId);
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="wave-canvas" aria-label={label} />;
}

function Metric({ label, value, unit, tone = 'neutral' }) {
  return (
    <div className={`metric metric-${tone}`}>
      <span>{label}</span>
      <strong>
        {value}
        {unit && <small>{unit}</small>}
      </strong>
    </div>
  );
}

function StatusPill({ subscribed, signal }) {
  return (
    <div className={`status-pill ${subscribed ? 'status-live' : 'status-paused'}`}>
      <span className="status-dot" />
      <span>{subscribed ? `Live stream ${signal}%` : 'Stream paused'}</span>
    </div>
  );
}

function SignalCard({ title, subtitle, children, metrics }) {
  return (
    <article className="signal-card">
      <div className="card-heading">
        <div>
          <p>{subtitle}</p>
          <h3>{title}</h3>
        </div>
      </div>
      <div className="mini-wave">{children}</div>
      <div className="card-metrics">
        {metrics.map((metric) => (
          <Metric key={metric.label} {...metric} />
        ))}
      </div>
    </article>
  );
}

function App() {
  const [subscribed, setSubscribed] = useState(true);
  const [partnerVitals, setPartnerVitals] = useState(initialPartnerVitals);
  const [selfVitals, setSelfVitals] = useState(initialSelfVitals);
  const [events, setEvents] = useState([
    { id: 1, text: 'Partner heartbeat stream connected', time: formatTime(new Date()) },
    { id: 2, text: 'Baseline breath rhythm calibrated', time: formatTime(new Date()) },
  ]);

  const partnerState = useMemo(() => {
    if (!subscribed) return 'paused';
    if (partnerVitals.bpm > 86) return 'elevated';
    if (partnerVitals.hrv > 64) return 'restful';
    return 'settled';
  }, [partnerVitals.bpm, partnerVitals.hrv, subscribed]);

  const pushEvent = useCallback((text) => {
    setEvents((current) => [
      { id: `${Date.now()}-${Math.random()}`, text, time: formatTime(new Date()) },
      ...current,
    ].slice(0, 5));
  }, []);

  const updatePartner = useCallback((source = 'Auto sync') => {
    setPartnerVitals((current) => {
      const next = {
        bpm: Math.round(clamp(current.bpm + jitter(3.2), 58, 96)),
        breathRate: Math.round(clamp(current.breathRate + jitter(0.9), 9, 17)),
        hrv: Math.round(clamp(current.hrv + jitter(4.5), 42, 84)),
        signal: Math.round(clamp(current.signal + jitter(2.2), 86, 99)),
        packet: current.packet + 1,
        state: partnerState,
        updatedAt: new Date(),
      };
      pushEvent(`${source}: partner pulse ${next.bpm} bpm`);
      return next;
    });
  }, [partnerState, pushEvent]);

  useEffect(() => {
    document.title = 'ZenoWell Partner Pulse';
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSelfVitals((current) => ({
        bpm: Math.round(clamp(current.bpm + jitter(1.4), 62, 78)),
        breathRate: Math.round(clamp(current.breathRate + jitter(0.45), 7, 10)),
        hrv: Math.round(clamp(current.hrv + jitter(2.4), 58, 88)),
        coherence: Math.round(clamp(current.coherence + jitter(1.8), 72, 96)),
      }));
    }, 2400);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!subscribed) return undefined;

    const timer = window.setInterval(() => {
      updatePartner();
    }, 3200);

    return () => window.clearInterval(timer);
  }, [subscribed, updatePartner]);

  const handleSubscription = () => {
    setSubscribed((value) => !value);
    pushEvent(subscribed ? 'Partner stream paused' : 'Partner stream resumed');
  };

  const handleManualSync = () => {
    if (!subscribed) {
      pushEvent('Manual sync queued until stream resumes');
      return;
    }
    updatePartner('Manual sync');
  };

  return (
    <main className="app-shell">
      <section className="product-frame" aria-label="ZenoWell partner pulse dashboard">
        <header className="top-bar">
          <div className="brand-lockup">
            <span className="brand-mark">ZW</span>
            <div>
              <p>ZenoWell</p>
              <strong>Partner Pulse Link</strong>
            </div>
          </div>
          <StatusPill subscribed={subscribed} signal={partnerVitals.signal} />
        </header>

        <section className="hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">AI wearable companion</p>
            <h1>Shared calm, rendered as living signals.</h1>
            <p className="hero-text">
              A simulated ZenoWell room for breath, heartbeat, and partner updates.
              The waveform responds as fresh partner packets arrive.
            </p>
            <div className="hero-actions">
              <button
                className={`icon-button ${subscribed ? 'active' : ''}`}
                type="button"
                aria-pressed={subscribed}
                onClick={handleSubscription}
              >
                <span className="button-icon">{subscribed ? '||' : '>'}</span>
                {subscribed ? 'Subscribed' : 'Resume stream'}
              </button>
              <button className="ghost-button" type="button" onClick={handleManualSync}>
                <span className="button-icon">+</span>
                Sync packet
              </button>
            </div>
          </div>

          <aside className="stoic-note" aria-label="daily reflection">
            <span>Stoic anchor</span>
            <p>Attend to what is yours: the next breath, the next kind signal.</p>
          </aside>
        </section>

        <section className="monitor-shell">
          <div className="monitor-topline">
            <div>
              <p className="eyebrow">Partner heartbeat</p>
              <h2>Mira's ring</h2>
            </div>
            <div className={`state-chip state-${partnerState}`}>
              {partnerState}
            </div>
          </div>

          <div className="main-wave">
            <WaveformCanvas
              type="heart"
              bpm={partnerVitals.bpm}
              breathRate={partnerVitals.breathRate}
              signal={partnerVitals.signal}
              color="#e85d5d"
              paused={!subscribed}
              label="Partner heartbeat waveform"
            />
          </div>

          <div className="metric-strip">
            <Metric label="BPM" value={partnerVitals.bpm} unit="bpm" tone="heart" />
            <Metric label="Breath" value={partnerVitals.breathRate} unit="rpm" tone="breath" />
            <Metric label="HRV" value={partnerVitals.hrv} unit="ms" tone="calm" />
            <Metric label="Packet" value={`#${partnerVitals.packet}`} tone="neutral" />
          </div>
        </section>

        <section className="dashboard-grid">
          <SignalCard
            title="Your heartbeat"
            subtitle="Local sensor"
            metrics={[
              { label: 'BPM', value: selfVitals.bpm, unit: 'bpm', tone: 'heart' },
              { label: 'HRV', value: selfVitals.hrv, unit: 'ms', tone: 'calm' },
            ]}
          >
            <WaveformCanvas
              type="heart"
              bpm={selfVitals.bpm}
              breathRate={selfVitals.breathRate}
              signal={96}
              color="#2a8c82"
              label="Your heartbeat waveform"
            />
          </SignalCard>

          <SignalCard
            title="Breathing rhythm"
            subtitle="Guided cadence"
            metrics={[
              { label: 'Rate', value: selfVitals.breathRate, unit: 'rpm', tone: 'breath' },
              { label: 'Coherence', value: selfVitals.coherence, unit: '%', tone: 'calm' },
            ]}
          >
            <WaveformCanvas
              type="breath"
              bpm={selfVitals.bpm}
              breathRate={selfVitals.breathRate}
              signal={100}
              color="#3b70d7"
              label="Breathing waveform"
            />
          </SignalCard>

          <article className="stream-card">
            <div className="card-heading">
              <div>
                <p>Realtime updates</p>
                <h3>Subscription log</h3>
              </div>
              <span>{formatTime(partnerVitals.updatedAt)}</span>
            </div>
            <ol className="event-list">
              {events.map((event) => (
                <li key={event.id}>
                  <time>{event.time}</time>
                  <span>{event.text}</span>
                </li>
              ))}
            </ol>
          </article>
        </section>
      </section>
    </main>
  );
}

export default App;
