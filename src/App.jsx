import { useCallback, useEffect, useRef, useState } from "react";
import { soundEngine } from "./audio";
import "./App.css";

const MAX_AMMO = 100;
const FULL_AUTO_DELAY_MS = 160;
const FULL_AUTO_INTERVAL_MS = 65;

function SpeakerIcon({ volume }) {
  return (
    <svg
      className="speaker-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
      {volume === 0 ? (
        <>
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          {volume > 45 && <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />}
        </>
      )}
    </svg>
  );
}

function ReloadIcon({ spinning }) {
  return (
    <svg
      className={`reload-icon ${spinning ? "is-spinning" : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function MuzzleFlash({ flashKey }) {
  if (!flashKey) return null;
  return (
    <svg
      key={flashKey}
      className="muzzle-flash"
      viewBox="0 0 120 100"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="flashGlow" cx="18%" cy="50%" r="80%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="30%" stopColor="#fef08a" />
          <stop offset="65%" stopColor="#f97316" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path
        d="M4 50 L36 32 L26 12 L56 36 L118 50 L56 64 L26 88 L36 68 Z"
        fill="url(#flashGlow)"
      />
      <ellipse cx="24" cy="50" rx="22" ry="11" fill="#fffbeb" opacity="0.95" />
    </svg>
  );
}

function ReloadOverlay({ reloadSeq }) {
  if (!reloadSeq) return null;
  return (
    <div key={reloadSeq} className="reload-mech-layer" aria-hidden="true">
      {/* Stage 1: Empty ammo pouch detaches and drops down */}
      <svg className="empty-pouch-drop" viewBox="0 0 80 110">
        <rect
          x="14"
          y="18"
          width="52"
          height="76"
          rx="8"
          fill="#4b5336"
          stroke="#2d3320"
          strokeWidth="3"
        />
        <rect
          x="20"
          y="6"
          width="40"
          height="16"
          rx="3"
          fill="#23272e"
          stroke="#111318"
          strokeWidth="2"
        />
        <line
          x1="40"
          y1="22"
          x2="40"
          y2="92"
          stroke="#2a2f1d"
          strokeWidth="3"
        />
        <text
          x="40"
          y="62"
          textAnchor="middle"
          fill="#cbd5e1"
          fontSize="11"
          fontFamily="monospace"
          fontWeight="700"
          opacity="0.65"
        >
          00
        </text>
      </svg>

      {/* Stage 2: Fresh 100-rd box with brass belt flies up and locks in */}
      <svg className="fresh-pouch-insert" viewBox="0 0 90 155">
        {/* Linked 5.56mm brass belt */}
        {[12, 24, 36, 48].map((y) => (
          <g key={y}>
            <rect x="24" y={y} width="26" height="6" rx="2" fill="#d97706" />
            <rect
              x="28"
              y={y + 1}
              width="18"
              height="4"
              rx="1.5"
              fill="#fde047"
            />
            <polygon
              points={`50,${y + 1} 62,${y + 3} 50,${y + 5}`}
              fill="#b45309"
            />
            <rect x="33" y={y - 1} width="5" height="8" rx="1" fill="#1f242d" />
          </g>
        ))}
        {/* Top adapter & olive pouch */}
        <rect
          x="22"
          y="58"
          width="46"
          height="16"
          rx="3"
          fill="#23272e"
          stroke="#0f1116"
          strokeWidth="2"
        />
        <rect
          x="16"
          y="72"
          width="58"
          height="76"
          rx="8"
          fill="#5b6640"
          stroke="#303722"
          strokeWidth="3"
        />
        <line
          x1="45"
          y1="74"
          x2="45"
          y2="146"
          stroke="#2f3520"
          strokeWidth="3"
        />
        <rect
          x="36"
          y="72"
          width="18"
          height="22"
          rx="3"
          fill="#6b774d"
          stroke="#303722"
          strokeWidth="2"
        />
        <text
          x="45"
          y="122"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="12"
          fontFamily="monospace"
          fontWeight="800"
        >
          100
        </text>
      </svg>

      {/* Snap lock flash ring at feed tray */}
      <span className="reload-lock-ring" />

      {/* Stage 3: Ghost mechanical charging handle racking back & forward */}
      <div className="bolt-rack-assembly">
        <span className="bolt-handle" />
        <span className="bolt-spark" />
      </div>

      {/* Floating confirmation tag */}
      <span className="reloaded-tag">+100 RELOADED</span>
    </div>
  );
}

export function App() {
  const [ammo, setAmmo] = useState(MAX_AMMO);
  const [gunAnim, setGunAnim] = useState({ type: "idle", seq: 0 });
  const [dryFireTick, setDryFireTick] = useState(0);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [isReloading, setIsReloading] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [shells, setShells] = useState([]);
  const [testAudioOn, setTestAudioOn] = useState(false);

  const ammoRef = useRef(MAX_AMMO);
  const holdTimeoutRef = useRef(null);
  const fireIntervalRef = useRef(null);
  const shellIdRef = useRef(0);
  const flashTimeoutRef = useRef(null);
  const dryFireTimeoutRef = useRef(null);
  const reloadTimeoutRef = useRef(null);

  useEffect(() => {
    ammoRef.current = ammo;
    soundEngine.setVolume(ammo);
  }, [ammo]);

  const stopFiring = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (fireIntervalRef.current !== null) {
      window.clearInterval(fireIntervalRef.current);
      fireIntervalRef.current = null;
    }
  }, []);

  const spawnShell = useCallback(() => {
    const id = ++shellIdRef.current;
    const dx = 36 + Math.random() * 52;
    const dy = -(46 + Math.random() * 44);
    const rot = (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 240);

    setShells((prev) => [...prev.slice(-14), { id, dx, dy, rot }]);
    window.setTimeout(() => {
      setShells((prev) => prev.filter((s) => s.id !== id));
    }, 620);
  }, []);

  const fireRound = useCallback(() => {
    const current = ammoRef.current;
    if (current <= 0) {
      soundEngine.playDryFire();
      setGunAnim((prev) => ({ type: "dryfire", seq: prev.seq + 1 }));
      setDryFireTick((t) => t + 1);
      if (dryFireTimeoutRef.current !== null) {
        window.clearTimeout(dryFireTimeoutRef.current);
      }
      if (reloadTimeoutRef.current !== null) {
        window.clearTimeout(reloadTimeoutRef.current);
      }
      dryFireTimeoutRef.current = window.setTimeout(() => {
        setDryFireTick(0);
      }, 320);
      stopFiring();
      return;
    }

    const next = current - 1;
    ammoRef.current = next;
    setAmmo(next);
    setIsReloading(false);
    setReloadSeq(0);
    if (reloadTimeoutRef.current !== null) {
      window.clearTimeout(reloadTimeoutRef.current);
      reloadTimeoutRef.current = null;
    }
    setGunAnim((prev) => ({ type: "recoil", seq: prev.seq + 1 }));
    setFlashKey((k) => k + 1);
    soundEngine.playShot(next);
    spawnShell();

    if (flashTimeoutRef.current !== null) {
      window.clearTimeout(flashTimeoutRef.current);
    }
    flashTimeoutRef.current = window.setTimeout(() => {
      setFlashKey(0);
    }, 75);
  }, [spawnShell, stopFiring]);

  const handleReload = useCallback(() => {
    stopFiring();
    ammoRef.current = MAX_AMMO;
    setAmmo(MAX_AMMO);
    setDryFireTick(0);
    setGunAnim((prev) => ({ type: "reload", seq: prev.seq + 1 }));
    setReloadSeq((s) => s + 1);
    setIsReloading(true);
    if (reloadTimeoutRef.current !== null) {
      window.clearTimeout(reloadTimeoutRef.current);
    }
    reloadTimeoutRef.current = window.setTimeout(() => {
      setIsReloading(false);
      setReloadSeq(0);
    }, 920);
    soundEngine.playReload();
  }, [stopFiring]);

  const handleGunPointerDown = useCallback(
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      stopFiring();
      fireRound();

      if (ammoRef.current > 0) {
        holdTimeoutRef.current = window.setTimeout(() => {
          fireIntervalRef.current = window.setInterval(() => {
            fireRound();
          }, FULL_AUTO_INTERVAL_MS);
        }, FULL_AUTO_DELAY_MS);
      }
    },
    [fireRound, stopFiring],
  );

  const handleGunKeyDown = useCallback(
    (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        fireRound();
      }
    },
    [fireRound],
  );

  const handleToggleTestAudio = useCallback(() => {
    const playing = soundEngine.toggleTestAudio();
    soundEngine.setVolume(ammoRef.current);
    setTestAudioOn(playing);
  }, []);

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (
        (e.key === "r" || e.key === "R") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        handleReload();
      }
    };
    window.addEventListener("blur", stopFiring);
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => {
      stopFiring();
      if (flashTimeoutRef.current !== null) {
        window.clearTimeout(flashTimeoutRef.current);
      }
      if (dryFireTimeoutRef.current !== null) {
        window.clearTimeout(dryFireTimeoutRef.current);
      }
      if (reloadTimeoutRef.current !== null) {
        window.clearTimeout(reloadTimeoutRef.current);
      }
      soundEngine.stopTestAudio();
      window.removeEventListener("blur", stopFiring);
      window.removeEventListener("keydown", onGlobalKeyDown);
    };
  }, [handleReload, stopFiring]);

  const barTone =
    ammo === 0
      ? "is-empty"
      : ammo <= 20
        ? "is-low"
        : ammo <= 50
          ? "is-mid"
          : "is-high";

  return (
    <main className="app-shell">
      <section className="volume-widget" aria-label="M249 SAW Volume Control">
        <header className="widget-header">
          <span className="widget-badge">VOLUME CONTROL</span>
          <p className="widget-subtitle">
            Click or hold gun to fire (&minus;volume) &middot; Press reload for
            100%
          </p>
        </header>

        <div className="control-row">
          {/* M249 SAW clickable weapon */}
          <div className="gun-column">
            <button
              type="button"
              className={`gun-stage ${ammo === 0 ? "is-empty" : ""}`}
              onPointerDown={handleGunPointerDown}
              onPointerUp={stopFiring}
              onPointerLeave={stopFiring}
              onPointerCancel={stopFiring}
              onKeyDown={handleGunKeyDown}
              aria-label={`Fire M249 SAW to reduce volume. Current ammo and volume: ${ammo} percent`}
            >
              <div
                key={`gun-${gunAnim.seq}`}
                className={`gun-motion ${
                  gunAnim.type !== "idle" ? `anim-${gunAnim.type}` : ""
                }`}
              >
                <img
                  src="/m249.png"
                  alt="M249 SAW light machine gun"
                  className="gun-image"
                  draggable={false}
                />
                <MuzzleFlash flashKey={flashKey} />
                <ReloadOverlay reloadSeq={reloadSeq} />
              </div>

              {/* Ejected brass shell casings */}
              <div className="shell-layer" aria-hidden="true">
                {shells.map((s) => (
                  <span
                    key={s.id}
                    className="brass-shell"
                    style={{
                      "--dx": `${s.dx}px`,
                      "--dy": `${s.dy}px`,
                      "--rot": `${s.rot}deg`,
                    }}
                  />
                ))}
              </div>

              {dryFireTick > 0 && (
                <span key={`dry-${dryFireTick}`} className="dryfire-tag">
                  *CLICK* EMPTY
                </span>
              )}
            </button>

            <div className="gun-caption">
              {ammo === 0 ? (
                <span className="caption-alert">MAGAZINE EMPTY — MUTED</span>
              ) : (
                <span>CLICK / HOLD TO FIRE &bull; {ammo} RDS LEFT</span>
              )}
            </div>
          </div>

          {/* Volume bar (ammo count = volume) + Reload button right next to it */}
          <div className="meter-cluster">
            <div
              className={`volume-bar-card ${barTone} ${isReloading ? "is-reloading" : ""}`}
            >
              <SpeakerIcon volume={ammo} />

              <div
                className="volume-track"
                role="meter"
                aria-label="Volume and ammo level"
                aria-valuemin={0}
                aria-valuemax={MAX_AMMO}
                aria-valuenow={ammo}
              >
                <div className="volume-fill" style={{ height: `${ammo}%` }} />
                <div className="volume-ticks" aria-hidden="true">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <span key={idx} className="volume-tick" />
                  ))}
                </div>
              </div>

              <div className="volume-readout">
                <span className="volume-number">{ammo}</span>
                <span className="volume-unit">VOL / AMMO</span>
              </div>
            </div>

            <button
              type="button"
              className={`reload-button ${ammo === 0 ? "needs-reload" : ""} ${
                ammo === MAX_AMMO ? "is-full" : ""
              }`}
              onClick={handleReload}
              title="Reload to 100 (Shortcut: R)"
            >
              <ReloadIcon spinning={isReloading} />
              <span>{isReloading ? "LOADING" : "RELOAD"}</span>
              <span className="reload-sub">100%</span>
            </button>
          </div>
        </div>

        <footer className="widget-footer">
          <button
            type="button"
            className={`audio-test-btn ${testAudioOn ? "is-active" : ""}`}
            onClick={handleToggleTestAudio}
          >
            <span className="audio-dot" aria-hidden="true" />
            {testAudioOn
              ? `Tab Audio Playing (${ammo}% volume)`
              : "Play Tab Test Audio"}
          </button>
          <span className="shortcut-hint">Shortcut: R to reload</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
