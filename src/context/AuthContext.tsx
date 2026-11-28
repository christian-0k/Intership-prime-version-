import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  ConfirmationResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  googleProvider,
  githubProvider,
  getAuthHeaders,
  createPendingUserDoc,
  ensureRootAdminDoc,
  isVerifiedRootAdminUser,
  getUserProgress,
  testFirestoreConnection,
} from '../lib/firebase';
import { getScopeForUser, syncQueueService } from '../services/syncQueueService';
import { UserProfile, UserRole, AppView, AccountStatus } from '../types/auth';
import { usePlatformConfig } from './PlatformConfigContext';
import {
  VIEW_TO_PATH,
  ROLE_DEFAULT_VIEW,
  PUBLIC_VIEWS,
  ROLE_PERMITTED_VIEWS,
  pathToView,
} from '../routes/routeConfig';

export const DEMO_PERSONAS_ENABLED: boolean =
  !import.meta.env.PROD && (import.meta.env.VITE_ENABLE_DEMO_PERSONAS ?? 'true') === 'true';

const DEMO_STORAGE_KEY = 'netmentor_demo_persona_user';

export const TEST_PERSONAS: Record<UserRole, UserProfile> = {
  student: {
    id: 'usr-student-01',
    name: 'Alexandre Mercer',
    email: 'alexandre.m@netmentor.io',
    role: 'student',
    status: 'active',
    track: 'dual',
    joinedDate: '2025-01-15',
    completedLabs: 14,
    totalLabs: 28,
    certReadiness: 78,
    isDemoPersona: true,
  },
  instructor: {
    id: 'usr-inst-01',
    name: 'Dr. Marcus Vance (CCIE #49120)',
    email: 'm.vance@netmentor.io',
    role: 'instructor',
    status: 'active',
    track: 'networking',
    joinedDate: '2024-06-10',
    completedLabs: 28,
    totalLabs: 28,
    isDemoPersona: true,
  },
  lab_tech: {
    id: 'usr-tech-01',
    name: 'Elena Rostova',
    email: 'e.rostova@netmentor.io',
    role: 'lab_tech',
    status: 'active',
    track: 'maintenance',
    joinedDate: '2024-09-01',
    completedLabs: 0,
    totalLabs: 0,
    isDemoPersona: true,
  },
  org_manager: {
    id: 'usr-org-01',
    name: 'Sarah Chen (Director of IT Ops)',
    email: 's.chen@nexusglobal.com',
    role: 'org_manager',
    status: 'active',
    track: 'dual',
    orgName: 'Nexus Global IT',
    joinedDate: '2024-11-12',
    isDemoPersona: true,
  },
  manager: {
    id: 'usr-mgr-01',
    name: 'Nadia Moreau (Academic Director)',
    email: 'n.moreau@netmentor.io',
    role: 'manager',
    status: 'active',
    track: 'dual',
    orgName: 'NetMentor Academy',
    joinedDate: '2024-05-01',
    isDemoPersona: true,
  },
  guardian: {
    id: 'usr-guard-01',
    name: 'Arthur Vance (Workforce Sponsor)',
    email: 'a.vance@workforce-initiative.org',
    role: 'guardian',
    status: 'active',
    track: 'networking',
    linkedStudentIds: ['usr-student-01'],
    joinedDate: '2025-01-20',
    isDemoPersona: true,
  },
  admin: {
    id: 'usr-admin-01',
    name: 'Claire Dubois (Registrar Admin)',
    email: 'registrar@netmentor.io',
    role: 'admin',
    status: 'active',
    track: 'dual',
    joinedDate: '2024-03-10',
    isDemoPersona: true,
  },
  system_admin: {
    id: 'usr-sysadmin-01',
    name: 'Christian Siaben (System Admin)',
    email: 'christiansiabenankam@gmail.com',
    role: 'system_admin',
    status: 'active',
    track: 'dual',
    joinedDate: '2024-01-01',
    isDemoPersona: true,
  },
};

