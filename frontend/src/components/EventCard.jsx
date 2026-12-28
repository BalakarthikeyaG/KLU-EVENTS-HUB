import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, Clock, ExternalLink, MapPin, Sparkles, Tag } from 'lucide-react';
import { formatEventDate, formatTime12, resolveMediaUrl } from '../api/client';

const FALLBACK_GRADIENTS = [
  'from-navy-900 via-navy-800 to-electric-700',
  'from-slate-900 via-indigo-950 to-sky-700',
  'from-navy-950 via-blue-950 to-electric-600',
];

export default function EventCard({ event, onViewDetails, index = 0 }) {
  const grad = FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
  const poster = resolveMediaUrl(event.poster_url);

  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.35) }}
      whileHover={{ y: -4 }}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-soft transition-shadow duration-300 hover:shadow-card"
    >
      {/* Poster */}
      <div className="relative h-48 w-full overflow-hidden bg-navy-900">
        {poster ? (
          <img
            src={poster}
            alt={event.title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${grad} p-5 text-center text-white`}>
            <Sparkles className="mb-2 h-7 w-7 text-sky-300/90" />
            <span className="font-display text-base font-bold leading-snug line-clamp-2">{event.club_name}</span>
            <span className="mt-1 text-[11px] uppercase tracking-widest text-sky-200/80">Official Campus Event</span>
          </div>
        )}

        {/* Cost badge */}
        <div className="absolute right-3 top-3">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold shadow-md backdrop-blur-sm ${
              event.is_free
                ? 'bg-emerald-500/95 text-white'
                : 'bg-navy-950/90 text-white'
            }`}
          >
            <Tag className="h-3 w-3" />
            {event.is_free ? 'FREE' : `₹${Number(event.cost).toFixed(0)}`}
          </span>
        </div>

        {/* Completed/Upcoming badge */}
        {!event.is_upcoming && (
          <div className="absolute left-3 top-3">
            <span className="rounded-full bg-slate-900/85 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm">
              Completed
            </span>
          </div>
        )}
        {event.is_sample && (
          <div className="absolute bottom-2.5 left-3">
            <span className="rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy-900 shadow-sm">
              Sample Preview
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-electric-600">
            {event.club_name}
          </span>
          {event.club_category && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {event.club_category}
            </span>
          )}
        </div>

        <h3 className="mt-1.5 font-display text-lg font-bold leading-snug text-navy-900 line-clamp-2">
          {event.title}
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-slate-600 line-clamp-2">
          {event.description}
        </p>

        {/* Meta */}
        <div className="mt-4 space-y-1.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-electric-600" />
            <span className="font-medium text-slate-800">{formatEventDate(event.event_date)}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0 text-electric-600" />
            <span>{formatTime12(event.start_time)} – {formatTime12(event.end_time)}</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-electric-600" />
            <span className="truncate">{event.venue}</span>
          </div>
        </div>

        {/* Eligible groups */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {(event.eligible_groups || []).map((grp) => (
            <span
              key={grp}
              className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700"
            >
              {grp}
            </span>
          ))}
        </div>

        {/* Actions */}
        <div className="mt-5 flex items-center gap-2 pt-3 border-t border-slate-100 mt-auto">
          <button
            onClick={() => onViewDetails(event)}
            className="btn-secondary flex-1 !py-2 !text-xs"
          >
            View Details
          </button>
          <a
            href={event.registration_link}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary flex-1 !py-2 !text-xs"
          >
            Register Now <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </motion.article>
  );
}

