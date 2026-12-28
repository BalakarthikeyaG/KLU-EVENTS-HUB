import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar,
  Film,
  Filter,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import api, { resolveMediaUrl } from '../api/client';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import EventCard from '../components/EventCard';
import EventDetailModal from '../components/EventDetailModal';
import LoadingSpinner from '../components/LoadingSpinner';

const GROUP_OPTIONS = ['Group 1', 'Group 2', 'Group 3'];

export default function StudentDashboard() {
  const [activeTab, setActiveTab] = useState('events');
  const [events, setEvents] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [clubId, setClubId] = useState('');
  const [group, setGroup] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [timing, setTiming] = useState('upcoming');
  const [freeOnly, setFreeOnly] = useState(false);

  const [selectedEvent, setSelectedEvent] = useState(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = { timing };
      if (search.trim()) params.search = search.trim();
      if (clubId) params.club_id = clubId;
      if (group) params.group = group;
      if (eventDate) params.event_date = eventDate;
      if (freeOnly) params.free_only = true;
      const { data } = await api.get('/events', { params });
      setEvents(data);
    } catch {
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [search, clubId, group, eventDate, timing, freeOnly]);

  useEffect(() => {
    const timer = setTimeout(fetchEvents, 180);
    return () => clearTimeout(timer);
  }, [fetchEvents]);

  useEffect(() => {
    api.get('/public/clubs').then(({ data }) => setClubs(data)).catch(() => {});
    api.get('/videos').then(({ data }) => setVideos(data)).catch(() => {});
  }, []);

  const clearFilters = () => {
    setSearch('');
    setClubId('');
    setGroup('');
    setEventDate('');
    setTiming('all');
    setFreeOnly(false);
  };

  const hasFilters = Boolean(search || clubId || group || eventDate || freeOnly || timing !== 'all');

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Navbar />

      {/* Header Banner */}
      <section className="relative overflow-hidden bg-navy-900 py-12 text-white">
        <div className="absolute inset-0 bg-grid-navy opacity-60" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-electric-500/20 px-3 py-1 text-xs font-semibold text-sky-300">
              <Sparkles className="h-3.5 w-3.5" /> Student Event Discovery Portal
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Explore Approved Campus Events
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">
              Browse every admin-approved event and highlight video from registered clubs across Kalasalingam University. No login required.
            </p>

            {/* Tabs */}
            <div className="mt-6 inline-flex rounded-xl bg-white/10 p-1 backdrop-blur-sm">
              <button
                onClick={() => setActiveTab('events')}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  activeTab === 'events' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                <Calendar className="h-4 w-4" /> Events ({events.length})
              </button>
              <button
                onClick={() => setActiveTab('videos')}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                  activeTab === 'videos' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                <Film className="h-4 w-4" /> Event Videos ({videos.length})
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'events' ? (
          <>
            {/* Filter Toolbar */}
            <div className="surface-card mb-8 p-5">
              <div className="grid gap-3 md:grid-cols-12">
                <div className="relative md:col-span-4">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by event name, club, or venue..."
                    className="input-field pl-10"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={clubId}
                    onChange={(e) => setClubId(e.target.value)}
                    className="input-field"
                  >
                    <option value="">All Clubs</option>
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="input-field"
                    title="Filter by event date"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={timing}
                    onChange={(e) => setTiming(e.target.value)}
                    className="input-field"
                  >
                    <option value="upcoming">Upcoming Events</option>
                    <option value="completed">Completed Events</option>
                    <option value="all">All Dates</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Filter className="h-3.5 w-3.5" /> Groups:
                  </span>
                  <button
                    onClick={() => setGroup('')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      !group ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    All
                  </button>
                  {GROUP_OPTIONS.map((g) => (
                    <button
                      key={g}
                      onClick={() => setGroup(group === g ? '' : g)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        group === g ? 'bg-electric-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {g}
                    </button>
                  ))}

                  <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={freeOnly}
                      onChange={(e) => setFreeOnly(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-electric-600 focus:ring-electric-500"
                    />
                    FREE Only
                  </label>
                </div>

                {hasFilters && (
                  <button
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                  >
                    <X className="h-3.5 w-3.5" /> Reset Filters
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <LoadingSpinner label="Fetching published events from database..." />
            ) : events.length === 0 ? (
              <div className="surface-card flex flex-col items-center justify-center px-6 py-16 text-center">
                <Calendar className="h-10 w-10 text-slate-300" />
                <h3 className="mt-3 font-display text-lg font-bold text-navy-900">No matching events found</h3>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  Try switching the date filter to All Dates or clearing your search query.
                </p>
                <button onClick={clearFilters} className="btn-secondary mt-4">
                  Show All Approved Events
                </button>
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {events.map((ev, idx) => (
                  <EventCard key={ev.id} event={ev} index={idx} onViewDetails={setSelectedEvent} />
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {videos.length === 0 ? (
              <div className="surface-card flex flex-col items-center justify-center px-6 py-16 text-center">
                <Film className="h-10 w-10 text-slate-300" />
                <h3 className="mt-3 font-display text-lg font-bold text-navy-900">No approved videos yet</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Approved club highlights and event recaps will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {videos.map((v) => (
                  <div key={v.id} className="surface-card overflow-hidden">
                    <video
                      src={resolveMediaUrl(v.video_url)}
                      controls
                      preload="metadata"
                      className="h-52 w-full bg-black object-cover"
                    />
                    <div className="p-4">
                      <div className="text-xs font-bold uppercase tracking-wide text-electric-600">
                        {v.club_name}
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-navy-900">{v.title}</h3>
                      {v.event_title && (
                        <div className="mt-1 text-xs font-medium text-slate-500">Event: {v.event_title}</div>
                      )}
                      {v.description && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-600 line-clamp-3">{v.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <EventDetailModal
        event={selectedEvent}
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
      />

      <Footer />
    </div>
  );
}

