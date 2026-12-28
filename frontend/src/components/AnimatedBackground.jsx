import React from 'react';
import { motion } from 'framer-motion';

export default function AnimatedBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800" />
      <div className="absolute inset-0 bg-grid-navy opacity-70" />
      <motion.div
        animate={{ x: [0, 32, 0], y: [0, -24, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-28 -left-24 h-96 w-96 rounded-full bg-electric-600/20 blur-3xl"
      />
      <motion.div
        animate={{ x: [0, -28, 0], y: [0, 26, 0] }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-sky-500/15 blur-3xl"
      />
    </div>
  );
}

