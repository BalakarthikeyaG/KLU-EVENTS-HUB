import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, FileCheck2, ShieldAlert, Upload } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import AnimatedBackground from '../components/AnimatedBackground';
import { useToast } from '../components/Toast';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_MB = 2;

export default function ClubHeadRegister() {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    club_name: '',
    applicant_name: '',
    register_number: '',
    email: '',
    phone: '',
    club_description: '',
  });
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [idFile, setIdFile] = useState(null);
  const [idPreview, setIdPreview] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);

  const validateImage = (file, label) => {
    if (!file) return `${label} is required.`;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return `${label} must be JPG, JPEG, PNG, or WebP.`;
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      return `${label} exceeds the ${MAX_IMAGE_MB} MB limit (${(file.size / 1024 / 1024).toFixed(2)} MB).`;
    }
    return null;
  };

  const handleFileChange = (e, kind) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const msg = validateImage(file, kind === 'logo' ? 'Club logo' : 'Student ID card photo');
    if (msg) {
      setError(msg);
      showToast(msg, 'error');
      e.target.value = '';
      return;
    }
    setError('');
    const url = URL.createObjectURL(file);
    if (kind === 'logo') {
      setLogoFile(file);
      setLogoPreview(url);
    } else {
      setIdFile(file);
      setIdPreview(url);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const logoErr = validateImage(logoFile, 'Club logo');
    if (logoErr) return setError(logoErr);
    const idErr = validateImage(idFile, 'Student ID card photo');
    if (idErr) return setError(idErr);

    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v.trim()));
    fd.append('club_logo', logoFile);
    fd.append('id_card_photo', idFile);

    setSubmitting(true);
    try {
      const { data } = await api.post('/clubs/apply', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSubmitted(data);
      showToast('Club Head application submitted for review!', 'success');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not submit your application.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <AnimatedBackground />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-3xl"
      >
        <Link
          to="/club-head/login"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Club Head Login
        </Link>

        <div className="rounded-2xl border border-white/15 bg-white p-7 shadow-2xl sm:p-9">
          {submitted ? (
            <div className="py-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-extrabold text-navy-900">
                Application Submitted!
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
                {submitted.message}
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-bold text-amber-800">
                Status: {submitted.status?.toUpperCase()} • Application #{submitted.id}
              </div>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Link to="/" className="btn-secondary">Return Home</Link>
                <Link to="/events" className="btn-primary">Browse Student Events</Link>
              </div>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-100 pb-5">
                <h1 className="font-display text-2xl font-extrabold text-navy-900">
                  Register as Club Head
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Submit your club profile and student ID for administrator verification. Once approved, you will receive a secure one-time link to create your password.
                </p>
              </div>

              {error && (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label-text">Club Name *</label>
                    <input
                      type="text"
                      required
                      value={form.club_name}
                      onChange={(e) => setForm({ ...form, club_name: e.target.value })}
                      placeholder="e.g., SPYROS"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">Club Head Full Name *</label>
                    <input
                      type="text"
                      required
                      value={form.applicant_name}
                      onChange={(e) => setForm({ ...form, applicant_name: e.target.value })}
                      placeholder="Enter your full name"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">College Register Number *</label>
                    <input
                      type="text"
                      required
                      value={form.register_number}
                      onChange={(e) => setForm({ ...form, register_number: e.target.value })}
                      placeholder="e.g., 9922004123"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="label-text">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 9876543210"
                      className="input-field"
                    />
                  </div>
                </div>

                <div>
                  <label className="label-text">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@klu.ac.in"
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="label-text">Club Description *</label>
                  <textarea
                    required
                    rows={3}
                    value={form.club_description}
                    onChange={(e) => setForm({ ...form, club_description: e.target.value })}
                    placeholder="Describe your club's mission, focus areas, and typical campus activities..."
                    className="input-field"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Club Logo */}
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                    <label className="label-text">Club Logo (Max 2 MB) *</label>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      onChange={(e) => handleFileChange(e, 'logo')}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-electric-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-electric-700"
                    />
                    {logoPreview ? (
                      <img src={logoPreview} alt="Logo preview" className="mt-3 h-24 w-24 rounded-xl border border-slate-200 object-cover" />
                    ) : (
                      <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                        <Upload className="h-4 w-4" /> JPG, JPEG, PNG, or WebP
                      </div>
                    )}
                  </div>

                  {/* Student ID Card */}
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                    <label className="label-text">Student ID Card Photo (Private, Max 2 MB) *</label>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      onChange={(e) => handleFileChange(e, 'id')}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-navy-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:bg-navy-800"
                    />
                    {idPreview ? (
                      <img src={idPreview} alt="ID Preview" className="mt-3 h-24 w-auto rounded-lg border border-slate-200 object-cover" />
                    ) : (
                      <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                        <FileCheck2 className="h-4 w-4 text-electric-600" /> Visible only to authorized admins
                      </div>
                    )}
                  </div>
                </div>

                <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
                  {submitting ? 'Submitting Application...' : 'Submit Club Head Application'}
                </button>
              </form>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

