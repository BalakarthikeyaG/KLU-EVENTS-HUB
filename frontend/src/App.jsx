import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import ProtectedRoute from './components/ProtectedRoute';

import LandingPage from './pages/LandingPage';
import StudentDashboard from './pages/StudentDashboard';
import ClubHeadLogin from './pages/ClubHeadLogin';
import ClubHeadRegister from './pages/ClubHeadRegister';
import ClubHeadDashboard from './pages/ClubHeadDashboard';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';
import ActivateAccount from './pages/ActivateAccount';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/events" element={<StudentDashboard />} />
            <Route path="/club-head/login" element={<ClubHeadLogin />} />
            <Route path="/club-head/register" element={<ClubHeadRegister />} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/activate-account" element={<ActivateAccount />} />

            <Route
              path="/club-head/dashboard"
              element={
                <ProtectedRoute allowedRole="club_head" redirectTo="/club-head/login">
                  <ClubHeadDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute allowedRole="admin" redirectTo="/admin/login">
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

