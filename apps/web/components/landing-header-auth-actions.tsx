'use client';

import { useAuth } from '../app/providers';
import { HeaderAuthActions } from './header-auth-actions';

export function LandingHeaderAuthActions() {
  const { user, isBootstrapping, logout } = useAuth();
  return (
    <HeaderAuthActions
      user={user}
      isBootstrapping={isBootstrapping}
      onLogout={logout}
    />
  );
}
