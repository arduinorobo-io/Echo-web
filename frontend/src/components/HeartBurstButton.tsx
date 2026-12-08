'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Heart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface HeartBurstButtonProps {
  liked: boolean;
  onClick: (e: React.MouseEvent) => void;
  size?: number;
  accentColor?: string;
  className?: string;
  title?: string;
}

const PARTICLE_ANGLES = [0, 60, 120, 180, 240, 300];

export function HeartBurstButton({
  liked,
  onClick,
  size = 18,
  accentColor = '#FF4081',
  className = '',
  title = 'Like song',
}: HeartBurstButtonProps) {
  const [bursting, setBursting] = useState(false);
  const prevLiked = useRef(liked);

  useEffect(() => {
    if (liked && !prevLiked.current) {
      setBursting(true);
      const t = window.setTimeout(() => setBursting(false), 520);
      prevLiked.current = liked;
      return () => window.clearTimeout(t);
    }
    prevLiked.current = liked;
  }, [liked]);

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`relative inline-flex items-center justify-center rounded-full p-2 transition-colors hover:bg-white/10 ${className}`}
    >
      <AnimatePresence>
        {bursting && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {PARTICLE_ANGLES.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const dist = size * 1.15;
              return (
                <motion.span
                  key={deg}
                  initial={{ x: 0, y: 0, scale: 0.9, opacity: 1 }}
                  animate={{
                    x: Math.cos(rad) * dist,
                    y: Math.sin(rad) * dist,
                    scale: 0.25,
                    opacity: 0,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.48, ease: 'easeOut' }}
                  className="absolute h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: accentColor,
                    boxShadow: `0 0 6px ${accentColor}`,
                  }}
                />
              );
            })}
          </span>
        )}
      </AnimatePresence>

      <motion.span
        animate={liked ? { scale: [1, 1.32, 0.95, 1] } : { scale: 1 }}
        transition={{ duration: 0.36 }}
        className="inline-flex"
      >
        <Heart
          size={size}
          className="transition-colors duration-200"
          style={{
            color: liked ? accentColor : 'rgba(255,255,255,0.72)',
            fill: liked ? accentColor : 'transparent',
          }}
        />
      </motion.span>
    </button>
  );
}
