import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Volume2, VolumeX } from 'lucide-react';
import { menuMusicEngine } from '../engine/AudioEngine';

const INTRO_VIDEO_SRC = './media/intro.mp4';

interface CinematicIntroOverlayProps {
  masterVolume: number;
  onComplete: () => void;
}

export const CinematicIntroOverlay: React.FC<CinematicIntroOverlayProps> = ({
  masterVolume,
  onComplete,
}) => {
  const [exiting, setExiting] = useState(false);
  const [audioStarted, setAudioStarted] = useState(false);
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const triggerExit = (withAudioUnlock: boolean) => {
    if (withAudioUnlock) {
      menuMusicEngine.setState(true, masterVolume, 'intro');
      menuMusicEngine.unlock();
    }
    if (doneRef.current) return;
    doneRef.current = true;
    if (videoRef.current) {
      videoRef.current.muted = true;
    }
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 620);
  };

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) {
      // The app may open with sound; a browser only after the first touch, and then the film starts silent
      vid.muted = masterVolume <= 0.01;
      vid.volume = Math.max(0.2, Math.min(1, masterVolume));
      vid.play().then(
        () => setAudioStarted(!vid.muted),
        () => {
          vid.muted = true;
          vid.play().catch(() => {});
        }
      );
    }

    // 10.0s source video + safety margin
    const tExit = window.setTimeout(() => {
      triggerExit(false);
    }, 10600);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        triggerExit(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(tExit);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    menuMusicEngine.unlock();
    if (!vid) return;

    const nextUnmuted = !audioStarted;
    vid.muted = !nextUnmuted;
    vid.volume = Math.max(0.2, Math.min(1, masterVolume || 0.7));
    if (vid.paused) {
      vid.play().catch(() => {});
    }
    setAudioStarted(nextUnmuted);
  };

  const handleStageTap = () => {
    const vid = videoRef.current;
    menuMusicEngine.unlock();
    if (vid && !audioStarted) {
      vid.muted = false;
      vid.volume = Math.max(0.2, Math.min(1, masterVolume || 0.7));
      if (vid.paused) {
        vid.play().catch(() => {});
      }
      setAudioStarted(true);
    }
  };

  return (
    <div
      onPointerDown={handleStageTap}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none bg-[#0d182d] ${
        exiting ? 'anim-intro-exit pointer-events-none' : ''
      }`}
    >
      {/* Full-Bleed Real Opening Race Video */}
      <video
        ref={videoRef}
        poster="./media/intro.jpg"
        src={INTRO_VIDEO_SRC}
        playsInline
        preload="auto"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
          }
        }}
        onEnded={() => triggerExit(false)}
        onError={() => {
          window.setTimeout(() => triggerExit(false), 1200);
        }}
        className="absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* Warm Golden-Hour Framing Scrims */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#0b162b]/82 via-[#0b162b]/34 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#091326]/90 via-[#091326]/42 to-transparent" />

      {/* Top Cinema Letterbox Bar */}
      <div
        className={`pointer-events-none relative z-10 w-full h-9 sm:h-12 bg-[#0c1a34]/92 border-b border-amber-300/25 flex items-center justify-center ${
          exiting ? 'anim-cinema-top-open' : ''
        }`}
      >
        <span className="text-[10px] sm:text-xs font-extrabold tracking-[0.26em] uppercase text-amber-200/90">
          Türkiye Pist Şampiyonası
        </span>
      </div>

      {/* Subtle Corner Title Watermark without Covering Horses */}
      <div className="relative z-10 px-5 sm:px-10 pt-3 pointer-events-none flex justify-center sm:justify-start">
        <div className="inline-flex flex-col items-center sm:items-start">
          <img src="./brand/horsefun.webp" alt="horsefun" className="w-44 sm:w-64 drop-shadow-[0_4px_14px_rgba(8,16,36,0.75)]" />
        </div>
      </div>

      {/* Bottom Cinema Controls + Progress */}
      <div className="relative z-20 mt-auto">
        <div className="px-4 sm:px-10 pb-3 sm:pb-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            className="clay-btn-cream clay-press min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {audioStarted ? (
              <Volume2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <VolumeX className="w-4 h-4 text-amber-600" />
            )}
            <span>{audioStarted ? 'Video Sesi Açık' : 'Sesi Aç'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerExit(true);
            }}
            className="clay-btn-amber clay-press min-h-[44px] px-5 py-2 rounded-full text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Geç</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom Cinema Letterbox Bar + Playback Progress */}
        <div
          className={`pointer-events-none relative w-full h-9 sm:h-12 bg-[#0c1a34]/92 border-t border-amber-300/25 flex flex-col justify-start ${
            exiting ? 'anim-cinema-bottom-open' : ''
          }`}
        >
          <div className="w-full h-1 bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-amber-300 to-emerald-400 transition-[width] duration-150 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
