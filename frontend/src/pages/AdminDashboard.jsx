import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  Building2,
  CalendarCheck2,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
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
import AuthImage from '../components/AuthImage';
import LoadingSpinner from '../components/LoadingSpinner';

const MENU = [
  { key: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { key: 'applications', label: 'Club Registration Requests', icon: UserPlus, perm: 'manage_applications' },
  { key: 'club_heads', label: 'Manage Club Heads', icon: UserCheck, perm: 'manage_club_heads' },
  { key: 'clubs', label: 'Manage Clubs', icon: Building2, perm: 'manage_clubs' },
  { key: 'events', label: 'Manage Events', icon: CalendarCheck2, perm: 'manage_events' },
  { key: 'videos', label: 'Manage Videos', icon: Film, perm: 'manage_videos' },
  { key: 'users', label: 'Manage Students / Users', icon: Users, perm: 'manage_users' },
  { key: 'admins', label: 'Manage Administrators', icon: Shield, perm: 'manage_admins' },
  { key: 'settings', label: 'Website Settings', icon: Settings, perm: 'manage_settings' },
  { key: 'logs', label: 'Activity Logs', icon: Activity, perm: 'view_logs' },
];

const GROUP_OPTIONS = ['Group 1', 'Group 2', 'Group 3'];

export default function AdminDashboard() {
  const { user, logout, hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState(null);
  const [applications, setApplications] = useState([]);
  const [clubHeads, setClubHeads] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [events, setEvents] = useState([]);
  const [videos, setVideos] = useState([]);
  const [users, setUsers] = useState([]);
  const [adminsData, setAdminsData] = useState({ available_permissions: [], administrators: [] });
  const [siteSettings, setSiteSettings] = useState([]);
  const [settingsDraft, setSettingsDraft] = useState({});
  const [logs, setLogs] = useState([]);

  // Filters & Modals
  const [selectedApp, setSelectedApp] = useState(null);
  const [rejectNote, setRejectNote] = useState('');
  const [devActivationLink, setDevActivationLink] = useState(null);

  const [addClubOpen, setAddClubOpen] = useState(false);
  const [clubForm, setClubForm] = useState({ name: '', description: '', contact_email: '', category: 'Technical' });
  const [editingClub, setEditingClub] = useState(null);
  const [clubEditForm, setClubEditForm] = useState({ name: '', description: '', contact_email: '', category: '' });

  const [addHeadOpen, setAddHeadOpen] = useState(false);
  const [headForm, setHeadForm] = useState({ full_name: '', email: '', phone: '', club_id: '', register_number: '', designation: 'Club Head' });

  const [addAdminOpen, setAddAdminOpen] = useState(false);
  const [adminForm, setAdminForm] = useState({ full_name: '', email: '', title: 'Event Moderator', permissions: [] });

  const [editingEvent, setEditingEvent] = useState(null);
  const [eventEditForm, setEventEditForm] = useState({
    title: '', description: '', cost: '0', event_date: '', start_time: '09:30', end_time: '12:30',
    venue: '', whatsapp_link: '', registration_link: '', eligible_groups: [],
  });
  const [eventEditPoster, setEventEditPoster] = useState(null);

  const [eventStatusFilter, setEventStatusFilter] = useState('');

  const loadSection = useCallback(async (section) => {
    setLoading(true);
    try {
      if (section === 'overview') {
        const { data } = await api.get('/admin/overview');
        setOverview(data);
      } else if (section === 'applications') {
        const { data } = await api.get('/admin/club-applications');
        setApplications(data);
      } else if (section === 'club_heads') {
        const [hRes, cRes] = await Promise.all([
          api.get('/admin/club-heads'),
          hasPermission('manage_clubs') ? api.get('/admin/clubs') : Promise.resolve({ data: [] }),
        ]);
        setClubHeads(hRes.data);
        setClubs(cRes.data);
      } else if (section === 'clubs') {
        const { data } = await api.get('/admin/clubs');
        setClubs(data);
      } else if (section === 'events') {
        const params = eventStatusFilter ? { status: eventStatusFilter } : {};
        const { data } = await api.get('/admin/events', { params });
        setEvents(data);
      } else if (section === 'videos') {
        const { data } = await api.get('/admin/videos');
        setVideos(data);
      } else if (section === 'users') {
        const { data } = await api.get('/admin/users');
        setUsers(data);
      } else if (section === 'admins') {
        const { data } = await api.get('/admin/administrators');
        setAdminsData(data);
      } else if (section === 'settings') {
        const { data } = await api.get('/admin/settings');
        setSiteSettings(data);
        const draft = {};
        data.forEach((r) => { draft[r.key] = r.value; });
        setSettingsDraft(draft);
      } else if (section === 'logs') {
        const { data } = await api.get('/admin/activity-logs');
        setLogs(data);
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load section data.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [eventStatusFilter, hasPermission, showToast]);

  useEffect(() => {
    loadSection(tab);
  }, [tab, loadSection]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  // --- Application actions ---
  const approveApplication = async (appId, applicantEmail = null) => {
    try {
      const { data } = await api.post(`/admin/club-applications/${appId}/approve`, { note: 'Verified and approved' });
      showToast(data.message, 'success');
      if (data.dev_activation_link) {
        setDevActivationLink({ email: applicantEmail || selectedApp?.email, link: data.dev_activation_link });
      }
      setSelectedApp(null);
      loadSection('applications');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const rejectApplication = async (appId, noteOverride = null) => {
    try {
      const { data } = await api.post(`/admin/club-applications/${appId}/reject`, {
        note: noteOverride || rejectNote || 'Application could not be verified.',
      });
      showToast(data.message, 'success');
      setRejectNote('');
      setSelectedApp(null);
      loadSection('applications');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  // --- Event actions ---
  const approveEvent = async (id) => {
    try {
      const { data } = await api.post(`/admin/events/${id}/approve`);
      showToast(data.message, 'success');
      loadSection('events');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const rejectEvent = async (id) => {
    const note = window.prompt('Reason for rejecting this event:', 'Please update the poster or registration details.');
    if (note === null) return;
    try {
      const { data } = await api.post(`/admin/events/${id}/reject`, { note });
      showToast(data.message, 'success');
      loadSection('events');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const togglePublishEvent = async (id) => {
    try {
      await api.post(`/admin/events/${id}/unpublish`);
      showToast('Publish status updated.', 'success');
      loadSection('events');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteEvent = async (ev) => {
    if (!window.confirm(`Permanently delete event "${ev.title}"?`)) return;
    try {
      await api.delete(`/events/${ev.id}`);
      showToast('Event deleted.', 'success');
      loadSection('events');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const openEditEventModal = (ev) => {
    setEditingEvent(ev);
    setEventEditPoster(null);
    setEventEditForm({
      title: ev.title,
      description: ev.description,
      cost: String(ev.cost),
      event_date: ev.event_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
      venue: ev.venue,
      whatsapp_link: ev.whatsapp_link,
      registration_link: ev.registration_link,
      eligible_groups: ev.eligible_groups || [],
    });
  };

  const saveAdminEventEdit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(eventEditForm).forEach(([k, v]) => {
      fd.append(k, k === 'eligible_groups' ? JSON.stringify(v) : v);
    });
    if (eventEditPoster) fd.append('poster', eventEditPoster);
    try {
      await api.put(`/events/${editingEvent.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      showToast('Event updated and logged in activity audit.', 'success');
      setEditingEvent(null);
      loadSection('events');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  // --- Video actions ---
  const approveVideo = async (id) => {
    try {
      await api.post(`/admin/videos/${id}/approve`);
      showToast('Video approved and published.', 'success');
      loadSection('videos');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const rejectVideo = async (id) => {
    const note = window.prompt('Rejection reason:', 'Does not meet content guidelines.');
    if (note === null) return;
    try {
      await api.post(`/admin/videos/${id}/reject`, { note });
      showToast('Video rejected.', 'success');
      loadSection('videos');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteVideo = async (v) => {
    if (!window.confirm(`Delete video "${v.title}"?`)) return;
    try {
      await api.delete(`/videos/${v.id}`);
      showToast('Video deleted.', 'success');
      loadSection('videos');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  // --- Club / Head / Admin / Settings ---
  const handleCreateClub = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/clubs', clubForm);
      showToast('Club created.', 'success');
      setAddClubOpen(false);
      setClubForm({ name: '', description: '', contact_email: '', category: 'Technical' });
      loadSection('clubs');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleClubActive = async (c) => {
    try {
      await api.put(`/admin/clubs/${c.id}`, { is_active: !c.is_active });
      showToast(`Club ${c.is_active ? 'deactivated' : 'activated'}.`, 'success');
      loadSection('clubs');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const openEditClubModal = (c) => {
    setEditingClub(c);
    setClubEditForm({
      name: c.name || '',
      description: c.description || '',
      contact_email: c.contact_email || '',
      category: c.category || '',
    });
  };

  const handleSaveClubEdit = async (e) => {
    e.preventDefault();
    if (!editingClub) return;
    try {
      await api.put(`/admin/clubs/${editingClub.id}`, {
        name: clubEditForm.name.trim(),
        description: clubEditForm.description.trim(),
        contact_email: clubEditForm.contact_email.trim() || null,
        category: clubEditForm.category.trim() || null,
      });
      showToast('Club updated successfully.', 'success');
      setEditingClub(null);
      loadSection('clubs');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const resendHeadActivation = async (h) => {
    try {
      const { data } = await api.post(`/admin/club-heads/${h.id}/resend-activation`);
      showToast(data.message, data.email_delivery?.status === 'sent' ? 'success' : 'info');
      if (data.dev_activation_link) {
        setDevActivationLink({ email: h.email, link: data.dev_activation_link });
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCreateHead = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/admin/club-heads', {
        ...headForm,
        club_id: Number(headForm.club_id),
        send_activation_email: true,
      });
      showToast(data.message, 'success');
      if (data.dev_activation_link) {
        setDevActivationLink({ email: headForm.email, link: data.dev_activation_link });
      }
      setAddHeadOpen(false);
      setHeadForm({ full_name: '', email: '', phone: '', club_id: '', register_number: '', designation: 'Club Head' });
      loadSection('club_heads');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleHeadSuspend = async (h) => {
    try {
      await api.put(`/admin/club-heads/${h.id}`, { is_suspended: !h.is_suspended });
      showToast(`Account ${h.is_suspended ? 'reactivated' : 'suspended'}.`, 'success');
      loadSection('club_heads');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteHead = async (h) => {
    if (!window.confirm(`Remove Club Head ${h.email}?`)) return;
    try {
      await api.delete(`/admin/club-heads/${h.id}`);
      showToast('Club Head removed.', 'success');
      loadSection('club_heads');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/admin/administrators', {
        ...adminForm,
        send_activation_email: true,
      });
      showToast(data.message, 'success');
      if (data.dev_activation_link) {
        setDevActivationLink({ email: adminForm.email, link: data.dev_activation_link });
      }
      setAddAdminOpen(false);
      setAdminForm({ full_name: '', email: '', title: 'Event Moderator', permissions: [] });
      loadSection('admins');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/admin/settings', { settings: settingsDraft });
      showToast('Website settings saved.', 'success');
      loadSection('settings');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleUserSuspend = async (u) => {
    try {
      await api.put(`/admin/users/${u.id}/toggle-active`);
      showToast('User status updated.', 'success');
      loadSection('users');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const visibleMenu = MENU.filter((item) => !item.perm || hasPermission(item.perm));

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-navy-950 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-extrabold text-white">KLU Events Hub</div>
              <div className="text-[10px] uppercase tracking-wider text-sky-300">Admin Console</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleMenu.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setTab(item.key);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                  active ? 'bg-electric-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'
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
            {user?.is_super_admin && (
              <span className="mt-1 inline-block rounded bg-electric-600/30 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                Primary Admin
              </span>
            )}
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2 text-xs font-semibold text-slate-200 transition hover:bg-rose-600 hover:border-rose-600 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="rounded-lg p-1.5 hover:bg-slate-100 lg:hidden">
              <Menu className="h-5 w-5 text-navy-900" />
            </button>
            <div>
              <h1 className="font-display text-lg font-extrabold text-navy-900">
                {visibleMenu.find((m) => m.key === tab)?.label || 'Admin Console'}
              </h1>
              <p className="text-xs text-slate-500">Full platform moderation &amp; governance control</p>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {devActivationLink && (
            <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <strong>Activation Link Notice (SMTP failed or not configured):</strong> Copy this one-time link for{' '}
                  <strong>{devActivationLink.email}</strong>:
                  <div className="mt-1.5 break-all rounded bg-white px-3 py-1.5 font-mono text-[11px] text-navy-900">
                    {devActivationLink.link}
                  </div>
                </div>
                <button onClick={() => setDevActivationLink(null)} className="text-amber-700 hover:text-amber-950">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <LoadingSpinner label="Loading data from database..." />
          ) : (
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              {/* OVERVIEW */}
              {tab === 'overview' && overview && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      { label: 'Registered Clubs', val: overview.metrics.total_clubs, sub: `${overview.metrics.active_clubs} active` },
                      { label: 'Approved Club Heads', val: overview.metrics.total_club_heads, sub: 'Active coordinators' },
                      { label: 'Pending Applications', val: overview.metrics.pending_applications, sub: 'Awaiting ID review', warn: overview.metrics.pending_applications > 0 },
                      { label: 'Published Events', val: overview.metrics.published_events, sub: `${overview.metrics.total_events} total` },
                      { label: 'Pending Events', val: overview.metrics.pending_events, sub: 'Awaiting moderation', warn: overview.metrics.pending_events > 0 },
                      { label: 'Uploaded Videos', val: overview.metrics.total_videos, sub: `${overview.metrics.pending_videos} pending review` },
                    ].map((m) => (
                      <div key={m.label} className={`surface-card p-5 ${m.warn ? 'border-amber-300 bg-amber-50/40' : ''}`}>
                        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{m.label}</div>
                        <div className="mt-2 font-display text-3xl font-extrabold text-navy-900">{m.val}</div>
                        <div className="mt-1 text-xs text-slate-500">{m.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div className="surface-card p-6">
                    <h2 className="font-display text-base font-bold text-navy-900">Recent Platform Activity</h2>
                    <div className="mt-4 divide-y divide-slate-100">
                      {overview.recent_activity.length === 0 ? (
                        <p className="py-4 text-sm text-slate-500">No recent activity logged yet.</p>
                      ) : (
                        overview.recent_activity.map((log) => (
                          <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                            <div>
                              <span className="font-semibold text-navy-900">{log.summary}</span>
                              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {log.action}
                              </span>
                            </div>
                            <span className="text-slate-400">
                              {new Date(log.created_at).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* CLUB REGISTRATION REQUESTS */}
              {tab === 'applications' && (
                <div className="surface-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Applicant</th>
                          <th className="px-4 py-3">Club Name</th>
                          <th className="px-4 py-3">Register No.</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Phone</th>
                          <th className="px-4 py-3">Submitted</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {applications.length === 0 ? (
                          <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No club head applications yet.</td></tr>
                        ) : (
                          applications.map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-semibold text-navy-900">{a.applicant_name}</td>
                              <td className="px-4 py-3 font-medium text-electric-700">{a.club_name}</td>
                              <td className="px-4 py-3 text-xs">{a.register_number}</td>
                              <td className="px-4 py-3 text-xs">{a.email}</td>
                              <td className="px-4 py-3 text-xs">{a.phone}</td>
                              <td className="px-4 py-3 text-xs text-slate-500">{new Date(a.submitted_at).toLocaleDateString('en-IN')}</td>
                              <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-1.5">
                                  <button onClick={() => setSelectedApp(a)} className="btn-secondary !px-3 !py-1.5 !text-xs">
                                    View Details
                                  </button>
                                  {a.status === 'pending' && (
                                    <>
                                      <button
                                        onClick={() => approveApplication(a.id, a.email)}
                                        className="btn-primary !px-3 !py-1.5 !text-xs"
                                      >
                                        Approve
                                      </button>
                                      <button
                                        onClick={() => {
                                          const note = window.prompt('Reason for rejecting this application:', 'Application could not be verified.');
                                          if (note !== null) rejectApplication(a.id, note);
                                        }}
                                        className="btn-danger !px-3 !py-1.5 !text-xs"
                                      >
                                        Reject
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* MANAGE CLUB HEADS */}
              {tab === 'club_heads' && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button onClick={() => setAddHeadOpen(true)} className="btn-primary !text-xs">
                      <Plus className="h-4 w-4" /> Add Club Head
                    </button>
                  </div>
                  <div className="surface-card overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Club</th>
                          <th className="px-4 py-3">Reg. No.</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {clubHeads.map((h) => (
                          <tr key={h.id}>
                            <td className="px-4 py-3 font-semibold text-navy-900">{h.full_name}</td>
                            <td className="px-4 py-3 text-xs">{h.email}</td>
                            <td className="px-4 py-3 text-xs font-semibold text-electric-700">{h.club_name}</td>
                            <td className="px-4 py-3 text-xs">{h.register_number || '—'}</td>
                            <td className="px-4 py-3">
                              <StatusBadge
                                status={
                                  h.is_suspended
                                    ? 'suspended'
                                    : h.is_activated
                                    ? 'active'
                                    : 'Awaiting password setup'
                                }
                              />
                            </td>
                            <td className="px-4 py-3 flex flex-wrap gap-2">
                              {!h.is_activated && !h.is_suspended && (
                                <button
                                  onClick={() => resendHeadActivation(h)}
                                  className="btn-primary !px-2.5 !py-1 !text-xs"
                                >
                                  Resend email
                                </button>
                              )}
                              <button onClick={() => toggleHeadSuspend(h)} className="btn-secondary !px-2.5 !py-1 !text-xs">
                                {h.is_suspended ? 'Reactivate' : 'Suspend'}
                              </button>
                              <button onClick={() => deleteHead(h)} className="btn-danger !px-2.5 !py-1 !text-xs">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* MANAGE CLUBS */}
              {tab === 'clubs' && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button onClick={() => setAddClubOpen(true)} className="btn-primary !text-xs">
                      <Plus className="h-4 w-4" /> Create Club
                    </button>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {clubs.map((c) => (
                      <div key={c.id} className="surface-card p-5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display text-base font-bold text-navy-900">{c.name}</h3>
                            <span className="text-xs text-slate-500">{c.category || 'Club'}</span>
                          </div>
                          <StatusBadge status={c.is_active ? 'active' : 'inactive'} />
                        </div>
                        <p className="mt-2 text-xs text-slate-600 line-clamp-3">{c.description}</p>
                        <div className="mt-3 text-xs font-medium text-slate-500">
                          {c.events_count} events • {c.heads_count} club head(s)
                        </div>
                        <div className="mt-4 flex gap-2">
                          <button onClick={() => openEditClubModal(c)} className="btn-secondary flex-1 !py-1.5 !text-xs">
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button onClick={() => toggleClubActive(c)} className="btn-secondary flex-1 !py-1.5 !text-xs">
                            {c.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* MANAGE EVENTS */}
              {tab === 'events' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {['', 'pending', 'approved', 'rejected'].map((st) => (
                      <button
                        key={st || 'all'}
                        onClick={() => setEventStatusFilter(st)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                          eventStatusFilter === st ? 'bg-navy-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        {st || 'All Events'}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3">
                    {events.length === 0 ? (
                      <div className="surface-card p-8 text-center text-sm text-slate-500">No events match this filter.</div>
                    ) : (
                      events.map((ev) => (
                        <div key={ev.id} className="surface-card flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
                          {ev.poster_url && (
                            <img src={resolveMediaUrl(ev.poster_url)} alt={ev.title} className="h-24 w-full rounded-xl object-cover lg:w-36" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold uppercase text-electric-600">{ev.club_name}</span>
                              <StatusBadge status={ev.status} />
                              {ev.is_published && <StatusBadge status="published" />}
                            </div>
                            <h3 className="mt-1 font-display text-base font-bold text-navy-900">{ev.title}</h3>
                            <p className="text-xs text-slate-500">
                              {formatEventDate(ev.event_date)} • {formatTime12(ev.start_time)}–{formatTime12(ev.end_time)} • {ev.venue} •{' '}
                              {ev.is_free ? 'FREE' : `₹${ev.cost}`}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {ev.status !== 'approved' && (
                              <button onClick={() => approveEvent(ev.id)} className="btn-primary !px-3 !py-1.5 !text-xs">
                                <Check className="h-3.5 w-3.5" /> Approve
                              </button>
                            )}
                            {ev.status !== 'rejected' && (
                              <button onClick={() => rejectEvent(ev.id)} className="btn-secondary !px-3 !py-1.5 !text-xs text-rose-600 border-rose-200">
                                Reject
                              </button>
                            )}
                            {ev.status === 'approved' && (
                              <button onClick={() => togglePublishEvent(ev.id)} className="btn-secondary !px-3 !py-1.5 !text-xs">
                                {ev.is_published ? <><EyeOff className="h-3.5 w-3.5" /> Unpublish</> : <><Eye className="h-3.5 w-3.5" /> Publish</>}
                              </button>
                            )}
                            <button onClick={() => openEditEventModal(ev)} className="btn-secondary !px-3 !py-1.5 !text-xs">
                              <Edit3 className="h-3.5 w-3.5" /> Edit
                            </button>
                            <button onClick={() => deleteEvent(ev)} className="btn-danger !px-2.5 !py-1.5 !text-xs">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* MANAGE VIDEOS */}
              {tab === 'videos' && (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {videos.length === 0 ? (
                    <div className="surface-card col-span-full p-8 text-center text-sm text-slate-500">No uploaded videos yet.</div>
                  ) : (
                    videos.map((v) => (
                      <div key={v.id} className="surface-card overflow-hidden">
                        <video src={resolveMediaUrl(v.video_url)} controls preload="metadata" className="h-44 w-full bg-black" />
                        <div className="p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-electric-600">{v.club_name}</span>
                            <StatusBadge status={v.status} />
                          </div>
                          <h3 className="mt-1 text-sm font-bold text-navy-900">{v.title}</h3>
                          <p className="mt-1 text-xs text-slate-500">{v.description}</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {v.status !== 'approved' && (
                              <button onClick={() => approveVideo(v.id)} className="btn-primary !px-2.5 !py-1 !text-xs">Approve</button>
                            )}
                            {v.status !== 'rejected' && (
                              <button onClick={() => rejectVideo(v.id)} className="btn-secondary !px-2.5 !py-1 !text-xs">Reject</button>
                            )}
                            <button onClick={() => deleteVideo(v)} className="btn-danger !px-2.5 !py-1 !text-xs">Delete</button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* MANAGE USERS */}
              {tab === 'users' && (
                <div className="surface-card overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3 font-semibold text-navy-900">{u.full_name}</td>
                          <td className="px-4 py-3 text-xs">{u.email}</td>
                          <td className="px-4 py-3 text-xs uppercase font-semibold text-slate-600">{u.role}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={u.is_suspended ? 'suspended' : u.is_activated ? 'active' : 'pending'} />
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => toggleUserSuspend(u)} className="btn-secondary !px-2.5 !py-1 !text-xs">
                              {u.is_suspended ? 'Reactivate' : 'Suspend'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* MANAGE ADMINISTRATORS */}
              {tab === 'admins' && (
                <div className="space-y-4">
                  {user?.is_super_admin && (
                    <div className="flex justify-end">
                      <button onClick={() => setAddAdminOpen(true)} className="btn-primary !text-xs">
                        <Plus className="h-4 w-4" /> Add Administrator
                      </button>
                    </div>
                  )}
                  <div className="surface-card overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Title</th>
                          <th className="px-4 py-3">Permissions</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {adminsData.administrators.map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-3 font-semibold text-navy-900">{a.full_name}</td>
                            <td className="px-4 py-3 text-xs">{a.email}</td>
                            <td className="px-4 py-3 text-xs">{a.title}</td>
                            <td className="px-4 py-3">
                              {a.is_super_admin ? (
                                <span className="rounded bg-electric-500/15 px-2 py-0.5 text-[10px] font-bold text-electric-700">ALL (Primary Admin)</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {a.permissions.map((p) => (
                                    <span key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">{p}</span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={a.is_suspended ? 'suspended' : a.is_activated ? 'active' : 'pending'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* WEBSITE SETTINGS */}
              {tab === 'settings' && (
                <form onSubmit={saveSettings} className="surface-card max-w-3xl space-y-4 p-6">
                  {siteSettings.map((row) => (
                    <div key={row.key}>
                      <label className="label-text">{row.key.replace(/_/g, ' ')}</label>
                      <input
                        type="text"
                        value={settingsDraft[row.key] ?? ''}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, [row.key]: e.target.value })}
                        className="input-field"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">{row.description}</p>
                    </div>
                  ))}
                  <button type="submit" className="btn-primary">Save Website Settings</button>
                </form>
              )}

              {/* ACTIVITY LOGS */}
              {tab === 'logs' && (
                <div className="surface-card overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Actor</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Summary</th>
                        <th className="px-4 py-3">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {logs.map((l) => (
                        <tr key={l.id}>
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{new Date(l.created_at).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-2.5 font-medium">{l.actor_email || 'public'} ({l.actor_role})</td>
                          <td className="px-4 py-2.5 font-mono text-electric-700">{l.action}</td>
                          <td className="px-4 py-2.5 text-slate-700">{l.summary}</td>
                          <td className="px-4 py-2.5 text-slate-400">{l.ip_address || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* Application Detail Modal with Protected Student ID Image */}
      <Modal
        open={Boolean(selectedApp)}
        onClose={() => { setSelectedApp(null); setRejectNote(''); }}
        title={`Application: ${selectedApp?.club_name}`}
        subtitle={`Submitted by ${selectedApp?.applicant_name}`}
        maxWidth="max-w-3xl"
      >
        {selectedApp && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 text-sm">
                <div><span className="text-slate-500">Applicant:</span> <strong>{selectedApp.applicant_name}</strong></div>
                <div><span className="text-slate-500">Register No.:</span> <strong>{selectedApp.register_number}</strong></div>
                <div><span className="text-slate-500">Email:</span> <strong>{selectedApp.email}</strong></div>
                <div><span className="text-slate-500">Phone:</span> <strong>{selectedApp.phone}</strong></div>
                <div><span className="text-slate-500">Status:</span> <StatusBadge status={selectedApp.status} /></div>
              </div>
              {selectedApp.club_logo_url && (
                <div>
                  <div className="label-text">Submitted Club Logo</div>
                  <img src={resolveMediaUrl(selectedApp.club_logo_url)} alt="Club logo" className="h-28 w-28 rounded-xl border border-slate-200 object-cover" />
                </div>
              )}
            </div>

            <div>
              <div className="label-text">Club Description</div>
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{selectedApp.club_description}</p>
            </div>

            <div>
              <div className="label-text">Student ID Card Photo (Admin-Only Protected Access)</div>
              <AuthImage
                endpoint={selectedApp.id_card_endpoint}
                alt="Student ID Card"
                className="max-h-64 rounded-xl border border-slate-200 object-contain"
              />
            </div>

            {selectedApp.status === 'pending' && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <input
                  type="text"
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="Optional rejection reason (sent if rejected)"
                  className="input-field"
                />
                <div className="flex flex-wrap gap-3">
                  <button onClick={() => approveApplication(selectedApp.id)} className="btn-primary flex-1">
                    Accept &amp; Send Activation Link
                  </button>
                  <button onClick={() => rejectApplication(selectedApp.id)} className="btn-danger flex-1">
                    Reject Application
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Club Modal */}
      <Modal open={Boolean(editingClub)} onClose={() => setEditingClub(null)} title="Edit Club Details">
        <form onSubmit={handleSaveClubEdit} className="space-y-4">
          <input required placeholder="Club Name" value={clubEditForm.name} onChange={(e) => setClubEditForm({ ...clubEditForm, name: e.target.value })} className="input-field" />
          <input placeholder="Category (e.g., Technical, Cultural)" value={clubEditForm.category} onChange={(e) => setClubEditForm({ ...clubEditForm, category: e.target.value })} className="input-field" />
          <input type="email" placeholder="Contact Email" value={clubEditForm.contact_email} onChange={(e) => setClubEditForm({ ...clubEditForm, contact_email: e.target.value })} className="input-field" />
          <textarea rows={3} placeholder="Club description" value={clubEditForm.description} onChange={(e) => setClubEditForm({ ...clubEditForm, description: e.target.value })} className="input-field" />
          <button type="submit" className="btn-primary w-full">Save Club Changes</button>
        </form>
      </Modal>

      {/* Add Club Modal */}
      <Modal open={addClubOpen} onClose={() => setAddClubOpen(false)} title="Create New Club">
        <form onSubmit={handleCreateClub} className="space-y-4">
          <input required placeholder="Club Name" value={clubForm.name} onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })} className="input-field" />
          <input placeholder="Category (e.g., Technical, Cultural)" value={clubForm.category} onChange={(e) => setClubForm({ ...clubForm, category: e.target.value })} className="input-field" />
          <input type="email" placeholder="Contact Email" value={clubForm.contact_email} onChange={(e) => setClubForm({ ...clubForm, contact_email: e.target.value })} className="input-field" />
          <textarea rows={3} placeholder="Club description" value={clubForm.description} onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })} className="input-field" />
          <button type="submit" className="btn-primary w-full">Create Club</button>
        </form>
      </Modal>

      {/* Add Club Head Modal */}
      <Modal open={addHeadOpen} onClose={() => setAddHeadOpen(false)} title="Add Club Head">
        <form onSubmit={handleCreateHead} className="space-y-4">
          <input required placeholder="Full Name" value={headForm.full_name} onChange={(e) => setHeadForm({ ...headForm, full_name: e.target.value })} className="input-field" />
          <input required type="email" placeholder="Email" value={headForm.email} onChange={(e) => setHeadForm({ ...headForm, email: e.target.value })} className="input-field" />
          <input placeholder="Phone" value={headForm.phone} onChange={(e) => setHeadForm({ ...headForm, phone: e.target.value })} className="input-field" />
          <input placeholder="Register Number" value={headForm.register_number} onChange={(e) => setHeadForm({ ...headForm, register_number: e.target.value })} className="input-field" />
          <select required value={headForm.club_id} onChange={(e) => setHeadForm({ ...headForm, club_id: e.target.value })} className="input-field">
            <option value="">Assign Club...</option>
            {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button type="submit" className="btn-primary w-full">Send Activation Invite</button>
        </form>
      </Modal>

      {/* Add Admin Modal */}
      <Modal open={addAdminOpen} onClose={() => setAddAdminOpen(false)} title="Add Administrator">
        <form onSubmit={handleCreateAdmin} className="space-y-4">
          <input required placeholder="Full Name" value={adminForm.full_name} onChange={(e) => setAdminForm({ ...adminForm, full_name: e.target.value })} className="input-field" />
          <input required type="email" placeholder="Email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} className="input-field" />
          <input placeholder="Role Title" value={adminForm.title} onChange={(e) => setAdminForm({ ...adminForm, title: e.target.value })} className="input-field" />
          <div>
            <div className="label-text">Assigned Permissions</div>
            <div className="grid grid-cols-2 gap-2">
              {adminsData.available_permissions.map((perm) => (
                <label key={perm} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={adminForm.permissions.includes(perm)}
                    onChange={() => {
                      setAdminForm((prev) => ({
                        ...prev,
                        permissions: prev.permissions.includes(perm)
                          ? prev.permissions.filter((p) => p !== perm)
                          : [...prev.permissions, perm],
                      }));
                    }}
                  />
                  <span>{perm}</span>
                </label>
              ))}
            </div>
          </div>
          <button type="submit" className="btn-primary w-full">Create &amp; Invite Admin</button>
        </form>
      </Modal>

      {/* Admin Edit Event Modal */}
      <Modal open={Boolean(editingEvent)} onClose={() => setEditingEvent(null)} title="Admin Edit Event">
        <form onSubmit={saveAdminEventEdit} className="space-y-3">
          <input required value={eventEditForm.title} onChange={(e) => setEventEditForm({ ...eventEditForm, title: e.target.value })} className="input-field" placeholder="Title" />
          <textarea rows={3} required value={eventEditForm.description} onChange={(e) => setEventEditForm({ ...eventEditForm, description: e.target.value })} className="input-field" placeholder="Description" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min="0" value={eventEditForm.cost} onChange={(e) => setEventEditForm({ ...eventEditForm, cost: e.target.value })} className="input-field" placeholder="Cost" />
            <input type="date" value={eventEditForm.event_date} onChange={(e) => setEventEditForm({ ...eventEditForm, event_date: e.target.value })} className="input-field" />
            <input type="time" value={eventEditForm.start_time} onChange={(e) => setEventEditForm({ ...eventEditForm, start_time: e.target.value })} className="input-field" />
            <input type="time" value={eventEditForm.end_time} onChange={(e) => setEventEditForm({ ...eventEditForm, end_time: e.target.value })} className="input-field" />
          </div>
          <input value={eventEditForm.venue} onChange={(e) => setEventEditForm({ ...eventEditForm, venue: e.target.value })} className="input-field" placeholder="Venue" />
          <input type="url" value={eventEditForm.registration_link} onChange={(e) => setEventEditForm({ ...eventEditForm, registration_link: e.target.value })} className="input-field" placeholder="Registration link" />
          <div className="flex gap-2">
            {GROUP_OPTIONS.map((g) => (
              <label key={g} className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={eventEditForm.eligible_groups.includes(g)}
                  onChange={() => setEventEditForm((prev) => ({
                    ...prev,
                    eligible_groups: prev.eligible_groups.includes(g)
                      ? prev.eligible_groups.filter((x) => x !== g)
                      : [...prev.eligible_groups, g],
                  }))}
                />
                {g}
              </label>
            ))}
          </div>
          <input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setEventEditPoster(e.target.files?.[0] || null)} className="text-xs" />
          <button type="submit" className="btn-primary w-full">Save Admin Changes</button>
        </form>
      </Modal>
    </div>
  );
}

