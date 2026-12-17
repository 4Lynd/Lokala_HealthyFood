'use client';

import { useState } from 'react';
import type { UserResponse } from '@lokala/shared';
import { siteContent } from '../content/site';
import { Button, ButtonLink } from './ui/button';

interface HeaderAuthActionsProps {
  user: UserResponse | null;
  isBootstrapping: boolean;
  onLogout: () => Promise<void>;
}

function getWorkspaceDestination(role: UserResponse['role']): { href: string; label: string } {
  if (role === 'ADMIN') {
    return { href: '/admin', label: 'Ke Panel Admin' };
  }
  if (role === 'CHEF') {
    return { href: '/chef', label: 'Ke Dapur Chef' };
  }
  return { href: '/packages', label: 'Ke Area Pelanggan' };
}

export function HeaderAuthActions({
  user,
  isBootstrapping,
  onLogout,
}: HeaderAuthActionsProps) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { header } = siteContent;

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (isBootstrapping) {
    return (
      <span className="inline-flex min-h-[40px] items-center text-sm text-muted-foreground sm:min-h-[48px]">
        Memuat sesi...
      </span>
    );
  }

  if (user) {
    const destination = getWorkspaceDestination(user.role);
    return (
      <>
        <ButtonLink
          href={destination.href}
          variant="default"
          size="sm"
          className="sm:min-h-[48px] sm:px-6 sm:text-base"
        >
          {destination.label}
        </ButtonLink>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="sm:min-h-[48px] sm:px-6 sm:text-base"
        >
          {isLoggingOut ? 'Keluar...' : 'Keluar'}
        </Button>
      </>
    );
  }

  return (
    <>
      <ButtonLink
        href={header.loginLink.href}
        variant="outline"
        size="sm"
        className="sm:min-h-[48px] sm:px-6 sm:text-base"
      >
        {header.loginLink.label}
      </ButtonLink>
      <ButtonLink
        href={header.registerLink.href}
        variant="default"
        size="sm"
        className="sm:min-h-[48px] sm:px-6 sm:text-base"
      >
        {header.registerLink.label}
      </ButtonLink>
    </>
  );
}
