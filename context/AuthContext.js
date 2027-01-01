'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { signIn, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import { getLoginErrorMessage } from '@/libs/auth-rate-limits';
import { getRegistrationErrorMessage } from '@/libs/registration-error';

const AuthContext = createContext(null);

async function getSessionUser() {
  const response = await fetch('/api/auth/session', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Unable to load the account session.');
  const session = await response.json();
  return session?.user || null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const { error: toastError } = useToast();

  const refreshSession = useCallback(async () => {
    const sessionUser = await getSessionUser();
    setUser(sessionUser);
    return sessionUser;
  }, []);

  useEffect(() => {
    let active = true;
    getSessionUser()
      .then((sessionUser) => {
        if (active) setUser(sessionUser);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = async (email, password) => {
    setIsLoading(true);
    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });
      if (result?.error || !result?.ok) {
        return {
          success: false,
          error: getLoginErrorMessage(result?.error),
        };
      }

      const sessionUser = await refreshSession();
      if (!sessionUser) {
        return { success: false, error: 'Unable to establish a secure session. Please try again.' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Sign-in is temporarily unavailable. Please try again.' };
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (name, username, email, password) => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, username, email, password }),
      });
      const result = await response.json();
      if (!response.ok) {
        return {
          success: false,
          error: getRegistrationErrorMessage({
            status: response.status,
            retryAfter: response.headers.get('Retry-After'),
            message: result.error,
          }),
        };
      }
      return { success: true, message: result.message };
    } catch {
      return { success: false, error: 'Registration is temporarily unavailable. Please try again.' };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    const accountId = user?.id;
    try {
      await signOut({ redirect: false });
      setUser(null);
      if (accountId && typeof window !== 'undefined') {
        try {
          const suffix = `_account_${accountId}`;
          Object.keys(window.localStorage)
            .filter((key) => key.startsWith('oneme_') && key.endsWith(suffix))
            .forEach((key) => window.localStorage.removeItem(key));
        } catch {
          // Ignore storage access errors during logout cleanup.
        }
      }
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
      }
      router.push('/login');
    } catch {
      toastError('Unable to end the session right now. Please try again.');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        signup,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
