import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Film,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  Trash2,
  Upload,
  UserCog,
  X,
  XCircle,
} from 'lucide-react';
import api, {
  extractErrorMessage,
  formatEventDate,
  formatTime12,
  resolveMediaUrl,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';

const GROUP_OPTIONS = ['Group 1', 'Group 2', 'Group 3'];
const ALLOWED_IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
const MAX_IMG_MB = 2;
const MAX_VIDEO_MB = 50;

const MENU = [
  { key: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { key: 'create', label: 'Post New Event', icon: CalendarPlus },
  { key: 'manage', label: 'Manage Events', icon: ListChecks },
  { key: 'videos', label: 'Upload Event Videos', icon: Film },
  { key: 'club', label: 'Edit Club Details', icon: UserCog },
  { key: 'settings', label: 'Account Settings', icon: Settings },
];

const EMPTY_EVENT_FORM = {
  title: '',
  cost: '0',
  eligible_groups: ['Group 1'],
  description: '',
  event_date: '',
  start_time: '09:30',
  end_time: '12:30',
  venue: '',
  whatsapp_link: '',
  registration_link: '',
};

export default function ClubHeadDashboard() {
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState(null);
  const [events, setEvents] = useState([]);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);

  // Create Event State
  const [evForm, setEvForm] = useState(EMPTY_EVENT_FORM);
  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState(null);
  const [evError, setEvError] = useState('');
  const [evSubmitting, setEvSubmitting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Edit Event Modal State
  const [editingEvent, setEditingEvent] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EVENT_FORM);
  const [editPoster, setEditPoster] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  // Video Upload State
  const [vidTitle, setVidTitle] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidEventId, setVidEventId] = useState('');
  const [vidFile, setVidFile] = useState(null);
  const [vidPreview, setVidPreview] = useState(null);
  const [vidProgress, setVidProgress] = useState(0);
  const [vidUploading, setVidUploading] = useState(false);
  const [vidError, setVidError] = useState('');

  // Club Details State
  const [clubForm, setClubForm] = useState({ description: '', contact_email: '', category: '' });
  const [clubLogoFile, setClubLogoFile] = useState(null);
  const [clubSaving, setClubSaving] = useState(false);

  // Account Settings State
  const [profileForm, setProfileForm] = useState({ full_name: '', phone: '' });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, evRes, vidRes] = await Promise.all([
        api.get('/club-head/dashboard'),
        api.get('/events/mine'),
        api.get('/videos/mine'),
      ]);
      setOverview(ovRes.data);
      setEvents(evRes.data);
      setVideos(vidRes.data);
      setClubForm({
        description: ovRes.data.club.description || '',
        contact_email: ovRes.data.club.contact_email || '',
        category: ovRes.data.club.category || '',
      });
      setProfileForm({
        full_name: ovRes.data.profile.full_name || '',
        phone: ovRes.data.profile.phone || '',
      });
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load club dashboard.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const toggleGroup = (grp, isEdit = false) => {
    const setter = isEdit ? setEditForm : setEvForm;
    setter((prev) => {
      const exists = prev.eligible_groups.includes(grp);
      const next = exists
        ? prev.eligible_groups.filter((g) => g !== grp)
        : [...prev.eligible_groups, grp];
      return { ...prev, eligible_groups: next };
    });
  };

  const validatePoster = (file) => {
    if (!file) return 'Event poster image is required.';
    if (!ALLOWED_IMG_TYPES.includes(file.type)) {
      return 'Poster must be JPG, JPEG, PNG, or WebP.';
    }
    if (file.size > MAX_IMG_MB * 1024 * 1024) {
      return `Poster exceeds the ${MAX_IMG_MB} MB limit (${(file.size / 1024 / 1024).toFixed(2)} MB).`;
    }
    return null;
  };

  const onPosterChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const msg = validatePoster(file);
    if (msg) {
      setEvError(msg);
      showToast(msg, 'error');
      e.target.value = '';
      return;
    }
    setEvError('');
    setPosterFile(file);
    setPosterPreview(URL.createObjectURL(file));
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    setEvError('');
    if (evForm.eligible_groups.length === 0) {
      return setEvError('Please select at least one eligible student group.');
    }
    const posterErr = validatePoster(posterFile);
    if (posterErr) return setEvError(posterErr);

    const fd = new FormData();
    fd.append('title', evForm.title.trim());
    fd.append('description', evForm.description.trim());
    fd.append('cost', evForm.cost || '0');
    fd.append('eligible_groups', JSON.stringify(evForm.eligible_groups));
    fd.append('event_date', evForm.event_date);
    fd.append('start_time', evForm.start_time);
    fd.append('end_time', evForm.end_time);
    fd.append('venue', evForm.venue.trim());
    fd.append('whatsapp_link', evForm.whatsapp_link.trim());
    fd.append('registration_link', evForm.registration_link.trim());
    fd.append('poster', posterFile);

    setEvSubmitting(true);
    try {
      await api.post('/events', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Event submitted! Waiting for administrator approval.', 'success');
      setEvForm(EMPTY_EVENT_FORM);
      setPosterFile(null);
      setPosterPreview(null);
      await loadAll();
      setTab('manage');
    } catch (err) {
      setEvError(extractErrorMessage(err, 'Failed to submit event.'));
    } finally {
      setEvSubmitting(false);
    }
  };

  const openEditEvent = (ev) => {
    setEditingEvent(ev);
    setEditPoster(null);
    setEditForm({
      title: ev.title,
      cost: String(ev.cost),
      eligible_groups: ev.eligible_groups || [],
      description: ev.description,
      event_date: ev.event_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
      venue: ev.venue,
      whatsapp_link: ev.whatsapp_link,
      registration_link: ev.registration_link,
    });
  };

  const handleSaveEditEvent = async (e) => {
    e.preventDefault();
    if (!editingEvent) return;
    if (editForm.eligible_groups.length === 0) {
      return showToast('Select at least one student group.', 'error');
    }
    const fd = new FormData();
    fd.append('title', editForm.title.trim());
    fd.append('description', editForm.description.trim());
    fd.append('cost', editForm.cost || '0');
    fd.append('eligible_groups', JSON.stringify(editForm.eligible_groups));
    fd.append('event_date', editForm.event_date);
    fd.append('start_time', editForm.start_time);
    fd.append('end_time', editForm.end_time);
    fd.append('venue', editForm.venue.trim());
    fd.append('whatsapp_link', editForm.whatsapp_link.trim());
    fd.append('registration_link', editForm.registration_link.trim());
    if (editPoster) fd.append('poster', editPoster);

    setEditSaving(true);
    try {
      await api.put(`/events/${editingEvent.id}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showToast('Event updated and sent back for admin review.', 'success');
      setEditingEvent(null);
      await loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteEvent = async (ev) => {
    if (!window.confirm(`Delete "${ev.title}"? This action cannot be undone.`)) return;
    try {
      await api.delete(`/events/${ev.id}`);
      showToast('Event deleted.', 'success');
      await loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleVideoFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      setVidError('Only MP4 and WebM video formats are supported.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setVidError(`Video exceeds the ${MAX_VIDEO_MB} MB limit (${(file.size / 1024 / 1024).toFixed(1)} MB).`);
      e.target.value = '';
      return;
    }
    setVidError('');
    setVidFile(file);
    setVidPreview(URL.createObjectURL(file));
  };

  const handleUploadVideo = async (e) => {
    e.preventDefault();
    if (!vidFile) return setVidError('Please select an MP4 or WebM video file.');
    setVidError('');
    setVidUploading(true);
    setVidProgress(0);
    const fd = new FormData();
    fd.append('title', vidTitle.trim());
    fd.append('description', vidDesc.trim());
    if (vidEventId) fd.append('event_id', vidEventId);
    fd.append('video_file', vidFile);

    try {
      await api.post('/videos', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) setVidProgress(Math.round((evt.loaded * 100) / evt.total));
        },
      });
      showToast('Video uploaded and queued for admin moderation!', 'success');
      setVidTitle('');
      setVidDesc('');
      setVidEventId('');
      setVidFile(null);
      setVidPreview(null);
      setVidProgress(0);
      await loadAll();
    } catch (err) {
      setVidError(extractErrorMessage(err, 'Video upload failed.'));
    } finally {
      setVidUploading(false);
    }
  };

  const handleDeleteVideo = async (v) => {
    if (!window.confirm(`Delete video "${v.title}"?`)) return;
    try {
      await api.delete(`/videos/${v.id}`);
      showToast('Video removed.', 'success');
      await loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleSaveClub = async (e) => {
    e.preventDefault();
    setClubSaving(true);
    const fd = new FormData();
    fd.append('description', clubForm.description);
    fd.append('contact_email', clubForm.contact_email);
    fd.append('category', clubForm.category);
    if (clubLogoFile) fd.append('logo', clubLogoFile);

    try {
      await api.put('/club-head/club', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Club details saved!', 'success');
      setClubLogoFile(null);
      await loadAll();
      await refreshUser();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setClubSaving(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('full_name', profileForm.full_name);
    fd.append('phone', profileForm.phone);
    try {
      await api.put('/club-head/profile', fd);
      showToast('Profile updated.', 'success');
      await refreshUser();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.new_password !== pwForm.confirm_password) {
      return showToast('New passwords do not match.', 'error');
    }
    try {
      const { data } = await api.post('/auth/change-password', {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      if (data.access_token) localStorage.setItem('klu_access_token', data.access_token);
      showToast('Password changed successfully.', 'success');
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  if (loading && !overview) {
    return <LoadingSpinner fullScreen label="Loading your club dashboard..." />;
  }

  const club = overview?.club || user?.club;
  const stats = overview?.stats || {};
  const clubNameUpper = (club?.name || 'YOUR').toUpperCase();

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-950 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            {club?.logo_url ? (
              <img src={resolveMediaUrl(club.logo_url)} alt={club.name} className="h-9 w-9 rounded-xl object-cover" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-600 font-display text-sm font-extrabold text-white">
                {(club?.name || 'C').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="truncate">
              <div className="truncate font-display text-sm font-bold text-white">{club?.name}</div>
              <div className="text-[10px] uppercase tracking-wider text-sky-300">Club Portal</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {MENU.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setTab(item.key);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                  active
                    ? 'bg-electric-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 truncate text-xs text-slate-400">
            <div className="font-semibold text-white">{user?.full_name}</div>
            <div className="truncate">{user?.email}</div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2 text-xs font-semibold text-slate-200 transition hover:bg-rose-600 hover:border-rose-600 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="rounded-lg p-1.5 hover:bg-slate-100 lg:hidden">
              <Menu className="h-5 w-5 text-navy-900" />
            </button>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-navy-900 sm:text-xl">
                WELCOME TO {clubNameUpper} CLUB
              </h1>
              <p className="text-xs text-slate-500">
                Manage events, posters, and highlight videos exclusively for {club?.name}.
              </p>
            </div>
          </div>
          <button onClick={() => setTab('create')} className="btn-primary !py-2 !text-xs hidden sm:inline-flex">
            <CalendarPlus className="h-4 w-4" /> Post New Event
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Total Events', val: stats.total_events || 0, icon: ListChecks, tone: 'text-electric-600 bg-blue-50' },
                  { label: 'Approved & Live', val: stats.published_events || 0, icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
                  { label: 'Pending Review', val: stats.pending_events || 0, icon: Clock, tone: 'text-amber-600 bg-amber-50' },
                  { label: 'Uploaded Videos', val: stats.total_videos || 0, icon: Film, tone: 'text-indigo-600 bg-indigo-50' },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <div key={c.label} className="surface-card p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{c.label}</span>
                        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${c.tone}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-3 font-display text-3xl font-extrabold text-navy-900">{c.val}</div>
                    </div>
                  );
                })}
              </div>

              <div className="surface-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-navy-900">Club Summary</h2>
                    <p className="mt-1 max-w-2xl text-sm text-slate-600">{club?.description || 'No description set yet.'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setTab('create')} className="btn-primary !text-xs">Post Event</button>
                    <button onClick={() => setTab('videos')} className="btn-secondary !text-xs">Upload Video</button>
                  </div>
                </div>
              </div>

              <div className="surface-card p-6">
                <h2 className="font-display text-base font-bold text-navy-900">Recent Club Events</h2>
                {events.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">You have not posted any events yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 pr-4">Title</th>
                          <th className="py-2.5 pr-4">Date</th>
                          <th className="py-2.5 pr-4">Cost</th>
                          <th className="py-2.5 pr-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {events.slice(0, 5).map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-3 pr-4 font-semibold text-navy-900">{ev.title}</td>
                            <td className="py-3 pr-4 text-slate-600">{formatEventDate(ev.event_date)}</td>
                            <td className="py-3 pr-4 font-medium">{ev.is_free ? 'FREE' : `₹${ev.cost}`}</td>
                            <td className="py-3 pr-4"><StatusBadge status={ev.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* POST NEW EVENT */}
          {tab === 'create' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="surface-card p-6 sm:p-8">
              <h2 className="font-display text-xl font-extrabold text-navy-900">Post New Event</h2>
              <p className="mt-1 text-sm text-slate-500">
                Submitted events go to the administrator for review before appearing on the Student Dashboard.
              </p>

              {evError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                  {evError}
                </div>
              )}

              <form onSubmit={handleCreateEvent} className="mt-6 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label-text">Event Title *</label>
                    <input
                      type="text"
                      required
                      value={evForm.title}
                      onChange={(e) => setEvForm({ ...evForm, title: e.target.value })}
                      placeholder="e.g., CyberShield CTF 2027"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">Organizing Club (Auto-populated)</label>
                    <input type="text" readOnly value={club?.name || ''} className="input-field bg-slate-100 font-semibold text-navy-900" />
                  </div>
                  <div>
                    <label className="label-text">Event Cost (₹, 0 for FREE) *</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={evForm.cost}
                      onChange={(e) => setEvForm({ ...evForm, cost: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">Venue *</label>
                    <input
                      type="text"
                      required
                      value={evForm.venue}
                      onChange={(e) => setEvForm({ ...evForm, venue: e.target.value })}
                      placeholder="e.g., Auditorium, Block 8"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">Event Date *</label>
                    <input
                      type="date"
                      required
                      value={evForm.event_date}
                      onChange={(e) => setEvForm({ ...evForm, event_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label-text">Start Time *</label>
                      <input
                        type="time"
                        required
                        value={evForm.start_time}
                        onChange={(e) => setEvForm({ ...evForm, start_time: e.target.value })}
                        className="input-field"
                      />
                    </div>
                    <div>
                      <label className="label-text">End Time *</label>
                      <input
                        type="time"
                        required
                        value={evForm.end_time}
                        onChange={(e) => setEvForm({ ...evForm, end_time: e.target.value })}
                        className="input-field"
                      />
                    </div>
                  </div>
                </div>

                {/* Eligible Student Groups */}
                <div>
                  <label className="label-text">Eligible Student Groups *</label>
                  <div className="flex flex-wrap gap-3">
                    {GROUP_OPTIONS.map((grp) => {
                      const checked = evForm.eligible_groups.includes(grp);
                      return (
                        <label
                          key={grp}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                            checked
                              ? 'border-electric-500 bg-electric-500/10 text-electric-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGroup(grp)}
                            className="h-4 w-4 rounded border-slate-300 text-electric-600"
                          />
                          {grp}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="label-text">Event Description *</label>
                  <textarea
                    required
                    rows={4}
                    value={evForm.description}
                    onChange={(e) => setEvForm({ ...evForm, description: e.target.value })}
                    placeholder="Provide complete event details, rules, prizes, and prerequisites..."
                    className="input-field"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label-text">WhatsApp Group / Announcement Link *</label>
                    <input
                      type="url"
                      required
                      value={evForm.whatsapp_link}
                      onChange={(e) => setEvForm({ ...evForm, whatsapp_link: e.target.value })}
                      placeholder="https://chat.whatsapp.com/..."
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">External Registration Link *</label>
                    <input
                      type="url"
                      required
                      value={evForm.registration_link}
                      onChange={(e) => setEvForm({ ...evForm, registration_link: e.target.value })}
                      placeholder="https://forms.gle/..."
                      className="input-field"
                    />
                  </div>
                </div>

                {/* Poster Upload */}
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
                  <label className="label-text">Event Poster Upload (JPG, JPEG, PNG, WebP • Max 2 MB) *</label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={onPosterChange}
                    className="block w-full text-xs text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-electric-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-electric-700"
                  />
                  {posterPreview && (
                    <img
                      src={posterPreview}
                      alt="Poster preview"
                      className="mt-4 max-h-64 rounded-xl border border-slate-200 object-cover"
                    />
                  )}
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="btn-secondary"
                  >
                    <Eye className="h-4 w-4" /> Preview Event
                  </button>
                  <button type="submit" disabled={evSubmitting} className="btn-primary">
                    {evSubmitting ? 'Submitting...' : 'Submit Event for Approval'}
                  </button>
                </div>
              </form>
            </motion.div>
          )}

          {/* MANAGE EVENTS */}
          {tab === 'manage' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-extrabold text-navy-900">Manage Club Events ({events.length})</h2>
                <button onClick={() => setTab('create')} className="btn-primary !text-xs">
                  <CalendarPlus className="h-4 w-4" /> New Event
                </button>
              </div>
              {events.length === 0 ? (
                <div className="surface-card p-10 text-center text-sm text-slate-500">
                  No events submitted yet. Click "New Event" to publish your first event.
                </div>
              ) : (
                <div className="space-y-4">
                  {events.map((ev) => (
                    <div key={ev.id} className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                      {ev.poster_url ? (
                        <img
                          src={resolveMediaUrl(ev.poster_url)}
                          alt={ev.title}
                          className="h-24 w-full rounded-xl object-cover sm:w-36"
                        />
                      ) : (
                        <div className="flex h-24 w-full items-center justify-center rounded-xl bg-navy-900 text-xs font-bold text-sky-300 sm:w-36">
                          {ev.club_name}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-navy-900">{ev.title}</h3>
                          <StatusBadge status={ev.status} />
                          {ev.is_published && <StatusBadge status="published" />}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatEventDate(ev.event_date)} • {formatTime12(ev.start_time)} – {formatTime12(ev.end_time)} • {ev.venue} •{' '}
                          <span className="font-semibold text-navy-900">{ev.is_free ? 'FREE' : `₹${ev.cost}`}</span>
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {(ev.eligible_groups || []).map((g) => (
                            <span key={g} className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">{g}</span>
                          ))}
                        </div>
                        {ev.status === 'rejected' && ev.rejection_reason && (
                          <div className="mt-2 flex items-center gap-1.5 text-xs text-rose-600">
                            <XCircle className="h-3.5 w-3.5" /> Rejection reason: {ev.rejection_reason}
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => openEditEvent(ev)} className="btn-secondary !px-3 !py-2 !text-xs">
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button onClick={() => handleDeleteEvent(ev)} className="btn-danger !px-3 !py-2 !text-xs">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {/* UPLOAD VIDEOS */}
          {tab === 'videos' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div className="surface-card p-6">
                <h2 className="font-display text-xl font-extrabold text-navy-900">Upload Event Video</h2>
                <p className="mt-1 text-sm text-slate-500">
                  MP4 or WebM format, up to {MAX_VIDEO_MB} MB. Videos are reviewed by an administrator before appearing publicly.
                </p>

                {vidError && (
                  <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                    {vidError}
                  </div>
                )}

                <form onSubmit={handleUploadVideo} className="mt-5 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label-text">Video Title *</label>
                      <input
                        type="text"
                        required
                        value={vidTitle}
                        onChange={(e) => setVidTitle(e.target.value)}
                        placeholder="e.g., CyberShield Aftermovie"
                        className="input-field"
                      />
                    </div>
                    <div>
                      <label className="label-text">Link to Event (Optional)</label>
                      <select
                        value={vidEventId}
                        onChange={(e) => setVidEventId(e.target.value)}
                        className="input-field"
                      >
                        <option value="">General Club Video</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>{ev.title}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="label-text">Description</label>
                    <textarea
                      rows={2}
                      value={vidDesc}
                      onChange={(e) => setVidDesc(e.target.value)}
                      placeholder="Short highlight summary..."
                      className="input-field"
                    />
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                    <label className="label-text">Video File (MP4 / WebM • Max {MAX_VIDEO_MB} MB) *</label>
                    <input
                      type="file"
                      accept=".mp4,.webm,video/mp4,video/webm"
                      onChange={handleVideoFile}
                      className="block w-full text-xs text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-electric-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
                    />
                    {vidPreview && (
                      <video src={vidPreview} controls className="mt-3 max-h-60 w-full rounded-xl bg-black" />
                    )}
                  </div>
                  {vidUploading && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                        <span>Uploading video...</span>
                        <span>{vidProgress}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-electric-600 transition-all"
                          style={{ width: `${vidProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                  <button type="submit" disabled={vidUploading} className="btn-primary">
                    <Upload className="h-4 w-4" /> {vidUploading ? 'Uploading...' : 'Upload Video for Moderation'}
                  </button>
                </form>
              </div>

              <div className="surface-card p-6">
                <h3 className="font-display text-base font-bold text-navy-900">Uploaded Videos ({videos.length})</h3>
                {videos.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No videos uploaded yet.</p>
                ) : (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {videos.map((v) => (
                      <div key={v.id} className="overflow-hidden rounded-xl border border-slate-200">
                        <video src={resolveMediaUrl(v.video_url)} controls preload="metadata" className="h-44 w-full bg-black" />
                        <div className="p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="truncate text-sm font-bold text-navy-900">{v.title}</h4>
                            <StatusBadge status={v.status} />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {(v.size_bytes / (1024 * 1024)).toFixed(2)} MB {v.event_title ? `• ${v.event_title}` : ''}
                          </p>
                          <button onClick={() => handleDeleteVideo(v)} className="mt-3 text-xs font-semibold text-rose-600 hover:underline">
                            Delete Video
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* EDIT CLUB DETAILS */}
          {tab === 'club' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="surface-card max-w-2xl p-6 sm:p-8">
              <h2 className="font-display text-xl font-extrabold text-navy-900">Edit Club Details</h2>
              <form onSubmit={handleSaveClub} className="mt-5 space-y-4">
                <div>
                  <label className="label-text">Club Name</label>
                  <input type="text" readOnly value={club?.name || ''} className="input-field bg-slate-100 font-semibold" />
                  <p className="mt-1 text-[11px] text-slate-400">Contact an administrator to rename your club.</p>
                </div>
                <div>
                  <label className="label-text">Category</label>
                  <input
                    type="text"
                    value={clubForm.category}
                    onChange={(e) => setClubForm({ ...clubForm, category: e.target.value })}
                    placeholder="Technical, Cultural, Cybersecurity, Sports..."
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Contact Email</label>
                  <input
                    type="email"
                    value={clubForm.contact_email}
                    onChange={(e) => setClubForm({ ...clubForm, contact_email: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Description</label>
                  <textarea
                    rows={4}
                    value={clubForm.description}
                    onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Update Club Logo (Max 2 MB)</label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={(e) => setClubLogoFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600"
                  />
                </div>
                <button type="submit" disabled={clubSaving} className="btn-primary">
                  {clubSaving ? 'Saving...' : 'Save Club Details'}
                </button>
              </form>
            </motion.div>
          )}

          {/* ACCOUNT SETTINGS */}
          {tab === 'settings' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={handleSaveProfile} className="surface-card space-y-4 p-6">
                <h2 className="font-display text-lg font-bold text-navy-900">Club Head Profile</h2>
                <div>
                  <label className="label-text">Full Name</label>
                  <input
                    type="text"
                    required
                    value={profileForm.full_name}
                    onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Phone Number</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Email</label>
                  <input type="email" readOnly value={user?.email || ''} className="input-field bg-slate-100" />
                </div>
                <button type="submit" className="btn-primary">Update Profile</button>
              </form>

              <form onSubmit={handleChangePassword} className="surface-card space-y-4 p-6">
                <h2 className="font-display text-lg font-bold text-navy-900">Change Password</h2>
                <div>
                  <label className="label-text">Current Password</label>
                  <input
                    type="password"
                    required
                    value={pwForm.current_password}
                    onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={pwForm.new_password}
                    onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Confirm New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={pwForm.confirm_password}
                    onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-navy">Update Password</button>
              </form>
            </motion.div>
          )}
        </main>
      </div>

      {/* Preview Event Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Event Preview"
        subtitle={`Previewing how students will see this event under ${club?.name}`}
      >
        <div className="space-y-4">
          {posterPreview && (
            <img src={posterPreview} alt="Preview" className="max-h-60 w-full rounded-xl object-cover" />
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-electric-600">{club?.name}</span>
            <span className="rounded-full bg-navy-900 px-3 py-1 text-xs font-bold text-white">
              {Number(evForm.cost || 0) <= 0 ? 'FREE' : `₹${evForm.cost}`}
            </span>
          </div>
          <h3 className="font-display text-xl font-bold text-navy-900">{evForm.title || 'Event Title'}</h3>
          <p className="text-sm text-slate-600">{evForm.description || 'Event description...'}</p>
          <div className="text-xs text-slate-600">
            <strong>Date:</strong> {evForm.event_date || 'TBD'} • <strong>Time:</strong> {evForm.start_time} – {evForm.end_time} • <strong>Venue:</strong> {evForm.venue || 'TBD'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {evForm.eligible_groups.map((g) => (
              <span key={g} className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">{g}</span>
            ))}
          </div>
        </div>
      </Modal>

      {/* Edit Event Modal */}
      <Modal
        open={Boolean(editingEvent)}
        onClose={() => setEditingEvent(null)}
        title="Edit Event"
        subtitle="Saving edits will re-submit the event for administrator review."
      >
        <form onSubmit={handleSaveEditEvent} className="space-y-4">
          <div>
            <label className="label-text">Title</label>
            <input
              type="text"
              required
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">Cost (₹)</label>
              <input
                type="number"
                min="0"
                required
                value={editForm.cost}
                onChange={(e) => setEditForm({ ...editForm, cost: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Event Date</label>
              <input
                type="date"
                required
                value={editForm.event_date}
                onChange={(e) => setEditForm({ ...editForm, event_date: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Start Time</label>
              <input
                type="time"
                required
                value={editForm.start_time}
                onChange={(e) => setEditForm({ ...editForm, start_time: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">End Time</label>
              <input
                type="time"
                required
                value={editForm.end_time}
                onChange={(e) => setEditForm({ ...editForm, end_time: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Venue</label>
            <input
              type="text"
              required
              value={editForm.venue}
              onChange={(e) => setEditForm({ ...editForm, venue: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Eligible Groups</label>
            <div className="flex flex-wrap gap-2">
              {GROUP_OPTIONS.map((grp) => (
                <label key={grp} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editForm.eligible_groups.includes(grp)}
                    onChange={() => toggleGroup(grp, true)}
                  />
                  {grp}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              rows={3}
              required
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">WhatsApp Link</label>
              <input
                type="url"
                required
                value={editForm.whatsapp_link}
                onChange={(e) => setEditForm({ ...editForm, whatsapp_link: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Registration Link</label>
              <input
                type="url"
                required
                value={editForm.registration_link}
                onChange={(e) => setEditForm({ ...editForm, registration_link: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Replace Poster (optional, max 2 MB)</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => setEditPoster(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingEvent(null)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={editSaving} className="btn-primary">
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

