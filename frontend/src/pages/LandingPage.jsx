import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarDays,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import api from '../api/client';
import AnimatedBackground from '../components/AnimatedBackground';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const ROLES = [
  {
    key: 'student',
    title: 'Student',
    badge: 'No Login Required',
    description:
      'Discover approved campus events, filter by Group 1 / 2 / 3, watch club event videos, and register directly.',
    cta: 'Explore Campus Events',
    to: '/events',
    icon: GraduationCap,
    accent: 'from-electric-500 to-sky-400',
    ring: 'hover:border-electric-400/60',
  },
  {
    key: 'club_head',
    title: 'Club Head',
    badge: 'Club Workspace',
    description:
      'Publish events with posters, manage registrations and event videos, or submit a new club registration request.',
    cta: 'Open Club Head Portal',
    to: '/club-head/login',
    icon: Users,
    accent: 'from-blue-600 to-indigo-500',
    ring: 'hover:border-sky-400/60',
  },
  {
    key: 'admin',
    title: 'Admin',
    badge: 'Restricted Access',
    description:
      'Review club head applications, approve events and videos, manage accounts, website settings, and audit logs.',
    cta: 'Administrator Sign In',
    to: '/admin/login',
    icon: ShieldCheck,
    accent: 'from-slate-700 to-navy-600',
    ring: 'hover:border-slate-400/60',
  },
];

export default function LandingPage() {
  const [meta, setMeta] = useState({
    settings: {},
    stats: { published_events: 0, active_clubs: 0, published_videos: 0 },
  });

  useEffect(() => {
    api
      .get('/public/site-settings')
      .then(({ data }) => setMeta(data))
      .catch(() => {});
  }, []);

  const siteName = meta.settings.site_name || 'KLU Events Hub';
  const university = meta.settings.university_name || 'Kalasalingam Academy of Research and Education';
  const tagline =
    meta.settings.hero_tagline ||
    'One centralized university platform for students to discover events, clubs to publish seamlessly, and administrators to govern securely.';
  const announcement = meta.settings.announcement_banner || '';

  return (
    <div className="flex min-h-screen flex-col bg-navy-950">
      <section className="relative flex min-h-screen flex-col overflow-hidden">
        <AnimatedBackground />
        <div className="relative z-10">
          <Navbar transparent />
        </div>

        <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 py-14 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mx-auto max-w-3xl text-center"
          >
            {announcement && (
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-medium text-sky-200 backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                <span>{announcement}</span>
              </div>
            )}

            <p className="text-xs font-bold uppercase tracking-[0.22em] text-sky-300/90">
              {university}
            </p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Welcome to <span className="bg-gradient-to-r from-sky-300 via-electric-400 to-white bg-clip-text text-transparent">{siteName}</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              {tagline}
            </p>

            {/* Live DB metrics */}
            <div className="mx-auto mt-8 inline-flex flex-wrap items-center justify-center gap-6 rounded-2xl border border-white/10 bg-white/5 px-6 py-3 backdrop-blur-md">
              <div className="text-center">
                <div className="font-display text-2xl font-extrabold text-white">{meta.stats.published_events}</div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Approved Events</div>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div className="text-center">
                <div className="font-display text-2xl font-extrabold text-white">{meta.stats.active_clubs}</div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Active Clubs</div>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div className="text-center">
                <div className="font-display text-2xl font-extrabold text-white">{meta.stats.published_videos}</div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Event Videos</div>
              </div>
            </div>
          </motion.div>

          {/* Three Role Selection Cards */}
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {ROLES.map((role, idx) => {
              const Icon = role.icon;
              return (
                <motion.div
                  key={role.key}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.15 + idx * 0.1 }}
                  whileHover={{ y: -6 }}
                >
                  <Link
                    to={role.to}
                    className={`group flex h-full flex-col rounded-2xl border border-white/15 bg-white/[0.06] p-7 text-left backdrop-blur-md transition-all duration-300 hover:bg-white/[0.11] ${role.ring} hover:shadow-glow`}
                  >
                    <div className="flex items-center justify-between">
                      <div className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${role.accent} text-white shadow-lg transition-transform duration-300 group-hover:scale-110`}>
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-sky-200">
                        {role.badge}
                      </span>
                    </div>

                    <h2 className="mt-6 font-display text-2xl font-bold text-white">{role.title}</h2>
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-300">
                      {role.description}
                    </p>

                    <div className="mt-6 flex items-center gap-2 text-sm font-semibold text-sky-300 transition-all group-hover:gap-3 group-hover:text-white">
                      <span>{role.cta}</span>
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.55 }}
            className="mt-10 flex items-center justify-center gap-2 text-xs text-slate-400"
          >
            <CalendarDays className="h-3.5 w-3.5 text-sky-400" />
            <span>New campus club? </span>
            <Link to="/club-head/register" className="font-semibold text-sky-300 underline-offset-4 hover:underline">
              Register as Club Head
            </Link>
          </motion.div>
        </main>
      </section>

      <Footer />
    </div>
  );
}

