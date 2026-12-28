import React, { useEffect, useState } from 'react';
import { Calendar, Clock, ExternalLink, MapPin, MessageCircle, Tag, Users, Video as VideoIcon } from 'lucide-react';
import api, { formatEventDate, formatTime12, resolveMediaUrl } from '../api/client';
import Modal from './Modal';

export default function EventDetailModal({ event, open, onClose }) {
  const [videos, setVideos] = useState([]);

  useEffect(() => {
    let active = true;
    if (!open || !event?.id) {
      setVideos([]);
      return;
    }
    api
      .get(`/events/${event.id}`)
      .then(({ data }) => {
        if (active) setVideos(data.videos || []);
      })
      .catch(() => {
        if (active) setVideos([]);
      });
    return () => {
      active = false;
    };
  }, [open, event?.id]);

  if (!event) return null;
  const poster = resolveMediaUrl(event.poster_url);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={event.title}
      subtitle={`Organized by ${event.club_name}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {poster && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-navy-900">
            <img src={poster} alt={event.title} className="max-h-80 w-full object-cover" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              event.is_free ? 'bg-emerald-100 text-emerald-800' : 'bg-navy-900 text-white'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            {event.is_free ? 'FREE Entry' : `₹${Number(event.cost).toFixed(2)}`}
          </span>
          {(event.eligible_groups || []).map((g) => (
            <span
              key={g}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
            >
              <Users className="h-3 w-3" /> {g}
            </span>
          ))}
          {!event.is_upcoming && (
            <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
              Completed
            </span>
          )}
        </div>

        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 text-electric-600" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Date</div>
              <div className="text-sm font-semibold text-navy-900">{formatEventDate(event.event_date)}</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 text-electric-600" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Timings</div>
              <div className="text-sm font-semibold text-navy-900">
                {formatTime12(event.start_time)} – {formatTime12(event.end_time)}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 text-electric-600" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Venue</div>
              <div className="text-sm font-semibold text-navy-900">{event.venue}</div>
            </div>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">About This Event</h4>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{event.description}</p>
        </div>

        {videos.length > 0 && (
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <VideoIcon className="h-4 w-4 text-electric-600" /> Event Videos
            </h4>
            <div className="mt-2.5 space-y-3">
              {videos.map((v) => (
                <div key={v.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <video src={resolveMediaUrl(v.video_url)} controls className="max-h-72 w-full bg-black" />
                  <div className="p-3">
                    <div className="text-sm font-bold text-navy-900">{v.title}</div>
                    {v.description && <p className="mt-1 text-xs text-slate-600">{v.description}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <a
            href={event.registration_link}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary flex-1"
          >
            Register Now <ExternalLink className="h-4 w-4" />
          </a>
          {event.whatsapp_link && (
            <a
              href={event.whatsapp_link}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary flex-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp Announcement Group
            </a>
          )}
        </div>
      </div>
    </Modal>
  );
}

