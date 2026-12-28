import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, LayoutDashboard, LogOut, Menu, ShieldCheck, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar({ transparent = false }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navClass = transparent
    ? 'bg-navy-950/50 text-white backdrop-blur-md border-b border-white/10'
    : 'bg-white/90 text-navy-900 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-40';

  const linkCls = (path) => {
    const active = location.pathname === path;
    if (transparent) {
      return `text-sm font-medium transition ${active ? 'text-sky-300' : 'text-slate-200 hover:text-white'}`;
    }
    return `text-sm font-medium transition ${active ? 'text-electric-600' : 'text-slate-600 hover:text-navy-900'}`;
  };

  return (
    <header className={navClass}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-600 text-white shadow-sm transition group-hover:scale-105">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-base font-extrabold tracking-tight">KLU Events Hub</div>
            <div className={`text-[10px] font-medium tracking-wide ${transparent ? 'text-sky-200/80' : 'text-slate-500'}`}>
              Kalasalingam University
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          <Link to="/events" className={linkCls('/events')}>
            Explore Events
          </Link>
          {!user && (
            <>
              <Link to="/club-head/login" className={`${linkCls('/club-head/login')} flex items-center gap-1.5`}>
                <Users className="h-4 w-4" /> Club Head
              </Link>
              <Link to="/admin/login" className={`${linkCls('/admin/login')} flex items-center gap-1.5`}>
                <ShieldCheck className="h-4 w-4" /> Admin
              </Link>
            </>
          )}
          {user && user.role === 'club_head' && (
            <Link to="/club-head/dashboard" className="btn-primary !py-2">
              <LayoutDashboard className="h-4 w-4" /> Club Dashboard
            </Link>
          )}
          {user && user.role === 'admin' && (
            <Link to="/admin/dashboard" className="btn-primary !py-2">
              <LayoutDashboard className="h-4 w-4" /> Admin Console
            </Link>
          )}
          {user && (
            <button
              onClick={handleLogout}
              className={`flex items-center gap-1.5 text-sm font-medium ${
                transparent ? 'text-slate-200 hover:text-white' : 'text-slate-600 hover:text-rose-600'
              }`}
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          )}
        </nav>

        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg p-2 md:hidden"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className={`border-t px-4 py-4 md:hidden ${
            transparent ? 'border-white/10 bg-navy-950/95 text-white' : 'border-slate-200 bg-white text-navy-900'
          }`}
        >
          <div className="flex flex-col gap-3">
            <Link to="/events" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
              Explore Events
            </Link>
            {!user && (
              <>
                <Link to="/club-head/login" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                  Club Head Portal
                </Link>
                <Link to="/admin/login" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                  Admin Console
                </Link>
              </>
            )}
            {user?.role === 'club_head' && (
              <Link to="/club-head/dashboard" onClick={() => setMobileOpen(false)} className="text-sm font-semibold text-electric-500">
                Club Dashboard
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link to="/admin/dashboard" onClick={() => setMobileOpen(false)} className="text-sm font-semibold text-electric-500">
                Admin Console
              </Link>
            )}
            {user && (
              <button onClick={handleLogout} className="text-left text-sm font-medium text-rose-500">
                Logout
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

