"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function BackgroundMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin") ?? false;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isAdmin) {
      audio.pause();
      return;
    }

    audio.volume = 0.25;

    const cleanupUnlock = () => {
      document.removeEventListener("click", unlockPlay, true);
      document.removeEventListener("touchend", unlockPlay, true);
      document.removeEventListener("keydown", unlockPlay, true);
    };

    const unlockPlay = () => {
      audio.muted = false;
      audio
        .play()
        .then(() => {
          if (!audio.paused && !audio.muted) {
            cleanupUnlock();
          }
        })
        .catch(() => {
          /* tetap terpasang sampai browser mengizinkan play() */
        });
    };

    audio.muted = false;
    audio
      .play()
      .then(() => {
        if (!audio.paused && !audio.muted) {
          cleanupUnlock();
        }
      })
      .catch(() => {
        document.addEventListener("click", unlockPlay, true);
        document.addEventListener("touchend", unlockPlay, true);
        document.addEventListener("keydown", unlockPlay, true);
      });

    const onTimeUpdate = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 1 && audio.duration - audio.currentTime <= 0.25) {
        audio.currentTime = 0;
        if (audio.paused && !isAdmin) void audio.play().catch(() => {});
      }
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    return () => {
      cleanupUnlock();
      audio.removeEventListener("timeupdate", onTimeUpdate);
    };
  }, [isAdmin]);

  return (
    <audio
      ref={audioRef}
      src="/audio/backsound.mp3"
      autoPlay
      loop
      playsInline
      preload="auto"
      className="hidden"
    />
  );
}
