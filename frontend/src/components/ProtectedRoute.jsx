import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from './LoadingSpinner';

export default function ProtectedRoute({ allowedRole, redirectTo = '/', children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingSpinner fullScreen label="Verifying secure session..." />;
  }
  if (!user) {
    return <Navigate to={redirectTo} replace />;
  }
  if (allowedRole && user.role !== allowedRole) {
    return <Navigate to={redirectTo} replace />;
  }
  return children;
}

