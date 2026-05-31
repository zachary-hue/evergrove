import React, { useState, useEffect, useRef } from "react";

// ── Evergrove ──────────────────────────────────────────────────
// A low-maintenance focus timer that grows a living landscape.
// Design principle: the app earns a glance, never a session.
//   • While working: no popups, no decisions. It just quietly grows.
//   • Focus = growth. Nothing grows while the timer is off.
//   • The whole world builds out the longer you focus, no coins,
//     tokens, shops, or upgrades. Just time and a growing landscape.

const STAGES = [
  // TESTING: each stage is 7 seconds apart. `at` is in grow-minutes, growth
  // accrues at 1/60 per second, so 7s = 7/60 grow-min.
  { at: 0 * 7 / 60, name: "Bare Ground",   blurb: "Empty soil with a single seed planted." },
  { at: 1 * 7 / 60, name: "First Sprout",  blurb: "A tiny green shoot pushes up from the dirt." },
  { at: 2 * 7 / 60, name: "Young Tree",    blurb: "The sprout grows into a small, leafy tree." },
  { at: 3 * 7 / 60, name: "Fruit Tree",    blurb: "The tree matures and starts to grow fruit." },
  { at: 4 * 7 / 60, name: "Small Grove",   blurb: "More trees take root and a grove forms." },
  { at: 5 * 7 / 60, name: "Forest",        blurb: "The grove fills out into a lively forest." },
  { at: 6 * 7 / 60, name: "First Home",    blurb: "People arrive and build the first house." },
  { at: 7 * 7 / 60, name: "Hamlet",        blurb: "A few homes, a well, and fenced paths appear." },
  { at: 8 * 7 / 60, name: "Village",       blurb: "A church and windmill rise over a full village." },
  { at: 9 * 7 / 60, name: "Town Square",   blurb: "A market square, fountain, and stalls bring the town to life." },
];

const C = {
  paper:   "#f4efe6",
  ink:     "#2b2620",
  inkSoft: "#7d7263",
  line:    "#d8cdba",
  sage:    "#6f7d5a",
  sageDk:  "#566145",
  sageLt:  "#94a079",
  clay:    "#b5764f",
  clayDk:  "#9a5f3c",
  sky:     "#cdd6cf",
  skyWarm: "#e6dcc8",
  trunk:   "#7a5a3e",
  fruit:   "#bf5a3c",
  gold:    "#c9a24b",
};