interface AuthContextType {
  user: UserProfile | null;
  authReady: boolean;
  currentView: AppView;
  redirectWarning: string | null;
  selectedCourseSlug: string | null;
  selectedLabId: string | null;
  clearRedirectWarning: () => void;
  setRedirectWarning: (msg: string | null) => void;
  navigateTo: (view: AppView, params?: { slug?: string; hash?: string; labId?: string }) => void;
  setSelectedCourseSlug: (slug: string | null) => void;
  setSelectedLabId: (labId: string | null) => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendPhoneOtp: (phoneNumber: string, recaptchaContainerId: string) => Promise<void>;
  verifyPhoneOtp: (code: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithGithub: () => Promise<void>;
  signInAsRole: (role: UserRole) => void;
  refreshSessionClaims: () => Promise<{ status: AccountStatus; role: UserRole | null } | null>;
  refreshUserProfile: () => Promise<void>;
  updateLocalProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        'name' | 'track' | 'preferredLanguage' | 'smsAlertsEnabled' | 'twoFactorPreference' | 'orgName'
      >
    >
  ) => void;
  completeStaffTwoFactor: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_ENTRY_PATHS = ['/login', '/signup', '/forgot-password', '/verify-email', '/reset-password'];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { settings } = usePlatformConfig();

  const [user, setUser] = useState<UserProfile | null>(() => {
    if (DEMO_PERSONAS_ENABLED) {
      try {
        const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
        if (saved) return JSON.parse(saved) as UserProfile;
      } catch {
        // Ignore storage errors
      }
    }
    return null;
  });

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [redirectWarning, setRedirectWarning] = useState<string | null>(null);
  const [selectedCourseSlug, setSelectedCourseSlug] = useState<string | null>('cisco-ccna-200-301');
  const [selectedLabId, setSelectedLabId] = useState<string | null>('lab-vlan-trunking-01');

  const phoneConfirmRef = useRef<ConfirmationResult | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const currentView: AppView = pathToView(location.pathname);

  const syncFirebaseUser = useCallback(
    async (
      fbUser: FirebaseUser,
      options: { displayNameOverride?: string; forceTokenRefresh?: boolean; allowRedirect?: boolean } = {}
    ): Promise<UserProfile | null> => {
      if (DEMO_PERSONAS_ENABLED) {
        sessionStorage.removeItem(DEMO_STORAGE_KEY);
      }

      if (options.forceTokenRefresh) {
        await fbUser.getIdToken(true);
      }

      const tokenResult = await fbUser.getIdTokenResult(options.forceTokenRefresh);
      const claimRole = (tokenResult.claims.role as UserRole | null | undefined) ?? undefined;
      const claimStatus = (tokenResult.claims.status as AccountStatus | undefined) ?? undefined;
      const claimLinked = Array.isArray(tokenResult.claims.linkedStudentIds)
        ? (tokenResult.claims.linkedStudentIds as string[])
        : undefined;

      const isRootAdmin = isVerifiedRootAdminUser(fbUser);
      const preferredLanguage = localStorage.getItem('netmentor_lang') === 'fr' ? 'fr' : 'en';
      let profile: UserProfile | null = null;

      try {
        const headers = await getAuthHeaders(false);
        const resp = await fetch('/api/auth/bootstrap', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            displayName: options.displayNameOverride || fbUser.displayName || undefined,
            preferredLanguage,
          }),
        });

