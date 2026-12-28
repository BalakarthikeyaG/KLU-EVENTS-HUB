import React, { useEffect, useState } from 'react';
import api from '../api/client';

/**
 * Fetches private images (such as student ID card photos) using the authenticated API client
 * and renders them via an object URL so they are never exposed through public static routes.
 */
export default function AuthImage({ endpoint, alt = 'Protected document', className = '' }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = null;

    async function load() {
      setError(false);
      setSrc(null);
      try {
        const cleanPath = endpoint.replace(/^\/api\/v1/, '');
        const response = await api.get(cleanPath, { responseType: 'blob' });
        if (!active) return;
        objectUrl = URL.createObjectURL(response.data);
        setSrc(objectUrl);
      } catch {
        if (active) setError(true);
      }
    }
    if (endpoint) load();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint]);

  if (error) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700">
        Unable to load protected ID image.
      </div>
    );
  }
  if (!src) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500">
        Loading protected image...
      </div>
    );
  }
  return <img src={src} alt={alt} className={className} />;
}