function fmt(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

// Two-column iOS-style picker values.
const HOURS = Array.from({ length: 13 }, (_, i) => i);        // 0 .. 12 hours
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);  // 0,5,10 .. 55
const MAX_MIN = 12 * 60;                                      // hard cap: 12 hours
// short human label for a duration in minutes (e.g. 45 → "45m", 90 → "1h 30m")
function durLabel(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export default function Evergrove() {
  const [focusSec, setFocusSec] = useState(0);
  const [growUnits, setGrowUnits] = useState(0);
  const [running, setRunning] = useState(false);
  const [sessionSec, setSessionSec] = useState(0);
  const [summary, setSummary] = useState(null);   // end-of-session screen data
  const [chosenH, setChosenH] = useState(0);       // picked hours (0..12)
  const [chosenM, setChosenM] = useState(25);      // picked minutes (0,5,..,55)
  const [hasChosen, setHasChosen] = useState(false); // true once the user has actually picked/started a session
  const [picking, setPicking] = useState(false);  // duration picker open
  const tick = useRef(null);
  // the session length (seconds) that the CURRENT growth run is paced to; locked
  // in when a session begins so changing the picker mid-run can't rescale it.
  const runDurSec = useRef(25 * 60);
  // two-column iOS-style wheel picker plumbing (hours + minutes)
  const hourRef = useRef(null);
  const minRef = useRef(null);
  const WHEEL_ITEM_H = 44;          // px height of each option row
  // derived total session length, capped at 12 hours
  const chosenMin = Math.min(MAX_MIN, chosenH * 60 + chosenM);
  // snap-detect the centered row on each wheel and update the selection
  const onHourScroll = () => {
    const el = hourRef.current; if (!el) return;
    const i = Math.max(0, Math.min(HOURS.length - 1, Math.round(el.scrollTop / WHEEL_ITEM_H)));
    if (HOURS[i] !== chosenH) {
      setChosenH(HOURS[i]);
      // at the 12-hour cap, force minutes to 0 (can't exceed 12h)
      if (HOURS[i] === 12 && chosenM !== 0) {
        setChosenM(0);
        if (minRef.current) minRef.current.scrollTop = 0;
      }
    }
  };
  const onMinScroll = () => {
    const el = minRef.current; if (!el) return;
    const i = Math.max(0, Math.min(MINUTES.length - 1, Math.round(el.scrollTop / WHEEL_ITEM_H)));
    // don't allow minutes above 0 when already at 12 hours
    if (chosenH === 12 && MINUTES[i] !== 0) { el.scrollTop = 0; return; }
    if (MINUTES[i] !== chosenM) setChosenM(MINUTES[i]);
  };

  const growMin = growUnits;
  const stageIdx = STAGES.reduce((a, s, i) => (growMin >= s.at ? i : a), 0);
  const stage = STAGES[stageIdx];
  const next = STAGES[stageIdx + 1];
  // progress 0..1 WITHIN the current stage (resets each time a new stage begins)
  const progress = next ? Math.min(1, (growMin - stage.at) / (next.at - stage.at)) : 1;
  const complete = !next;

  // Smooth 0..1 progress across the ENTIRE arc (first to last threshold).
  // Drives the Scene's continuous growth (not the progress bar).
  const finalAt = STAGES[STAGES.length - 1].at;
  const worldProgress = Math.min(1, growMin / finalAt);

  // Timer ticks once per second (display only).
  useEffect(() => {
    if (running) {
      tick.current = setInterval(() => {
        setFocusSec((p) => p + 1);
        setSessionSec((s) => s + 1);
      }, 1000);
    }
    return () => clearInterval(tick.current);
  }, [running]);

  // Growth accrues every animation frame (≈60fps) so the world changes
  // continuously and smoothly. The rate is paced so the world reaches FULL
  // growth (growUnits = finalAt) exactly when the chosen session length
  // elapses, a longer session = a slower, more gradual build-out.
  const rafRef = useRef(null);
  const lastFrame = useRef(null);
  useEffect(() => {
    if (!running) { lastFrame.current = null; return; }
    const step = (t) => {
      if (lastFrame.current != null) {
        const dt = (t - lastFrame.current) / 1000; // seconds since last frame
        const rate = finalAt / runDurSec.current;  // grow-units per second
        setGrowUnits((g) => Math.min(finalAt, g + rate * dt));
      }
      lastFrame.current = t;
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, finalAt]);

  // Leaving the app PAUSES the session: the timer and growth both freeze
  // (they're gated on `running`) and all progress is preserved, so the user
  // can pick up exactly where they left off when they return.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && running) setRunning(false);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [running]);

  // when the picker opens, jump both wheels so the current choice sits centered
  useEffect(() => {
    if (!picking) return;
    if (hourRef.current) hourRef.current.scrollTop = HOURS.indexOf(chosenH) * WHEEL_ITEM_H;
    if (minRef.current) minRef.current.scrollTop = MINUTES.indexOf(chosenM) * WHEEL_ITEM_H;
  }, [picking]);

  // auto-finish when the chosen session length is reached (world is full)
  useEffect(() => {
    if (running && sessionSec >= Math.round(runDurSec.current)) {
      endSession(true);
    }
  }, [running, sessionSec]);

  function endSession(reachedGoal = false) {
    setRunning(false);
    const sec = sessionSec;
    if (sec > 0) {
      setSummary({ sec, reachedGoal }); // show calm summary
    }
    setSessionSec(0);
  }

  const begin = (testSec = null) => {
    setSummary(null);
    setPicking(false);
    setHasChosen(true);
    // fresh world each session; pace it to the chosen length (or a test length)
    setGrowUnits(0);
    setSessionSec(0);
    const useTest = typeof testSec === "number" && isFinite(testSec);
    runDurSec.current = useTest ? testSec : chosenMin * 60;
    setRunning(true);
  };
  const stop = () => endSession(false);

  // resume a paused session (left the app mid-session) without resetting it
  const resume = () => { setSummary(null); setRunning(true); };

  const reset = () => {
    setRunning(false);
    setFocusSec(0); setGrowUnits(0);
    setSessionSec(0);
    setSummary(null);
    setPicking(false);
    setHasChosen(false);
  };

  // a session is paused if it's underway but not running, not finished, and
  // we're not on the summary screen (i.e. the user stepped away).
  const paused = !running && !summary && !complete && sessionSec > 0;

  // time remaining in the CURRENT stage (until the next stage begins). Each
  // stage spans a slice of the run proportional to its share of the full arc.
  const stageSpan = next ? (next.at - stage.at) / finalAt * runDurSec.current : 0;
  const stageRemain = (running || paused) && next ? Math.max(0, Math.round((1 - progress) * stageSpan)) : 0;

  return (
    <div style={S.page} className="evergrovePage">
      <style>{css}</style>

      <div style={S.app} className="evergroveApp">
        <header style={S.head}>
          <div style={S.brandRow}>
            <span style={S.brandMark} aria-hidden>
              <svg width="22" height="22" viewBox="0 0 22 22">
                <circle cx="11" cy="11" r="11" fill={C.sage} />
                <path d="M11 5.5 C13.4 8 13.4 14 11 16.5 C8.6 14 8.6 8 11 5.5 Z" fill={C.paper} opacity="0.92" />
                <path d="M11 7 V15" stroke={C.sage} strokeWidth="1" opacity="0.5" />
              </svg>
            </span>
            <span style={S.brandName}>Evergrove</span>
          </div>
        </header>

        {/* the scene */}
        <div style={S.frame} className="sceneFrame">
          <Scene stageIdx={stageIdx} progress={progress} wp={worldProgress} running={running} />
          {/* celebration confetti tumbles over the finished world (world stays
              fully visible underneath); only plays for a completed session */}
          {summary && summary.reachedGoal && (
            <div style={S.confetti} aria-hidden>
              {Array.from({ length: 40 }).map((_, i) => {
                const colors = [C.sage, C.sageLt, C.clay, C.gold, "#e7b0c4", "#f4cf6e"];
                const left = (i * 137.5) % 100;                 // spread across width
                const delay = (i % 10) * 0.12;                  // staggered bursts
                const dur = 2.6 + ((i * 53) % 18) / 10;          // 2.6–4.4s fall
                const size = 5 + (i % 4) * 2;                    // 5–11px
                const col = colors[i % colors.length];
                const round = i % 3 === 0;                       // mix circles + flecks
                return (
                  <span key={i} style={{
                    position: "absolute", top: -14, left: `${left}%`,
                    width: size, height: round ? size : size * 0.5,
                    background: col, borderRadius: round ? "50%" : 2,
                    animation: `confettiFall ${dur}s cubic-bezier(.3,.5,.6,1) ${delay}s both`,
                  }} />
                );
              })}
            </div>
          )}
        </div>

        {/* stage title */}
        <div style={S.titleBlock}>
          <div key={`g${stageIdx}`} style={S.stageGlow} className="stageGlow" aria-hidden />
          <div style={S.stageMetaRow}>
            <div key={`i${stageIdx}`} style={S.stageIndex} className="stageIndex">STAGE {stageIdx + 1} OF {STAGES.length}</div>
            <span style={S.metaSep}>·</span>
            <span style={S.statusInline}>
              <span style={{ ...S.statusDot, background: running ? C.sage : paused ? C.clay : complete ? C.clay : C.inkSoft }} />
              <span style={S.statusText}>{running ? "Growing" : paused ? "Paused" : complete ? "Complete" : "At rest"}</span>
            </span>
          </div>
          <h1 key={`n${stageIdx}`} style={S.stageName} className="stageName">{stage.name}</h1>
          {!running && !paused && <p style={S.stageBlurb}>{stage.blurb}</p>}
          {paused && <p style={S.stageBlurb}>Paused. Pick up right where you left off.</p>}
        </div>

        {/* status card: timer + progress grouped together */}
        <div style={S.card}>
          <div style={S.cardRow}>
            <div style={S.clock}>
              <span style={S.clockNum}>{(running || paused) ? fmt(sessionSec) : fmt(focusSec)}</span>
              <span style={S.clockLabel}>{(running || paused) ? "this session" : "focused in total"}</span>
            </div>
            <div style={S.cardRight}>
              <span style={S.progTime}>{(running || paused) ? (complete ? "Grown" : fmt(stageRemain)) : (hasChosen ? durLabel(chosenMin) : "—")}</span>
              <span style={S.progTimeLbl}>{(running || paused) ? (next ? `until ${next.name}` : "fully grown") : (hasChosen ? "next session" : "session length")}</span>
            </div>
          </div>
          <div key={`t${stageIdx}`} style={S.track} className="barPulse"><div style={{ ...S.fill, width: `${(complete ? 1 : progress) * 100}%` }} /></div>
        </div>

        {/* primary control, full width */}
        {running ? (
          <button onClick={stop} style={S.btnRest} className="ctl">End session early</button>
        ) : paused ? (
          <button onClick={resume} style={S.btnGo} className="ctl">Resume session</button>
        ) : (
          <button onClick={() => setPicking(true)} style={S.btnGo} className="ctl">Begin a session</button>
        )}

        {/* footer: one calm line */}
        {running ? (
          <div style={S.quietLine}>Your world fills out over your {durLabel(chosenMin)} session. Leaving the app pauses it.</div>
        ) : paused ? (
          <div style={S.ledger}>
            <span style={S.restLine}>Your session is paused. Resume to keep growing, or end it here.</span>
            <button onClick={stop} style={S.reset} className="reset">End</button>
          </div>
        ) : (
          <div style={S.ledger}>
            <span style={S.restLine}>The world finishes growing exactly when your time is up.</span>
            <button onClick={reset} style={S.reset} className="reset">Reset</button>
          </div>
        )}
      </div>

      {/* ── END-OF-SESSION CELEBRATION: a light banner over the finished world,
           NOT a blocking modal. The world (and any confetti) stays in view. ── */}
      {summary && (
        <div style={S.celebrateWrap}>
          <div style={S.celebrateBanner} className="celebrateBanner">
            <div style={S.celebrateEyebrow}>{summary.reachedGoal ? "World complete" : "Session ended"}</div>
            <h2 style={S.celebrateTitle}>
              {summary.reachedGoal ? "You grew a whole world." : `${fmt(summary.sec)} of focus.`}
            </h2>
            <p style={S.celebrateSub}>
              {summary.reachedGoal
                ? `${fmt(summary.sec)} of focus, start to finish. Take a moment to look around.`
                : "You ended early, so your world stopped where it got to. The time you focused still counts."}
            </p>
            <div style={S.celebrateBtns}>
              <button style={S.celebrateGhost} className="later" onClick={() => setSummary(null)}>Keep looking</button>
              <button style={S.celebratePrimary} className="ctl" onClick={() => { setSummary(null); setPicking(true); }}>New session</button>
            </div>
          </div>
        </div>
      )}

      {/* ── SESSION-LENGTH PICKER: choose how long to focus. The world is paced
           to finish growing exactly when this time is up, longer sessions grow
           the world more slowly and gradually. ── */}
      {picking && (
        <div style={S.modalBg} onClick={() => setPicking(false)}>
          <div style={S.modal} onClick={(e) => e.stopPropagation()} className="rise">
            <div style={S.modalTop}>
              <span style={S.modalEyebrow}>New session</span>
            </div>
            <h2 style={S.modalTitle}>How long will you focus?</h2>
            <p style={S.modalSub}>
              Watch a whole world take root while you work. It finishes growing right as your time runs out.
            </p>

            {/* Two-column iOS-style picker: scroll the hours wheel and the
                minutes wheel; the centered row in each is the choice. Minutes
                step by 5. A shared selection band marks the center and both
                lists fade at the top and bottom edges. */}
            <div style={S.wheelWrap}>
              <div style={S.wheelBand} aria-hidden />
              <div style={S.wheelCols}>
                {/* hours */}
                <div style={S.wheelCol}>
                  <div
                    ref={hourRef}
                    style={S.wheel}
                    className="wheel"
                    onScroll={onHourScroll}>
                    <div style={{ height: WHEEL_ITEM_H * 2 }} aria-hidden />
                    {HOURS.map((h) => {
                      const on = h === chosenH;
                      return (
                        <div key={h}
                          style={{ ...S.wheelItem, ...(on ? S.wheelItemOn : {}) }}
                          onClick={() => { if (hourRef.current) hourRef.current.scrollTo({ top: HOURS.indexOf(h) * WHEEL_ITEM_H, behavior: "smooth" }); }}>
                          <span style={S.wheelVal}>{h}</span>
                          <span style={S.wheelUnit}>hr</span>
                        </div>
                      );
                    })}
                    <div style={{ height: WHEEL_ITEM_H * 2 }} aria-hidden />
                  </div>
                </div>
                {/* minutes */}
                <div style={S.wheelCol}>
                  <div
                    ref={minRef}
                    style={S.wheel}
                    className="wheel"
                    onScroll={onMinScroll}>
                    <div style={{ height: WHEEL_ITEM_H * 2 }} aria-hidden />
                    {MINUTES.map((m) => {
                      const on = m === chosenM;
                      const disabled = chosenH === 12 && m !== 0;
                      return (
                        <div key={m}
                          style={{ ...S.wheelItem, ...(on ? S.wheelItemOn : {}), ...(disabled ? S.wheelItemDim : {}) }}
                          onClick={() => { if (!disabled && minRef.current) minRef.current.scrollTo({ top: MINUTES.indexOf(m) * WHEEL_ITEM_H, behavior: "smooth" }); }}>
                          <span style={S.wheelVal}>{m}</span>
                          <span style={S.wheelUnit}>min</span>
                        </div>
                      );
                    })}
                    <div style={{ height: WHEEL_ITEM_H * 2 }} aria-hidden />
                  </div>
                </div>
              </div>
            </div>

            <div style={S.summaryBtns}>
              <button
                style={{ ...S.summaryPrimary, ...(chosenMin < 5 ? S.summaryDisabled : {}) }}
                className="ctl"
                disabled={chosenMin < 5}
                onClick={begin}>
                {chosenMin < 5 ? "Pick a length" : `Begin ${durLabel(chosenMin)}`}
              </button>
            </div>
            <button style={S.doneLink} className="later" onClick={() => setPicking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── easing + interpolation helpers ──────────────────────────────
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
// emergence window: 0 before `start`, eased 0..1 between start..end, 1 after
const windowed = (wp, start, end, ease = easeOut) => ease(clamp01((wp - start) / (end - start)));
// phase: given a 0..1 life value, return eased 0..1 for the sub-range [a,b].
// lets one element develop in ordered stages (stem, then trunk, then leaves...).
const phase = (life, a, b, ease = easeOut) => ease(clamp01((life - a) / (b - a)));
// hex lerp for smooth mood/color transitions
function lerpHex(a, b, t) {
  t = clamp01(t);
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const r = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `#${r.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
// shade a hex color: amt<0 darkens, amt>0 lightens. Used for 3D face shading.
function shade(hex, amt) {
  const p = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const r = p.map((v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
  return `#${r.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
}

// ── 3D house builder ───────────────────────────────────────────
// Draws a building in a light axonometric style: a lit front face, a
// shaded side face receding to the right (depth), and a pitched roof
// with two visible planes. Builds in real order off `t` (0..1):
//   foundation → walls rise course by course → door & windows installed
//   → roof assembled. `variant` selects one of several shapes.
//
// Local origin (0,0) is the FRONT-LEFT base corner on the ground.
// The footprint a placer should reserve is roughly:
//   x: [-2, w + depth + 2],  with apex height = h + roofH.
function House3D({ w, h, depth = 7, t, palette, variant = "cottage", glow, running, mood = 1, grass = null }) {
  const wallsT = phase(t, 0, 0.52);
  const openT = phase(t, 0.5, 0.76);
  const roofT = phase(t, 0.72, 1);

  // shading: front lit, side ~22% darker, roof side darker than roof front
  const front = palette.wall;
  const side = shade(palette.wall, -0.2);
  const found = shade(palette.wall, -0.42);
  const roofF = palette.roof;
  const roofS = shade(palette.roof, -0.22);
  const trim = shade(palette.wall, -0.32);

  // course-based wall rise
  const courses = Math.max(2, Math.round(h / 5));
  const built = Math.floor(wallsT * courses + 0.001);
  const wallH = (built / courses) * h;

  // variant geometry
  const cfg = {
    cottage:    { roofH: 13, gable: false, eave: 2.5, chimney: true,  win: 2, wide: false },
    gabled:     { roofH: 17, gable: true,  eave: 3,   chimney: false, win: 2, wide: false },
    townhouse:  { roofH: 11, gable: false, eave: 2,   chimney: true,  win: 3, wide: false },
    barn:       { roofH: 12, gable: false, eave: 3.5, chimney: false, win: 2, wide: true  },
    longhouse:  { roofH: 12, gable: false, eave: 3,   chimney: true,  win: 3, wide: true  },
  }[variant] || { roofH: 13, gable: false, eave: 2.5, chimney: true, win: 2, wide: false };

  const dx = depth, dy = -depth * 0.62; // isometric offset for the side/back
  const apexX = w / 2, apexY = -(wallH) - cfg.roofH * roofT;

  // helper points
  const P = (x, y) => `${x} ${y}`;

  return (
    <g>
      {/* ── CONTACT SHADOW: a soft cast shadow following the full footprint,
           extending out past the receding side so the house reads as sitting
           IN the ground, not on top of it. ── */}
      {t > 0.02 && (() => {
        const sop = 0.18 * Math.min(1, t * 4);
        return (
          <g>
            {/* broad soft shadow pooled to the shaded (right) side */}
            <ellipse cx={w / 2 + dx * 0.7} cy={1.5} rx={(w + dx) * 0.62} ry={4.6} fill="#000" opacity={sop * 0.6} />
            {/* tighter darker core right at the base, including under the side */}
            <polygon
              points={`${P(-1, 0)} ${P(w + 1, 0)} ${P(w + dx + 2, dy + 1.5)} ${P(w + dx + 4, dy + 4)} ${P(dx, dy + 4)} ${P(-2, 2)}`}
              fill="#000" opacity={sop} />
          </g>
        );
      })()}

      {/* foundation footprint (front + side), slightly sunk with a dark base rim */}
      {t > 0.02 && (
        <g opacity={Math.min(1, t * 6)}>
          <polygon points={`${P(0,0)} ${P(w,0)} ${P(w+dx,dy)} ${P(dx,dy)}`} fill={found} />
          {/* dark contact rim where foundation meets soil (front + side base edges) */}
          <path d={`M0 0 L${w} 0 L${w + dx} ${dy}`} stroke="#000" strokeOpacity={0.22} strokeWidth="1.4" fill="none" />
        </g>
      )}

      {wallH > 0.5 && (
        <g>
          {/* SIDE wall (receding right), drawn first, darker for depth */}
          <polygon
            points={`${P(w, 0)} ${P(w, -wallH)} ${P(w + dx, -wallH + dy)} ${P(w + dx, dy)}`}
            fill={side} />
          {/* course lines on the side */}
          {Array.from({ length: built }).map((_, c) => {
            const yy = -(c + 1) * (h / courses);
            return <line key={"s" + c} x1={w} y1={yy} x2={w + dx} y2={yy + dy} stroke="#00000016" strokeWidth="0.5" />;
          })}

          {/* FRONT wall, lit */}
          <polygon points={`${P(0,0)} ${P(w,0)} ${P(w,-wallH)} ${P(0,-wallH)}`} fill={front} />
          {/* course lines on the front (brick feel) */}
          {Array.from({ length: built }).map((_, c) => {
            const yy = -(c + 1) * (h / courses);
            return <line key={"f" + c} x1={0} y1={yy} x2={w} y2={yy} stroke="#00000014" strokeWidth="0.5" />;
          })}
          {/* a couple of staggered vertical joints */}
          <line x1={w * 0.5} y1={0} x2={w * 0.5} y2={-Math.min(wallH, h * 0.2)} stroke="#0000000f" strokeWidth="0.5" />
          {/* corner edge highlight for crispness */}
          <line x1={w} y1={0} x2={w} y2={-wallH} stroke="#ffffff20" strokeWidth="0.6" />
        </g>
      )}

      {/* door + windows install once walls are up */}
      {openT > 0.01 && wallsT > 0.92 && (
        <g opacity={openT}>
          {/* door on the front, grounded */}
          <rect x={w * 0.40} y={-h * 0.44} width={w * 0.2} height={h * 0.44} rx={w * 0.03} fill={trim} />
          <rect x={w * 0.40} y={-h * 0.44} width={w * 0.2} height={h * 0.44} rx={w * 0.03} fill="none" stroke="#00000022" strokeWidth="0.5" />
          <circle cx={w * 0.56} cy={-h * 0.2} r="0.7" fill="#3a2c1e" />
          {/* front windows (glowing), count by variant */}
          {Array.from({ length: cfg.win }).map((_, k) => {
            const wx = cfg.win === 3 ? [0.1, 0.42, 0.74] : [0.12, 0.66];
            const xx = w * (cfg.win === 3 ? wx[k] : wx[k]);
            return (
              <g key={k}>
                <rect x={xx} y={-h * 0.82} width={w * 0.16} height={h * 0.22} fill={glow} />
                <rect x={xx} y={-h * 0.82} width={w * 0.16} height={h * 0.22} fill="none" stroke={trim} strokeWidth="0.7" />
                <line x1={xx + w * 0.08} y1={-h * 0.82} x2={xx + w * 0.08} y2={-h * 0.6} stroke={trim} strokeWidth="0.5" />
                <line x1={xx} y1={-h * 0.71} x2={xx + w * 0.16} y2={-h * 0.71} stroke={trim} strokeWidth="0.5" />
              </g>
            );
          })}
          {/* a small window on the side face for depth */}
          <polygon
            points={`${P(w + dx*0.35, -h*0.72 + dy*0.35)} ${P(w + dx*0.7, -h*0.72 + dy*0.7)} ${P(w + dx*0.7, -h*0.5 + dy*0.7)} ${P(w + dx*0.35, -h*0.5 + dy*0.35)}`}
            fill={shade(glow, -0.15)} opacity="0.85" />
        </g>
      )}

      {/* ROOF assembles last */}
      {roofT > 0.01 && (
        <g>
          {cfg.gable ? (
            <>
              {/* gabled roof: front triangle (lit) + side slope (shaded).
                   The side plane's front-bottom corner is pinned to the SAME
                   overhanging eave point as the gable's right corner
                   (w + eave, -wallH), so the two planes meet with no notch. */}
              {/* side roof plane */}
              <polygon
                points={`${P(w + cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(apexX + dx, apexY + dy)} ${P(w + cfg.eave + dx, -wallH + dy)}`}
                fill={roofS} />
              {/* front gable triangle */}
              <polygon points={`${P(-cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(w + cfg.eave, -wallH)}`} fill={roofF} />
              <polygon points={`${P(-cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(w + cfg.eave, -wallH)}`} fill="none" stroke="#00000018" strokeWidth="0.5" />
              {/* ridge highlight runs front→back like the pitched variant */}
              <line x1={apexX} y1={apexY} x2={apexX + dx} y2={apexY + dy} stroke="#ffffff22" strokeWidth="0.7" />
            </>
          ) : (
            <>
              {/* pitched roof: ridge runs front→back; two slopes + a front gable.
                  front-left/right eaves, ridge front (apex), ridge back (apex+depth). */}
              {/* right slope (shaded) */}
              <polygon
                points={`${P(w + cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(apexX + dx, apexY + dy)} ${P(w + cfg.eave + dx, -wallH + dy)}`}
                fill={roofS} />
              {/* left slope (lit) */}
              <polygon
                points={`${P(-cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(apexX + dx, apexY + dy)} ${P(-cfg.eave + dx, -wallH + dy)}`}
                fill={roofF} />
              {/* front gable triangle closes the front end (slightly lit) */}
              <polygon points={`${P(-cfg.eave, -wallH)} ${P(apexX, apexY)} ${P(w + cfg.eave, -wallH)}`}
                fill={shade(roofF, 0.06)} />
              {/* eave shadow + ridge highlight */}
              <line x1={-cfg.eave} y1={-wallH} x2={w + cfg.eave} y2={-wallH} stroke="#00000022" strokeWidth="0.6" />
              <line x1={apexX} y1={apexY} x2={apexX + dx} y2={apexY + dy} stroke="#ffffff22" strokeWidth="0.7" />
            </>
          )}
          {/* chimney with smoke, a short brick stack on the lit (left) slope
               whose RIGHT edge runs along the ridge line itself. Because the
               face's bottom edge follows the slope and its right edge IS the
               ridge, the front face completely fills the roof→cap area with no
               sky behind it, eliminating the old gap. A little iso depth on the
               box gives it volume; only the cap overhang pokes past the ridge. */}
          {cfg.chimney && roofT > 0.6 && (() => {
            const cop = (roofT - 0.6) / 0.4;
            const cw = Math.max(3.0, w * 0.11);  // chimney width (front face)
            const cd = cw * 0.5;                 // chimney depth (iso, for the box top/side)
            // right edge sits exactly on the ridge apex: cbx + cw = apexX
            const cbx = apexX - cw;
            // short stack: cap a little above the ridge
            const capAbove = Math.max(3.5, cfg.roofH * 0.32);
            const topY = apexY - capAbove;
            const cdx = cd, cdy = -cd * 0.62;        // iso depth for the box
            const chimSide = shade(trim, -0.24);
            const chimFront = shade(trim, 0.04);
            const chimTop = shade(trim, 0.16);
            const capF = shade(trim, -0.36);
            // roof height along the FRONT-LEFT slope (no depth shift) at local x
            const slopeYat = (x) => {
              const tt = (x - (-cfg.eave)) / (apexX - (-cfg.eave));
              return -wallH + (apexY - (-wallH)) * tt;
            };
            const yL = slopeYat(cbx);           // roof at chimney left edge (lower)
            const yR = apexY;                   // right edge is the ridge apex
            return (
              <g opacity={cop}>
                {/* GUSSET (safety margin): roof-coloured fill from the stack's
                    left edge up to the ridge apex, so even with anti-aliasing no
                    background can show in the seam. Behind the stack faces. */}
                <polygon
                  points={`${cbx - 0.5} ${yL + 0.5} ${cbx - 0.5} ${topY} ${apexX} ${apexY}`}
                  fill={roofF} />
                {/* flashing shadow where the stack meets the roof, along slope */}
                <polygon
                  points={`${cbx - 0.6} ${yL + 0.3} ${cbx + cw} ${yR + 0.3} ${cbx + cw} ${yR + 2} ${cbx - 0.6} ${yL + 2}`}
                  fill="#000" opacity="0.16" />
                {/* side (receding) face, rises along the ridge, poking above it */}
                <polygon
                  points={`${cbx + cw} ${yR} ${cbx + cw} ${topY} ${cbx + cw + cdx} ${topY + cdy} ${cbx + cw + cdx} ${yR + cdy}`}
                  fill={chimSide} />
                {/* front face, bottom follows the slope (yL→ridge), right edge is
                    the ridge; fills the roof→cap area so there is no gap behind */}
                <polygon
                  points={`${cbx} ${yL} ${cbx + cw} ${yR} ${cbx + cw} ${topY} ${cbx} ${topY}`}
                  fill={chimFront} />
                {/* a brick course line for texture */}
                <line x1={cbx} y1={(yL + topY) / 2} x2={cbx + cw} y2={(yR + topY) / 2} stroke="#00000016" strokeWidth="0.5" />
                {/* top cap (small overhang) */}
                <polygon
                  points={`${cbx - 0.8} ${topY} ${cbx + cw + 0.8} ${topY} ${cbx + cw + 0.8 + cdx} ${topY + cdy} ${cbx - 0.8 + cdx} ${topY + cdy}`}
                  fill={chimTop} />
                <polygon
                  points={`${cbx - 0.8} ${topY + 1.4} ${cbx + cw + 0.8} ${topY + 1.4} ${cbx + cw + 0.8} ${topY} ${cbx - 0.8} ${topY}`}
                  fill={capF} />
                {running && (
                  <g opacity="0.4">
                    <circle cx={cbx + cw / 2 + cdx / 2} cy={topY - 2} r="2" fill="#cfc6b5" style={{ animation: "smoke 4s ease-in-out infinite" }} />
                    <circle cx={cbx + cw / 2 + cdx / 2 + 1} cy={topY - 7} r="2.6" fill="#cfc6b5" style={{ animation: "smoke 4s ease-in-out infinite", animationDelay: "1.3s" }} />
                  </g>
                )}
              </g>
            );
          })()}
        </g>
      )}

      {/* ── BASE GRASS: small tufts along the front and side base edges so the
           house nestles into the ground instead of sitting on top of it. ── */}
      {grass && wallH > 2 && (() => {
        const [g1, g2, g3] = grass;
        const gop = Math.min(1, (t - 0.1) * 3);
        if (gop <= 0.02) return null;
        const tufts = [];
        // front base: tufts across the front wall foot
        const nFront = Math.max(3, Math.round(w / 6));
        for (let i = 0; i < nFront; i++) {
          const gx = 1 + (i / (nFront - 1)) * (w - 2) + (Math.sin(i * 12.9) * 1.2);
          const gh = 2.6 + (Math.abs(Math.sin(i * 7.3)) * 2.4);
          const tone = [g1, g2, g3][i % 3];
          tufts.push(
            <path key={"gf" + i}
              d={`M${gx} 0 q${-1} ${-gh} ${-0.3} ${-gh * 1.05} M${gx} 0 q${1} ${-gh * 0.8} ${0.5} ${-gh} M${gx} 0 q0 ${-gh * 0.9} 0.2 ${-gh}`}
              stroke={tone} strokeWidth="0.9" fill="none" strokeLinecap="round" opacity={0.85 * gop} />
          );
        }
        // side base: tufts along the receding bottom edge (front-right corner back)
        const nSide = Math.max(2, Math.round(depth / 3));
        for (let i = 0; i < nSide; i++) {
          const f = (i + 0.5) / nSide;
          const gx = w + dx * f;
          const gy = dy * f;                       // edge recedes upward
          const gh = 2.2 + (Math.abs(Math.cos(i * 5.1)) * 2);
          const tone = [g2, g1, g3][i % 3];
          tufts.push(
            <path key={"gs" + i}
              d={`M${gx} ${gy} q${-1} ${-gh} ${-0.3} ${-gh * 1.05} M${gx} ${gy} q${1.2} ${-gh * 0.8} ${0.6} ${-gh}`}
              stroke={tone} strokeWidth="0.85" fill="none" strokeLinecap="round" opacity={0.8 * gop} />
          );
        }
        // a couple of tufts right at the front-right corner where it meets ground
        tufts.push(
          <path key="gc" d={`M${w + 0.5} 0 q${-1} -3 0 -3.4 M${w + 1.5} 0 q1 -2.6 0.4 -3`}
            stroke={g1} strokeWidth="0.9" fill="none" strokeLinecap="round" opacity={0.85 * gop} />
        );
        return <g>{tufts}</g>;
      })()}
    </g>
  );
}

// ── small village structures (each builds/fades in off `t`) ──────

// A stone well: round stone base, two posts, a little peaked roof.
function Well({ t, mood = 1 }) {
  const baseT = phase(t, 0, 0.5), roofT = phase(t, 0.45, 1);
  const stone = lerpHex("#9c958a", "#b3a89a", mood);
  const stoneDk = lerpHex("#7c756a", "#8f8576", mood);
  return (
    <g opacity={Math.min(1, t * 4)}>
      <ellipse cx="0" cy="1" rx="9" ry="2.6" fill="#000" opacity={0.12 * Math.min(1, t * 4)} />
      {baseT > 0.01 && (
        <g>
          <path d={`M-7 0 L-7 ${-6 * baseT} Q0 ${-9 * baseT} 7 ${-6 * baseT} L7 0 Q0 3 -7 0 Z`} fill={stone} />
          <ellipse cx="0" cy={-6 * baseT} rx="7" ry="2.4" fill={stoneDk} />
          {/* stone joints */}
          <line x1="-3" y1={-1} x2="-3" y2={-5 * baseT} stroke="#00000018" strokeWidth="0.5" />
          <line x1="3" y1={-1} x2="3" y2={-5 * baseT} stroke="#00000018" strokeWidth="0.5" />
        </g>
      )}
      {roofT > 0.01 && (
        <g opacity={roofT}>
          <line x1="-6" y1={-6} x2="-6" y2={-16 * roofT} stroke="#6b4a30" strokeWidth="1.4" />
          <line x1="6" y1={-6} x2="6" y2={-16 * roofT} stroke="#6b4a30" strokeWidth="1.4" />
          <path d={`M-9 ${-15 * roofT} L0 ${-21 * roofT} L9 ${-15 * roofT} Z`} fill={lerpHex("#9a5f3c", "#b5764f", mood)} />
        </g>
      )}
    </g>
  );
}

// A working windmill: stone tower, conical cap, four slowly turning sails.
function Windmill({ t, running, mood = 1 }) {
  const towerT = phase(t, 0, 0.55), sailsT = phase(t, 0.5, 1);
  const wall = lerpHex("#cdbf9e", "#ddd0ad", mood);
  const wallSh = lerpHex("#a89a7c", "#b9ac8c", mood);
  const th = 34 * towerT;
  return (
    <g>
      <ellipse cx="1" cy="1" rx="12" ry="3" fill="#000" opacity={0.13 * Math.min(1, t * 4)} />
      {/* tapered tower */}
      {towerT > 0.01 && (
        <g>
          <path d={`M-8 0 L-5.5 ${-th} L5.5 ${-th} L8 0 Z`} fill={wall} />
          <path d={`M5.5 ${-th} L8 0 L4 0 L3 ${-th} Z`} fill={wallSh} opacity="0.7" />
          <rect x="-2.5" y={-10 * towerT} width="5" height={10 * towerT} fill="#6b4a30" opacity="0.7" />
          {th > 14 && <rect x="-2" y={-th * 0.7} width="4" height="4" fill={lerpHex("#caa15a", "#ffe08a", mood)} opacity="0.9" />}
        </g>
      )}
      {sailsT > 0.01 && (
        <g transform={`translate(0 ${-th})`} opacity={sailsT}>
          {/* conical cap */}
          <path d="M-7 0 L0 -9 L7 0 Z" fill={lerpHex("#8c5638", "#a86b46", mood)} />
          {/* sails: a slowly rotating cross of four blades */}
          <g style={{ animation: running ? "windmill 14s linear infinite" : "none", transformBox: "fill-box", transformOrigin: "center" }}>
            <g transform="translate(0 -3)">
              {[0, 90, 180, 270].map((a) => (
                <g key={a} transform={`rotate(${a})`}>
                  <rect x="-1" y="-17" width="2" height="15" fill="#6b4a30" />
                  <rect x="1.5" y="-17" width="3.5" height="14" fill={lerpHex("#d8cdb4", "#efe7d2", mood)} opacity="0.9" />
                </g>
              ))}
              <circle cx="0" cy="-3" r="1.8" fill="#5e4630" />
            </g>
          </g>
        </g>
      )}
    </g>
  );
}

// A church: nave with a pitched roof and a tall steeple topped by a cross.
function Church({ t, mood = 1 }) {
  const naveT = phase(t, 0, 0.5), steepleT = phase(t, 0.4, 0.85), crossT = phase(t, 0.82, 1);
  const wall = lerpHex("#ded2b4", "#ece0bf", mood);
  const wallSh = lerpHex("#bdb091", "#cabd9b", mood);
  const roof = lerpHex("#7a4f6b", "#8a5c7a", mood); // slate-violet roof to stand out
  const nh = 22 * naveT;
  return (
    <g>
      <ellipse cx="6" cy="1" rx="20" ry="3.4" fill="#000" opacity={0.13 * Math.min(1, t * 4)} />
      {/* nave body */}
      {naveT > 0.01 && (
        <g>
          <rect x="0" y={-nh} width="24" height={nh} fill={wall} />
          <polygon points={`24 ${-nh} 30 ${-nh - 3} 30 -3 24 0`} fill={wallSh} opacity="0.7" />
          {/* arched windows */}
          {nh > 14 && (
            <g opacity={naveT}>
              <path d="M5 -6 q0 -6 3 -6 q3 0 3 6 Z" fill={lerpHex("#caa15a", "#ffe08a", mood)} />
              <path d="M14 -6 q0 -6 3 -6 q3 0 3 6 Z" fill={lerpHex("#caa15a", "#ffe08a", mood)} />
            </g>
          )}
          {/* nave roof */}
          <polygon points={`-2 ${-nh} 12 ${-nh - 8} 26 ${-nh}`} fill={roof} />
          <polygon points={`26 ${-nh} 12 ${-nh - 8} 18 ${-nh - 11} 32 ${-nh - 3}`} fill={shade(roof, -0.18)} opacity="0.85" />
        </g>
      )}
      {/* steeple tower */}
      {steepleT > 0.01 && (
        <g opacity={steepleT}>
          <rect x="-10" y={-nh - 24 * steepleT} width="11" height={nh + 24 * steepleT} fill={wall} />
          <polygon points={`-1 ${-nh - 24 * steepleT} -1 -3 4 -3 4 ${-nh - 22 * steepleT}`} fill={wallSh} opacity="0.7" />
          {/* belfry opening */}
          <rect x="-7.5" y={-nh - 18 * steepleT} width="6" height="7" fill="#3a2c1e" opacity={steepleT} />
          {/* spire */}
          <polygon points={`-11 ${-nh - 24 * steepleT} -4.5 ${-nh - 40 * steepleT} 2 ${-nh - 24 * steepleT}`} fill={roof} />
        </g>
      )}
      {/* cross on top */}
      {crossT > 0.01 && (
        <g opacity={crossT} transform={`translate(-4.5 ${-nh - 40 * steepleT - 5})`}>
          <line x1="0" y1="0" x2="0" y2="6" stroke={lerpHex("#9a8c6c", "#d8c79a", mood)} strokeWidth="1.2" />
          <line x1="-2.2" y1="2" x2="2.2" y2="2" stroke={lerpHex("#9a8c6c", "#d8c79a", mood)} strokeWidth="1.2" />
        </g>
      )}
    </g>
  );
}

// A path: a soft trodden track that draws in along a curve.
function pathStroke(mood) { return lerpHex("#bca878", "#cdb98a", mood); }

// A lamp post with a warm glowing top (glows while focusing).
function Lamp({ t, running, mood = 1 }) {
  const up = phase(t, 0, 0.6), lit = phase(t, 0.55, 1);
  const post = lerpHex("#5f5648", "#6e6452", mood);
  const glow = lerpHex("#caa15a", "#ffe08a", mood);
  return (
    <g opacity={Math.min(1, t * 5)}>
      <line x1="0" y1="0" x2="0" y2={-13 * up} stroke={post} strokeWidth="1.4" strokeLinecap="round" />
      {lit > 0.01 && (
        <g opacity={lit}>
          <circle cx="0" cy={-14} r="3.4" fill={glow} opacity={running ? 0.5 : 0.25} />
          <rect x="-1.6" y={-15.5} width="3.2" height="3.4" rx="0.8" fill={glow} />
        </g>
      )}
    </g>
  );
}

// ── VILLAGER ────────────────────────────────────────────────────
// A small articulated person who performs one ACTIVITY, each with its
// own idle/looping animation. Built from a head, torso, two arms and two
// legs so limbs can be animated independently. `running` gates motion so
// the village only stirs to life while the user is focused.
//
// Activities: "walk" | "stand" | "chat" | "sit" | "lounge" | "lean"
//             | "water" | "kite". A "chat" villager is one of a pair.
//
// Local origin (0,0) is at the figure's feet on the ground.
function Villager({ activity = "stand", skin = "#caa478", shirt = "#9a5f3c",
                    pants = "#566145", seed = 0, running, mood = 1, facing = 1,
                    strollPx = 36, dur = 3, delay = 0 }) {
  const anim = (name, d = dur, ease = "ease-in-out", extra = "") =>
    running ? `${name} ${d}s ${ease} infinite ${extra}` : "none";
  const hair = shade(shirt, -0.5);

  // shared body parts (drawn relative to a torso top at y=-18, hips at y=-9)
  const Head = ({ cy = -21, r = 3 }) => (
    <g>
      <circle cx="0" cy={cy} r={r} fill={skin} />
      <path d={`M${-r} ${cy - 0.5} a${r} ${r} 0 0 1 ${r * 2} 0 q${-r} ${-r * 0.7} ${-r * 2} 0 Z`} fill={hair} />
    </g>
  );

  // ground contact shadow
  const Shadow = ({ rx = 5 }) => <ellipse cx="0" cy="0.5" rx={rx} ry="1.6" fill="#000" opacity="0.13" />;

  if (activity === "walk") {
    // legs and arms swing in opposite phase; whole body bobs and strolls.
    // CSS custom properties do NOT animate inside @keyframes transforms, so we
    // inject a unique keyframe per walker with its literal stroll distance.
    const dist = Math.round(strollPx * facing);
    const animName = `vWalk_${seed}_${Math.abs(dist)}_${facing < 0 ? "n" : "p"}`;
    const strollAnim = running
      ? `${animName} ${(dur * 4).toFixed(2)}s ease-in-out infinite alternate`
      : "none";
    return (
      <g style={{ animation: strollAnim }}>
        {running && (
          <style>{`@keyframes ${animName} { 0% { transform: translateX(0); } 100% { transform: translateX(${dist}px); } }`}</style>
        )}
        <g style={{ animation: anim("vWalkBob", dur * 0.5) }}>
          <g transform={`scale(${facing} 1)`}>
            <Shadow rx={4.5} />
            {/* back leg */}
            <g style={{ transformBox: "fill-box", transformOrigin: "top center", animation: anim("vLegBwd", dur * 0.5) }}>
              <line x1="0" y1="-9" x2="0" y2="0" stroke={shade(pants, -0.12)} strokeWidth="2" strokeLinecap="round" />
            </g>
            {/* front leg */}
            <g style={{ transformBox: "fill-box", transformOrigin: "top center", animation: anim("vLegFwd", dur * 0.5) }}>
              <line x1="0" y1="-9" x2="0" y2="0" stroke={pants} strokeWidth="2.2" strokeLinecap="round" />
            </g>
            {/* torso */}
            <line x1="0" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
            {/* back arm */}
            <g style={{ transformBox: "fill-box", transformOrigin: "top center", animation: anim("vArmBwd", dur * 0.5) }}>
              <line x1="0" y1="-16.5" x2="0" y2="-9.5" stroke={shade(shirt, -0.12)} strokeWidth="1.7" strokeLinecap="round" />
            </g>
            {/* front arm */}
            <g style={{ transformBox: "fill-box", transformOrigin: "top center", animation: anim("vArmFwd", dur * 0.5) }}>
              <line x1="0" y1="-16.5" x2="0" y2="-9.5" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
            </g>
            <Head cy={-21} r={3} />
          </g>
        </g>
      </g>
    );
  }

  if (activity === "stand") {
    // gentle idle sway about the feet
    return (
      <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vSway", 3.4 + seed % 2) }}>
        <g transform={`scale(${facing} 1)`}>
          <Shadow />
          <line x1="-1.4" y1="-8.5" x2="-1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="1.4" y1="-8.5" x2="1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="0" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
          <line x1="0" y1="-16.5" x2="-3" y2="-10" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="0" y1="-16.5" x2="3" y2="-10" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
          <Head cy={-21} r={3} />
        </g>
      </g>
    );
  }

  if (activity === "chat") {
    // standing, one arm gestures while talking
    return (
      <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vSway", 3.8) }}>
        <g transform={`scale(${facing} 1)`}>
          <Shadow />
          <line x1="-1.4" y1="-8.5" x2="-1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="1.4" y1="-8.5" x2="1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="0" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
          {/* resting arm */}
          <line x1="0" y1="-16.5" x2="-3" y2="-10.5" stroke={shade(shirt, -0.1)} strokeWidth="1.8" strokeLinecap="round" />
          {/* gesturing arm */}
          <g style={{ transformBox: "fill-box", transformOrigin: "top center", animation: anim("vGesture", 2.6 + (seed % 3) * 0.3) }}>
            <line x1="0" y1="-16.5" x2="3.5" y2="-11" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
          </g>
          {/* head nods slightly while talking */}
          <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vNod", 2.2 + (seed % 2) * 0.4) }}>
            <Head cy={-21} r={3} />
          </g>
        </g>
      </g>
    );
  }

  if (activity === "sit") {
    // sitting (on a bench); torso sways gently, legs bent forward
    return (
      <g>
        <Shadow rx={5.5} />
        <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vSwaySit", 4.2) }}>
          <g transform={`scale(${facing} 1)`}>
            {/* thighs (horizontal) + shins (down) */}
            <line x1="-0.5" y1="-6.5" x2="5" y2="-6.5" stroke={pants} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="5" y1="-6.5" x2="5.4" y2="0" stroke={pants} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="-0.5" y1="-6.5" x2="4" y2="-6.5" stroke={shade(pants, -0.12)} strokeWidth="2" strokeLinecap="round" />
            {/* torso leaning back a touch */}
            <line x1="-0.5" y1="-15.5" x2="0" y2="-6.5" stroke={shirt} strokeWidth="3.3" strokeLinecap="round" />
            {/* arms resting on lap */}
            <line x1="-0.3" y1="-14" x2="3.5" y2="-8" stroke={shirt} strokeWidth="1.7" strokeLinecap="round" />
            <Head cy={-18.5} r={2.9} />
          </g>
        </g>
      </g>
    );
  }

  if (activity === "lounge") {
    // lying back in the grass, propped on elbows; chest rises with breath
    return (
      <g transform={`scale(${facing} 1)`}>
        <ellipse cx="6" cy="0.5" rx="11" ry="2" fill="#000" opacity="0.12" />
        {/* legs stretched out along the ground */}
        <line x1="2" y1="-2" x2="15" y2="-1" stroke={pants} strokeWidth="2.4" strokeLinecap="round" />
        <line x1="2" y1="-2.6" x2="14" y2="-2.6" stroke={shade(pants, -0.12)} strokeWidth="2.2" strokeLinecap="round" />
        {/* reclined torso (breathes) */}
        <g style={{ transformBox: "fill-box", transformOrigin: "right center", animation: anim("vBreathe", 4.5) }}>
          <line x1="-5" y1="-6" x2="3" y2="-2.5" stroke={shirt} strokeWidth="3.3" strokeLinecap="round" />
        </g>
        {/* propping arm to the ground */}
        <line x1="-4" y1="-5.5" x2="-6.5" y2="-0.5" stroke={shirt} strokeWidth="1.7" strokeLinecap="round" />
        <Head cy={-7.5} r={2.9} />
      </g>
    );
  }

  if (activity === "lean") {
    // leaning against a tree trunk (assumed to its facing side); arms crossed,
    // slight weight shift
    return (
      <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vSway", 5) }}>
        <g transform={`scale(${facing} 1)`}>
          <Shadow rx={4.5} />
          {/* legs crossed at the ankle */}
          <line x1="0" y1="-8.5" x2="-1" y2="0" stroke={pants} strokeWidth="2.1" strokeLinecap="round" />
          <line x1="0" y1="-8.5" x2="2.5" y2="0" stroke={shade(pants, -0.1)} strokeWidth="2.1" strokeLinecap="round" />
          {/* torso tilted into the lean */}
          <line x1="2" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
          {/* crossed arms */}
          <line x1="1.4" y1="-14.5" x2="-2.5" y2="-12.5" stroke={shade(shirt, -0.08)} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="0.4" y1="-13" x2="3.2" y2="-14.5" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
          <Head cy={-21} r={3} />
        </g>
      </g>
    );
  }

  if (activity === "water") {
    // standing at the well, hauling a bucket up and down on a rope
    return (
      <g transform={`scale(${facing} 1)`}>
        <Shadow />
        <line x1="-1.4" y1="-8.5" x2="-1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
        <line x1="1.4" y1="-8.5" x2="1.8" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
        <line x1="0" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
        {/* back arm steadies on the well */}
        <line x1="0" y1="-16.5" x2="-3.2" y2="-12" stroke={shade(shirt, -0.1)} strokeWidth="1.7" strokeLinecap="round" />
        {/* hauling arm + rope + bucket all rise and fall together */}
        <g style={{ transformBox: "fill-box", transformOrigin: "left center", animation: anim("vArmHaul", 3) }}>
          <line x1="0" y1="-16.5" x2="4.5" y2="-13" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
        </g>
        <g style={{ animation: anim("vHaul", 3) }}>
          <line x1="4.5" y1="-13" x2="4.5" y2="-6" stroke="#6b4a30" strokeWidth="0.7" />
          <path d="M2.8 -6 L6.2 -6 L5.6 -2 L3.4 -2 Z" fill="#7c6242" />
          <ellipse cx="4.5" cy="-6" rx="1.7" ry="0.5" fill="#5e4630" />
        </g>
        <Head cy={-21} r={3} />
      </g>
    );
  }

  if (activity === "kite") {
    // standing, holding a string up to a kite that bobs in the breeze
    const kiteCol = shirt;
    return (
      <g>
        <g transform={`scale(${facing} 1)`}>
          <Shadow />
          <line x1="-1.4" y1="-8.5" x2="-2" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="1.4" y1="-8.5" x2="1.6" y2="0" stroke={pants} strokeWidth="2" strokeLinecap="round" />
          <line x1="0" y1="-18" x2="0" y2="-8.5" stroke={shirt} strokeWidth="3.4" strokeLinecap="round" />
          {/* lower arm */}
          <line x1="0" y1="-16.5" x2="-3" y2="-11" stroke={shade(shirt, -0.1)} strokeWidth="1.7" strokeLinecap="round" />
          {/* raised arm holding the string (gentle tug) */}
          <g style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: anim("vKiteArm", 3.5) }}>
            <line x1="0" y1="-16.5" x2="4" y2="-21" stroke={shirt} strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <Head cy={-21} r={3} />
        </g>
        {/* String + kite. The held end is pinned to the flier's raised hand by
            placing this group's LOCAL ORIGIN at the hand (≈ (4·facing, -21)),
            then rotating about that origin (default transform-origin 0,0). The
            string is drawn from (0,0), the hand, up to the kite, so the hand
            never lets go; only the kite end sways. */}
        <g transform={`translate(${4 * facing} -21)`}>
          <g style={{ transformBox: "fill-box", transformOrigin: facing < 0 ? "bottom right" : "bottom left",
                      animation: anim("vKite", 4.5) }}>
            {/* string runs from the hand (0,0) up to the kite */}
            <path d={`M0 0 Q${16 * facing} -12 ${26 * facing} -29`} stroke={C.inkSoft} strokeWidth="0.5" fill="none" opacity="0.65" />
            <g transform={`translate(${26 * facing} -31)`}>
              <polygon points="0,-5 4,0 0,5 -4,0" fill={kiteCol} />
              <polygon points="0,-5 4,0 0,0" fill={shade(kiteCol, -0.18)} />
              <line x1="0" y1="5" x2="0" y2="10" stroke={C.inkSoft} strokeWidth="0.4" />
              <path d="M0 6 l-1.5 1 M0 8 l1.5 1 M0 10 l-1.3 1" stroke={C.clay} strokeWidth="0.6" fill="none" opacity="0.7" />
            </g>
          </g>
        </g>
      </g>
    );
  }

  return null;
}

// A simple wooden bench for sitters.
function Bench({ mood = 1, t = 1 }) {
  const wood = lerpHex("#8a7150", "#9c8159", mood);
  return (
    <g opacity={Math.min(1, t * 5)}>
      <ellipse cx="6" cy="1" rx="11" ry="1.8" fill="#000" opacity="0.12" />
      <rect x="-8" y="-5" width="28" height="2.4" rx="1" fill={wood} />
      <rect x="-8" y="-11" width="28" height="2" rx="1" fill={shade(wood, -0.12)} />
      <line x1="-6" y1="-3" x2="-6" y2="0" stroke={shade(wood, -0.2)} strokeWidth="2" />
      <line x1="18" y1="-3" x2="18" y2="0" stroke={shade(wood, -0.2)} strokeWidth="2" />
      <line x1="-6" y1="-11" x2="-6" y2="-3" stroke={shade(wood, -0.15)} strokeWidth="1.6" />
      <line x1="18" y1="-11" x2="18" y2="-3" stroke={shade(wood, -0.15)} strokeWidth="1.6" />
    </g>
  );
}

// A small market stall: posts, counter, striped awning, and a few goods.
// `t` (0..1) raises it from the ground. Returns a node (called, not mounted).
function MarketStall(t = 1, awning = "#9c5f4a", stone = "#cfc6b2", stoneDk = "#a59a84", mood = 1) {
  const wood = lerpHex("#8a7150", "#9c8159", mood);
  const awn2 = shade(awning, 0.14);
  const H = 22 * t;          // post height grows
  const counterY = -7;
  return (
    <g opacity={Math.min(1, t * 4)}>
      <ellipse cx="0" cy="1" rx={16 * t} ry="2" fill="#000" opacity="0.12" />
      {/* posts */}
      <rect x="-13" y={-H} width="1.8" height={H} fill={shade(wood, -0.15)} />
      <rect x="11.2" y={-H} width="1.8" height={H} fill={shade(wood, -0.15)} />
      {/* counter */}
      <rect x="-15" y={counterY} width="30" height="3" rx="0.6" fill={wood} />
      <rect x="-15" y={counterY + 3} width="30" height="4" fill={shade(wood, -0.18)} opacity="0.85" />
      {/* goods on the counter once tall enough */}
      {t > 0.7 && (
        <g>
          <circle cx="-8" cy={counterY - 1.5} r="1.6" fill="#c0584a" />
          <circle cx="-4" cy={counterY - 1.5} r="1.6" fill="#d99a3c" />
          <circle cx="1" cy={counterY - 1.6} r="1.7" fill="#7f9d5c" />
          <rect x="5" y={counterY - 3} width="3.2" height="3" rx="0.4" fill="#b07043" />
        </g>
      )}
      {/* striped awning roof (drawn last so it caps the posts) */}
      {t > 0.45 && (() => {
        const aw = clamp01((t - 0.45) / 0.55);
        const ay = -H - 1;
        return (
          <g opacity={aw}>
            <path d={`M-16 ${ay} L16 ${ay} L13 ${ay + 7} L-13 ${ay + 7} Z`} fill={awning} />
            {[-12, -4, 4, 12].map((dx, j) => (
              <path key={j} d={`M${dx} ${ay} l3 0 l-2.4 7 l-3 0 Z`} fill={awn2} opacity="0.7" />
            ))}
            {/* scalloped front edge */}
            <path d="M-13 0 q3 4 6 0 q3 4 6 0 q3 4 6 0 q3 4 6 0" transform={`translate(0 ${ay + 7})`} fill="none" stroke={shade(awning, -0.2)} strokeWidth="0.8" />
          </g>
        );
      })()}
    </g>
  );
}


// A genuine barn: gambrel (two-slope) roof, big X-braced sliding doors, a
// hayloft door up top, white trim, and a roof cupola. Builds progressively
// across t = 0..1 so it can take a whole stage to finish.
//   walls 0-0.45 · gambrel roof 0.4-0.75 · doors + loft 0.68-0.9 · cupola 0.85-1
function Barn({ t = 1, mood = 1 }) {
  const red   = lerpHex("#9c4338", "#b14e40", mood);   // barn red
  const redDk = lerpHex("#7d3329", "#8c3b30", mood);   // shaded side
  const trim  = lerpHex("#e8e0cf", "#f3ecdb", mood);   // white trim
  const roof  = lerpHex("#6f6a60", "#837d6f", mood);   // weathered roof
  const roofDk = lerpHex("#585349", "#696356", mood);
  const W = 56;                 // barn width
  const wallT = phase(t, 0, 0.45);
  const roofT = phase(t, 0.4, 0.75);
  const doorT = phase(t, 0.68, 0.9);
  const capT  = phase(t, 0.85, 1);
  const wh = 26 * wallT;        // wall height grows up from the ground
  const half = W / 2;
  // gambrel profile points (relative to wall top at y=-wh)
  const eaveY = -wh;
  const kneeY = eaveY - 12 * roofT;   // lower roof break
  const ridgeY = kneeY - 9 * roofT;   // ridge peak
  const kneeX = half - 4;
  return (
    <g>
      <ellipse cx="0" cy="2" rx={half + 4} ry="3.5" fill="#000" opacity={0.14 * Math.min(1, t * 4)} />
      {/* ── side wall (right) for a bit of 3D depth ── */}
      {wallT > 0.01 && (
        <g>
          <path d={`M${half} 0 L${half} ${eaveY} L${half + 12} ${eaveY + 4} L${half + 12} 2 Z`} fill={redDk} />
        </g>
      )}
      {/* ── front wall ── */}
      {wallT > 0.01 && (
        <g>
          <rect x={-half} y={eaveY} width={W} height={wh} fill={red} />
          {/* corner + base trim */}
          <rect x={-half} y={eaveY} width="2.4" height={wh} fill={trim} opacity="0.85" />
          <rect x={half - 2.4} y={eaveY} width="2.4" height={wh} fill={trim} opacity="0.7" />
          <rect x={-half} y={-1.5} width={W} height="1.5" fill={redDk} />
        </g>
      )}
      {/* ── gambrel roof: two slopes each side meeting at a flat-ish ridge ── */}
      {roofT > 0.01 && (
        <g>
          {/* roof fill */}
          <path d={`M${-kneeX} ${eaveY} L${-half + 1} ${eaveY} L0 ${ridgeY} L${half - 1} ${eaveY} L${kneeX} ${eaveY}
                    L${kneeX} ${eaveY} L${half - 6} ${kneeY} L0 ${ridgeY} L${-half + 6} ${kneeY} Z`}
                fill={roof} />
          {/* clean two-slope silhouette (front face) */}
          <path d={`M${-half - 1} ${eaveY + 1} L${-half + 8} ${kneeY} L0 ${ridgeY} L${half - 8} ${kneeY} L${half + 1} ${eaveY + 1} Z`}
                fill={roof} stroke={roofDk} strokeWidth="0.6" strokeLinejoin="round" />
          {/* ridge highlight */}
          <path d={`M${-half + 8} ${kneeY} L0 ${ridgeY} L${half - 8} ${kneeY}`} fill="none" stroke={roofDk} strokeWidth="0.8" opacity="0.6" />
          {/* eave trim board */}
          <rect x={-half - 1} y={eaveY - 1.5} width={W + 2} height="2" fill={trim} opacity="0.8" />
        </g>
      )}
      {/* ── hayloft door high on the gable + big sliding doors below ── */}
      {doorT > 0.01 && (
        <g opacity={doorT}>
          {/* hayloft door (upper) */}
          <rect x="-5" y={kneeY + 2} width="10" height="9" fill={redDk} stroke={trim} strokeWidth="0.8" />
          <line x1="0" y1={kneeY + 2} x2="0" y2={kneeY + 11} stroke={trim} strokeWidth="0.5" opacity="0.7" />
          {/* loft hoist beam */}
          <rect x="-1" y={ridgeY + 2} width="2" height={kneeY - ridgeY} fill={trim} opacity="0.6" />
          {/* big double sliding doors with white X-bracing */}
          <rect x={-15} y={eaveY + 3} width="30" height={Math.max(0, -eaveY - 4)} fill={redDk} />
          <rect x={-15} y={eaveY + 3} width="30" height={Math.max(0, -eaveY - 4)} fill="none" stroke={trim} strokeWidth="1.2" />
          <line x1="0" y1={eaveY + 3} x2="0" y2="-1" stroke={trim} strokeWidth="1" />
          {/* X braces on each door */}
          <line x1={-15} y1={eaveY + 3} x2="0" y2="-1" stroke={trim} strokeWidth="0.9" opacity="0.85" />
          <line x1="0" y1={eaveY + 3} x2={-15} y2="-1" stroke={trim} strokeWidth="0.9" opacity="0.85" />
          <line x1="0" y1={eaveY + 3} x2="15" y2="-1" stroke={trim} strokeWidth="0.9" opacity="0.85" />
          <line x1="15" y1={eaveY + 3} x2="0" y2="-1" stroke={trim} strokeWidth="0.9" opacity="0.85" />
          {/* top door rail */}
          <rect x={-17} y={eaveY + 1.5} width="34" height="1.6" fill={trim} opacity="0.7" />
        </g>
      )}
      {/* ── roof cupola with a little weathervane ── */}
      {capT > 0.01 && (
        <g opacity={capT}>
          <rect x="-3.5" y={ridgeY - 6} width="7" height="6" fill={red} stroke={trim} strokeWidth="0.6" />
          <path d={`M-4.5 ${ridgeY - 6} L0 ${ridgeY - 10} L4.5 ${ridgeY - 6} Z`} fill={roofDk} />
          <line x1="0" y1={ridgeY - 10} x2="0" y2={ridgeY - 14} stroke={roofDk} strokeWidth="0.7" />
          <path d={`M0 ${ridgeY - 13} l3 1 l-3 1 Z`} fill={roofDk} />
        </g>
      )}
    </g>
  );
}

function Scene({ stageIdx, progress, wp = 0, running }) {
  const rand = (n) => { const x = Math.sin(n * 99.13) * 43758.5453; return x - Math.floor(x); };

  // The world is "alive" (ambient motion plays) both while a session is running
  // AND once the world is fully grown, so when the user clicks "Keep looking"
  // after a finished session the windmill spins, leaves fall, villagers move,
  // smoke drifts, etc. A paused, unfinished session still freezes.
  const worldDone = wp >= 0.999;
  const alive = running || worldDone;

  // ── MOOD ARC: cool/dim/grey  →  warm/bright/sunny ──────────────
  const mood = easeInOut(clamp01(wp * 1.05));        // overall warmth 0..1

  // sky tones interpolate from overcast dawn to bright sunny blue
  const skyTop = lerpHex("#9fa6ab", "#7fb4e0", mood);          // cool grey → sky blue
  const skyMid = lerpHex("#b9bdba", "#bfe0f2", mood);
  const skyLow = lerpHex("#cdc6b6", "#fbe9c4", mood);          // warm horizon glow
  const skyHaze = lerpHex("#d8d2c4", "#fdf3d8", mood);

  // sun brightens and warms with mood (unchanged), and now also RISES: it
  // starts hidden behind the far hills and climbs to its peak height exactly
  // as the world reaches stage 6 (wp 0.625). The hills are painted over the
  // sun, so early on only a glow/sliver shows above the crest.
  const sunRise = easeOut(clamp01(wp / 0.667));   // 0 at start → 1 by stage 6
  const sunCx = 316;
  const SUN_START_Y = 200;   // fully behind the back-hill crest (disc hidden)
  const SUN_PEAK_Y = 70;     // resting height once fully risen
  const sunCy = SUN_START_Y + (SUN_PEAK_Y - SUN_START_Y) * sunRise;
  const sunCore = lerpHex("#e2dcc8", "#fff3cf", mood);
  const sunGlowCol = lerpHex("#d9d4c2", "#ffe9a8", mood);
  const sunGlowR = 50 + mood * 46;
  const sunOpacity = 0.45 + mood * 0.55;

  // ground saturates from drab tan/grey to lush green
  const groundFar1 = lerpHex("#b3ad99", "#9cb877", mood);
  const groundFar2 = lerpHex("#9c987f", "#7f9d5c", mood);
  const groundNear1 = lerpHex("#b8a888", "#85a35f", mood);
  const groundNear2 = lerpHex("#9a8c6c", "#5f7d3e", mood);
  const groundNear3 = lerpHex("#7c6e4f", "#41562b", mood);

  // foliage tones also warm/brighten a touch
  const leafBase = lerpHex("#6a755a", C.sage, mood);
  const leafLt = lerpHex("#8b9670", C.sageLt, mood);
  const leafDk = lerpHex("#4e5742", C.sageDk, mood);

  // ── CONTINUOUS GROWTH WINDOWS (all keyed off wp 0..1) ──────────
  // single life value for the hero tree: 0 (just sprouting) .. 1 (full crown).
  // Drives ordered phases: stem → woody trunk → branches → leaves → fruit.
  const heroLife = clamp01((wp - 0.018) / 0.444);
  const flowersIn = windowed(wp, 0.16, 0.444);
  const groveIn = windowed(wp, 0.338, 0.556);                  // scattered trees fill in (stages 4-5)
  // The Forest stage (stage 6, wp 0.556-0.667) is when the woods fill in: both
  // the nearer background treeline AND the tiny trees on the very-far hills grow
  // during this stage, so stage 6 is visibly about the forest taking hold.
  const bgForestIn = windowed(wp, 0.556, 0.667);
  // the most distant trees, dotting the very back hill crest. They grow during
  // the Forest stage too, starting a touch BEFORE the nearer treeline so the far
  // landscape settles first and reads as deepest in the distance.
  const farHillIn = windowed(wp, 0.544, 0.655);
  const birdsIn = windowed(wp, 0.373, 0.533);
  const pondIn = windowed(wp, 0.444, 0.6);
  const deerIn = windowed(wp, 0.533, 0.676);
  const figuresIn = windowed(wp, 0.622, 0.747);
  // human settlement arc: First Home → Hamlet → Village → Town Square
  const townIn = windowed(wp, 0.64, 0.764);                    // first houses
  const hamletIn = windowed(wp, 0.747, 0.836);                 // well, fences, path, more homes
  const villageIn = windowed(wp, 0.818, 0.91);                 // church + windmill landmarks
  // TOWN SQUARE: the closing act. A market plaza, fountain, stalls, banners and
  // a gathering crowd build in the final slice, each piece one at a time.
  const squareIn = windowed(wp, 0.9, 1.0);
  const grassIn = windowed(wp, 0.071, 0.40);

  // ── FARMLAND (way behind the hero tree, on the mid-slope) ───────
  // Builds across stages 7, 8 and 9 (wp 0.667 → 1.0) in three slow phases:
  //   1) tilled soil    — bare furrowed earth fades/spreads in    (stage 7)
  //   2) crops sprout    — tiny green shoots rise from the furrows  (stage 8)
  //   3) crops mature    — wheat, corn, etc. fill out & ripen       (stage 9)
  // Each plot eases in one-by-one (itemIn) so the fields appear gradually.
  const farmTillIn  = windowed(wp, 0.667, 0.80);   // soil tilled & laid out
  const farmSproutIn = windowed(wp, 0.778, 0.90);  // shoots emerge
  const farmCropIn   = windowed(wp, 0.889, 1.0);   // crops grow tall & ripen

  // counts grow continuously (fractional → last item fades via per-item window)
  const bgTarget = 16;
  const farHillTarget = 30;   // distant trees scattered over the back hillside
  const farGrassTarget = 46;  // tiny grass tufts texturing the far hill face
  const farShrubTarget = 18;  // low shrub/bush clumps among the far trees
  const flowerTarget = 40;
  const grassTarget = 60;

  // The world builds out purely from focus time (wp). No token-purchased
  // additions, these stay at zero so every feature emerges naturally as the
  // landscape grows.
  const extraGroves = 0;
  const extraFigures = 0;
  const showTownFromTokens = false;

  // helper: per-item emergence so the Nth item eases in as wp crosses its slot
  const itemIn = (i, count, inVal) => {
    const slot = i / count;            // 0..1 position in the sequence
    const local = clamp01((inVal - slot) / (0.14)); // each eases over a small band
    return easeOut(local);
  };

  // ── LAYOUT SYSTEM ──────────────────────────────────────────────
  // Every object reserves a horizontal [x0,x1] footprint at a given ground
  // line (baseY). Placement scans for free spans so nothing overlaps.
  // Coordinates are in the landscape group's space (the translate(0,58) group).

  // house palettes (warm earthy variety)
  const HOUSE_PALETTES = [
    { wall: "#e2c79a", roof: "#b5764f" },
    { wall: "#d8b98a", roof: "#9a5f3c" },
    { wall: "#e7d2a6", roof: "#a86b46" },
    { wall: "#cdb088", roof: "#8c5638" },
    { wall: "#ddc196", roof: "#b07043" },
  ];
  const VARIANTS = ["cottage", "gabled", "townhouse", "barn", "longhouse"];

  // Fixed reserved footprints (things houses & trees must avoid).
  // hero tree trunk+crown ≈ x176..224; pond ≈ x40..134; deer ≈ x292..316.
  const reserved = [
    { x0: 174, x1: 226 },  // hero tree
    { x0: 38, x1: 136 },   // pond
    { x0: 286, x1: 318 },  // deer grazing spot (matches redesigned deer span)
  ];
  // figures gather around x150; keep their immediate spot clear but allow a house nearby
  const figuresZone = { x0: 142, x1: 168 };
  // the well + water-drawer occupy this near gap; keep grove trees out of it
  const wellZone = { x0: 262, x1: 290 };

  // FOREGROUND VILLAGE: place larger 3D houses in the real open near-ground gaps:
  //   left edge (x6..34) · between hero & deer (x228..288) · right of deer (x320..392)
  const placed = [];
  const tryPlace = (x, w, depth, baseY, meta) => {
    const x0 = x - 2, x1 = x + w + depth + 2;
    if (x0 < 2 || x1 > 398) return false;
    for (const r of [...reserved, figuresZone]) if (x0 < r.x1 && x1 > r.x0) return false;
    for (const p of placed) if (x0 < p.x1 && x1 > p.x0 && Math.abs(p.baseY - baseY) < 16) return false;
    placed.push({ x0, x1, x, w, depth, baseY, ...meta });
    return true;
  };

  // plan tuned to the open gaps. `order` is each house's slot in the build
  // sequence (0..1); houses raise one after another rather than all at once.
  const fgPlan = [
    { x: 230, w: 24, depth: 8, baseY: 214, variant: "gabled",    pi: 0, order: 0.00 },
    { x: 6,   w: 16, depth: 6, baseY: 204, variant: "townhouse", pi: 3, order: 0.26 },
    { x: 321, w: 18, depth: 6, baseY: 211, variant: "cottage",   pi: 1, order: 0.52 },
    { x: 356, w: 24, depth: 8, baseY: 219, variant: "longhouse", pi: 4, order: 0.78 },
  ];
  fgPlan.forEach((h) => tryPlace(h.x, h.w, h.depth, h.baseY, h));
  const fgHouses = placed.slice();

  // BACKGROUND HOUSES: smaller, hazier, up near the treeline for village depth.
  // Spread across the far ground, skipping the hero-tree column.
  const bgHousePlan = [];
  const bgSlots = [40, 96, 150, 250, 300, 348];
  let bgSeq = 0;
  bgSlots.forEach((bx, k) => {
    if (bx > 168 && bx < 232) return; // behind hero tree, skip
    bgHousePlan.push({
      x: bx, w: 13 + (k % 3) * 2, depth: 5, baseY: 176 + (k % 2) * 4,
      variant: VARIANTS[(k + 1) % VARIANTS.length], pi: (k + 2) % HOUSE_PALETTES.length,
      seq: bgSeq++,
    });
  });
  // assign each background house an evenly-spaced slot in the build sequence
  const bgCount = bgHousePlan.length;
  bgHousePlan.forEach((hp, i) => { hp.order = bgCount > 1 ? (i / bgCount) * 0.85 : 0; });

  // GROVE TREE PLACEMENT: spread trees evenly across the whole width on TWO
  // depth tiers: a near tier (front, larger) and a mid tier (farther, smaller
  // and higher up the slope). Trees avoid the pond, hero tree, deer, figures,
  // and every house footprint, but are distributed evenly rather than packed
  // into leftover gaps.
  const houseFoot = fgHouses.map((p) => [p.x0, p.x1]);
  // bg houses render at scale 0.62 from their x; reserve their scaled footprint
  const bgHouseFoot = bgHousePlan.map((hp) => {
    const wpx = (hp.w + hp.depth) * 0.62;
    return [hp.x - 3, hp.x + wpx + 3];
  });
  // the barn + farmyard occupies the right midground; keep trees out of it so
  // nothing draws in front of the barn.
  const barnFoot = [300, 372];
  const nearBlocks = [...reserved.map((r) => [r.x0, r.x1]), [figuresZone.x0, figuresZone.x1], [wellZone.x0, wellZone.x1], ...houseFoot, barnFoot];
  const blockedNear = (x, pad) => nearBlocks.some(([a, b]) => x > a - pad && x < b + pad);

  // ── GROVE TREE PLACEMENT (computed once here so villagers can avoid trees) ──
  // Two depth tiers: near (front, larger) and mid (farther, smaller, higher up).
  const groveTrees = (() => {
    const nearN = 8, midN = 9;
    const trees = [];
    const halfW = (tier, sc) => (tier === "near" ? 16 : 15) * sc;
    const fits = (x, y, tier, sc) => {
      const hw = halfW(tier, sc);
      for (const t of trees) {
        const depthClose = Math.abs(t.y - y) < 16;
        if (tier !== t.tier && !depthClose) continue;
        const need = (hw + halfW(t.tier, t.sc)) * 0.66;
        if (Math.abs(t.x - x) < need) return false;
      }
      return true;
    };
    // near tier
    {
      const cands = [];
      for (let s = 0; s < 40; s++) {
        const x = 16 + (s / 39) * 368;
        if (!blockedNear(x, 6)) cands.push(x);
      }
      let placed = 0;
      for (let ci = 0; ci < cands.length && placed < nearN; ci++) {
        const x = cands[ci] + (rand(ci + 5) - 0.5) * 5;
        const sc = 0.92 + rand(ci + 7) * 0.28;
        const y = 210 + rand(ci + 8) * 8;
        if (blockedNear(x, 5)) continue;
        if (!fits(x, y, "near", sc)) continue;
        trees.push({ x, y, sc, tier: "near", seed: ci });
        placed++;
      }
    }
    // mid tier
    {
      const midBlocked = (xx) => (xx > 168 && xx < 232) ||
        (xx > barnFoot[0] - 5 && xx < barnFoot[1] + 5) ||
        (xx > 58 && xx < 92) ||   // left windmill field (x62..86)
        (xx > 128 && xx < 164) || // right windmill field (x132..158)
        bgHouseFoot.some(([a, b]) => xx > a - 5 && xx < b + 5);
      for (let i = 0; i < midN; i++) {
        let x = 20 + ((i + 0.5) / midN) * 360 + (rand(i + 30) - 0.5) * 12;
        const sc = 0.6 + rand(i + 22) * 0.18;
        const y = 184 + rand(i + 21) * 6;
        let tries = 0;
        while ((midBlocked(x) || !fits(x, y, "mid", sc)) && tries < 16) {
          x += 14; if (x > 384) x = 14; tries++;
        }
        if (midBlocked(x) || !fits(x, y, "mid", sc)) continue;
        trees.push({ x, y, sc, tier: "mid", seed: i + 40 });
      }
    }
    // token-purchased grove trees
    for (let i = 0; i < extraGroves; i++) {
      let x = 40 + ((i * 67) % 320) + (i % 2 ? 9 : -9);
      const sc = 1.05, y = 212 + (i % 2) * 6;
      let tries = 0;
      while ((blockedNear(x, 8) || !fits(x, y, "near", sc)) && tries < 20) {
        x += 17; if (x > 384) x = 18; tries++;
      }
      if (blockedNear(x, 6) && tries >= 20) continue;
      trees.push({ x, y, sc, tier: "near", seed: i + 70 });
    }
    trees.sort((a, b) => a.y - b.y);
    return { trees, nearN, midN };
  })();

  // ── MIDGROUND PEOPLE PLACEMENT ─────────────────────────────────
  // Layers of small folk filling the world BETWEEN the far treeline and the
  // near foreground crowd. Size is a continuous function of depth: the higher
  // up the screen (smaller y), the farther away, the smaller the person. The
  // smallest band sits at the treeline scaled to roughly a background-house
  // door's height (~6px tall); people grow as they come forward toward the
  // near roster. Each person is depth-sorted WITH the grove trees at render
  // time, so a tree nearer than a person correctly occludes it and vice versa
  // (this is what fixes the old "people stuck behind/inside trees" look).
  const midPeople = (() => {
    // villager intrinsic height ≈ 21px at scale 1. Door-referenced sizing:
    //   y≈186 (treeline) → ~6px tall (scale ~0.30, like a bg-house door)
    //   y≈208 (just behind near crowd) → ~13px tall (scale ~0.62)
    // scale grows linearly with y across the midground span.
    const yTop = 185, yBot = 209;
    const scAt = (y) => {
      const f = clamp01((y - yTop) / (yBot - yTop));
      return 0.30 + f * 0.32;                 // 0.30 .. 0.62
    };
    // blockers in the midground plane
    const landmarks = [[94, 126], [232, 290]];   // windmill, church (church wider)
    const heroCol = [168, 232];
    const ppl = [];
    // is (x,y) clear of trees that sit at nearly the SAME depth (so a person
    // never spawns literally inside a tree trunk/canopy at its own plane)?
    const treeClearSame = (x, y, halfBody) => groveTrees.trees.every((t) => {
      if (Math.abs(t.y - y) > 7) return true;     // clearly different plane → fine to overlap (sorting handles it)
      const canopyHalf = (t.tier === "near" ? 16 : 15) * t.sc;
      return Math.abs(t.x - x) > canopyHalf + halfBody + 2;
    });
    const personClear = (x, y) => ppl.every((q) =>
      Math.abs(q.y - y) > 4.5 || Math.abs(q.x - x) > 13);
    const blocked = (x, y) => {
      if (x < 10 || x > 390) return true;
      if (x > heroCol[0] && x < heroCol[1]) return true;
      if (landmarks.some(([a, b]) => x > a && x < b)) return true;
      if (bgHouseFoot.some(([a, b]) => x > a - 5 && x < b + 5)) return true;
      if (houseFoot.some(([a, b]) => x > a - 4 && x < b + 4)) return true;
      const halfBody = 4 * scAt(y) + 1;
      if (!treeClearSame(x, y, halfBody)) return true;
      if (!personClear(x, y)) return true;
      return false;
    };
    // three gentle depth rows across the midground, each scanned for clear
    // slots. Rows are staggered in x so columns of people don't line up.
    const rows = [
      { y: 187, gap: 24, off: 0,  acts: ["stand", "walk", "stand"] },
      { y: 193, gap: 26, off: 12, acts: ["walk", "stand", "walk"] },
      { y: 199, gap: 25, off: 6,  acts: ["stand", "walk", "chat"] },
      { y: 205, gap: 28, off: 18, acts: ["walk", "chat", "stand"] },
    ];
    let seed = 60;
    rows.forEach((row, ri) => {
      let lastX = -999, idx = 0;
      for (let x = 14 + row.off; x <= 388; x += 3) {
        const jy = row.y + (rand(seed + x) - 0.5) * 2.4;   // tiny depth jitter
        if (blocked(x, jy)) continue;
        if (x - lastX < row.gap) continue;
        // pair adjacent folk into a chat now and then
        const prev = ppl[ppl.length - 1];
        const canPair = prev && prev.row === ri && (x - prev.x) <= row.gap + 8 &&
                        !prev.paired && !blocked((x + prev.x) / 2, jy);
        ppl.push({
          x, y: jy, row: ri, seed,
          act: canPair ? "chat" : row.acts[idx % row.acts.length],
          face: canPair ? -1 : (idx % 2 ? -1 : 1),
          stroll: 8 + ri * 3, dur: 4.6 + (idx % 3) * 0.5,
          win: ["fig", "ham", "vil"][(ri + idx) % 3],
          paired: false,
        });
        if (canPair) { prev.act = "chat"; prev.face = 1; prev.paired = true; ppl[ppl.length - 1].paired = true; }
        lastX = x; idx++; seed++;
      }
    });
    return ppl.map((p) => ({ ...p, sc: scAt(p.y) }));
  })();

  return (
    <svg viewBox="0 0 400 320" style={S.svg} className="sceneSvg" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="45%" stopColor={skyMid} />
          <stop offset="80%" stopColor={skyLow} />
          <stop offset="100%" stopColor={skyHaze} />
        </linearGradient>
        <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={sunGlowCol} stopOpacity={0.95 * sunOpacity} />
          <stop offset="45%" stopColor={sunGlowCol} stopOpacity={0.5 * sunOpacity} />
          <stop offset="100%" stopColor={sunGlowCol} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sunCore" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#fffdf2" />
          <stop offset="100%" stopColor={sunCore} />
        </radialGradient>
        <linearGradient id="groundFar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={groundFar1} />
          <stop offset="100%" stopColor={groundFar2} />
        </linearGradient>
        <linearGradient id="groundNear" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={groundNear1} />
          <stop offset="55%" stopColor={groundNear2} />
          <stop offset="100%" stopColor={groundNear3} />
        </linearGradient>
        <linearGradient id="trunkG" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5e4630" />
          <stop offset="45%" stopColor={C.trunk} />
          <stop offset="100%" stopColor="#5e4630" />
        </linearGradient>
        <radialGradient id="canopyHi" cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor={leafLt} />
          <stop offset="55%" stopColor={leafBase} />
          <stop offset="100%" stopColor={leafDk} />
        </radialGradient>
        <radialGradient id="pondG" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#cfe2e2" />
          <stop offset="100%" stopColor="#8fb0ad" />
        </radialGradient>
        <filter id="soft"><feGaussianBlur stdDeviation="2.2" /></filter>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer><feFuncA type="linear" slope="0.045" /></feComponentTransfer>
          <feComposite operator="over" in2="SourceGraphic" />
        </filter>
        <clipPath id="frameClip"><rect x="0" y="0" width="400" height="320" rx="0" /></clipPath>
      </defs>

      <g clipPath="url(#frameClip)">
        {/* ── sky ── */}
        <rect x="0" y="0" width="400" height="320" fill="url(#sky)" />

        {/* sun glow + core (soft, static halo so it reads as shining) */}
        <circle cx={sunCx} cy={sunCy} r={sunGlowR * 1.35} fill="url(#sunGlow)" opacity={0.5}
          style={{ animation: alive ? "breathe 9s ease-in-out infinite" : "none", transformBox: "fill-box", transformOrigin: "center" }} />
        <circle cx={sunCx} cy={sunCy} r={sunGlowR} fill="url(#sunGlow)"
          style={{ animation: alive ? "breathe 7s ease-in-out infinite" : "none", transformBox: "fill-box", transformOrigin: "center" }} />
        <circle cx={sunCx} cy={sunCy} r={21 + mood * 5} fill="url(#sunCore)" opacity={0.55 + mood * 0.45} />

        {/* clouds: greyer early, whiter and lighter as it brightens */}
        <g filter="url(#soft)" opacity={0.8 - mood * 0.25}>
          <g style={{ animation: alive ? "cloudA 90s linear infinite" : "none" }}>
            <ellipse cx="90" cy="46" rx="34" ry="11" fill={lerpHex("#cfcabd", "#ffffff", mood)} />
            <ellipse cx="118" cy="50" rx="22" ry="9" fill={lerpHex("#cfcabd", "#ffffff", mood)} />
            <ellipse cx="70" cy="52" rx="20" ry="8" fill={lerpHex("#c2bdb0", "#f4f1ea", mood)} />
          </g>
          <g style={{ animation: alive ? "cloudB 120s linear infinite" : "none" }} opacity="0.7">
            <ellipse cx="250" cy="38" rx="28" ry="9" fill={lerpHex("#cfcabd", "#ffffff", mood)} />
            <ellipse cx="272" cy="42" rx="18" ry="7" fill={lerpHex("#c2bdb0", "#f4f1ea", mood)} />
          </g>
        </g>

        {/* ── landscape group: shifted down so sky fills the taller frame ── */}
        <g transform="translate(0,58)">
          {/* SOLID back-hill silhouette: fully opaque so the rising sun is hidden
              behind it (the translucent haze layers below would otherwise let the
              sun show through). Drawn first; the hazy layers sit on top of it. */}
          <path d="M0 138 Q70 108 150 128 T300 120 T400 128 V262 H0 Z" fill={lerpHex("#9aa39a", "#8fae74", mood)} />
          {/* distant hill haze, 3 layers */}
          <path d="M0 138 Q70 108 150 128 T300 120 T400 128 V262 H0 Z" fill={lerpHex("#aab2a8", "#9fc185", mood)} opacity="0.45" />
          <path d="M0 152 Q110 124 230 146 T400 140 V262 H0 Z" fill={leafDk} opacity="0.20" />
          <path d="M0 170 Q140 146 280 166 T400 158 V262 H0 Z" fill={leafDk} opacity="0.30" />

          {/* ── VERY-FAR GREENERY: the most distant landscape. Trees scatter
              down the back hillside (not just the crest), with grass tufts and
              low shrubs texturing the slope. Everything is tiny and hazy to read
              as far away, sits on the hill surface (hillYat + a down-slope
              offset), and grows in one by one (itemIn). Drawn before the nearer
              forest band so depth layering reads correctly. */}
          {farHillIn > 0.01 && (() => {
            // Evaluate the SOLID back-hill path so greenery sits on its surface.
            //   M0 138 Q70 108 150 128 T300 120 T400 128  (T = reflected control)
            const qy = (p0, p1, p2, t) =>
              (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
            const segs = [
              { x0: 0,   cx: 70,  x1: 150, y0: 138, cy: 108, y1: 128 },
              { x0: 150, cx: 230, x1: 300, y0: 128, cy: 148, y1: 120 },
              { x0: 300, cx: 370, x1: 400, y0: 120, cy: 92,  y1: 128 },
            ];
            const hillYat = (xq) => {
              const seg = segs.find((s) => xq >= s.x0 && xq <= s.x1) || segs[segs.length - 1];
              let best = 0, bestErr = Infinity;
              for (let k = 0; k <= 40; k++) {
                const t = k / 40;
                const x = qy(seg.x0, seg.cx, seg.x1, t);
                const err = Math.abs(x - xq);
                if (err < bestErr) { bestErr = err; best = t; }
              }
              return qy(seg.y0, seg.cy, seg.y1, best);
            };
            const farLeaf = lerpHex(leafDk, "#9fb285", 0.5);
            return (
            <g opacity={0.45 + farHillIn * 0.25}>
              {/* grassy texture: short tufts scattered over the hill face */}
              {Array.from({ length: farGrassTarget }).map((_, i) => {
                const t = itemIn(i, farGrassTarget, farHillIn);
                if (t <= 0.01) return null;
                const x = 4 + (i / farGrassTarget) * 392 + rand(i + 200) * 8;
                const down = rand(i + 210) * 16;            // scattered down the upper slope
                const y = hillYat(x) + 2 + down;
                const gh = (2.5 + rand(i + 220) * 2.5) * t;  // very short blades
                const gc = lerpHex(farLeaf, "#a8bd8a", rand(i + 230) * 0.5);
                const lean = (rand(i + 240) - 0.5) * 1.6;
                return (
                  <g key={"fg" + i} transform={`translate(${x} ${y})`} opacity={t * 0.7}>
                    <path d={`M0 0 Q${lean} ${-gh * 0.6} ${lean * 1.5} ${-gh}`} stroke={gc} strokeWidth="0.7" fill="none" />
                    <path d={`M0 0 Q${lean - 0.6} ${-gh * 0.5} ${lean - 1} ${-gh * 0.8}`} stroke={gc} strokeWidth="0.6" fill="none" opacity="0.8" />
                  </g>
                );
              })}
              {/* low shrub / bush clumps dotted among the trees */}
              {Array.from({ length: farShrubTarget }).map((_, i) => {
                const t = itemIn(i, farShrubTarget, farHillIn);
                if (t <= 0.01) return null;
                const x = 14 + (i / farShrubTarget) * 372 + rand(i + 300) * 12;
                const down = rand(i + 310) * 14;
                const y = hillYat(x) + 1.5 + down;
                const r = (2.4 + rand(i + 320) * 2.2) * t;
                const sc = lerpHex(farLeaf, "#94aa78", rand(i + 330) * 0.4);
                return (
                  <g key={"fs" + i} transform={`translate(${x} ${y})`} opacity={t * 0.8}>
                    <ellipse cx="0" cy={-r * 0.7} rx={r} ry={r * 0.7} fill={sc} />
                    <ellipse cx={-r * 0.6} cy={-r * 0.5} rx={r * 0.6} ry={r * 0.5} fill={sc} opacity="0.9" />
                    <ellipse cx={r * 0.6} cy={-r * 0.5} rx={r * 0.6} ry={r * 0.5} fill={lerpHex(sc, "#b6c79c", 0.4)} opacity="0.85" />
                  </g>
                );
              })}
              {/* trees scattered down the hillside (crest to mid-slope) */}
              {Array.from({ length: farHillTarget }).map((_, i) => {
                const t = itemIn(i, farHillTarget, farHillIn);
                if (t <= 0.01) return null;
                const x = 8 + (i / farHillTarget) * 384 + rand(i + 120) * 10;
                const down = rand(i + 150) * 16;            // scattered down the upper slope
                const y = hillYat(x) + 1.5 + down;
                // trees further down the slope are a touch taller & less hazy
                const depthMix = clamp01(down / 16);
                const h = (7 + rand(i + 140) * 6 + depthMix * 3) * t;  // ~7-16px, tiny
                const leafC = lerpHex(farLeaf, "#9bb381", depthMix * 0.5);
                return (
                  <g key={"fh" + i} transform={`translate(${x} ${y})`} opacity={t * 0.85}>
                    <rect x="-0.7" y={-h * 0.32} width="1.4" height={h * 0.32} fill="#6a5238" opacity="0.7" />
                    <path d={`M0 ${-h} L${4.2} ${-h * 0.32} L${-4.2} ${-h * 0.32} Z`} fill={leafC} opacity="0.85" />
                    <path d={`M0 ${-h * 0.68} L${3.2} ${-h * 0.18} L${-3.2} ${-h * 0.18} Z`} fill={lerpHex(leafC, "#b6c79c", 0.4)} opacity="0.7" />
                  </g>
                );
              })}
            </g>
            );
          })()}

          {/* background forest band, trees rise in continuously */}
          {bgForestIn > 0.01 && (
            <g opacity={0.3 + bgForestIn * 0.3}>
              {Array.from({ length: bgTarget }).map((_, i) => {
                const t = itemIn(i, bgTarget, bgForestIn);
                if (t <= 0.01) return null;
                const x = 12 + (i / bgTarget) * 380 + rand(i + 50) * 14;
                const h = (22 + rand(i + 60) * 16) * t;
                const y = 178 - rand(i + 70) * 6;
                return (
                  <g key={i} transform={`translate(${x} ${y})`} opacity={t}>
                    <rect x="-1.5" y={-h * 0.4} width="3" height={h * 0.4} fill="#5e4630" />
                    <path d={`M0 ${-h} L${8} ${-h * 0.35} L${-8} ${-h * 0.35} Z`} fill={leafDk} opacity="0.8" />
                    <path d={`M0 ${-h * 0.7} L${6} ${-h * 0.2} L${-6} ${-h * 0.2} Z`} fill={leafBase} opacity="0.7" />
                  </g>
                );
              })}
            </g>
          )}

          {/* ground */}
          <path d="M0 178 Q200 166 400 178 V262 H0 Z" fill="url(#groundFar)" />
          <path d="M0 196 Q120 184 230 194 T400 192 V262 H0 Z" fill="url(#groundNear)" />

          {/* ── BACKGROUND VILLAGE: small hazy 3D houses near the treeline ── */}
          {(townIn > 0.01 || showTownFromTokens) && bgHousePlan.map((hp, k) => {
            const t = showTownFromTokens ? 1 : phase(townIn, hp.order, Math.min(1, hp.order + 0.28));
            if (t <= 0.01) return null;
            const pal = HOUSE_PALETTES[hp.pi];
            // haze: desaturate toward the background tone and lower contrast
            const hazed = { wall: lerpHex(pal.wall, "#aeb196", 0.45), roof: lerpHex(pal.roof, "#8c8a72", 0.4) };
            return (
              <g key={"bg" + k} transform={`translate(${hp.x} ${hp.baseY}) scale(0.62)`} opacity={0.72 * Math.min(1, t * 2)}>
                <House3D w={hp.w} h={hp.w * 1.1} depth={hp.depth} t={t} palette={hazed}
                  variant={hp.variant} glow={lerpHex("#bfa06a", "#f4d98a", mood)} running={alive} mood={mood} />
              </g>
            );
          })}

          {/* ── VILLAGE LANDMARKS (mid-ground): a windmill and a church rise at
               the Village stage. Placed on open treeline ground, behind the
               foreground houses so they read as part of the settlement. ── */}
          {(villageIn > 0.01 || showTownFromTokens) && (() => {
            const tv = showTownFromTokens ? 1 : villageIn;
            // the barn takes the WHOLE stage to build (t spans all of villageIn)
            const barnT = showTownFromTokens ? 1 : phase(tv, 0, 1);
            const mudC = lerpHex("#6f5a42", "#7c6549", mood);
            const fenceC = lerpHex("#8a7150", "#9c8159", mood);
            return (
              <g>
                <g transform="translate(108 182) scale(0.92)">
                  <Windmill t={phase(tv, 0, 0.7)} running={alive} mood={mood} />
                </g>
                <g transform="translate(250 185) scale(0.86)">
                  <Church t={phase(tv, 0.2, 1)} mood={mood} />
                </g>
                {/* ── BARN + FARMYARD on the right, same depth as the windmill.
                     Builds across the entire Village stage. Surrounded by a muddy
                     yard, a low rail fence, shrubs, and a couple of chickens. ── */}
                <g transform="translate(338 188) scale(0.82)">
                  {/* muddy farmyard ground (fades in early) */}
                  {barnT > 0.02 && (
                    <g opacity={Math.min(1, barnT * 3) * 0.9}>
                      <ellipse cx="-2" cy="3" rx="46" ry="7" fill={mudC} opacity="0.55" />
                      <ellipse cx="-18" cy="5" rx="9" ry="2.4" fill={mudC} opacity="0.5" />
                      <ellipse cx="14" cy="6" rx="7" ry="2" fill={mudC} opacity="0.45" />
                    </g>
                  )}
                  {/* low rail fence to the left of the barn (builds mid-way) */}
                  {phase(tv, 0.45, 0.8) > 0.02 && (() => {
                    const fT = phase(tv, 0.45, 0.8);
                    return (
                      <g opacity={fT}>
                        {[-44, -34, -24].map((fx, j) => (
                          <g key={j}>
                            <rect x={fx} y={-7 * fT} width="1.4" height={7 * fT} fill={fenceC} />
                          </g>
                        ))}
                        <rect x={-45} y={-6} width="22" height="1.3" fill={fenceC} opacity="0.9" />
                        <rect x={-45} y={-3} width="22" height="1.3" fill={fenceC} opacity="0.8" />
                      </g>
                    );
                  })()}
                  {/* the barn itself */}
                  <Barn t={barnT} mood={mood} />
                  {/* shrubs/plants flanking the barn (appear late) */}
                  {phase(tv, 0.7, 1) > 0.02 && (() => {
                    const pT = phase(tv, 0.7, 1);
                    const bush = lerpHex("#5f7148", "#6f8a52", mood);
                    return (
                      <g opacity={pT}>
                        <ellipse cx="34" cy={-3 * pT} rx={5 * pT} ry={4 * pT} fill={bush} />
                        <ellipse cx="38" cy={-2 * pT} rx={3.5 * pT} ry={3 * pT} fill={lerpHex(bush, "#8aa36a", 0.4)} />
                        <ellipse cx="-40" cy={-2.5 * pT} rx={4 * pT} ry={3.2 * pT} fill={bush} />
                        {/* a few grass blades by the fence */}
                        {[-30, -26, 30].map((gx, j) => (
                          <path key={j} d={`M${gx} 2 q1 -3 ${(j % 2 ? 2 : -1.5)} -5`} fill="none" stroke={bush} strokeWidth="0.8" strokeLinecap="round" />
                        ))}
                      </g>
                    );
                  })()}
                  {/* two chickens pecking in the yard (appear near the end) */}
                  {phase(tv, 0.8, 1) > 0.02 && (() => {
                    const cT = phase(tv, 0.8, 1);
                    const hen = lerpHex("#d8cdba", "#ece3d0", mood);
                    const Chicken = (cx, flip) => (
                      <g transform={`translate(${cx} 1) scale(${flip ? -1 : 1} 1)`} opacity={cT}
                         style={{ transformBox: "fill-box", transformOrigin: "bottom center", animation: alive ? "henPeck 2.6s ease-in-out infinite" : "none" }}>
                        <ellipse cx="0" cy="-3" rx="3" ry="2.2" fill={hen} />
                        <circle cx="2.4" cy="-5" r="1.4" fill={hen} />
                        <path d="M3.6 -5 l1.6 0.5 l-1.6 0.7 Z" fill="#d99a3c" />
                        <path d="M2.4 -6.2 q0.6 -1.2 1.4 -0.4" fill="#c0584a" />
                        <line x1="-0.5" y1="-1" x2="-0.5" y2="1" stroke="#c98a4a" strokeWidth="0.5" />
                        <line x1="0.8" y1="-1" x2="0.8" y2="1" stroke="#c98a4a" strokeWidth="0.5" />
                      </g>
                    );
                    return <g>{Chicken(-14, false)}{Chicken(10, true)}</g>;
                  })()}
                </g>
              </g>
            );
          })()}

          {/* ── MIDGROUND PEOPLE are rendered together with the grove trees
               below, depth-sorted by ground line, so trees and people occlude
               each other correctly. (Placement computed once in `midPeople`.)
               The old far-horizon band that drew people BEHIND the trees has
               been removed in favour of this graduated, depth-sorted system. ── */}


          {/* soil flecks fade OUT as grass grows in */}
          {grassIn < 0.95 && (
            <g opacity={(1 - grassIn) * 0.5}>
              {Array.from({ length: 26 }).map((_, i) => (
                <circle key={i} cx={20 + rand(i + 2) * 360} cy={200 + rand(i + 3) * 44}
                  r={0.8 + rand(i + 4) * 1.4} fill="#7c5c3c" opacity={0.4 + rand(i + 5) * 0.4} />
              ))}
            </g>
          )}

          {/* grass tufts grow in: each blade scales up over its slot */}
          {grassIn > 0.01 && (
            <g>
              {Array.from({ length: grassTarget }).map((_, i) => {
                const t = itemIn(i, grassTarget, grassIn);
                if (t <= 0.01) return null;
                const x = 8 + rand(i + 10) * 388;
                const y = 196 + rand(i + 11) * 48;
                const h = (4 + rand(i + 12) * 7) * t;
                const tone = [leafBase, leafLt, leafDk][i % 3];
                return (
                  <path key={i}
                    d={`M${x} ${y} q${-1.5} ${-h} ${-0.5} ${-h * 1.1} M${x} ${y} q${1.5} ${-h * 0.8} ${0.8} ${-h * 1.05} M${x} ${y} q0 ${-h * 0.9} 0.3 ${-h}`}
                    stroke={tone} strokeWidth="1" fill="none" strokeLinecap="round" opacity={(0.55 + rand(i + 13) * 0.4) * t} />
                );
              })}
            </g>
          )}

          {/* wildflowers: stem rises, a bud forms, then petals unfurl one by
               one. They now spread from the near foreground UP into the
               background meadow; flowers higher up the screen are smaller and a
               touch hazier so the bloom reads as receding into the distance. */}
          {flowersIn > 0.01 && (
            <g>
              {Array.from({ length: flowerTarget }).map((_, i) => {
                const life = itemIn(i, flowerTarget, flowersIn);
                if (life <= 0.01) return null;
                const x = 14 + rand(i + 20) * 376;
                // spread across the whole meadow depth: background (y~188) to
                // near foreground (y~244). Higher (smaller y) = farther.
                const y = 188 + rand(i + 21) * 56;
                if (Math.abs(x - 200) < 26 && y < 214) return null;       // keep clear under hero tree
                // depth scale: 0.55 at the far treeline → 1.0 in front
                const dsc = 0.55 + clamp01((y - 188) / 56) * 0.45;
                const col = ["#f0aebd", "#f7d878", "#dba6df", "#fff0dc", "#e7b0c4", "#f4cf6e"][i % 6];
                // ordered phases
                const stemT = phase(life, 0, 0.45);     // stem grows up
                const budT = phase(life, 0.3, 0.6);     // bud swells at tip
                const bloomT = phase(life, 0.55, 1);    // petals unfurl
                const stemH = 6 * stemT;
                return (
                  <g key={i} transform={`translate(${x} ${y}) scale(${dsc})`}
                     opacity={Math.min(1, life * 4) * (0.7 + (dsc - 0.55) / 0.45 * 0.3)}>
                    {/* stem */}
                    <line x1="0" y1="0" x2="0" y2={-stemH} stroke={leafDk} strokeWidth="0.8" />
                    {/* a tiny leaf on the stem */}
                    {stemT > 0.5 && <ellipse cx="1.5" cy={-stemH * 0.5} rx="1.6" ry="0.8" fill={leafBase} transform="rotate(20 1.5 0)" />}
                    {/* closed green bud before bloom */}
                    {budT > 0.01 && bloomT < 0.4 && (
                      <ellipse cx="0" cy={-stemH - 1} rx={1.4 * budT} ry={2.2 * budT} fill={lerpHex(leafBase, col, bloomT * 2.5)} />
                    )}
                    {/* petals unfurl: each petal scales out from the center in turn */}
                    {bloomT > 0.01 && (
                      <g transform={`translate(0 ${-stemH - 1})`}>
                        {[0, 1, 2, 3, 4].map((p) => {
                          const pt = clamp01((bloomT - p * 0.08) / 0.5);
                          return (
                            <ellipse key={p}
                              cx={Math.cos((p / 5) * 6.28) * 2 * pt}
                              cy={Math.sin((p / 5) * 6.28) * 2 * pt}
                              rx={1.5 * pt} ry={1.1 * pt} fill={col} />
                          );
                        })}
                        <circle cx="0" cy="0" r={1.1 * bloomT} fill="#fffaf0" />
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* pond: a damp basin appears, then water seeps in and fills, rising to full surface */}
          {pondIn > 0.01 && (() => {
            const basinT = phase(pondIn, 0, 0.35);    // depression in the earth
            const fillT = phase(pondIn, 0.25, 1);     // water level rises
            const maxRx = 46, maxRy = 13;
            // the basin is full size early; water grows from a puddle to fill it
            const basinRx = maxRx * Math.max(basinT, 0.2);
            const waterRx = maxRx * fillT;
            const waterRy = maxRy * fillT;
            return (
              <g transform="translate(86 222)">
                {/* damp earth basin rim */}
                <ellipse cx="0" cy="0" rx={basinRx} ry={maxRy * Math.max(basinT, 0.2)} fill="#6a5236" opacity={0.4 * basinT} />
                {/* water filling the basin */}
                {fillT > 0.01 && (
                  <>
                    <ellipse cx="0" cy="0" rx={waterRx} ry={waterRy} fill="url(#pondG)" />
                    <ellipse cx="0" cy="-1" rx={waterRx} ry={waterRy} fill="none" stroke="#7a9b97" strokeWidth="1" opacity="0.5" />
                    {/* surface shimmer once there's enough water */}
                    {fillT > 0.5 && (
                      <ellipse cx="-12" cy="-2" rx={14 * fillT} ry="3" fill="#e3f0ee" opacity="0.6"
                        style={{ animation: alive ? "breathe 5s ease-in-out infinite" : "none" }} />
                    )}
                    {/* LILY PADS: appear once the water is mostly filled, sized to
                        the current water surface so they always sit ON the pond
                        (never beyond its bounds). Each grows in one at a time. */}
                    {fillT > 0.6 && (() => {
                      const padIn = clamp01((fillT - 0.6) / 0.4);   // grow after water fills
                      const lily = lerpHex("#6f8a5a", "#7faa5f", mood);
                      const lilyDk = lerpHex("#566145", "#5f7a48", mood);
                      // positions as fractions of the water ellipse, so they scale with it
                      const pads = [
                        { fx: -0.42, fy: 0.25, r: 4.2, o: 0.0 },
                        { fx: 0.08, fy: -0.30, r: 5.0, o: 0.18, flower: true },
                        { fx: 0.40, fy: 0.18, r: 3.6, o: 0.4 },
                        { fx: -0.10, fy: 0.42, r: 4.6, o: 0.62 },
                        { fx: 0.30, fy: -0.05, r: 3.2, o: 0.8 },
                      ];
                      return (
                        <g>
                          {pads.map((p, j) => {
                            const t2 = clamp01((padIn - p.o) / 0.22);
                            if (t2 <= 0.01) return null;
                            const cx = p.fx * waterRx, cy = p.fy * waterRy;
                            const r = p.r * t2;
                            return (
                              <g key={j} transform={`translate(${cx} ${cy})`}>
                                <ellipse cx="0" cy="0.6" rx={r} ry={r * 0.5} fill="#000" opacity="0.10" />
                                <ellipse cx="0" cy="0" rx={r} ry={r * 0.55} fill={lily} />
                                {/* notch wedge to read as a lily pad */}
                                <path d={`M0 0 L${r * 0.95} ${-r * 0.18} A${r} ${r * 0.55} 0 0 0 ${r * 0.95} ${r * 0.18} Z`} fill={lilyDk} opacity="0.55" />
                                {p.flower && t2 > 0.7 && (
                                  <g transform={`translate(${-r * 0.2} ${-r * 0.3})`}>
                                    <circle cx="0" cy="0" r="1.5" fill="#e7c6d2" />
                                    <circle cx="0" cy="0" r="0.7" fill="#d99a3c" />
                                  </g>
                                )}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })()}
                  </>
                )}
                {/* POND-EDGE PLANTS: reeds, cattails and grass tufts sprout at the
                    water's rim WHILE it fills (stage 5 activity). Anchored just
                    inside the reserved pond footprint so they never reach other
                    objects. Each clump eases in one at a time. */}
                {basinT > 0.2 && (() => {
                  const plantIn = phase(pondIn, 0.2, 0.95);
                  const reed = lerpHex("#5f7148", "#6f8a52", mood);
                  const reedDk = lerpHex("#4a5a38", "#566145", mood);
                  const cattail = lerpHex("#7c5a3c", "#8a6845", mood);
                  // clumps positioned along the rim, kept within ~x[-42,42] local
                  const clumps = [
                    { x: -40, kind: "reed",    o: 0.0 },
                    { x: 38, kind: "cattail", o: 0.18 },
                    { x: -28, kind: "grass",   o: 0.36 },
                    { x: 30, kind: "reed",    o: 0.52 },
                    { x: 6, kind: "cattail", o: 0.68 },
                    { x: -14, kind: "grass",   o: 0.82 },
                  ];
                  return (
                    <g>
                      {clumps.map((c, j) => {
                        const t2 = clamp01((plantIn - c.o) / 0.22);
                        if (t2 <= 0.01) return null;
                        // sit at the rim: y on the ellipse edge for this x
                        const fx = clamp01(Math.abs(c.x) / maxRx);
                        const edgeY = maxRy * Math.sqrt(Math.max(0, 1 - fx * fx)) * 0.82;
                        const baseY = (c.x === 0 ? maxRy : edgeY) * (c.x < 0 ? 1 : 1);
                        return (
                          <g key={j} transform={`translate(${c.x} ${Math.min(maxRy - 1, baseY)})`} opacity={Math.min(1, t2 * 1.2)}>
                            {c.kind === "reed" && [0, 1, 2].map((k) => {
                              const h = (7 + k * 2) * t2, lean = (k - 1) * 1.6;
                              return <path key={k} d={`M${(k - 1) * 1.8} 0 q${lean} ${-h * 0.6} ${lean * 1.4} ${-h}`} fill="none" stroke={k % 2 ? reedDk : reed} strokeWidth="0.9" strokeLinecap="round" />;
                            })}
                            {c.kind === "cattail" && (
                              <g>
                                <path d={`M-1.4 0 q-0.6 ${-7 * t2} -1 ${-12 * t2}`} fill="none" stroke={reed} strokeWidth="0.9" strokeLinecap="round" />
                                <path d={`M1.4 0 q0.4 ${-6 * t2} 0.8 ${-11 * t2}`} fill="none" stroke={reedDk} strokeWidth="0.9" strokeLinecap="round" />
                                {t2 > 0.6 && <rect x="-0.9" y={-12 * t2} width="1.8" height={4 * t2} rx="0.9" fill={cattail} />}
                              </g>
                            )}
                            {c.kind === "grass" && [0, 1, 2, 3].map((k) => {
                              const h = (3 + (k % 2) * 2) * t2, lean = (k - 1.5) * 1.3;
                              return <path key={k} d={`M${(k - 1.5) * 1.3} 0 q${lean * 0.5} ${-h * 0.6} ${lean} ${-h}`} fill="none" stroke={k % 2 ? reed : reedDk} strokeWidth="0.7" strokeLinecap="round" />;
                            })}
                          </g>
                        );
                      })}
                    </g>
                  );
                })()}
              </g>
            );
          })()}

          {/* ── SEED → SPROUT: a split seed, then a shoot with two seed-leaves ── */}
          {heroLife < 0.18 && (() => {
            const crack = phase(heroLife, 0, 0.05);        // seed splits
            const shoot = phase(heroLife, 0.04, 0.16);     // shoot rises
            const fade = 1 - phase(heroLife, 0.14, 0.18);  // hand off to trunk
            return (
              <g transform="translate(200 207)" opacity={fade}>
                <ellipse cx="0" cy="2" rx="9" ry="2.5" fill="#000" opacity="0.12" />
                {/* seed halves spread apart as it cracks */}
                <g transform={`translate(0 -1)`}>
                  <path d="M0 0 C5 1 5 7 0 10 C0 7 0 1 0 0 Z" fill={C.trunk}
                    transform={`rotate(${crack * 18}) translate(${crack * 1.5} 0)`} />
                  <path d="M0 0 C-5 1 -5 7 0 10 C0 7 0 1 0 0 Z" fill="#6a4e36"
                    transform={`rotate(${-crack * 18}) translate(${-crack * 1.5} 0)`} />
                </g>
                {/* shoot */}
                {shoot > 0 && (
                  <g>
                    <path d={`M0 0 Q${-0.5} ${-5 * shoot} 0 ${-10 * shoot}`} stroke={lerpHex("#9bbf6a", leafLt, mood)}
                      strokeWidth={1.6} fill="none" strokeLinecap="round" />
                    {/* two seed-leaves unfurl at the tip */}
                    <g transform={`translate(0 ${-10 * shoot})`} opacity={phase(heroLife, 0.08, 0.16)}>
                      <ellipse cx={-2.4} cy={-1} rx={3 * shoot} ry={1.4} fill={lerpHex("#9bbf6a", leafLt, mood)}
                        transform={`rotate(${-28})`} />
                      <ellipse cx={2.4} cy={-1} rx={3 * shoot} ry={1.4} fill={lerpHex("#9bbf6a", leafLt, mood)}
                        transform={`rotate(${28})`} />
                    </g>
                  </g>
                )}
              </g>
            );
          })()}

          {/* ── PEOPLE BEHIND THE HERO TREE: drawn before the tree so its trunk
               and canopy partly overlap them, reading as folk gathered behind
               and under the big tree. ── */}
          {(hamletIn > 0.01 || showTownFromTokens) && (() => {
            const sh = ["#6f5a72", "#5d6b8a", "#7a6e5a"];
            const pa = ["#4a4f5c", "#566145", "#5a4636"];
            const skn = ["#bd9a72", "#c8a87e", "#ad7f56"];
            const tv = Math.max(hamletIn, showTownFromTokens ? 1 : 0);
            const behind = [
              { x: 184, y: 203, act: "stand", face: 1,  s: 50 },
              { x: 216, y: 203, act: "chat",  face: -1, s: 51 },
            ];
            return behind.map((p, i) => {
              const local = clamp01((tv - (i * 0.06)) * 1.6);
              if (local <= 0.02) return null;
              return (
                <g key={"hb" + i} transform={`translate(${p.x} ${p.y}) scale(0.82)`} opacity={0.92 * local}>
                  <Villager activity={p.act} skin={skn[i % 3]} shirt={sh[i % 3]} pants={pa[i % 3]}
                    seed={p.s} running={alive} mood={mood} facing={p.face} dur={3.6} />
                </g>
              );
            });
          })()}

          {/* ── TOWN SQUARE (midground, BEHIND the hero tree): the closing act.
               Drawn before the hero tree so its trunk/canopy partly overlap the
               square, nestling it behind the big tree rather than crowding the
               front. Each piece raises in its own sequential slot of squareIn,
               so nothing pops in all at once. Scaled down for depth. ── */}
          {squareIn > 0.01 && (() => {
            const sq = (a, b) => phase(squareIn, a, b);
            const stone = lerpHex("#b8b0a0", "#cfc6b2", mood);
            const stoneDk = lerpHex("#8f8676", "#a59a84", mood);
            const water = lerpHex("#9fc4c9", "#bfe2e6", mood);
            const tPlaza = sq(0.0, 0.16);
            const tBasin = sq(0.16, 0.34);
            const tSpout = sq(0.34, 0.46);
            const tStallL = sq(0.44, 0.60);
            const tStallR = sq(0.58, 0.74);
            const tBunt = sq(0.72, 0.84);
            const tGoods = sq(0.82, 0.93);
            return (
              <g transform="translate(196 207) scale(0.8)" opacity={0.96}>
                {tPlaza > 0.01 && (
                  <g opacity={tPlaza}>
                    <ellipse cx="0" cy="0" rx={58 * tPlaza} ry={9 * tPlaza} fill={stone} />
                    <ellipse cx="0" cy="0" rx={58 * tPlaza} ry={9 * tPlaza} fill="none" stroke={stoneDk} strokeWidth="0.6" opacity="0.5" />
                    {tPlaza > 0.6 && [-36, -18, 0, 18, 36].map((dx, j) => (
                      <line key={j} x1={dx} y1={-5 * tPlaza} x2={dx + 5} y2={5 * tPlaza} stroke={stoneDk} strokeWidth="0.5" opacity="0.3" />
                    ))}
                  </g>
                )}
                {tBasin > 0.01 && (() => { const bh = 8 * tBasin; return (
                  <g opacity={tBasin}>
                    <ellipse cx="0" cy="0" rx="16" ry="5" fill={stoneDk} />
                    <path d={`M-16 0 Q-16 ${-bh} 0 ${-bh} Q16 ${-bh} 16 0 Z`} fill={stone} />
                    <ellipse cx="0" cy={-bh} rx="16" ry="4" fill={water} opacity={0.9} />
                    <ellipse cx="0" cy={-bh} rx="16" ry="4" fill="none" stroke={stoneDk} strokeWidth="0.9" />
                  </g>
                ); })()}
                {tSpout > 0.01 && (() => { const ch = 11 * tSpout; return (
                  <g transform="translate(0 -8)" opacity={tSpout}>
                    <rect x="-1.6" y={-ch} width="3.2" height={ch} fill={stone} />
                    <ellipse cx="0" cy={-ch} rx="4" ry="1.8" fill={stoneDk} />
                    {tSpout > 0.5 && (
                      <g stroke={water} strokeWidth="1" fill="none" opacity="0.8"
                         style={{ animation: alive ? "breathe 4s ease-in-out infinite" : "none", transformBox: "fill-box", transformOrigin: "center bottom" }}>
                        <path d={`M0 ${-ch} Q-6 ${-ch - 4} -8 ${-ch + 5}`} />
                        <path d={`M0 ${-ch} Q6 ${-ch - 4} 8 ${-ch + 5}`} />
                        <path d={`M0 ${-ch} Q0 ${-ch - 6} 0 ${-ch + 2}`} />
                      </g>
                    )}
                  </g>
                ); })()}
                {tStallL > 0.01 && <g transform="translate(-44 1)">{MarketStall(tStallL, "#9c5f4a", stone, stoneDk, mood)}</g>}
                {tStallR > 0.01 && <g transform="translate(44 2)">{MarketStall(tStallR, "#5d6b8a", stone, stoneDk, mood)}</g>}
                {tBunt > 0.01 && (() => {
                  const cols = ["#c96b5a", "#d9a44b", "#6f8a5a", "#5d6b8a", "#b07043"];
                  return (
                    <g opacity={tBunt} transform="translate(0 -26)">
                      <path d="M-40 0 Q0 10 40 0" fill="none" stroke={lerpHex("#7d7263", "#9a8f7a", mood)} strokeWidth="0.7" />
                      {Array.from({ length: 9 }).map((_, j) => {
                        const u = j / 8, x = -40 + u * 80, y = Math.sin(u * Math.PI) * 10;
                        const show = clamp01((tBunt - u * 0.5) * 2);
                        if (show <= 0.02) return null;
                        return <path key={j} d={`M${x} ${y} l-2 ${4 * show} l4 0 Z`} fill={cols[j % cols.length]} opacity={0.9 * show} />;
                      })}
                    </g>
                  );
                })()}
                {tGoods > 0.01 && (
                  <g transform="translate(-22 1)" opacity={tGoods}>
                    <rect x="-6" y={-5 * tGoods} width="5" height={5 * tGoods} rx="0.5" fill={lerpHex("#9a7b54", "#b08f60", mood)} />
                    <ellipse cx="2" cy={-6 * tGoods} rx="2.3" ry="2.5" fill="#b5764f" />
                    <rect x="-0.3" y={-6 * tGoods} width="4.6" height={6 * tGoods} fill="#b5764f" />
                    <ellipse cx="2" cy="0" rx="2.3" ry="1.2" fill={shade("#b5764f", -0.2)} />
                  </g>
                )}
              </g>
            );
          })()}
          {/* ── HERO TREE: a recursively branching tree. It first grows its
               full LEAFLESS skeleton, trunk, then primary boughs, then
               branches off those, then twigs off those, each extending in
               turn so the bare tree fills out smoothly. Once a branch is grown
               it tints from green-wood toward bark and sprouts small leaf
               clusters along its length, so the canopy emerges branch-by-branch
               instead of as a few circular blobs. Phases off heroLife:
                 trunk/skeleton extend (0.14 → 0.62, outermost twigs last)
                 leaves sprout along grown branches (0.50 → 0.98) ── */}
          {heroLife >= 0.14 && (() => {
            const trunkGrow = phase(heroLife, 0.12, 0.45);
            const baseW = 1.8 + trunkGrow * 4.0;              // trunk half-width at the ground

            // ── deterministic recursive skeleton ──────────────────────────
            // Each segment: {x0,y0,x1,y1,w,depth,order}. `order` (0..~0.55) is
            // its position in the growth sequence (trunk first → twigs last).
            const segs = [];
            const SEED = 4;
            let rcount = SEED;
            const rnd = () => { const v = Math.sin(rcount * 127.1 + SEED * 0.7) * 43758.5453; rcount += 1; return v - Math.floor(v); };
            const MAXD = 4;
            const grow = (x, y, ang, length, width, depth, order) => {
              const rad = ang * Math.PI / 180;
              const x1 = x + Math.sin(rad) * length;
              const y1 = y - Math.cos(rad) * length;
              segs.push({ x0: x, y0: y, x1, y1, w: width, depth, order, ang });
              if (depth >= MAXD || length < 5) return;
              const nch = depth === 0 ? 3 : (rnd() < 0.5 ? 2 : 3);
              for (let c = 0; c < nch; c++) {
                // Each child gets its OWN angle rather than a fixed spread, so no
                // two splits look alike. Children alternate to opposite sides for
                // balance; a middle child (in 3-way splits) roughly continues the
                // parent's line with a little wander.
                const side = nch === 2 ? (c === 0 ? -1 : 1) : [-1, 0, 1][c];
                const spread = 16 + rnd() * 46;                 // 16°..62°, highly varied per branch
                let childAng = side === 0
                  ? ang + (rnd() - 0.5) * 22                    // near-continuation, slight wander
                  : ang + side * spread + (rnd() - 0.5) * 12;   // splay out, with jitter
                // gravitropism: branches bend back toward vertical (stronger on
                // outer branches), so the tree reaches up and never droops.
                const grav = 0.18 + 0.10 * (MAXD - depth) / MAXD;
                childAng *= (1 - grav);
                childAng = Math.max(-88, Math.min(88, childAng));   // never below horizontal
                const cl = length * (0.64 + rnd() * 0.18);
                const cw = Math.max(0.6, width * (0.6 + rnd() * 0.14));
                const co = order + 0.085 + depth * 0.02 + c * 0.012;
                grow(x1, y1, childAng, cl, cw, depth + 1, co);
              }
            };
            grow(0, 0, (rnd() - 0.5) * 6, 27, 5.2, 0, 0.0);

            const maxOrder = segs.reduce((m, s) => Math.max(m, s.order), 0);
            // map a segment's order onto the skeleton-growth window. The
            // multiplier/span are tuned so a child branch only starts extending
            // once its parent has essentially reached full length, no floating
            // branch bases during the grow-in.
            const SK0 = 0.14, SK1 = 0.64;
            const segGrowT = (s) => {
              const lo = SK0 + (s.order / maxOrder) * (SK1 - SK0) * 0.95;
              const span = (SK1 - SK0) * 0.20;
              return clamp01((heroLife - lo) / span);          // 0..1 extend
            };
            // leaves on a segment start a little after it has grown
            const LF0 = 0.54, LF1 = 0.99;
            const segLeafT = (s) => {
              const lo = LF0 + (s.order / maxOrder) * (LF1 - LF0) * 0.6;
              const span = (LF1 - LF0) * 0.5;
              return clamp01((heroLife - lo) / span);          // 0..1 leaf-out
            };
            const overallLeaf = phase(heroLife, 0.54, 0.99);
            // fruit begins only AFTER the canopy is fully leafed. heroLife is
            // already pinned at 1 by the time leaves finish (≈wp 0.52), so this
            // is keyed off wp to give the apples their own later window.
            const heroFruit = windowed(wp, 0.471, 0.622);

            // wood colour: greenish young wood → bark as the tree matures
            const ligni = phase(heroLife, 0.18, 0.5);
            const youngWood = lerpHex("#8aa75c", "#6f9043", mood);
            const barkCol = lerpHex(youngWood, C.trunk, ligni);

            return (
              <g transform="translate(200 207)">
                <ellipse cx="2" cy="2" rx={8 + trunkGrow * 30} ry={3 + trunkGrow * 4} fill="#000" opacity="0.12" />

                {/* tapered trunk base (the lowest segment is the trunk; draw a
                    solid tapered base over it for girth) */}
                {trunkGrow > 0.01 && (() => {
                  const ht = 27 * clamp01((heroLife - 0.14) / 0.18);   // trunk base rises early
                  const w = baseW;
                  return (
                    <>
                      <path
                        d={`M${-w} 0 C${-w * 1.1} ${-ht * 0.4} ${-w * 0.6} ${-ht * 0.78} ${-w * 0.4} ${-ht}
                            L${w * 0.4} ${-ht} C${w * 0.6} ${-ht * 0.78} ${w * 1.1} ${-ht * 0.4} ${w} 0 Z`}
                        fill={barkCol} />
                      <path d={`M${-1} ${-5} V${-ht * 0.85}`} stroke="#5e4630" strokeWidth="0.6" fill="none" opacity={ligni * 0.6} />
                    </>
                  );
                })()}

                {/* ── BRANCH SKELETON: every segment extends from its parent's
                     tip over its own slice of the growth window. Drawn thickest
                     (trunk) first so thinner branches lie on top at the joins. */}
                {[...segs].sort((a, b) => b.w - a.w).map((s, i) => {
                  const gt = segGrowT(s);
                  if (gt <= 0.01) return null;
                  const ex = s.x0 + (s.x1 - s.x0) * gt;
                  const ey = s.y0 + (s.y1 - s.y0) * gt;
                  // a gentle curve so branches arc rather than run dead straight
                  const mx = (s.x0 + ex) / 2 + (s.ang) * 0.02;
                  const my = (s.y0 + ey) / 2;
                  return (
                    <path key={"b" + i}
                      d={`M${s.x0} ${s.y0} Q${mx} ${my} ${ex} ${ey}`}
                      stroke={barkCol} strokeWidth={Math.max(0.6, s.w * (0.5 + gt * 0.5))}
                      fill="none" strokeLinecap="round" />
                  );
                })}

                {/* ── CANOPY: solid, crisp overlapping leaf clumps, NO blur, so
                     there is no luminous halo/glow around the crown. Cohesion
                     comes from a solid silhouette base plus dense overlapping
                     clumps; depth comes from restrained green-on-green shading
                     (a darker underside, a gently lighter crown top), never from
                     near-white highlights. ── */}
                {overallLeaf > 0.01 && (() => {
                  // gather leaf points along every grown branch (depth ≥ 2)
                  const pts = [];
                  segs.filter((s) => s.depth >= 2).forEach((s, i) => {
                    const lt = segLeafT(s);
                    if (lt <= 0.01) return;
                    const nT = s.depth >= 4 ? 3 : 2;
                    for (let k = 0; k < nT; k++) {
                      const f = 0.35 + (k / Math.max(1, nT - 1)) * 0.6;
                      const px = s.x0 + (s.x1 - s.x0) * f + (rand(i * 7 + k + 200) - 0.5) * 3.0;
                      const py = s.y0 + (s.y1 - s.y0) * f + (rand(i * 5 + k + 311) - 0.5) * 2.6;
                      const kt = clamp01((lt - k * 0.16) / 0.6);
                      if (kt <= 0.01) continue;
                      const r = (3.2 + (s.depth - 2) * 0.7 + rand(i * 3 + k + 90) * 1.4) * kt;
                      pts.push({ px, py, r, depth: s.depth, j: i * 4 + k });
                    }
                  });
                  if (!pts.length) return null;
                  const topYc = Math.min(...pts.map((p) => p.py));
                  const botYc = Math.max(...pts.map((p) => p.py));
                  const spanYc = Math.max(1, botYc - topYc);
                  // restrained foliage tones, green on green, no pale/white
                  const deep = leafDk;
                  const mid = leafBase;
                  const litTone = lerpHex(leafBase, leafLt, 0.7);   // modest top-light, not near-white
                  return (
                    <g>
                      {/* 1) SOLID silhouette base (crisp, fully opaque), fuses
                            the clumps into one shape with no gaps and no blur. */}
                      <g>
                        {pts.filter((p) => p.j % 2 === 0).map((p, n) => (
                          <circle key={n} cx={p.px} cy={p.py} r={p.r * 1.55} fill={deep} />
                        ))}
                      </g>
                      {/* 2) overlapping leaf CLUMPS on top, crisp solid ovals,
                            dense enough to read as foliage, shaded by height
                            (higher in the crown = a touch lighter). */}
                      {pts.map((p, n) => {
                        const lf = clamp01((botYc - p.py) / spanYc);     // 1 top .. 0 base
                        const tone = p.j % 4 === 0 ? deep
                                    : p.j % 3 === 0 ? lerpHex(deep, mid, 0.6)
                                    : lerpHex(mid, litTone, lf * 0.8);
                        return (
                          <ellipse key={n} cx={p.px} cy={p.py} rx={p.r} ry={p.r * 1.08} fill={tone} />
                        );
                      })}
                      {/* 3) a few small lit accents ONLY on the upper crown, in a
                            modest green (not white) so it reads as sun on leaves
                            rather than a glow. */}
                      {pts.filter((p) => (botYc - p.py) / spanYc > 0.55 && p.j % 4 === 0).map((p, n) => (
                        <ellipse key={n} cx={p.px - p.r * 0.22} cy={p.py - p.r * 0.3}
                          rx={p.r * 0.5} ry={p.r * 0.42} fill={litTone} opacity="0.55" />
                      ))}
                    </g>
                  );
                })()}

                {/* fruit ripens LAST, only after the whole canopy has finished
                    growing. Apples are sized and shaded individually, grow in
                    small clusters near branch tips, and several are partly
                    tucked BEHIND leaf tufts so they read as nestled in the
                    foliage rather than stuck flat on the front. */}
                {heroFruit > 0.01 && (() => {
                  // choose outer branch tips spread evenly across the whole
                  // crown (sorted by x, sampled at intervals) so apples aren't
                  // all bunched on one side
                  const tips = segs.filter((s) => s.depth >= 3).slice().sort((a, b) => a.x1 - b.x1);
                  const want = Math.min(9, tips.length);
                  const bearers = [];
                  for (let k = 0; k < want; k++) {
                    const idx = Math.round(k * (tips.length - 1) / Math.max(1, want - 1));
                    // small deterministic skip so they're not on a perfect grid
                    const t = tips[Math.min(tips.length - 1, idx + (rand(k + 33) > 0.6 ? 1 : 0))];
                    if (t && !bearers.includes(t)) bearers.push(t);
                  }
                  // build individual apples (some branches carry a little cluster)
                  const apples = [];
                  bearers.forEach((s, bi) => {
                    const cluster = 1 + (rand(bi + 130) > 0.62 ? 1 : 0) + (rand(bi + 211) > 0.85 ? 1 : 0);
                    for (let c = 0; c < cluster; c++) {
                      const jx = (rand(bi * 4 + c + 300) - 0.5) * 5.0;
                      const jy = (rand(bi * 4 + c + 410) - 0.5) * 4.0 + 1.5;   // tend to hang slightly down
                      const ar = 1.7 + rand(bi * 3 + c + 70) * 1.3;            // varied size 1.7..3.0
                      const ord = bi * 0.6 + c * 0.3;                          // ripen order
                      // ~45% of apples are partly tucked behind a leaf tuft
                      const tucked = rand(bi * 5 + c + 500) > 0.55;
                      apples.push({ x: s.x1 + jx, y: s.y1 + jy, r: ar, ord, tucked, key: bi * 4 + c });
                    }
                  });
                  const maxOrd = apples.reduce((m, a) => Math.max(m, a.ord), 0.001);
                  const appleBody = C.fruit;
                  const appleDk = shade(C.fruit, -0.28);
                  const appleHi = "#e89a82";
                  const leafOcc = lerpHex(leafBase, leafDk, 0.4);   // tuft tone for occluders
                  return (
                    <g opacity={Math.min(1, heroFruit * 2.2)}>
                      {apples.map((a) => {
                        const ft = clamp01((heroFruit - (a.ord / maxOrd) * 0.5) / 0.45);
                        if (ft <= 0.01) return null;
                        const r = a.r * ft;
                        return (
                          <g key={a.key} transform={`translate(${a.x} ${a.y})`}>
                            {/* tiny stem up into the branch */}
                            <line x1="0" y1={-r * 0.9} x2={r * 0.18} y2={-r * 1.5} stroke="#5e4630" strokeWidth="0.5" strokeLinecap="round" opacity={ft} />
                            {/* apple body with a shaded lower-right and lit upper-left */}
                            <circle r={r} fill={appleBody} />
                            <path d={`M${r * 0.95} ${-r * 0.2} A${r} ${r} 0 0 1 ${-r * 0.2} ${r * 0.95} A${r * 0.9} ${r * 0.9} 0 0 0 ${r * 0.95} ${-r * 0.2} Z`}
                              fill={appleDk} opacity="0.55" />
                            <ellipse cx={-r * 0.32} cy={-r * 0.34} rx={r * 0.34} ry={r * 0.26} fill={appleHi} opacity="0.7" />
                            {/* partial occlusion: a crisp leaf tuft drawn OVER
                                part of the apple so it looks nestled into the
                                foliage (no blur, to avoid any glow) */}
                            {a.tucked && (
                              <g>
                                <ellipse cx={-r * 0.5} cy={-r * 0.75} rx={r * 1.05} ry={r * 0.8} fill={leafOcc} transform={`rotate(${-18 + (a.key % 3) * 12})`} />
                                <ellipse cx={-r * 0.1} cy={-r * 0.95} rx={r * 0.7} ry={r * 0.55} fill={lerpHex(leafOcc, leafLt, 0.4)} />
                              </g>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })()}

                {/* falling leaves once the tree is leafed, while the world is alive */}
                {alive && overallLeaf > 0.5 && (
                  <g>
                    {[0, 1, 2].map((i) => (
                      <path key={i} d="M0 0 q3 -2 4 1 q-1 3 -4 -1 Z" fill={leafLt}
                        transform={`translate(${-18 + i * 20} -58)`} opacity="0.8"
                        style={{ animation: `leafFall ${5 + i * 1.5}s linear infinite`, animationDelay: `${i * 1.8}s` }} />
                    ))}
                  </g>
                )}
              </g>
            );
          })()}

          {/* ── FARMLAND: a couple of small fields beside the windmill, on the
              same mid-ground line so they sit in proportion with it (and well
              behind the hero tree). Builds across stages 7-9: tilled soil first,
              then shoots, then mature crops (wheat, corn). Kept small & sparse. */}
          {farmTillIn > 0.01 && (() => {
            // Two compact plots flanking the windmill (windmill base ≈ x108, y182).
            // Small footprints + shallow depth keep them scaled to the windmill.
            const PLOTS = [
              { x: 62,  y: 187, w: 24, crop: "wheat" },   // left of the windmill
              { x: 132, y: 187, w: 26, crop: "corn"  },   // right of the windmill
            ];
            const N = PLOTS.length;
            const skew = 5;            // horizontal skew of the far edge (perspective)
            const depthH = 7;          // shallow depth (small, distant field)
            const soil = lerpHex("#8f6840", "#835f3a", mood);
            const soilDk = lerpHex("#6b4d31", "#5f4429", mood);
            const soilLt = lerpHex("#a37b4f", "#956f44", mood);
            // crop color ramps (sprout green → mature), warmed slightly by mood
            const cropMature = {
              wheat:  lerpHex("#c9a648", "#e0bd54", mood),
              corn:   lerpHex("#6f9542", "#86b052", mood),
              greens: lerpHex("#54772f", "#69913f", mood),
            };
            const sproutC = lerpHex("#71874b", "#83975a", mood);
            return (
              <g>
                {PLOTS.map((p, pi) => {
                  const till = itemIn(pi, N, farmTillIn);       // plot tilled in
                  if (till <= 0.01) return null;
                  const sprout = itemIn(pi, N, farmSproutIn);    // shoots emerge
                  const crop = itemIn(pi, N, farmCropIn);        // crop matures
                  // plot corners (parallelogram: top edge shifted right by skew)
                  const x0 = p.x, x1 = p.x + p.w;
                  const yF = p.y, yB = p.y - depthH;             // front / back edge y
                  const soilPts = `${x0} ${yF} ${x1} ${yF} ${x1 + skew} ${yB} ${x0 + skew} ${yB}`;
                  // furrow rows running front→back across the plot — packed
                  // densely so each field reads as a full, lush crop.
                  const rows = Math.max(6, Math.round(p.w / 3.4));
                  const matureC = cropMature[p.crop];
                  return (
                    <g key={"farm" + pi} opacity={0.7 + farmTillIn * 0.3}>
                      {/* tilled soil bed */}
                      <polygon points={soilPts} fill={soil} opacity={Math.min(1, till * 1.4)} />
                      {/* darker far edge + lighter near edge for a tilled, banked look */}
                      <polygon
                        points={`${x0 + skew} ${yB} ${x1 + skew} ${yB} ${x1 + skew} ${yB + 1} ${x0 + skew} ${yB + 1}`}
                        fill={soilDk} opacity={Math.min(1, till * 1.2) * 0.8} />
                      <polygon
                        points={`${x0} ${yF} ${x1} ${yF} ${x1} ${yF + 1.2} ${x0} ${yF + 1.2}`}
                        fill={soilLt} opacity={Math.min(1, till * 1.2) * 0.6} />
                      {/* furrows + whatever is growing in them */}
                      {Array.from({ length: rows }).map((_, r) => {
                        const fx = r / (rows - 1);                 // 0..1 across width
                        const rx0 = x0 + fx * p.w;
                        const rx1 = rx0 + skew;
                        // furrow ridge line (tilled texture)
                        const furrow = (
                          <line key={"row" + r}
                            x1={rx0} y1={yF} x2={rx1} y2={yB}
                            stroke={r % 2 ? soilDk : soilLt}
                            strokeWidth="0.6" opacity={Math.min(1, till * 1.3) * 0.7} />
                        );
                        // growth along the furrow: sprouts → mature crop. Packed
                        // densely (more plants per row) for a full, lush field.
                        const plants = [];
                        if (sprout > 0.02) {
                          const perRow = 4;
                          for (let k = 0; k < perRow; k++) {
                            const tt = (k + 0.5) / perRow;          // pos along furrow
                            const gx = rx0 + (rx1 - rx0) * tt;
                            const gy = yF + (yB - yF) * tt;
                            // each plant grows as the crop matures
                            const baseH = 1.6 + crop * (p.crop === "corn" ? 5 : p.crop === "wheat" ? 3.6 : 2.4);
                            const h = baseH * Math.min(1, sprout * 1.2);
                            if (h < 0.3) continue;
                            // color ripens from sprout-green to the crop's mature tone
                            const col = lerpHex(sproutC, matureC, crop);
                            if (p.crop === "corn") {
                              // leafy stalk with blades + a ripe tip — fuller when grown
                              plants.push(
                                <g key={"p" + r + "_" + k}>
                                  <line x1={gx} y1={gy} x2={gx} y2={gy - h} stroke={col} strokeWidth="0.7" />
                                  {crop > 0.25 && <path d={`M${gx} ${gy - h * 0.55} q${-1.6} ${-0.3} ${-2.1} ${0.9}`} stroke={col} strokeWidth="0.5" fill="none" opacity={Math.min(1, (crop - 0.25) * 2.5) * 0.9} />}
                                  {crop > 0.35 && <path d={`M${gx} ${gy - h * 0.4} q${1.6} ${-0.3} ${2.1} ${0.9}`} stroke={col} strokeWidth="0.5" fill="none" opacity={Math.min(1, (crop - 0.35) * 2.5) * 0.9} />}
                                  {crop > 0.5 && <ellipse cx={gx} cy={gy - h} rx="0.6" ry="1.2" fill={lerpHex(col, "#e7cf6e", 0.5)} opacity={Math.min(1, (crop - 0.5) * 2)} />}
                                </g>
                              );
                            } else if (p.crop === "wheat") {
                              // slender stalk topped by a plump golden head when ripe
                              plants.push(
                                <g key={"p" + r + "_" + k}>
                                  <line x1={gx} y1={gy} x2={gx + 0.3} y2={gy - h} stroke={col} strokeWidth="0.5" />
                                  {crop > 0.4 && <ellipse cx={gx + 0.3} cy={gy - h} rx="0.6" ry="1.3" fill={lerpHex("#cdae5a", "#e3c768", crop)} opacity={Math.min(1, (crop - 0.4) * 2)} />}
                                </g>
                              );
                            } else {
                              // leafy greens: rounded clump that fills out
                              plants.push(
                                <ellipse key={"p" + r + "_" + k}
                                  cx={gx} cy={gy - h * 0.4} rx={0.8 + crop * 1.1} ry={0.7 + crop * 0.8}
                                  fill={col} opacity="0.9" />
                              );
                            }
                          }
                        }
                        return <g key={"rg" + r}>{furrow}{plants}</g>;
                      })}
                    </g>
                  );
                })}
              </g>
            );
          })()}

          {/* ── GROVE TREES: spread across TWO tiers (near + middleground). Each
               develops like the hero tree in miniature: a sprout, then a woody
               trunk, then branches extend, then leaves bud on the branches and
               the crown grows bushier. Placed to avoid houses and features. ── */}
          {(groveIn > 0.01 || extraGroves > 0 || figuresIn > 0.01 || showTownFromTokens) && (() => {
            const { trees, nearN, midN } = groveTrees;  // shared placement

            // Build a combined depth list of trees AND midground people, then
            // sort by ground line (y) and render back-to-front so trees and
            // people occlude each other correctly. This is what keeps people
            // from showing through tree canopies.
            const layered = [];

            trees.forEach((tr, idx) => {
              // token-added trees (seed >= 70) appear fully grown; planned trees
              // stagger across the grove window by a stable per-tree order so the
              // staggering doesn't depend on the back-to-front sort.
              const isToken = tr.seed >= 70;
              const order = tr.tier === "mid" ? (tr.seed - 40) : tr.seed; // 0..~9
              const L = isToken ? 1 : itemIn(order, nearN + midN, groveIn);
              if (L <= 0.01) return null;

              // ── ordered phases (mirror the hero tree) ──
              const sproutT = phase(L, 0, 0.18);
              const branchT = phase(L, 0.4, 0.66);
              const leafT = phase(L, 0.55, 1);       // leaves bud then fill (bushier)
              const stemColBase = lerpHex(lerpHex("#8aa75c", "#6f9043", mood), C.trunk, phase(L, 0.12, 0.5));

              // ── PER-TREE VARIATION (deterministic from seed) ──
              const S = tr.seed;
              const species = ["round", "tall", "spread", "pine", "bushy"][Math.floor(rand(S + 1) * 5)];
              const dark = rand(S + 9) > 0.5;
              // slight foliage tone variety per tree
              const foliageMain = dark ? leafDk : leafBase;
              const foliageAlt = rand(S + 2) > 0.5 ? leafBase : leafLt;
              const hasFruit = species !== "pine" && rand(S + 4) > 0.62;
              const fruitCol = rand(S + 5) > 0.5 ? C.fruit : "#d99a3c"; // red or amber fruit
              const trunkTone = lerpHex(stemColBase, "#6e4f34", rand(S + 6) * 0.5);

              // species-driven trunk height, branch set, and crown.
              // Crowns are built TALLER THAN WIDE and the leaf clumps sit at the
              // tips of real branches, so trees read as trees, not fat blobs.
              // `crownH`/`crownW` give the overall foliage mass ellipse (h > w).
              let fullTh, branches, crownW, crownH, clumps, pineTiers = null;
              const r1 = rand(S + 11), r2 = rand(S + 12), r3 = rand(S + 13);
              const flip = r3 > 0.5 ? -1 : 1;
              if (species === "tall") {
                fullTh = (tr.tier === "near" ? 60 : 46) * (0.9 + r1 * 0.2);
                branches = [
                  { sx: -1, by: -0.66, len: 8, rise: -12 },
                  { sx: 1,  by: -0.78, len: 7, rise: -13 },
                  { sx: -1, by: -0.9, len: 6, rise: -11 },
                ];
                crownW = 11; crownH = 20;        // slim and tall
                clumps = [[0,-1.0,7],[-5,-0.86,6],[5,-0.9,6],[0,-1.18,6],[-3,-1.06,5],[3,-1.1,5]];
              } else if (species === "spread") {
                fullTh = (tr.tier === "near" ? 46 : 36) * (0.9 + r1 * 0.2);
                branches = [
                  { sx: -1, by: -0.55, len: 16, rise: -6 },
                  { sx: 1,  by: -0.66, len: 15, rise: -7 },
                  { sx: -1, by: -0.8, len: 11, rise: -9 },
                  { sx: 1,  by: -0.88, len: 10, rise: -8 },
                ];
                crownW = 17; crownH = 17;        // broad but balanced (rounded)
                clumps = [[-13,-0.66,6],[13,-0.72,6],[-7,-0.92,7],[7,-0.88,7],[0,-1.04,7],[0,-0.78,7]];
              } else if (species === "pine") {
                fullTh = (tr.tier === "near" ? 60 : 48) * (0.9 + r1 * 0.2);
                branches = [];
                crownW = 0; crownH = 0; clumps = [];
                pineTiers = 5 + Math.floor(r2 * 2); // 5-6 slim tiers
              } else if (species === "bushy") {
                fullTh = (tr.tier === "near" ? 34 : 27) * (0.9 + r1 * 0.2);
                branches = [
                  { sx: -1, by: -0.5, len: 10, rise: -7 },
                  { sx: 1,  by: -0.66, len: 9, rise: -8 },
                  { sx: -1, by: -0.8, len: 7, rise: -6 },
                ];
                crownW = 15; crownH = 18;        // full but still taller than wide
                clumps = [[-9,-0.62,7],[9,-0.68,7],[-4,-0.9,8],[5,-0.86,7],[0,-1.06,7],[0,-0.74,8]];
              } else { // round (default broadleaf)
                fullTh = (tr.tier === "near" ? 54 : 42) * (0.9 + r1 * 0.2);
                branches = [
                  { sx: -1 * flip, by: -0.58, len: 12, rise: -10 },
                  { sx: 1 * flip,  by: -0.7, len: 11, rise: -11 },
                  { sx: -1 * flip, by: -0.84, len: 9, rise: -9 },
                ];
                crownW = 14; crownH = 19;        // egg-shaped, taller than wide
                clumps = [[-10*flip,-0.66,6],[9*flip,-0.72,6],[-5,-0.9,7],[5,-0.86,7],[0,-1.04,7],[0,-0.78,6]];
              }
              const trunkT = phase(L, 0.12, 0.5);
              const th = fullTh * trunkT;

              layered.push({ y: tr.y, key: "tree" + idx, node: (
                <g transform={`translate(${tr.x} ${tr.y}) scale(${tr.sc})`}
                   opacity={(tr.tier === "mid" ? 0.82 : 1) * Math.min(1, L * 4)}>
                  <ellipse cx="1" cy="1" rx={3 + trunkT * 11} ry="2.6" fill="#000" opacity="0.1" />

                  {/* sprout: tiny shoot before the trunk takes over */}
                  {sproutT > 0.01 && trunkT < 0.3 && (
                    <path d={`M0 0 Q-0.5 ${-5 * sproutT} 0 ${-9 * sproutT}`} stroke={lerpHex("#9bbf6a", leafLt, mood)}
                      strokeWidth="1.4" fill="none" strokeLinecap="round" />
                  )}

                  {/* trunk: tapered, rises and turns woody (tone varies per tree) */}
                  {trunkT > 0.01 && (
                    <path d={`M-2.2 0 C-2.6 ${-th * 0.45} -1.8 ${-th * 0.78} -1.6 ${-th} L1.6 ${-th} C1.8 ${-th * 0.78} 2.6 ${-th * 0.45} 2.2 0 Z`} fill={trunkTone} />
                  )}

                  {/* CONIFER: a tall narrow cone of stacked tiers */}
                  {species === "pine" && leafT > 0.01 && (
                    <g>
                      {Array.from({ length: pineTiers }).map((_, ti) => {
                        const tt = clamp01((leafT - ti * 0.1) / 0.5);
                        if (tt <= 0.01) return null;
                        const frac = ti / (pineTiers - 1);     // 0 bottom .. 1 top
                        const cy = -th * (0.4 + frac * 0.66);
                        const wdt = (12 - frac * 9) * tt;       // wide base → narrow top
                        const ht = (14 - frac * 4) * tt;
                        return (
                          <g key={ti}>
                            <path d={`M0 ${cy - ht} L${wdt} ${cy} L${-wdt} ${cy} Z`} fill={ti % 2 ? foliageMain : foliageAlt} />
                            <path d={`M0 ${cy - ht} L${wdt * 0.45} ${cy - ht * 0.25} L${-wdt * 0.45} ${cy - ht * 0.25} Z`} fill={leafLt} opacity="0.45" />
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* branches extend pair by pair (non-conifer) */}
                  {species !== "pine" && branchT > 0.01 && branches.map((b, bi) => {
                    const bt = clamp01((branchT - bi * 0.12) / 0.5);
                    if (bt <= 0.01) return null;
                    const by = th * b.by;                    // fractional → absolute
                    const ex = b.sx * b.len * bt, ey = by + b.rise * bt;
                    return (
                      <path key={bi} d={`M0 ${by} Q${ex * 0.5} ${by + b.rise * 0.4 * bt} ${ex} ${ey}`}
                        stroke={trunkTone} strokeWidth={1.7 - bi * 0.2} fill="none" strokeLinecap="round" />
                    );
                  })}

                  {/* leaves: a tall canopy mass (taller than wide) built from
                      small leaf clumps layered on top, growing from the branch
                      tips upward so it reads as foliage on branches, not a blob. */}
                  {species !== "pine" && leafT > 0.01 && (() => {
                    const grow = leafT;
                    // canopy centre sits above the upper trunk
                    const ccx = 0, ccy = -th * 0.92;
                    const cw = crownW * grow, ch = crownH * grow;
                    return (
                      <g>
                        {/* shaded base mass (vertical ellipse) */}
                        <ellipse cx={ccx} cy={ccy} rx={cw} ry={ch} fill={foliageMain} />
                        {/* small leaf clumps build texture and the tall silhouette */}
                        {clumps.map((cl, ci) => {
                          const ct = clamp01((leafT - ci * 0.08) / 0.5);
                          if (ct <= 0.01) return null;
                          const lx = cl[0] * grow;
                          const ly = th * cl[1];
                          const lr = cl[2] * ct;
                          const lit = ci % 2 === 0;
                          return (
                            <g key={ci} transform={`translate(${lx} ${ly})`}>
                              {/* leaf clump: a slightly vertical rounded mass */}
                              <ellipse rx={lr} ry={lr * 1.15} fill={lit ? foliageAlt : foliageMain} />
                              <ellipse cx={-lr * 0.25} cy={-lr * 0.3} rx={lr * 0.55} ry={lr * 0.6} fill={leafLt} opacity="0.7" />
                            </g>
                          );
                        })}
                        {/* highlight side of the whole canopy */}
                        <ellipse cx={ccx - cw * 0.3} cy={ccy - ch * 0.25} rx={cw * 0.5} ry={ch * 0.55}
                          fill={leafLt} opacity={0.35 * grow} />
                        {/* a couple of dappled light specks */}
                        <circle cx={-cw * 0.2} cy={ccy - ch * 0.4} r="1.4" fill={lerpHex("#a7b388", "#dfe9b8", mood)} opacity={0.55 * grow} />
                      </g>
                    );
                  })()}

                  {/* fruit ripens last on some trees, nestled INTO the lower
                      leaf clumps. Fruit positions are derived from the same
                      clump coordinates as the foliage (same `grow` x-scaling and
                      `th*by` y), then tucked a touch toward the clump centre, so
                      each fruit sits inside its leaf mass instead of drifting
                      out below it. Radius scales with the clump so small trees
                      get small fruit. */}
                  {hasFruit && leafT > 0.7 && (() => {
                    const fop = clamp01((leafT - 0.7) / 0.3);
                    // use the lower clumps (they read as the fruit-bearing boughs)
                    const fruitClumps = clumps.slice(0, 4);
                    return (
                      <g opacity={fop}>
                        {fruitClumps.map((cl, fi) => {
                          // match the foliage clump's own placement, then nestle
                          // slightly down-and-in so the fruit hangs within leaves
                          const cx = cl[0] * leafT;
                          const cy = th * cl[1] + cl[2] * 0.35;   // a touch below clump centre, scaled to clump size
                          const fr = Math.max(1.1, cl[2] * 0.26); // fruit sized to its clump
                          return (
                            <g key={fi} transform={`translate(${cx} ${cy})`}>
                              <circle r={fr} fill={fruitCol} />
                              <circle cx={-fr * 0.3} cy={-fr * 0.3} r={fr * 0.4} fill="#ffffff" opacity="0.25" />
                            </g>
                          );
                        })}
                      </g>
                    );
                  })()}

                  {/* a dappled-light speck on leafy trees */}
                  {species !== "pine" && leafT > 0.6 && (
                    <circle cx={-3} cy={-th * 0.85} r="1.4" fill={lerpHex("#a7b388", "#dfe9b8", mood)} opacity="0.6" />
                  )}
                </g>
              ) });
            });

            // ── MIDGROUND PEOPLE: merged into the same depth list as the trees
            //    so they sort by ground line and occlude correctly. They appear
            //    with the figures stage; size already encodes depth. ──
            if (figuresIn > 0.01 || showTownFromTokens) {
              const shirtsM = ["#8a6a4a", "#5f6b80", "#6f6552", "#7d5c54", "#5a6249", "#6f5a72", "#7a6a48", "#566049"];
              const pantsM = ["#4f5847", "#46505c", "#5e503e", "#534336", "#4a4434"];
              const skM = ["#bd9a72", "#ad7f56", "#c8a87e", "#a07350"];
              const pk = (a, n) => a[Math.abs(Math.round(n)) % a.length];
              const wv = (key) =>
                key === "fig" ? Math.max(figuresIn, showTownFromTokens ? 1 : 0)
                : key === "ham" ? Math.max(hamletIn, showTownFromTokens ? 1 : 0)
                : Math.max(villageIn, showTownFromTokens ? 1 : 0);
              midPeople.forEach((p, i) => {
                const w = wv(p.win);
                if (w <= 0.02) return;
                const local = clamp01((w - (p.seed % 5) * 0.05) * 1.6);
                if (local <= 0.02) return;
                // farther people are hazier/dimmer; tie haze to depth (scale)
                const haze = clamp01((p.sc - 0.30) / 0.32);     // 0 far .. 1 near
                const op = (0.66 + haze * 0.2) * local;
                layered.push({ y: p.y, key: "mp" + i, node: (
                  <g transform={`translate(${p.x} ${p.y}) scale(${p.sc})`} opacity={op}>
                    <Villager activity={p.act} skin={pk(skM, p.seed)} shirt={pk(shirtsM, p.seed + 1)}
                      pants={pk(pantsM, p.seed + 2)} seed={p.seed} running={alive} mood={mood}
                      facing={p.face} strollPx={p.stroll} dur={p.dur} />
                  </g>
                ) });
              });
            }

            // sort back-to-front by ground line and render the combined list
            layered.sort((a, b) => a.y - b.y);
            return layered.map((it) => <g key={it.key}>{it.node}</g>);
          })()}

          {/* ── deer fades + steps in ── */}
          {/* A standing deer in three-quarter view facing right. Built in
               depth order: far pair of legs (darker) → body volume (haunch,
               barrel, chest) → near pair of legs → neck → head with ear and
               branched antlers → tail. Coat tones track the scene mood so it
               warms with the rest of the world. Gentle idle motion (ear flick,
               tail swish, head dip) plays only while focusing. */}
          {deerIn > 0.01 && (() => {
            const coat  = lerpHex("#9a7350", "#b08a5f", mood);   // main body
            const coatLt = lerpHex("#ad8763", "#c39c70", mood);  // lit upper / highlights
            const coatDk = lerpHex("#7c5a3c", "#8a6845", mood);  // far side / shaded legs
            const belly = lerpHex("#c8b394", "#dcc7a3", mood);   // pale underside
            const hoof  = "#4b3a28";
            const antler = lerpHex("#cdbfa3", "#ddd0b3", mood);
            const idle = alive;
            return (
              <g transform={`translate(${299 - (1 - deerIn) * 12} 214) scale(0.7)`} opacity={deerIn * 0.97}>
                {/* ground contact shadow */}
                <ellipse cx="0" cy="9.5" rx="15" ry="2.6" fill="#000" opacity="0.12" />
                {/* a tuft of grass in front where the muzzle dips to graze */}
                <g opacity={0.9}>
                  {[20, 22.5, 24.5, 26.5].map((gx, j) => (
                    <path key={j} d={`M${gx} 5 q${(j % 2 ? 1 : -1) * 1.4} -4 ${(j % 2 ? 2 : -1.6)} -6.5`}
                      fill="none" stroke={lerpHex("#6f7d5a", "#7f9d5c", mood)} strokeWidth="1" strokeLinecap="round" />
                  ))}
                </g>

                {/* ── FAR legs (drawn first, darker, slightly inset for depth) ── */}
                {/* far hind */}
                <path d="M-9.5 -7 q-1.2 5 -1 9.2" stroke={coatDk} strokeWidth="2.4" fill="none" strokeLinecap="round" />
                <rect x="-11.4" y="1.8" width="1.8" height="1.7" rx="0.5" fill={hoof} />
                {/* far front */}
                <path d="M7.5 -6.5 q1 5 0.8 9" stroke={coatDk} strokeWidth="2.4" fill="none" strokeLinecap="round" />
                <rect x="7.0" y="2.0" width="1.8" height="1.7" rx="0.5" fill={hoof} />

                {/* ── BODY VOLUME ── */}
                {/* haunch (rear), a rounded mass */}
                <ellipse cx="-7.5" cy="-8.5" rx="6.2" ry="5.6" fill={coat} />
                {/* barrel / midsection */}
                <path d="M-11 -8.2
                         q3 -5.4 9 -5.6
                         q6 -0.2 9.4 1.4
                         q2.4 1.2 2.2 4.2
                         q-0.3 3.6 -3.4 4.6
                         q-7.5 2.2 -14 0.4
                         q-3.6 -1.2 -3.2 -5.4 Z"
                      fill={coat} />
                {/* lit top line along the back */}
                <path d="M-11.5 -9 q5 -4.4 11 -4.6 q6 -0.2 9.6 1.3"
                      fill="none" stroke={coatLt} strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
                {/* pale belly */}
                <path d="M-9 -1.8 q6 2.4 14 0.6 q-1 1.8 -4 2 q-5 0.4 -8.5 -0.6 q-1.4 -0.5 -1.5 -2 Z"
                      fill={belly} opacity="0.85" />
                {/* chest swell at the front */}
                <ellipse cx="8.2" cy="-5.4" rx="4.2" ry="5" fill={coat} />
                <ellipse cx="9" cy="-6.4" rx="2.4" ry="3" fill={coatLt} opacity="0.7" />

                {/* ── NEAR legs (lighter, in front of the body) ── */}
                {/* near hind */}
                <g style={idle ? { transformBox: "fill-box", transformOrigin: "top center", animation: "deerLegTwitch 6s ease-in-out infinite" } : undefined}>
                  <path d="M-7 -6 q-1.6 6 -1.4 11.4" stroke={coat} strokeWidth="2.9" fill="none" strokeLinecap="round" />
                  <path d="M-7 -6 q-1.6 6 -1.4 11.4" stroke={coatLt} strokeWidth="1" fill="none" strokeLinecap="round" opacity="0.5" />
                  <rect x="-9.6" y="4.6" width="2.2" height="2" rx="0.5" fill={hoof} />
                </g>
                {/* near front */}
                <g>
                  <path d="M9.4 -5.4 q1.3 6 1.1 10.9" stroke={coat} strokeWidth="2.9" fill="none" strokeLinecap="round" />
                  <path d="M9.4 -5.4 q1.3 6 1.1 10.9" stroke={coatLt} strokeWidth="1" fill="none" strokeLinecap="round" opacity="0.5" />
                  <rect x="9.6" y="4.3" width="2.2" height="2" rx="0.5" fill={hoof} />
                </g>

                {/* ── TAIL ── */}
                <g style={idle ? { transformBox: "fill-box", transformOrigin: "top right", animation: "deerTail 3.4s ease-in-out infinite" } : undefined}>
                  <path d="M-12.6 -9 q-3 1 -3.4 4.2 q1.8 -1.4 3.6 -1.6 Z" fill={coat} />
                  <path d="M-12.6 -9 q-2.4 0.8 -3 3" fill="none" stroke={belly} strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
                </g>

                {/* ── NECK + HEAD (dips down to graze and chew) ── */}
                <g style={idle ? { transformBox: "fill-box", transformOrigin: "bottom left", animation: "deerGraze 9s ease-in-out infinite" } : undefined}>
                  {/* neck */}
                  <path d="M9.4 -8.4 q4 -2.6 6.6 -7.2 q1.4 -2.4 3.4 -2.6 q1.8 1 0.8 3.4 q-2.2 5.4 -7 8.8 Z"
                        fill={coat} />
                  <path d="M10 -9 q4 -2.6 6.4 -7" fill="none" stroke={coatLt} strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
                  {/* head: muzzle wedge */}
                  <path d="M16.6 -17.4 q3.4 -1.2 6 0.4 q1.8 1.2 1.4 3 q-0.4 1.8 -2.8 2.2 q-3 0.4 -5.4 -1.2 q-1.6 -1.4 -1.2 -2.8 q0.4 -1.2 2 -1.6 Z"
                        fill={coat} />
                  {/* lit cheek */}
                  <path d="M17.2 -17 q2.6 -0.9 4.8 0.2" fill="none" stroke={coatLt} strokeWidth="1.2" strokeLinecap="round" opacity="0.75" />
                  {/* nose */}
                  <circle cx="23.8" cy="-13.6" r="1.1" fill="#3a2b1d" />
                  {/* eye */}
                  <circle cx="19.4" cy="-15.4" r="0.95" fill="#2a1f14" />
                  <circle cx="19.1" cy="-15.7" r="0.3" fill="#fff" opacity="0.85" />

                  {/* ear (flicks while focusing) */}
                  <g style={idle ? { transformBox: "fill-box", transformOrigin: "bottom left", animation: "deerEar 4.5s ease-in-out infinite" } : undefined}>
                    <path d="M15.4 -17.8 q-2.6 -2.6 -2 -5.6 q2.4 1.4 3.6 4.4 Z" fill={coatDk} />
                    <path d="M15.4 -18.2 q-1.6 -2 -1.4 -4 q1.4 1 2.2 3 Z" fill={belly} opacity="0.7" />
                  </g>

                  {/* ── ANTLERS: a forked beam on each side ── */}
                  {/* near (right) antler */}
                  <path d="M18.4 -18.6 q1.6 -4 1.2 -7.2"
                        fill="none" stroke={antler} strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M18.9 -22.2 q1.8 -1.4 3.4 -1.2 M19.3 -24.6 q1.4 -1.6 2.6 -1.8 M19.6 -25.8 q-0.8 -2 -2.2 -3"
                        fill="none" stroke={antler} strokeWidth="1.2" strokeLinecap="round" />
                  {/* far (left) antler, shaded + slightly behind */}
                  <path d="M16.6 -18.8 q-0.6 -3.8 -1.6 -6.6"
                        fill="none" stroke={shade(antler, -0.18)} strokeWidth="1.3" strokeLinecap="round" />
                  <path d="M15.6 -22.4 q-1.6 -1.4 -3 -1.4 M15.1 -24.2 q-1.2 -1.6 -2.4 -1.8"
                        fill="none" stroke={shade(antler, -0.18)} strokeWidth="1.05" strokeLinecap="round" />
                </g>
              </g>
            );
          })()}

          {/* ── birds: flapping flock flies across ── */}
          {/* ── birds: a small flock in loose V-formation flies across the sky,
               each flapping its wings, looping smoothly. Only while focusing. ── */}
          {birdsIn > 0.01 && alive && (
            <g opacity={birdsIn} style={{ animation: "birdFly 26s linear infinite" }}>
              {/* formation offsets (x, y, size, flap phase) */}
              {[
                [0, 0, 1, 0],
                [-12, 6, 0.85, 0.25],
                [12, 6, 0.85, 0.4],
                [-22, 12, 0.7, 0.15],
                [22, 11, 0.72, 0.55],
              ].map(([ox, oy, s, ph], i) => (
                <g key={i} transform={`translate(${20 + ox} ${70 + oy}) scale(${s})`}>
                  {/* each wing flaps by scaling vertically around the body centre */}
                  <g style={{ animation: `flap ${0.9 + i * 0.08}s ease-in-out infinite`,
                              animationDelay: `${ph}s`, transformBox: "fill-box", transformOrigin: "center" }}>
                    <path d="M-5 0 Q-2 -3.2 0 0 Q2 -3.2 5 0" fill="none"
                      stroke={C.inkSoft} strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
                  </g>
                </g>
              ))}
            </g>
          )}

          {/* ── PATH + LAMPS (flat ground decals, drawn first so people and
               buildings sit on top of them) ── */}
          {(hamletIn > 0.01 || showTownFromTokens) && (() => {
            const th2 = showTownFromTokens ? 1 : hamletIn;
            const pathT = phase(th2, 0, 0.6);
            return (
              <g>
                {pathT > 0.01 && (
                  <path
                    d="M146 232 Q220 226 300 232 T392 230"
                    fill="none" stroke={pathStroke(mood)} strokeWidth="6" strokeLinecap="round"
                    opacity={0.55 * pathT} strokeDasharray="260" strokeDashoffset={260 * (1 - pathT)} />
                )}
                <g transform="translate(192 233)"><Lamp t={phase(th2, 0.4, 1)} running={alive} mood={mood} /></g>
                <g transform="translate(348 232)"><Lamp t={phase(th2, 0.5, 1)} running={alive} mood={mood} /></g>
              </g>
            );
          })()}

          {/* ── NEAR-GROUND DEPTH PASS: foreground houses, the well, and the
               near villagers are all sorted together by their ground line
               (baseY) and drawn back-to-front. This guarantees a person in
               FRONT of a house draws over it, while a person behind it stays
               behind, and the same for the well. No more weird overlaps. ── */}
          {(figuresIn > 0.01 || townIn > 0.01 || extraFigures > 0 || showTownFromTokens) && (() => {
            const shirts = ["#9a5f3c", "#5d6b8a", "#7a6e5a", "#8a5a52", "#566145", "#9c7a3c", "#6f5a7d"];
            const pantsC = ["#566145", "#4a4f5c", "#6b5a42", "#5a4636", "#454b3e"];
            const sk = ["#caa478", "#b98a5e", "#d8b48a", "#a87a52"];
            const pick = (arr, n) => arr[Math.abs(Math.round(n)) % arr.length];
            const winVal = (key) =>
              key === "fig" ? Math.max(figuresIn, showTownFromTokens ? 1 : 0)
              : key === "ham" ? Math.max(hamletIn, showTownFromTokens ? 1 : 0)
              : Math.max(villageIn, showTownFromTokens ? 1 : 0);

            // collect renderable entries, each tagged with a baseY for sorting
            const items = [];

            // foreground houses
            if (townIn > 0.01 || showTownFromTokens) {
              fgHouses.forEach((hp, k) => {
                const t = showTownFromTokens ? 1 : phase(townIn, hp.order || 0, Math.min(1, (hp.order || 0) + 0.3));
                if (t <= 0.01) return;
                const pal = HOUSE_PALETTES[hp.pi % HOUSE_PALETTES.length];
                const h = hp.variant === "townhouse" ? hp.w * 1.7 : hp.variant === "barn" ? hp.w * 0.85 : hp.w * 1.15;
                items.push({
                  baseY: hp.baseY, key: "fg" + k,
                  node: (
                    <g transform={`translate(${hp.x} ${hp.baseY})`}>
                      <House3D w={hp.w} h={h} depth={hp.depth} t={t} palette={pal}
                        variant={hp.variant} glow={lerpHex("#caa15a", "#ffe08a", mood)} running={alive} mood={mood}
                        grass={[leafBase, leafLt, leafDk]} />
                    </g>
                  ),
                });
              });
            }

            // the well (baseY a touch in front of the water-drawer so the rim
            // overlaps the person, who stands behind drawing water)
            if (hamletIn > 0.01 || showTownFromTokens) {
              const tw = showTownFromTokens ? 1 : phase(hamletIn, 0.1, 0.7);
              if (tw > 0.01) {
                items.push({
                  baseY: 219, key: "well",
                  node: <g transform="translate(276 218)"><Well t={tw} mood={mood} /></g>,
                });
              }
            }

            // near villagers
            const roster = [
              { x: 150, y: 224, act: "chat",  face: 1,  win: "fig", s: 0 },
              { x: 162, y: 224, act: "chat",  face: -1, win: "fig", s: 1 },
              { x: 250, y: 226, act: "stand", face: -1, win: "fig", s: 2 },
              { x: 214, y: 230, act: "walk",  face: 1,  win: "fig", s: 3, stroll: 22, dur: 3.2 },
              { x: 270, y: 216, act: "water", face: 1,  win: "ham", s: 4 },
              { x: 218, y: 233, act: "sit",   face: 1,  win: "ham", s: 5, bench: true },
              { x: 232, y: 233, act: "sit",   face: -1, win: "ham", s: 6 },
              { x: 207, y: 228, act: "lean",  face: -1, win: "ham", s: 7 },
              { x: 336, y: 234, act: "walk",  face: -1, win: "ham", s: 8, stroll: 26, dur: 3.6 },
              { x: 16,  y: 222, act: "stand", face: 1,  win: "ham", s: 9 },
              { x: 184, y: 236, act: "lounge",face: 1,  win: "vil", s: 10 },
              { x: 142, y: 234, act: "kite",  face: 1,  win: "vil", s: 11 },
              { x: 356, y: 230, act: "walk",  face: 1,  win: "vil", s: 12, stroll: 22, dur: 4 },
              { x: 244, y: 226, act: "chat",  face: 1,  win: "vil", s: 13 },
              { x: 256, y: 226, act: "chat",  face: -1, win: "vil", s: 14 },
              // around the big tree: a sitter resting at its base (front) and
              // someone standing just to its left side
              { x: 190, y: 215, act: "lean",  face: 1,  win: "ham", s: 15 },
              { x: 176, y: 213, act: "stand", face: 1,  win: "vil", s: 16 },
            ];
            const extraFigs = Array.from({ length: extraFigures }).map((_, i) => ({
              x: 60 + ((i * 83) % 280), y: 228 + (i % 2) * 5, act: "walk",
              face: i % 2 ? 1 : -1, win: "fig", s: 40 + i, stroll: 28, dur: 3.4 + (i % 3) * 0.4, token: true,
            }));
            [...roster, ...extraFigs].forEach((p, i) => {
              const w = p.token ? 1 : winVal(p.win);
              if (w <= 0.02) return;
              const local = p.token ? 1 : clamp01((w - (p.s % 6) * 0.06) * 1.6);
              if (local <= 0.02) return;
              items.push({
                baseY: p.y, key: "v" + i,
                node: (
                  <g transform={`translate(${p.x} ${p.y})`} opacity={local}>
                    {p.bench && <Bench mood={mood} t={local} />}
                    <Villager activity={p.act} skin={pick(sk, p.s)} shirt={pick(shirts, p.s + 1)}
                      pants={pick(pantsC, p.s + 2)} seed={p.s} running={alive} mood={mood}
                      facing={p.face} strollPx={p.stroll || 30} dur={p.dur || 3} />
                  </g>
                ),
              });
            });

            // sort back-to-front by ground line, then render
            items.sort((a, b) => a.baseY - b.baseY);
            return items.map((it) => <g key={it.key}>{it.node}</g>);
          })()}
        </g>

        {/* warm sunlight wash strengthens with mood */}
        <rect x="0" y="0" width="400" height="320" fill="url(#sunGlow)" opacity={0.06 + mood * 0.14} />
        {/* gentle vignette, eases off as it gets sunny */}
        <rect x="0" y="0" width="400" height="320" fill="none" stroke="#000" strokeOpacity={0.08 - mood * 0.05} strokeWidth="40" />
        {/* film grain, stronger early (overcast), lighter when bright */}
        <rect x="0" y="0" width="400" height="320" filter="url(#grain)" opacity={0.5 - mood * 0.2} />
      </g>
    </svg>
  );
}


// Apple's native UI font stack, renders as SF Pro on Apple devices and a
// clean system sans elsewhere. Used everywhere for a native, familiar feel.
const SF = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Segoe UI', Roboto, system-ui, sans-serif";

const S = {
  page: {
    fontFamily: SF, background: C.paper,
    backgroundImage: `radial-gradient(circle at 30% 0%, ${C.skyWarm}55, transparent 60%)`,
    padding: "20px 22px 24px", display: "flex", justifyContent: "center", height: "100vh", width: "100%", color: C.ink,
    WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale",
  },
  app: { width: "100%", maxWidth: 408, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" },
  head: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  brandRow: { display: "flex", alignItems: "center", gap: 9 },
  brandMark: { display: "flex", alignItems: "center" },
  brandName: { fontSize: 20, letterSpacing: -0.5, fontWeight: 700, color: C.ink },

  frame: { position: "relative", borderRadius: 20, overflow: "hidden", border: `1px solid ${C.line}`, boxShadow: "0 1px 2px rgba(43,38,32,0.04), 0 18px 40px rgba(43,38,32,0.10)" },
  svg: { width: "100%", height: "min(44vh, 380px)", minHeight: 220, display: "block" },
  stageMetaRow: { position: "relative", zIndex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7 },
  metaSep: { color: C.inkSoft, opacity: 0.5, fontSize: 12, lineHeight: 1 },
  statusInline: { display: "inline-flex", alignItems: "center", gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: "50%", transition: "background 0.4s" },
  statusText: { fontSize: 12, letterSpacing: 0.2, color: C.inkSoft, fontWeight: 700 },

  titleBlock: { position: "relative", marginTop: 20, textAlign: "center", minHeight: 76 },
  stageGlow: { position: "absolute", top: 34, left: "50%", width: 200, height: 200, marginLeft: -100, marginTop: -100, borderRadius: "50%", background: `radial-gradient(circle, ${C.sage}66, transparent 68%)`, pointerEvents: "none", opacity: 0, zIndex: 0 },
  stageIndex: { position: "relative", zIndex: 1, fontSize: 12, letterSpacing: 0.6, color: C.inkSoft, fontWeight: 700, fontVariantNumeric: "tabular-nums" },
  stageName: { position: "relative", zIndex: 1, fontFamily: SF, fontWeight: 700, fontSize: 29, margin: "5px 0 0", letterSpacing: -0.7, lineHeight: 1.08, color: C.ink },
  stageBlurb: { position: "relative", zIndex: 1, fontSize: 15, color: C.inkSoft, margin: "8px auto 0", maxWidth: 290, lineHeight: 1.45, fontWeight: 400 },

  card: { marginTop: 22, padding: "16px 18px", background: "#fbf8f1", border: `1px solid ${C.line}`, borderRadius: 18 },
  cardRow: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 },
  clock: { display: "flex", flexDirection: "column" },
  clockNum: { fontFamily: SF, fontSize: 34, fontWeight: 700, letterSpacing: -1, lineHeight: 1, fontVariantNumeric: "tabular-nums" },
  clockLabel: { fontSize: 13, letterSpacing: 0, color: C.inkSoft, fontWeight: 500, marginTop: 6 },
  cardRight: { display: "flex", flexDirection: "column", alignItems: "flex-end" },
  progTime: { fontFamily: SF, fontSize: 19, color: C.ink, fontWeight: 700, letterSpacing: -0.4, lineHeight: 1, fontVariantNumeric: "tabular-nums" },
  progTimeLbl: { fontSize: 12.5, color: C.inkSoft, fontWeight: 500, marginTop: 6 },
  track: { height: 8, background: C.line, borderRadius: 99, overflow: "hidden" },
  fill: { height: "100%", background: C.sage, borderRadius: 99 },

  btnGo: { marginTop: 16, width: "100%", padding: "16px", border: "none", borderRadius: 15, background: C.ink, color: C.paper, fontFamily: SF, fontSize: 16.5, fontWeight: 600, letterSpacing: -0.2, cursor: "pointer", transition: "transform 0.15s ease, opacity 0.15s ease" },
  btnRest: { marginTop: 16, width: "100%", padding: "16px", borderRadius: 15, background: "transparent", color: C.ink, border: `1.5px solid ${C.line}`, fontFamily: SF, fontSize: 16.5, fontWeight: 600, letterSpacing: -0.2, cursor: "pointer", transition: "transform 0.15s ease, opacity 0.15s ease, border-color 0.15s" },

  quietLine: { marginTop: "auto", paddingTop: 18, fontSize: 13.5, color: C.inkSoft, lineHeight: 1.5, textAlign: "center", fontWeight: 400 },

  ledger: { display: "flex", alignItems: "center", marginTop: "auto", paddingTop: 18 },
  restLine: { flex: 1, fontSize: 13.5, color: C.inkSoft, lineHeight: 1.5, fontWeight: 400 },
  reset: { marginLeft: 14, background: "transparent", border: "none", color: C.inkSoft, fontSize: 13.5, fontWeight: 600, letterSpacing: -0.1, cursor: "pointer", padding: "6px 4px", transition: "color 0.15s", fontFamily: SF },

  modalBg: { position: "fixed", inset: 0, background: "rgba(43,38,32,0.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 50, backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" },
  modal: { background: C.paper, borderRadius: 26, padding: "26px 24px", maxWidth: 392, width: "100%", border: `1px solid ${C.line}`, boxShadow: "0 30px 70px rgba(43,38,32,0.3)", fontFamily: SF },
  modalTop: { display: "flex", alignItems: "center", gap: 8, marginBottom: 12 },
  modalEyebrow: { fontSize: 13, letterSpacing: 0.2, color: C.inkSoft, fontWeight: 600 },
  modalTitle: { fontFamily: SF, fontWeight: 700, fontSize: 24, margin: "0 0 6px", letterSpacing: -0.6, lineHeight: 1.15 },
  modalSub: { fontSize: 14.5, color: C.inkSoft, margin: "0 0 18px", lineHeight: 1.45, fontWeight: 400 },

  summaryBtns: { display: "flex", gap: 10, marginTop: 22 },
  summaryPrimary: { flex: 1, padding: "15px", background: C.ink, border: "none", borderRadius: 15, color: C.paper, fontSize: 16.5, fontWeight: 600, letterSpacing: -0.2, cursor: "pointer", fontFamily: SF, transition: "transform 0.15s, opacity 0.15s" },
  doneLink: { marginTop: 10, width: "100%", padding: "8px", background: "transparent", border: "none", color: C.inkSoft, fontSize: 14.5, fontWeight: 600, letterSpacing: -0.1, cursor: "pointer", fontFamily: SF },

  // confetti overlay sits over the scene; pieces are positioned inline
  confetti: { position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 3 },
  // celebration banner: a light card pinned to the bottom, world stays visible
  celebrateWrap: { position: "fixed", left: 0, right: 0, bottom: 0, display: "flex", justifyContent: "center", padding: 18, zIndex: 60, pointerEvents: "none" },
  celebrateBanner: { position: "relative", width: "100%", maxWidth: 372, background: C.paper, borderRadius: 22, padding: "22px 22px 18px", border: `1px solid ${C.line}`, boxShadow: "0 18px 50px rgba(43,38,32,0.22)", textAlign: "center", pointerEvents: "auto", fontFamily: SF },
  celebrateEyebrow: { fontSize: 12.5, letterSpacing: 0.3, color: C.sageDk, fontWeight: 700, marginBottom: 4 },
  celebrateTitle: { fontFamily: SF, fontWeight: 700, fontSize: 22, margin: "0 0 5px", letterSpacing: -0.5, lineHeight: 1.15 },
  celebrateSub: { fontSize: 14, color: C.inkSoft, margin: "0 auto 16px", maxWidth: 280, lineHeight: 1.45, fontWeight: 400 },
  celebrateBtns: { display: "flex", gap: 9 },
  celebrateGhost: { flex: 1, padding: "13px", background: "transparent", border: `1.5px solid ${C.line}`, borderRadius: 13, color: C.ink, fontSize: 15, fontWeight: 600, letterSpacing: -0.2, cursor: "pointer", fontFamily: SF, transition: "border-color 0.15s" },
  celebratePrimary: { flex: 1, padding: "13px", background: C.ink, border: "none", borderRadius: 13, color: C.paper, fontSize: 15, fontWeight: 600, letterSpacing: -0.2, cursor: "pointer", fontFamily: SF, transition: "transform 0.15s, opacity 0.15s" },

  wheelWrap: { position: "relative", height: 220, margin: "4px 0 8px", overflow: "hidden" },
  wheelBand: { position: "absolute", top: "50%", left: 0, right: 0, height: 44, transform: "translateY(-50%)", borderRadius: 12, background: "#fbf8f1", border: `1px solid ${C.line}`, pointerEvents: "none", zIndex: 0 },
  wheelCols: { position: "relative", zIndex: 1, height: "100%", display: "flex" },
  wheelCol: { flex: 1, height: "100%" },
  wheel: {
    height: "100%", overflowY: "scroll",
    scrollSnapType: "y mandatory", WebkitOverflowScrolling: "touch",
    scrollbarWidth: "none", msOverflowStyle: "none",
    WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 32%, #000 68%, transparent)",
    maskImage: "linear-gradient(to bottom, transparent, #000 32%, #000 68%, transparent)",
  },
  wheelItem: {
    height: 44, display: "flex", alignItems: "baseline", justifyContent: "center", gap: 5,
    scrollSnapAlign: "center", cursor: "pointer", userSelect: "none",
    color: C.inkSoft, transition: "color 0.15s",
  },
  wheelItemOn: { color: C.ink },
  wheelItemDim: { opacity: 0.28, cursor: "default" },
  wheelVal: { fontFamily: SF, fontSize: 22, fontWeight: 600, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums", color: "inherit" },
  wheelUnit: { fontFamily: SF, fontSize: 13, fontWeight: 500, color: C.inkSoft },
  summaryDisabled: { background: C.line, color: C.inkSoft, cursor: "default", opacity: 0.7 },
};

const css = `
  * { box-sizing: border-box; }
  button { font-family: ${SF}; -webkit-tap-highlight-color: transparent; }
  /* On phones, the world scene becomes the immersive top half of the screen:
     it bleeds edge to edge and stands ~50% of the viewport tall, while the
     header and controls keep comfortable side padding. On larger screens the
     scene stays a contained, rounded card. */
  @media (max-width: 480px) {
    .evergrovePage { padding: 14px 20px 20px !important; }
    .evergroveApp { max-width: 100% !important; height: calc(100vh - 34px) !important; overflow: hidden !important; }
    .sceneFrame {
      margin-left: -20px !important; margin-right: -20px !important;
      border-radius: 0 !important; border-left: none !important;
      border-right: none !important; box-shadow: none !important;
    }
    .sceneSvg { height: 50vh !important; min-height: 0 !important; }
  }
  @keyframes breathe { 0%,100% { opacity: 0.85; transform: scale(1); } 50% { opacity: 1; transform: scale(1.04); } }
  @keyframes birdFly {
    0%   { transform: translate(-60px, 8px); }
    50%  { transform: translate(190px, -10px); }
    100% { transform: translate(440px, 6px); }
  }
  @keyframes flap {
    0%,100% { transform: scaleY(1); }
    50%     { transform: scaleY(0.45); }
  }
  @keyframes windmill { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  /* ── deer idle motion ── */
  @keyframes deerEar     { 0%,82%,100% { transform: rotate(0deg); } 88% { transform: rotate(-22deg); } 94% { transform: rotate(8deg); } }
  @keyframes deerTail    { 0%,100% { transform: rotate(0deg); } 40% { transform: rotate(16deg); } 70% { transform: rotate(-10deg); } }
  @keyframes deerHead    { 0%,100% { transform: rotate(0deg); } 45% { transform: rotate(4deg); } 60% { transform: rotate(4deg); } }
  /* deer lowers its head to the grass, chews with small bobs, then lifts to look around */
  @keyframes deerGraze {
    0%   { transform: rotate(-6deg); }
    12%  { transform: rotate(-6deg); }
    24%  { transform: rotate(20deg); }
    30%  { transform: rotate(17deg); }
    36%  { transform: rotate(20deg); }
    42%  { transform: rotate(17deg); }
    48%  { transform: rotate(20deg); }
    54%  { transform: rotate(17deg); }
    60%  { transform: rotate(20deg); }
    72%  { transform: rotate(-6deg); }
    100% { transform: rotate(-6deg); }
  }
  @keyframes deerLegTwitch { 0%,90%,100% { transform: rotate(0deg); } 95% { transform: rotate(-5deg); } }
  /* barnyard chickens peck at the ground */
  @keyframes henPeck { 0%,55%,100% { transform: rotate(0deg); } 65% { transform: rotate(34deg); } 75% { transform: rotate(34deg); } 85% { transform: rotate(0deg); } }
  /* ── villager motion ── */
  @keyframes vWalkBob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-1.1px); } }
  @keyframes vLegFwd  { 0%,100% { transform: rotate(24deg); } 50% { transform: rotate(-24deg); } }
  @keyframes vLegBwd  { 0%,100% { transform: rotate(-24deg); } 50% { transform: rotate(24deg); } }
  @keyframes vArmFwd  { 0%,100% { transform: rotate(-20deg); } 50% { transform: rotate(20deg); } }
  @keyframes vArmBwd  { 0%,100% { transform: rotate(20deg); } 50% { transform: rotate(-20deg); } }
  @keyframes vSway    { 0%,100% { transform: rotate(-2.2deg); } 50% { transform: rotate(2.2deg); } }
  @keyframes vSwaySit { 0%,100% { transform: rotate(-1.6deg); } 50% { transform: rotate(2deg); } }
  @keyframes vGesture { 0%,100% { transform: rotate(-32deg); } 35% { transform: rotate(-58deg); } 70% { transform: rotate(-20deg); } }
  @keyframes vNod     { 0%,100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(0.5px) rotate(3deg); } }
  @keyframes vBreathe { 0%,100% { transform: scaleY(1); } 50% { transform: scaleY(1.06); } }
  @keyframes vHaul    { 0% { transform: translateY(0); } 50% { transform: translateY(-7px); } 100% { transform: translateY(0); } }
  @keyframes vArmHaul { 0% { transform: rotate(14deg); } 50% { transform: rotate(-10deg); } 100% { transform: rotate(14deg); } }
  @keyframes vKite    { 0% { transform: rotate(-7deg); } 25% { transform: rotate(5deg); } 50% { transform: rotate(-2deg); } 75% { transform: rotate(7deg); } 100% { transform: rotate(-7deg); } }
  @keyframes vKiteArm { 0%,100% { transform: rotate(-44deg); } 50% { transform: rotate(-52deg); } }
  @keyframes cloudA { from { transform: translateX(-30px); } to { transform: translateX(80px); } }
  @keyframes cloudB { from { transform: translateX(60px); } to { transform: translateX(-90px); } }
  @keyframes leafFall { 0% { transform: translateY(-44px) rotate(0deg); opacity: 0; } 15% { opacity: 0.9; } 100% { transform: translateY(40px) translateX(18px) rotate(220deg); opacity: 0; } }
  @keyframes smoke { 0% { transform: translateY(0) scale(1); opacity: 0.45; } 100% { transform: translateY(-14px) scale(1.7); opacity: 0; } }
  @keyframes rise { from { transform: translateY(14px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
  .rise { animation: rise 0.32s cubic-bezier(.22,1,.36,1); }
  /* celebration: confetti pieces tumble down across the finished world, and a
     light banner slides up from the bottom (the world stays fully visible). */
  @keyframes confettiFall {
    0%   { transform: translateY(-12%) rotate(0deg); opacity: 0; }
    8%   { opacity: 1; }
    100% { transform: translateY(360px) rotate(540deg); opacity: 0; }
  }
  @keyframes bannerUp { from { transform: translateY(120%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
  .celebrateBanner { animation: bannerUp 0.5s cubic-bezier(.22,1,.36,1) 0.15s both; }
  @keyframes popIn { 0% { transform: scale(0.8); opacity: 0; } 60% { transform: scale(1.06); } 100% { transform: scale(1); opacity: 1; } }
  .popIn { animation: popIn 0.5s cubic-bezier(.22,1,.36,1) both; }
  /* stage-change: the new stage name rises and settles with a gentle overshoot,
     the small label fades in just after, and a soft glow blooms behind it once */
  @keyframes stageNameIn {
    0%   { transform: translateY(10px) scale(0.96); opacity: 0; filter: blur(3px); }
    55%  { transform: translateY(0) scale(1.03); opacity: 1; filter: blur(0); }
    100% { transform: translateY(0) scale(1); opacity: 1; filter: blur(0); }
  }
  .stageName { animation: stageNameIn 0.62s cubic-bezier(.22,1,.36,1); }
  @keyframes stageIndexIn { 0% { opacity: 0; transform: translateY(-4px); } 100% { opacity: 1; transform: translateY(0); } }
  .stageIndex { animation: stageIndexIn 0.5s ease 0.08s both; }
  @keyframes stageGlow {
    0%   { opacity: 0; transform: translate(-50%,-50%) scale(0.6); }
    35%  { opacity: 0.55; }
    100% { opacity: 0; transform: translate(-50%,-50%) scale(1.7); }
  }
  .stageGlow { animation: stageGlow 0.9s ease-out forwards; }
  /* progress bar gives a brief brightening pulse the moment a stage completes */
  @keyframes barPulse { 0% { filter: brightness(1); } 30% { filter: brightness(1.35); } 100% { filter: brightness(1); } }
  .barPulse { animation: barPulse 0.7s ease-out; }
  .ctl:hover { transform: translateY(-1px); opacity: 0.92; }
  .ctl:active { transform: scale(0.98); }
  .reset:hover { color: ${C.clayDk}; }
  .later:hover { border-color: ${C.ink}; color: ${C.ink}; }
  .wheel::-webkit-scrollbar { display: none; width: 0; height: 0; }
`;