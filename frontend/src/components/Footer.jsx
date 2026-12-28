import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-navy-950 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <div className="flex items-center gap-2.5 text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-electric-600">
              <CalendarDays className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold">KLU Events Hub</span>
          </div>
          <p className="mt-3 max-w-sm text-xs leading-relaxed text-slate-400">
            Centralized event discovery, club publishing, and campus governance platform for Kalasalingam Academy of Research and Education.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Portals</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/events" className="transition hover:text-white">Student Event Discovery</Link></li>
            <li><Link to="/club-head/login" className="transition hover:text-white">Club Head Login</Link></li>
            <li><Link to="/club-head/register" className="transition hover:text-white">Register a New Club</Link></li>
            <li><Link to="/admin/login" className="transition hover:text-white">Administrator Portal</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Platform Standards</h4>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            All published events and videos are moderated by authorized administrators. Student ID verification photos are stored privately and never exposed publicly.
          </p>
          <p className="mt-3 text-xs text-slate-500">
            © {new Date().getFullYear()} KLU Events Hub. Kalasalingam Academy of Research and Education.
          </p>
        </div>
      </div>
    </footer>
  );
}