        if (resp.ok) {
          const data = await resp.json();
          if (data?.user) {
            const serverRole = (data.user.role ?? null) as UserRole | null;
            const serverStatus = (data.user.status || 'pending') as AccountStatus;

            if (data.claimsUpdated || serverRole !== claimRole || serverStatus !== claimStatus) {
              try {
                await fbUser.getIdToken(true);
              } catch {
                // Non-fatal; token will refresh on next request
              }
            }

            if (data.adminDbSynced === false) {
              if (isRootAdmin) {
                await ensureRootAdminDoc(fbUser.uid, {
                  email: fbUser.email,
                  phoneNumber: fbUser.phoneNumber,
                  displayName: options.displayNameOverride || fbUser.displayName || data.user.name,
                  photoURL: fbUser.photoURL,
                  preferredLanguage,
                });
              } else {
                const progress = await getUserProgress(fbUser.uid);
                if (!progress) {
                  await createPendingUserDoc(fbUser.uid, {
                    email: fbUser.email || '',
                    phoneNumber: fbUser.phoneNumber,
                    displayName: options.displayNameOverride || fbUser.displayName || 'Pending Applicant',
                    photoURL: fbUser.photoURL,
                    preferredLanguage,
                  });
                }
              }
            }

            profile = {
              id: data.user.id || fbUser.uid,
              name: data.user.name || fbUser.displayName || 'Registered User',
              email: data.user.email || fbUser.email || '',
              phoneNumber: data.user.phoneNumber || fbUser.phoneNumber || undefined,
              photoURL: data.user.photoURL || fbUser.photoURL || undefined,
              role: isRootAdmin ? 'system_admin' : (serverRole ?? claimRole ?? null),
              status: isRootAdmin ? 'active' : (serverStatus || claimStatus || 'pending'),
              track: data.user.track || 'dual',
              preferredLanguage: data.user.preferredLanguage || 'en',
              linkedStudentIds: data.user.linkedStudentIds || claimLinked || [],
              roleExpiresAt: data.user.roleExpiresAt || null,
              fallbackRole: data.user.fallbackRole || null,
              twoFactorVerified: Boolean(data.user.twoFactorVerified),
              joinedDate: data.user.joinedDate || new Date().toISOString().split('T')[0],
              lastLoginAt: data.user.lastLoginAt,
              isDemoPersona: false,
            };
          }
        }
      } catch (err) {
        console.warn('Auth bootstrap request warning:', err);
      }

      // Vault & Firestore fallback if server bootstrap unreachable (e.g. offline mode)
      if (!profile) {
        const vaultCached = await syncQueueService.loadEncryptedSession(fbUser.uid).catch(() => null);
        if (vaultCached && vaultCached.id === fbUser.uid) {
          profile = {
            ...vaultCached,
            role: isRootAdmin ? 'system_admin' : vaultCached.role,
            status: isRootAdmin ? 'active' : vaultCached.status,
          };
        }
      }

      if (!profile) {
        if (isRootAdmin) {
          await ensureRootAdminDoc(fbUser.uid, {
            email: fbUser.email,
            phoneNumber: fbUser.phoneNumber,
            displayName: options.displayNameOverride || fbUser.displayName || 'Christian Siaben (System Admin)',
            photoURL: fbUser.photoURL,
            preferredLanguage,
          }).catch(() => {});
          profile = {
            id: fbUser.uid,
            name: options.displayNameOverride || fbUser.displayName || 'Christian Siaben (System Admin)',
            email: fbUser.email || '',
            phoneNumber: fbUser.phoneNumber || undefined,
            photoURL: fbUser.photoURL || undefined,
            role: 'system_admin',
            status: 'active',
            track: 'dual',
            preferredLanguage,
            linkedStudentIds: claimLinked || [],
            joinedDate: new Date().toISOString().split('T')[0],
            isDemoPersona: false,
          };
        } else {
          const progress = await getUserProgress(fbUser.uid);
          if (!progress) {
            await createPendingUserDoc(fbUser.uid, {
              email: fbUser.email || '',
              phoneNumber: fbUser.phoneNumber,
              displayName: options.displayNameOverride || fbUser.displayName || 'Pending Applicant',
              photoURL: fbUser.photoURL,
              preferredLanguage,
            });
          }
          profile = {
            id: fbUser.uid,
            name: progress?.displayName || options.displayNameOverride || fbUser.displayName || 'Pending Applicant',
            email: progress?.email || fbUser.email || '',
            phoneNumber: fbUser.phoneNumber || undefined,
            photoURL: fbUser.photoURL || undefined,
            role: (claimRole !== undefined ? claimRole : progress?.role) ?? null,
            status: claimStatus || progress?.status || 'pending',
            track: progress?.enrolledTrack || 'dual',
            linkedStudentIds: claimLinked || [],
            completedLabs: progress?.completedLabs ?? 0,
            totalLabs: progress?.totalLabs ?? 28,
            certReadiness: progress?.certReadiness ?? 0,
            joinedDate: new Date().toISOString().split('T')[0],
            isDemoPersona: false,
          };
        }
      }

      // Preserve verified 2FA flag locally when vault matches
      if (profile && !profile.twoFactorVerified) {
        const existingVault = await syncQueueService.loadEncryptedSession(profile.id).catch(() => null);
        if (existingVault?.id === profile.id && existingVault.twoFactorVerified) {
          profile.twoFactorVerified = true;
        }
      }

      setUser(profile);
      await syncQueueService.saveEncryptedSession(profile).catch(() => {});

      if (options.allowRedirect !== false) {
        if (profile.status === 'suspended') {
          navigate('/suspended', { replace: true });
        } else if (profile.status === 'pending' || !profile.role) {
          if (location.pathname !== '/pending-approval') {
            navigate('/pending-approval', { replace: true });
          }
        } else if (
          AUTH_ENTRY_PATHS.includes(location.pathname) ||
          location.pathname === '/pending-approval' ||
          location.pathname === '/suspended'
        ) {
          const targetView = ROLE_DEFAULT_VIEW[profile.role];
          navigate(VIEW_TO_PATH[targetView], { replace: true });
        }
      }

      return profile;
    },
    [location.pathname, navigate]
  );

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        await syncFirebaseUser(fbUser, { allowRedirect: navigator.onLine !== false });
      } else {
        // Offline continuity: restore verified encrypted session vault if disconnected on reload
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const vaulted = await syncQueueService.loadEncryptedSession().catch(() => null);
          if (vaulted && vaulted.status === 'active') {
            setUser(vaulted);
            setAuthReady(true);
            return;
          }
        }
        // Only preserve demo session if explicitly enabled and active
        if (DEMO_PERSONAS_ENABLED) {
          const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
          if (!saved) {
            setUser(null);
          }
        } else {
          setUser(null);
        }
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [syncFirebaseUser]);

  const clearRedirectWarning = () => setRedirectWarning(null);

  const navigateTo = (
    targetView: AppView,
    params?: { slug?: string; hash?: string; labId?: string }
  ) => {
    if (params?.slug) setSelectedCourseSlug(params.slug);
    if (params?.labId) setSelectedLabId(params.labId);

    const resolvePath = () => {
      if (targetView === 'course_detail') {
        const slug = params?.slug || selectedCourseSlug || 'cisco-ccna-200-301';
        return `/courses/${slug}`;
      }
      if (targetView === 'verify_cert' && params?.hash) {
        return `/verify/${params.hash}`;
      }
      if (targetView === 'labs' && params?.labId) {
        return `/labs/${params.labId}`;
      }
      return VIEW_TO_PATH[targetView] || '/';
    };

    if (!user) {
      if (PUBLIC_VIEWS.includes(targetView)) {
        navigate(resolvePath());
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setRedirectWarning('Authentication required: Please sign in to access this workspace.');
        navigate('/login', { state: { from: resolvePath() } });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (user.status === 'suspended') {
      navigate('/suspended');
      return;
    }

    if (user.status === 'pending' || !user.role) {
      if (PUBLIC_VIEWS.includes(targetView) || targetView === 'pending_approval') {
        navigate(targetView === 'pending_approval' ? '/pending-approval' : resolvePath());
      } else {
        navigate('/pending-approval');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const permittedViews = ROLE_PERMITTED_VIEWS[user.role] || PUBLIC_VIEWS;
    if (permittedViews.includes(targetView)) {
      navigate(resolvePath());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const fallback = ROLE_DEFAULT_VIEW[user.role];
      setRedirectWarning(
        `Access Restricted: Your assigned role (${user.role}) does not permit access to this route. Redirected to your workspace.`
      );
      navigate(VIEW_TO_PATH[fallback]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await syncFirebaseUser(cred.user, { forceTokenRefresh: true, allowRedirect: true });
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-fatal in local/sandbox environments
    }
    await syncFirebaseUser(cred.user, {
      displayNameOverride: displayName.trim(),
      forceTokenRefresh: true,
      allowRedirect: true,
    });
  };

  const sendPhoneOtp = async (phoneNumber: string, recaptchaContainerId: string) => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      recaptchaVerifierRef.current = null;
    }
    const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: 'invisible',
    });
    recaptchaVerifierRef.current = verifier;
    const confirmation = await signInWithPhoneNumber(auth, phoneNumber.trim(), verifier);
    phoneConfirmRef.current = confirmation;
  };

  const verifyPhoneOtp = async (code: string) => {
    if (!phoneConfirmRef.current) {
      throw new Error('No active OTP challenge. Please request a new code.');
    }
    const cred = await phoneConfirmRef.current.confirm(code.trim());
    phoneConfirmRef.current = null;
    await syncFirebaseUser(cred.user, { forceTokenRefresh: true, allowRedirect: true });
  };

  const signInWithGoogle = async () => {
    const result = await signInWithPopup(auth, googleProvider);
    await syncFirebaseUser(result.user, { forceTokenRefresh: true, allowRedirect: true });
  };

  const signInWithGithub = async () => {
    const result = await signInWithPopup(auth, githubProvider);
    await syncFirebaseUser(result.user, { forceTokenRefresh: true, allowRedirect: true });
  };

  const signInAsRole = (role: UserRole) => {
    if (!DEMO_PERSONAS_ENABLED) return;
    const profile = TEST_PERSONAS[role];
    setUser(profile);
    sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(profile));
    void syncQueueService.saveEncryptedSession(profile).catch(() => {});
    const target = ROLE_DEFAULT_VIEW[role];
    navigate(VIEW_TO_PATH[target]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refreshSessionClaims = async (): Promise<{ status: AccountStatus; role: UserRole | null } | null> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return null;
    const profile = await syncFirebaseUser(fbUser, { forceTokenRefresh: true, allowRedirect: true });
    if (!profile) return null;
    return { status: profile.status, role: profile.role };
  };

  const refreshUserProfile = async () => {
    const fbUser = auth.currentUser;
    if (fbUser) {
      await syncFirebaseUser(fbUser, { forceTokenRefresh: true, allowRedirect: false });
      return;
    }
    if (user && !user.isDemoPersona) {
      const progress = await getUserProgress(user.id);
      if (progress) {
        setUser({
          ...user,
          role: progress.role,
          status: progress.status,
          completedLabs: progress.completedLabs,
          totalLabs: progress.totalLabs,
          certReadiness: progress.certReadiness,
        });
      }
    }
  };

  const signOut = useCallback(async () => {
    const scope = getScopeForUser(user?.id);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore signout errors
    }
    try {
      await syncQueueService.clearOnLogout(scope);
    } catch {
      // Ignore offline storage cleanup errors
    }
    if (DEMO_PERSONAS_ENABLED) {
      sessionStorage.removeItem(DEMO_STORAGE_KEY);
    }
    setUser(null);
    setRedirectWarning(null);
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigate, user?.id]);

  // Enforce platform-configured session idle timeout for real authenticated users
  useEffect(() => {
    if (!user || user.isDemoPersona) return;
    const timeoutMins = Math.max(5, Math.min(1440, settings.sessionTimeoutMinutes || 60));
    const timeoutMs = timeoutMins * 60_000;
    let timerId = window.setTimeout(async () => {
      sessionStorage.setItem('netmentor_idle_timeout', '1');
      await signOut();
      navigate('/login');
    }, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(async () => {
        sessionStorage.setItem('netmentor_idle_timeout', '1');
        await signOut();
        navigate('/login');
      }, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, settings.sessionTimeoutMinutes, signOut, navigate]);

  const completeStaffTwoFactor = useCallback(async (code: string) => {
    const clean = code.trim();
    if (!/^\d{6}$/.test(clean)) {
      throw new Error('Please enter a valid 6-digit verification code.');
    }
    const headers = await getAuthHeaders(false);
    const resp = await fetch('/api/auth/verify-2fa', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code: clean }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Staff 2FA verification failed.');
    }
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, twoFactorVerified: true };
      void syncQueueService.saveEncryptedSession(next).catch(() => {});
      return next;
    });
  }, []);

  const updateLocalProfile = useCallback(
    (
      patch: Partial<
        Pick<
          UserProfile,
          'name' | 'track' | 'preferredLanguage' | 'smsAlertsEnabled' | 'twoFactorPreference' | 'orgName'
        >
      >
    ) => {
      setUser((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        void syncQueueService.saveEncryptedSession(next).catch(() => {});
        if (DEMO_PERSONAS_ENABLED && prev.isDemoPersona) {
          sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
        }
        return next;
      });
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        currentView,
        redirectWarning,
        selectedCourseSlug,
        selectedLabId,
        clearRedirectWarning,
        setRedirectWarning,
        navigateTo,
        setSelectedCourseSlug,
        setSelectedLabId,
        signInWithEmail,
        signUpWithEmail,
        sendPhoneOtp,
        verifyPhoneOtp,
        signInWithGoogle,
        signInWithGithub,
        signInAsRole,
        refreshSessionClaims,
        refreshUserProfile,
        updateLocalProfile,
        completeStaffTwoFactor,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
