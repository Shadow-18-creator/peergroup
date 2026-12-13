/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { DigitalRain } from './components/originkit/DigitalRain';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { StorytellingSection } from './components/StorytellingSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { SessionTypesSection } from './components/SessionTypesSection';
import { LandingDiscoveryPreviews } from './components/LandingDiscoveryPreviews';
import { FinalCtaFooter } from './components/FinalCtaFooter';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { LoginTransitionOverlay } from './components/LoginTransitionOverlay';
import { PeerOnboarding } from './components/PeerOnboarding';
import {
  AppWorkspace,
  type NavigableWorkspaceTab,
  type WorkspaceTab,
} from './components/AppWorkspace';
import { PeerDashboard } from './components/PeerDashboard';
import { ExploreSessions } from './components/ExploreSessions';
import { HostSessionForm } from './components/HostSessionForm';
import { PeerProfileView } from './components/PeerProfileView';
import {
  ModerationDialog,
  type ModerationRequest,
} from './components/ModerationDialog';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { PublicShareView } from './components/PublicShareView';
import {
  deleteCurrentFirebaseUser,
  onFirebaseAuthChanged,
  signOutFirebase,
} from './lib/firebase';
import {
  apiRequest,
  fetchWorkspaceBootstrap,
  setSessionAuthToken,
  trackAnalyticsEvent,
} from './services/apiClient';
import { realtimeClient } from './services/realtimeClient';
import type { LiveRoomConfig } from './services/videoProvider';
import type {
  DirectMessageItem,
  HydratedWorkspacePayload,
} from './server/bootstrap';
import {
  getModalContextCopy,
  type ModalTrigger,
  type ParticipationFocus,
} from './utils/peergroup';
import type {
  PeerCertificate,
  PeerMessage,
  PeerSession,
  PeerUserProfile,
} from './utils/phase2';
import {
  rankMatchingPeers,
  type GroupCategory,
  type ProjectStatus,
} from './utils/matching';
import {
  computeEarnedBadges,
  computeReputationScore,
  type CommunityCategory,
  type CommunityPost,
  type LearningGoal,
  type ModerationReport,
  type RichNotification,
  type StudyRoom,
} from './utils/phase3';

// Code-split secondary workspace modules for fast initial load
const LiveVideoRoom = lazy(() =>
  import('./components/LiveVideoRoom').then((m) => ({
    default: m.LiveVideoRoom,
  }))
);
const MatchingView = lazy(() =>
  import('./components/MatchingView').then((m) => ({
    default: m.MatchingView,
  }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({
    default: m.ProjectsView,
  }))
);
const GroupsView = lazy(() =>
  import('./components/GroupsView').then((m) => ({
    default: m.GroupsView,
  }))
);
const MasterclassesView = lazy(() =>
  import('./components/MasterclassesView').then((m) => ({
    default: m.MasterclassesView,
  }))
);
const PrivateSessionsView = lazy(() =>
  import('./components/PrivateSessionsView').then((m) => ({
    default: m.PrivateSessionsView,
  }))
);
const StudyRoomsView = lazy(() =>
  import('./components/StudyRoomsView').then((m) => ({
    default: m.StudyRoomsView,
  }))
);
const CommunityView = lazy(() =>
  import('./components/CommunityView').then((m) => ({
    default: m.CommunityView,
  }))
);
const MessagesView = lazy(() =>
  import('./components/MessagesView').then((m) => ({
    default: m.MessagesView,
  }))
);
const EarningsView = lazy(() =>
  import('./components/EarningsView').then((m) => ({
    default: m.EarningsView,
  }))
);
const PremiumPlansView = lazy(() =>
  import('./components/PremiumPlansView').then((m) => ({
    default: m.PremiumPlansView,
  }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({
    default: m.AdminDashboardView,
  }))
);

type AppView =
  | 'landing'
  | 'public-share'
  | 'onboarding'
  | 'profile-edit'
  | 'transition'
  | 'workspace'
  | 'live-room';

function WorkspacePanelFallback() {
  return (
    <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-white/10 bg-[#071022]/75">
      <div className="flex items-center gap-2.5 text-xs text-[#94A3B8]">
        <Loader2 className="h-4 w-4 animate-spin text-[#00D9FF]" />
        <span>Loading workspace view…</span>
      </div>
    </div>
  );
}

export default function App() {
  const [reducedMotion, setReducedMotion] = useState(false);

  // Landing counters
  const [activeLearnersCount, setActiveLearnersCount] = useState(248);
  const [sessionLearnersCount, setSessionLearnersCount] = useState(18);

  // Auth modal & public share state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signup');
  const [authInitialFocus, setAuthInitialFocus] =
    useState<ParticipationFocus>('both');
  const [authContextSubtitle, setAuthContextSubtitle] = useState<
    string | undefined
  >(undefined);
  const [publicShareTarget, setPublicShareTarget] = useState<{
    kind: 'peer' | 'masterclass' | 'room';
    id: string;
  } | null>(null);
  const pendingInviteRoomIdRef = useRef<string | null>(null);
  const googleAuthInProgressRef = useRef(false);
  const firebaseSyncInFlightRef = useRef(false);
  const lastHydratedEmailRef = useRef<string | null>(null);

  // Navigation & Transition state
  const [view, setView] = useState<AppView>('landing');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('dashboard');
  const [previousTab, setPreviousTab] =
    useState<NavigableWorkspaceTab>('dashboard');
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [activeMessagePeerId, setActiveMessagePeerId] = useState<string | null>(
    null
  );
  const [projectsInitialTab, setProjectsInitialTab] = useState<
    'featured' | 'create'
  >('featured');
  const [groupsInitialCreateOpen, setGroupsInitialCreateOpen] = useState(false);
  const [transitionActive, setTransitionActive] = useState(false);
  const [transitionCopy, setTransitionCopy] = useState<{
    title: string;
    subtitle: string;
  }>({
    title: 'Entering your learning circle…',
    subtitle: 'Learn from peers · Share what you know · Grow together',
  });
  const [pendingTargetTab, setPendingTargetTab] =
    useState<NavigableWorkspaceTab>('dashboard');
  const pendingLiveRoomRef = useRef<LiveRoomConfig | null>(null);
  const [activeLiveRoom, setActiveLiveRoom] = useState<LiveRoomConfig | null>(
    null
  );

  // Drawers, Modals & Global Feedback
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [moderationRequest, setModerationRequest] =
    useState<ModerationRequest | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [toastBanner, setToastBanner] = useState<string | null>(null);

  // Authoritative PostgreSQL Workspace State
  const [workspace, setWorkspace] = useState<HydratedWorkspacePayload | null>(
    null
  );
  const [typingPeerIds, setTypingPeerIds] = useState<string[]>([]);
  const [authInitialized, setAuthInitialized] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastBanner(message);
    window.setTimeout(() => {
      setToastBanner((curr) => (curr === message ? null : curr));
    }, 4500);
  }, []);

  const refreshWorkspace = useCallback(async (): Promise<HydratedWorkspacePayload | null> => {
    try {
      setWorkspaceError(null);
      const data = await fetchWorkspaceBootstrap();
      lastHydratedEmailRef.current = data.user.email.toLowerCase();
      setWorkspace(data);
      return data;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load your workspace.';
      setWorkspaceError(msg);
      return null;
    }
  }, []);

  // Sync reduced-motion media query
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mediaQuery.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }, []);

  // Initialize from URL params (?peer= / ?masterclass= / ?room=) and active server session
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const sharedPeer = params.get('peer');
    const sharedMasterclass = params.get('masterclass');
    const sharedRoom = params.get('room');

    if (sharedPeer) {
      setPublicShareTarget({ kind: 'peer', id: sharedPeer });
      setView('public-share');
    } else if (sharedMasterclass) {
      setPublicShareTarget({ kind: 'masterclass', id: sharedMasterclass });
      setView('public-share');
    } else if (sharedRoom) {
      pendingInviteRoomIdRef.current = sharedRoom;
      setPublicShareTarget({ kind: 'room', id: sharedRoom });
      setView('public-share');
    } else {
      trackAnalyticsEvent('landing_visit', 'acquisition');
    }

    const restoreSession = async () => {
      try {
        const me = await apiRequest<{
          authenticated: boolean;
          user: { id: string; onboardingCompleted?: boolean } | null;
        }>('/api/auth/me');

        if (cancelled) return;
        if (me.authenticated && me.user) {
          setWorkspaceLoading(true);
          const data = await fetchWorkspaceBootstrap();
          if (cancelled) return;
          lastHydratedEmailRef.current = data.user.email.toLowerCase();
          setWorkspace(data);
          setWorkspaceLoading(false);
          if (sharedRoom) {
            if (data.user.onboardingCompleted) {
              setPublicShareTarget(null);
              void resolveAndEnterSharedRoom(sharedRoom, data);
            } else {
              setPublicShareTarget(null);
              setView('onboarding');
            }
          } else if (!sharedPeer && !sharedMasterclass) {
            setView(data.user.onboardingCompleted ? 'workspace' : 'onboarding');
          }
        }
      } catch {
        // Stay on landing or public share view when unauthenticated
      } finally {
        if (!cancelled) {
          setAuthInitialized(true);
          setWorkspaceLoading(false);
        }
      }
    };

    restoreSession();

    const unsubscribeFb = onFirebaseAuthChanged(async (fbUser) => {
      if (
        !fbUser ||
        cancelled ||
        googleAuthInProgressRef.current ||
        firebaseSyncInFlightRef.current
      ) {
        return;
      }
      const fbEmail = fbUser.email?.trim().toLowerCase();
      if (fbEmail && lastHydratedEmailRef.current === fbEmail) {
        return;
      }
      firebaseSyncInFlightRef.current = true;
      try {
        const idToken = await fbUser.getIdToken();
        const res = await apiRequest<{
          token: string;
          user: { onboardingCompleted: boolean };
        }>('/api/auth/firebase-sync', {
          method: 'POST',
          tokenOverride: idToken,
        });
        if (res.token) {
          setSessionAuthToken(res.token);
        }
        const data = await fetchWorkspaceBootstrap();
        if (!cancelled) {
          lastHydratedEmailRef.current = data.user.email.toLowerCase();
          setWorkspace(data);
        }
      } catch {
        // Ignore silent Firebase sync errors when already signed out
      } finally {
        firebaseSyncInFlightRef.current = false;
      }
    });

    return () => {
      cancelled = true;
      unsubscribeFb();
    };
  }, []);

  // Connect real-time WebSocket when authenticated
  const currentUserId = workspace?.user.id ?? null;
  const currentUserName = workspace?.user.name ?? '';
  const currentUserPhoto = workspace?.user.photoUrl ?? '';

  useEffect(() => {
    if (!currentUserId) {
      realtimeClient.disconnect();
      return;
    }

    realtimeClient.connect({
      userId: currentUserId,
      userName: currentUserName,
      userPhotoUrl: currentUserPhoto,
    });

    const unsub = realtimeClient.subscribe((ev) => {
      if (ev.type === 'dm:message' && ev.message) {
        const incoming = ev.message as DirectMessageItem;
        setWorkspace((prev) => {
          if (!prev) return prev;
          if (prev.directMessages.some((m) => m.id === incoming.id)) {
            return prev;
          }
          return {
            ...prev,
            directMessages: [...prev.directMessages, incoming],
          };
        });
      } else if (ev.type === 'dm:typing' && typeof ev.fromUserId === 'string') {
        const fromId = ev.fromUserId;
        const isTyping = Boolean(ev.isTyping);
        setTypingPeerIds((prev) =>
          isTyping
            ? prev.includes(fromId)
              ? prev
              : [...prev, fromId]
            : prev.filter((id) => id !== fromId)
        );
      } else if (ev.type === 'notification:new' && ev.notification) {
        const notif = ev.notification as RichNotification;
        setWorkspace((prev) => {
          if (!prev) return prev;
          if (prev.richNotifications.some((n) => n.id === notif.id)) {
            return prev;
          }
          return {
            ...prev,
            richNotifications: [notif, ...prev.richNotifications],
          };
        });
      }
    });

    return () => {
      unsub();
    };
  }, [currentUserId, currentUserName, currentUserPhoto]);

  // Enter any live room via Chromatic Text Tunnel transition
  const handleEnterLiveRoom = useCallback((config: LiveRoomConfig) => {
    pendingLiveRoomRef.current = config;
    setTransitionCopy({
      title: 'Preparing your learning room…',
      subtitle: `${config.kind} · ${config.topic}`,
    });
    setView('transition');
    setTransitionActive(true);
    window.scrollTo({ top: 0 });
  }, []);

  const resolveAndEnterSharedRoom = useCallback(
    async (roomId: string, data: HydratedWorkspacePayload): Promise<boolean> => {
      pendingInviteRoomIdRef.current = null;
      window.history.replaceState({}, '', '/');

      const session = data.sessions.find((s) => s.id === roomId);
      if (session) {
        const isHost = session.hostPeerId === data.user.id;
        const isJoined = data.joinedSessionIds.includes(session.id);
        if (!isHost && !isJoined && session.accessType === 'Public') {
          try {
            await apiRequest(`/api/sessions/${encodeURIComponent(session.id)}/join`, {
              method: 'POST',
            });
          } catch {
            // Proceed into live room even if already joined or seat count race
          }
        }
        handleEnterLiveRoom({
          roomId: session.id,
          title: session.title,
          kind: 'Public Session',
          topic: session.topic,
          hostPeerId: session.hostPeerId,
          hostName: session.hostName,
          hostPhotoUrl: session.hostPhotoUrl,
          isCurrentUserHost: isHost,
          maxParticipants: session.maxParticipants,
        });
        return true;
      }

      const studyRoom = data.studyRooms.find((r) => r.id === roomId);
      if (studyRoom) {
        const isHost = studyRoom.hostPeerId === data.user.id;
        const isMember = studyRoom.participants.some((p) => p.id === data.user.id);
        if (!isHost && !isMember && studyRoom.accessType === 'Public') {
          try {
            await apiRequest(`/api/study-rooms/${encodeURIComponent(studyRoom.id)}/join`, {
              method: 'POST',
            });
          } catch {
            // Ignore join race
          }
        }
        const hostPhoto =
          studyRoom.participants.find((p) => p.id === studyRoom.hostPeerId)?.photoUrl ??
          studyRoom.participants[0]?.photoUrl ??
          '';
        handleEnterLiveRoom({
          roomId: studyRoom.id,
          title: studyRoom.title,
          kind: 'Group Study Room',
          topic: studyRoom.topic,
          hostPeerId: studyRoom.hostPeerId,
          hostName: studyRoom.hostName,
          hostPhotoUrl: hostPhoto,
          isCurrentUserHost: isHost,
          maxParticipants: studyRoom.maxParticipants,
        });
        return true;
      }

      const mc = data.masterclasses.find((m) => m.id === roomId);
      if (mc) {
        handleEnterLiveRoom({
          roomId: mc.id,
          title: mc.title,
          kind: 'Paid Masterclass',
          topic: mc.topic,
          hostPeerId: mc.hostPeerId,
          hostName: mc.hostName,
          hostPhotoUrl: mc.hostPhotoUrl,
          isCurrentUserHost: mc.hostPeerId === data.user.id,
          maxParticipants: mc.maxSeats,
        });
        return true;
      }

      const booking = data.privateBookings.find((b) => b.id === roomId);
      if (booking) {
        handleEnterLiveRoom({
          roomId: booking.id,
          title: booking.topic,
          kind: 'Private 1-on-1',
          topic: booking.topic,
          hostPeerId: booking.hostPeerId,
          hostName: booking.hostName,
          hostPhotoUrl: booking.hostPhotoUrl,
          isCurrentUserHost: booking.hostPeerId === data.user.id,
          maxParticipants: 2,
        });
        return true;
      }

      try {
        const res = await fetch(`/api/public/rooms/${encodeURIComponent(roomId)}`);
        if (!res.ok) return false;
        const room = (await res.json()) as {
          id: string;
          kind: 'Public Session' | 'Group Study Room' | 'Paid Masterclass' | 'Private 1-on-1';
          title: string;
          topic: string;
          hostPeerId: string;
          hostName: string;
          hostPhotoUrl: string;
          maxParticipants: number;
        };
        handleEnterLiveRoom({
          roomId: room.id,
          title: room.title,
          kind: room.kind,
          topic: room.topic,
          hostPeerId: room.hostPeerId,
          hostName: room.hostName,
          hostPhotoUrl: room.hostPhotoUrl,
          isCurrentUserHost: room.hostPeerId === data.user.id,
          maxParticipants: room.maxParticipants || 12,
        });
        return true;
      } catch {
        return false;
      }
    },
    [handleEnterLiveRoom]
  );

  const handleTransitionComplete = useCallback(() => {
    setTransitionActive(false);
    if (pendingLiveRoomRef.current) {
      setActiveLiveRoom(pendingLiveRoomRef.current);
      pendingLiveRoomRef.current = null;
      setView('live-room');
      window.scrollTo({ top: 0 });
      return;
    }
    setView('workspace');
    setWorkspaceTab(pendingTargetTab);
    setPendingTargetTab('dashboard');
    window.scrollTo({ top: 0 });
  }, [pendingTargetTab]);

  const handleLeaveLiveRoom = async (completionSummary?: {
    markCompleted: boolean;
    rating?: number;
    reviewComment?: string;
    personalNotes?: string;
    endSession?: boolean;
  }) => {
    const room = activeLiveRoom;
    setActiveLiveRoom(null);
    setView('workspace');
    window.scrollTo({ top: 0 });

    if (room && completionSummary?.endSession) {
      try {
        await apiRequest(`/api/sessions/${encodeURIComponent(room.roomId)}/end`, {
          method: 'POST',
        });
      } catch {
        // Best-effort end broadcast
      }
    }

    if (room && workspace && completionSummary?.markCompleted) {
      try {
        await apiRequest('/api/sessions/complete', {
          method: 'POST',
          body: {
            roomId: room.roomId,
            title: room.title,
            topic: room.topic,
            hostPeerId: room.hostPeerId,
            hostName: room.hostName,
            rating: completionSummary.rating,
            reviewComment: completionSummary.reviewComment,
            personalNotes: completionSummary.personalNotes,
          },
        });
        await refreshWorkspace();
        showToast(
          completionSummary.endSession
            ? `"${room.title}" ended and logged to your progress.`
            : `"${room.title}" logged to your learning progress.`
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Could not save session completion.'
        );
      }
    } else if (room && completionSummary?.endSession) {
      await refreshWorkspace();
      showToast(`"${room.title}" ended for all participants.`);
    }
  };

  const openAuthFromTrigger = (trigger: ModalTrigger) => {
    const targetTab: NavigableWorkspaceTab =
      trigger === 'share'
        ? 'host'
        : trigger === 'paid-masterclasses'
        ? 'masterclasses'
        : trigger === 'group-study'
        ? 'study-rooms'
        : trigger === 'private-sessions'
        ? 'private-sessions'
        : trigger === 'live-session' || trigger === 'free-public'
        ? 'explore'
        : 'dashboard';

    if (workspace?.user && workspace.user.onboardingCompleted) {
      setWorkspaceTab(targetTab);
      setView('workspace');
      window.scrollTo({ top: 0 });
      return;
    }

    const mode: AuthModalMode = trigger === 'login' ? 'login' : 'signup';
    const context = getModalContextCopy(trigger);

    setPendingTargetTab(targetTab);
    setAuthModalMode(mode);
    setAuthInitialFocus(context.defaultFocus);
    setAuthContextSubtitle(
      trigger === 'login'
        ? 'Sign in to join live circles, host sessions, and connect with peers.'
        : trigger === 'share'
        ? 'Create your Peer account to host free sessions and share what you know.'
        : 'One flexible Peer profile lets you learn from peers, share skills, and host sessions anytime.'
    );
    setAuthModalOpen(true);
  };

  const handleAuthSuccess = async ({
    mode,
    onboardingCompleted,
    verificationCode,
  }: {
    mode: AuthModalMode;
    email: string;
    participationFocus: ParticipationFocus;
    onboardingCompleted?: boolean;
    verificationCode?: string;
  }) => {
    setAuthModalOpen(false);
    setActiveLearnersCount((count) => count + 1);
    setWorkspaceLoading(true);

    const hydrated = await refreshWorkspace();
    setWorkspaceLoading(false);

    if (!hydrated) {
      return;
    }

    if (verificationCode) {
      showToast(
        `Account created! Verify your email anytime in Account Settings (code: ${verificationCode}).`
      );
    }

    const completed = onboardingCompleted ?? hydrated.user.onboardingCompleted;
    if (completed) {
      if (pendingInviteRoomIdRef.current) {
        const entered = await resolveAndEnterSharedRoom(
          pendingInviteRoomIdRef.current,
          hydrated
        );
        if (entered) return;
      }
      pendingLiveRoomRef.current = null;
      setTransitionCopy({
        title: 'Entering your learning circle…',
        subtitle: 'Learn from peers · Share what you know · Grow together',
      });
      setView('transition');
      setTransitionActive(true);
    } else {
      setView('onboarding');
      window.scrollTo({ top: 0 });
    }
  };

  const handleCompleteOnboarding = async (updatedProfile: PeerUserProfile) => {
    const isFirstOnboarding = view === 'onboarding';
    try {
      await apiRequest('/api/profile', {
        method: 'PUT',
        body: {
          name: updatedProfile.name,
          photoUrl: updatedProfile.photoUrl,
          bio: updatedProfile.bio,
          participationFocus: updatedProfile.participationFocus,
          skillLevel: updatedProfile.skillLevel,
          experience: updatedProfile.experience,
          languages: updatedProfile.languages,
          availability: updatedProfile.availability,
          modePreference: updatedProfile.modePreference,
          locationTimezone: updatedProfile.locationTimezone,
          college: updatedProfile.college,
          linkedinUrl: updatedProfile.linkedinUrl,
          githubUrl: updatedProfile.githubUrl,
          certificates: updatedProfile.certificates,
          skillsToLearn: updatedProfile.skillsToLearn,
          skillsToShare: updatedProfile.skillsToShare,
          onboardingCompleted: true,
        },
      });
      const refreshed = await refreshWorkspace();

      if (isFirstOnboarding) {
        if (pendingInviteRoomIdRef.current && refreshed) {
          const entered = await resolveAndEnterSharedRoom(
            pendingInviteRoomIdRef.current,
            refreshed
          );
          if (entered) return;
        }
        pendingLiveRoomRef.current = null;
        setTransitionCopy({
          title: 'Entering your learning circle…',
          subtitle: 'Learn from peers · Share what you know · Grow together',
        });
        setView('transition');
        setTransitionActive(true);
      } else {
        setView('workspace');
        setWorkspaceTab('my-profile');
        showToast('Peer profile updated.');
        window.scrollTo({ top: 0 });
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save Peer profile.'
      );
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    await signOutFirebase();
    lastHydratedEmailRef.current = null;
    setSessionAuthToken(null);
    realtimeClient.disconnect();
    setWorkspace(null);
    setView('landing');
    setWorkspaceTab('dashboard');
    setSelectedPeerId(null);
    setNotificationsOpen(false);
    setAccountSettingsOpen(false);
    setModerationRequest(null);
    window.scrollTo({ top: 0 });
  };

  const handleDeleteAccount = async () => {
    await apiRequest('/api/auth/account', { method: 'DELETE' });
    await deleteCurrentFirebaseUser();
    lastHydratedEmailRef.current = null;
    setSessionAuthToken(null);
    realtimeClient.disconnect();
    setWorkspace(null);
    setAccountSettingsOpen(false);
    setView('landing');
    showToast('Your PeerGroup account has been permanently deleted.');
  };

  const handleSelectPeer = (peerId: string) => {
    if (workspace?.user && peerId === workspace.user.id) {
      setWorkspaceTab('my-profile');
      window.scrollTo({ top: 0 });
      return;
    }
    if (workspaceTab !== 'peer-profile') {
      setPreviousTab(workspaceTab);
    }
    setSelectedPeerId(peerId);
    setWorkspaceTab('peer-profile');
    window.scrollTo({ top: 0 });
  };

  const handleOpenMessagesWithPeer = (peerId: string) => {
    setActiveMessagePeerId(peerId);
    setWorkspaceTab('messages');
    window.scrollTo({ top: 0 });
  };

  const handleJoinOrRequestSession = async (session: PeerSession) => {
    if (!workspace?.user || session.hostPeerId === workspace.user.id) return;
    try {
      const res = await apiRequest<{ status: string }>(
        `/api/sessions/${encodeURIComponent(session.id)}/join`,
        { method: 'POST' }
      );
      if (res.status === 'joined' && session.id === 'session-js-beginners') {
        setSessionLearnersCount((c) => c + 1);
      }
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update seat.');
    }
  };

  const handlePublishSession = async (newSession: PeerSession) => {
    try {
      await apiRequest('/api/sessions', {
        method: 'POST',
        body: {
          title: newSession.title,
          description: newSession.description,
          topic: newSession.topic,
          date: newSession.date,
          time: newSession.time,
          durationMinutes: newSession.durationMinutes,
          skillLevel: newSession.skillLevel,
          language: newSession.language,
          maxParticipants: newSession.maxParticipants,
          mode: newSession.mode,
          accessType: newSession.accessType,
        },
      });
      await refreshWorkspace();
      showToast(`"${newSession.title}" is now live in Explore sessions.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to publish session.'
      );
    }
  };

  const handleToggleRelationship = async (
    peerId: string,
    relationType: 'follow' | 'connect' | 'block' | 'mute'
  ) => {
    try {
      await apiRequest(`/api/peers/${encodeURIComponent(peerId)}/relationship`, {
        method: 'POST',
        body: { relationType },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update peer connection.'
      );
    }
  };

  const handleUpdateMyPrivateOffer = async (next: {
    enabled: boolean;
    topic: string;
    availability: string;
    durationMinutes: number;
    priceUsd: number;
  }) => {
    try {
      await apiRequest('/api/profile', {
        method: 'PUT',
        body: { privateOfferConfig: next },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save 1-on-1 settings.'
      );
    }
  };

  // Study Rooms API mutations
  const handleCreateStudyRoom = async (room: StudyRoom) => {
    try {
      await apiRequest('/api/study-rooms', {
        method: 'POST',
        body: {
          title: room.title,
          topic: room.topic,
          description: room.description,
          maxParticipants: room.maxParticipants,
          accessType: room.accessType,
        },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not create study room.'
      );
    }
  };

  const handleJoinOrRequestStudyRoom = async (roomId: string) => {
    try {
      await apiRequest(`/api/study-rooms/${encodeURIComponent(roomId)}/join`, {
        method: 'POST',
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not join study room.'
      );
    }
  };

  const handleLeaveStudyRoom = async (roomId: string) => {
    try {
      await apiRequest(`/api/study-rooms/${encodeURIComponent(roomId)}/leave`, {
        method: 'POST',
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not leave study room.'
      );
    }
  };

  const handleSendStudyRoomMessage = async (roomId: string, body: string) => {
    try {
      await apiRequest(
        `/api/study-rooms/${encodeURIComponent(roomId)}/messages`,
        {
          method: 'POST',
          body: { body },
        }
      );
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not post room message.'
      );
    }
  };

  // Community API mutations
  const handleToggleFollowTopic = async (category: CommunityCategory) => {
    if (!workspace) return;
    const nextTopics = workspace.followedTopics.includes(category)
      ? workspace.followedTopics.filter((c) => c !== category)
      : [...workspace.followedTopics, category];
    try {
      await apiRequest('/api/profile', {
        method: 'PUT',
        body: { followedTopics: nextTopics },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update followed topics.'
      );
    }
  };

  const handleCreatePost = async (
    post: CommunityPost & { attachmentUrl?: string }
  ) => {
    try {
      await apiRequest('/api/community/posts', {
        method: 'POST',
        body: {
          category: post.category,
          kind: post.kind,
          title: post.title,
          body: post.body,
          resourceLabel: post.resourceLabel,
          attachmentUrl: post.attachmentUrl,
        },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not publish community post.'
      );
    }
  };

  const handleToggleLikePost = async (postId: string) => {
    try {
      await apiRequest(`/api/community/posts/${encodeURIComponent(postId)}/like`, {
        method: 'POST',
      });
      await refreshWorkspace();
    } catch {
      // Non-blocking
    }
  };

  const handleAddComment = async (postId: string, body: string) => {
    try {
      await apiRequest(
        `/api/community/posts/${encodeURIComponent(postId)}/comments`,
        {
          method: 'POST',
          body: { body },
        }
      );
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post comment.');
    }
  };

  const handleAddReply = async (
    postId: string,
    commentId: string,
    body: string
  ) => {
    try {
      await apiRequest(
        `/api/community/posts/${encodeURIComponent(postId)}/comments`,
        {
          method: 'POST',
          body: { body, parentCommentId: commentId },
        }
      );
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post reply.');
    }
  };

  // Direct Messaging API mutations
  const handleSendDirectMessage = async (payload: {
    recipientUserId: string;
    body: string;
    attachmentUrl?: string;
  }) => {
    const res = await apiRequest<{ ok: boolean; message: DirectMessageItem }>(
      '/api/messages/dm',
      {
        method: 'POST',
        body: payload,
      }
    );
    setWorkspace((prev) => {
      if (!prev) return prev;
      if (prev.directMessages.some((m) => m.id === res.message.id)) {
        return prev;
      }
      return {
        ...prev,
        directMessages: [...prev.directMessages, res.message],
      };
    });
  };

  const handleMarkThreadRead = useCallback((peerId: string) => {
    apiRequest('/api/messages/read', {
      method: 'POST',
      body: { peerId },
    })
      .then(() => {
        setWorkspace((prev) => {
          if (!prev) return prev;
          const nowIso = new Date().toISOString();
          return {
            ...prev,
            directMessages: prev.directMessages.map((m) =>
              m.senderId === peerId && !m.readAt ? { ...m, readAt: nowIso } : m
            ),
          };
        });
      })
      .catch(() => {
        // Non-blocking
      });
  }, []);

  // Notifications, Goals & Completed Notes
  const handleMarkAllNotificationsRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              richNotifications: prev.richNotifications.map((n) => ({
                ...n,
                read: true,
              })),
            }
          : prev
      );
    } catch {
      // Non-blocking
    }
  };

  const handleAddGoal = async (goal: LearningGoal) => {
    try {
      await apiRequest('/api/goals', {
        method: 'POST',
        body: {
          title: goal.title,
          skill: goal.skill,
          targetSessions: goal.targetSessions,
          notes: goal.notes,
        },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save goal.');
    }
  };

  const handleIncrementGoal = async (goalId: string) => {
    try {
      await apiRequest(`/api/goals/${encodeURIComponent(goalId)}/increment`, {
        method: 'POST',
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update goal.');
    }
  };

  const handleUpdateSessionNote = async (recordId: string, notes: string) => {
    try {
      await apiRequest(
        `/api/completed-sessions/${encodeURIComponent(recordId)}/notes`,
        {
          method: 'PATCH',
          body: { notes },
        }
      );
      await refreshWorkspace();
    } catch {
      // Non-blocking
    }
  };

  // Safety & Moderation handler
  const handleConfirmModeration = async ({
    request,
    reason,
    details,
  }: {
    request: ModerationRequest;
    reason: string;
    details: string;
  }) => {
    if (request.action === 'block-user') {
      await handleToggleRelationship(request.targetId, 'block');
      return;
    }
    if (request.action === 'mute-user') {
      await handleToggleRelationship(request.targetId, 'mute');
      return;
    }

    try {
      await apiRequest('/api/moderation/report', {
        method: 'POST',
        body: {
          targetType: request.targetType,
          targetId: request.targetId,
          targetLabel: request.targetLabel,
          reason,
          details: details || 'Submitted via PeerGroup safety dialog.',
        },
      });
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.');
    }
  };

  // Admin RBAC handlers
  const handleAdminAction = async (
    url: string,
    body?: Record<string, unknown>,
    successMsg?: string
  ) => {
    try {
      await apiRequest(url, { method: 'POST', body });
      await refreshWorkspace();
      if (successMsg) showToast(successMsg);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Admin action failed.'
      );
    }
  };

  // Project Showcase handlers (PostgreSQL persisted)
  const handleCreateProject = async (payload: {
    title: string;
    description: string;
    skillsUsed: string[];
    coverImage: string;
    screenshots: string[];
    demoVideoUrl: string;
    githubUrl: string;
    liveDemoUrl: string;
    status: ProjectStatus;
    collaborators: string[];
    learningJourney: string;
    relatedSessionTitle: string;
  }) => {
    const res = await apiRequest<{ ok: boolean; id?: string; workspace: HydratedWorkspacePayload }>(
      '/api/projects',
      { method: 'POST', body: payload }
    );
    if (res.workspace) setWorkspace(res.workspace);
    setProjectsInitialTab('featured');
    showToast(`Published project: "${payload.title}"`);
    return res.id;
  };

  const handleToggleLikeProject = async (projectId: string) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/projects/${encodeURIComponent(projectId)}/like`,
      { method: 'POST' }
    );
    if (res.workspace) setWorkspace(res.workspace);
  };

  const handleAddProjectComment = async (
    projectId: string,
    body: string,
    kind: 'comment' | 'feedback'
  ) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/projects/${encodeURIComponent(projectId)}/comments`,
      { method: 'POST', body: { body, kind } }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast(kind === 'feedback' ? 'Peer feedback posted.' : 'Comment added.');
  };

  // Community Groups handlers (PostgreSQL persisted)
  const handleCreateGroup = async (payload: {
    name: string;
    category: GroupCategory;
    groupKind?: 'normal' | 'institute';
    description: string;
    accessType: 'Public' | 'Private';
    locationOrCollege: string;
  }) => {
    try {
      const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
        '/api/groups',
        { method: 'POST', body: payload }
      );
      if (res.workspace) setWorkspace(res.workspace);
      setGroupsInitialCreateOpen(false);
      showToast(`Created community group: "${payload.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create community.');
      throw err;
    }
  };

  const handleJoinGroup = async (groupId: string) => {
    try {
      const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
        `/api/groups/${encodeURIComponent(groupId)}/join`,
        { method: 'POST' }
      );
      if (res.workspace) setWorkspace(res.workspace);
      showToast('Group membership updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to join community.');
    }
  };

  const handleLeaveGroup = async (groupId: string) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/leave`,
      { method: 'POST' }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast('You left the community group.');
  };

  const handleModerateGroupRequest = async (
    groupId: string,
    userId: string,
    decision: 'approve' | 'decline'
  ) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/requests/${encodeURIComponent(userId)}`,
      { method: 'POST', body: { decision } }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast(
      decision === 'approve'
        ? 'Join request approved.'
        : 'Join request declined.'
    );
  };

  const handleRemoveGroupMember = async (groupId: string, userId: string) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast('Member removed from group.');
  };

  const handleCreateGroupPost = async (
    groupId: string,
    body: string,
    pinned = false
  ) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/posts`,
      { method: 'POST', body: { body, pinned } }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast('Group update posted.');
  };

  const handleAddPinnedResource = async (
    groupId: string,
    title: string,
    url: string
  ) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/resources`,
      { method: 'POST', body: { title, url } }
    );
    if (res.workspace) setWorkspace(res.workspace);
    showToast('Pinned resource added.');
  };

  const handleSendGroupChat = async (groupId: string, body: string) => {
    const res = await apiRequest<{ ok: boolean; workspace: HydratedWorkspacePayload }>(
      `/api/groups/${encodeURIComponent(groupId)}/chat`,
      { method: 'POST', body: { body } }
    );
    if (res.workspace) setWorkspace(res.workspace);
  };

  // Computed Reputation & Badges for Current User & Selected Peer
  const computePeerMetrics = useCallback(
    (peer: PeerUserProfile) => {
      const reviews = workspace?.reviews ?? [];
      const followedPeerIds = workspace?.followedPeerIds ?? [];
      const masterclasses = workspace?.masterclasses ?? [];
      const communityPosts = workspace?.communityPosts ?? [];
      const streakDays = workspace?.streakDays ?? 1;

      const peerReviews = reviews.filter((r) => r.targetPeerId === peer.id);
      const averageRating =
        peerReviews.length > 0
          ? peerReviews.reduce((sum, r) => sum + r.rating, 0) /
            peerReviews.length
          : 4.9;
      const baseFollowers =
        peer.id === workspace?.user.id
          ? 14 + followedPeerIds.length
          : 26 + (followedPeerIds.includes(peer.id) ? 1 : 0);

      const score = computeReputationScore({
        averageRating,
        sessionsHosted: peer.sessionsHosted,
        sessionsJoined: peer.sessionsAttended,
        followersCount: baseFollowers,
      });

      const badges = computeEarnedBadges({
        sessionsHosted: peer.sessionsHosted,
        sessionsJoined: peer.sessionsAttended,
        masterclassesHosted: masterclasses.filter(
          (m) => m.hostPeerId === peer.id
        ).length,
        communityPosts: communityPosts.filter(
          (p) => p.authorPeerId === peer.id
        ).length,
        streakDays: peer.id === workspace?.user.id ? streakDays : 7,
        reviewsReceived: peerReviews.length,
      });

      return { score, badges, followersCount: baseFollowers, peerReviews };
    },
    [workspace]
  );

  const selectedPeer = useMemo(() => {
    if (!workspace) return null;
    return (
      workspace.peers.find((p) => p.id === selectedPeerId) ??
      workspace.peers[0] ??
      null
    );
  }, [workspace, selectedPeerId]);

  const myMetrics = useMemo(
    () => (workspace?.user ? computePeerMetrics(workspace.user) : null),
    [workspace?.user, computePeerMetrics]
  );

  const selectedPeerMetrics = useMemo(
    () => (selectedPeer ? computePeerMetrics(selectedPeer) : null),
    [selectedPeer, computePeerMetrics]
  );

  const unreadNotificationsCount = (workspace?.richNotifications ?? []).filter(
    (n) => !n.read
  ).length;

  const unreadMessagesCount = useMemo(() => {
    if (!workspace?.user) return 0;
    return workspace.directMessages.filter(
      (m) => m.recipientId === workspace.user.id && !m.readAt
    ).length;
  }, [workspace]);

  // Convert latest DMs into dashboard preview cards
  const dashboardMessages: PeerMessage[] = useMemo(() => {
    if (!workspace?.user) return [];
    return workspace.directMessages
      .slice(-4)
      .reverse()
      .map((m) => ({
        id: m.id,
        fromPeerId: m.senderId === workspace.user.id ? m.recipientId : m.senderId,
        fromName: m.senderName,
        fromPhotoUrl: m.senderPhotoUrl,
        preview: m.body,
        timestamp: m.timeLabel,
        unread: m.recipientId === workspace.user.id && !m.readAt,
      }));
  }, [workspace]);

  const matchedPeerIds = useMemo(() => {
    if (!workspace?.user) return [];
    return rankMatchingPeers(workspace.user, workspace.peers)
      .filter((m) => m.score >= 60)
      .map((m) => m.peerId);
  }, [workspace]);

  const user = workspace?.user ?? null;

  return (
    <>
      {view === 'public-share' && publicShareTarget && (
        <PublicShareView
          kind={publicShareTarget.kind}
          targetId={publicShareTarget.id}
          onBackToLanding={() => {
            window.history.replaceState({}, '', '/');
            pendingInviteRoomIdRef.current = null;
            setPublicShareTarget(null);
            setView(user?.onboardingCompleted ? 'workspace' : 'landing');
          }}
          onJoinPeerGroup={() => {
            const targetRoomId =
              publicShareTarget.kind === 'room' ? publicShareTarget.id : null;
            setPublicShareTarget(null);
            if (targetRoomId && workspace && user?.onboardingCompleted) {
              void resolveAndEnterSharedRoom(targetRoomId, workspace);
              return;
            }
            if (targetRoomId) {
              pendingInviteRoomIdRef.current = targetRoomId;
            } else {
              window.history.replaceState({}, '', '/');
            }
            if (user?.onboardingCompleted) {
              setView('workspace');
              setWorkspaceTab(
                publicShareTarget.kind === 'masterclass'
                  ? 'masterclasses'
                  : 'dashboard'
              );
            } else {
              setView('landing');
              openAuthFromTrigger('signup');
              if (targetRoomId) {
                setAuthContextSubtitle(
                  'Sign in or create an account to join this live meeting.'
                );
              }
            }
          }}
        />
      )}

      {view === 'landing' && (
        <div className="min-h-screen w-full overflow-x-clip bg-[#030712] text-[#F8FAFC]">
          <Navbar
            onOpenModal={openAuthFromTrigger}
            loggedInUserName={user?.onboardingCompleted ? user.name : null}
            onReturnToDashboard={() => {
              setView('workspace');
              setWorkspaceTab('dashboard');
              window.scrollTo({ top: 0 });
            }}
          />

          <main>
            <HeroSection
              reducedMotion={reducedMotion}
              activeLearnersCount={activeLearnersCount}
              sessionLearnersCount={sessionLearnersCount}
              rainBackground={
                <DigitalRain
                  headColor="#67E8F9"
                  trailColor="#0284C7"
                  glyphSize={12}
                  density={45}
                  trail={22}
                  speed={reducedMotion ? 0 : 7}
                  paused={reducedMotion || authModalOpen}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                  }}
                />
              }
              onOpenModal={openAuthFromTrigger}
            />

            <StorytellingSection reducedMotion={reducedMotion} />

            <HowItWorksSection />

            <SessionTypesSection onSelectSessionType={openAuthFromTrigger} />

            <LandingDiscoveryPreviews
              onTriggerAuth={(mode, contextLabel) => {
                setAuthModalMode(mode);
                setAuthInitialFocus('both');
                setAuthContextSubtitle(contextLabel);
                setAuthModalOpen(true);
              }}
            />
          </main>

          <FinalCtaFooter
            onOpenModal={openAuthFromTrigger}
            earlyAccessCount={user ? 1 : 0}
          />

          <AuthModal
            isOpen={authModalOpen}
            initialMode={authModalMode}
            initialFocus={authInitialFocus}
            contextSubtitle={authContextSubtitle}
            onClose={() => setAuthModalOpen(false)}
            onAuthSuccess={handleAuthSuccess}
            onGoogleAuthBusyChange={(busy) => {
              googleAuthInProgressRef.current = busy;
            }}
          />
        </div>
      )}

      {workspaceLoading && !workspace && authInitialized && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/90">
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#071022] px-6 py-4 text-sm text-white">
            <Loader2 className="h-5 w-5 animate-spin text-[#00D9FF]" />
            <span>Loading your PeerGroup workspace…</span>
          </div>
        </div>
      )}

      {(view === 'onboarding' || view === 'profile-edit') && user && (
        <PeerOnboarding
          profile={user}
          mode={view === 'onboarding' ? 'onboarding' : 'edit'}
          onSave={handleCompleteOnboarding}
          onCancel={() => {
            setView('workspace');
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {view === 'live-room' && user && activeLiveRoom && (
        <Suspense fallback={<WorkspacePanelFallback />}>
          <LiveVideoRoom
            config={activeLiveRoom}
            currentUser={{
              id: user.id,
              name: user.name,
              photoUrl: user.photoUrl,
            }}
            onLeave={handleLeaveLiveRoom}
          />
        </Suspense>
      )}

      {view === 'workspace' && workspace && user && myMetrics && (
        <>
          <AppWorkspace
            user={user}
            userRole={user.role}
            emailVerified={user.emailVerified}
            planTier={workspace.planTier}
            activeTab={workspaceTab}
            unreadNotificationsCount={unreadNotificationsCount}
            unreadMessagesCount={unreadMessagesCount}
            onSelectTab={(tab) => {
              if (tab === 'admin' && user.role !== 'admin') return;
              setWorkspaceTab(tab);
              if (tab === 'explore') {
                trackAnalyticsEvent('session_discovered', 'learning');
              }
              window.scrollTo({ top: 0 });
            }}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenAccountSettings={() => setAccountSettingsOpen(true)}
            onViewLanding={() => {
              setView('landing');
              window.scrollTo({ top: 0 });
            }}
            onLogout={handleLogout}
          >
            {workspaceError && (
              <div
                role="alert"
                className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
              >
                <span>{workspaceError}</span>
                <button
                  type="button"
                  onClick={() => refreshWorkspace()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 px-3 py-1.5 font-semibold text-white hover:bg-rose-500/20 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              </div>
            )}

            {toastBanner && (
              <div
                role="status"
                className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#00D9FF]/35 bg-[#00D9FF]/12 px-4 py-3 text-xs text-[#E0F2FE]"
              >
                <span>{toastBanner}</span>
                <button
                  type="button"
                  onClick={() => setToastBanner(null)}
                  className="font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {workspaceTab === 'dashboard' && (
              <PeerDashboard
                user={user}
                planTier={workspace.planTier}
                reputationScore={myMetrics.score}
                earnedBadges={myMetrics.badges}
                followersCount={myMetrics.followersCount}
                streakDays={workspace.streakDays}
                goals={workspace.learningGoals}
                completedSessions={workspace.completedSessions}
                sessions={workspace.sessions}
                masterclassBookings={workspace.masterclassBookings}
                privateBookings={workspace.privateBookings}
                peers={workspace.peers}
                projects={workspace.projects}
                communityGroups={workspace.communityGroups}
                transactions={workspace.transactions}
                messages={dashboardMessages}
                richNotifications={workspace.richNotifications}
                joinedSessionIds={workspace.joinedSessionIds}
                requestedSessionIds={workspace.requestedSessionIds}
                followedPeerIds={workspace.followedPeerIds}
                connectedPeerIds={workspace.connectedPeerIds}
                onNavigate={(target) => {
                  if (target === 'profile-edit') {
                    setView('profile-edit');
                    window.scrollTo({ top: 0 });
                  } else if (target === 'projects-create') {
                    setProjectsInitialTab('create');
                    setWorkspaceTab('projects');
                    window.scrollTo({ top: 0 });
                  } else if (target === 'groups-create') {
                    setGroupsInitialCreateOpen(true);
                    setWorkspaceTab('groups');
                    window.scrollTo({ top: 0 });
                  } else {
                    if (target === 'projects') setProjectsInitialTab('featured');
                    if (target === 'groups') setGroupsInitialCreateOpen(false);
                    setWorkspaceTab(target);
                    window.scrollTo({ top: 0 });
                  }
                }}
                onSelectPeer={handleSelectPeer}
                onJoinOrRequestSession={handleJoinOrRequestSession}
                onEnterLiveRoom={handleEnterLiveRoom}
                onToggleFollowPeer={(peerId) =>
                  handleToggleRelationship(peerId, 'follow')
                }
                onToggleConnectPeer={(peerId) =>
                  handleToggleRelationship(peerId, 'connect')
                }
                onStartChat={handleOpenMessagesWithPeer}
                onReplyMessage={(msgId) => {
                  const found = workspace.directMessages.find(
                    (m) => m.id === msgId
                  );
                  if (found) {
                    const otherId =
                      found.senderId === user.id
                        ? found.recipientId
                        : found.senderId;
                    handleOpenMessagesWithPeer(otherId);
                  } else {
                    setWorkspaceTab('messages');
                  }
                }}
                onOpenNotifications={() => setNotificationsOpen(true)}
                onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
                onAddGoal={handleAddGoal}
                onIncrementGoal={handleIncrementGoal}
                onUpdateSessionNote={handleUpdateSessionNote}
              />
            )}

            {workspaceTab === 'matching' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <MatchingView
                  currentUser={user}
                  peers={workspace.peers}
                  connectedPeerIds={workspace.connectedPeerIds}
                  followedPeerIds={workspace.followedPeerIds}
                  reducedMotion={reducedMotion}
                  onToggleConnectPeer={(peerId) =>
                    handleToggleRelationship(peerId, 'connect')
                  }
                  onToggleFollowPeer={(peerId) =>
                    handleToggleRelationship(peerId, 'follow')
                  }
                  onStartChat={handleOpenMessagesWithPeer}
                  onSelectPeer={handleSelectPeer}
                  onEditProfile={() => {
                    setView('profile-edit');
                    window.scrollTo({ top: 0 });
                  }}
                />
              </Suspense>
            )}

            {workspaceTab === 'projects' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <ProjectsView
                  currentUser={user}
                  projects={workspace.projects}
                  matchedPeerIds={matchedPeerIds}
                  followedPeerIds={workspace.followedPeerIds}
                  initialTab={projectsInitialTab}
                  onCreateProject={handleCreateProject}
                  onToggleLikeProject={handleToggleLikeProject}
                  onAddProjectComment={handleAddProjectComment}
                  onToggleFollowCreator={(peerId) =>
                    handleToggleRelationship(peerId, 'follow')
                  }
                  onSelectPeer={handleSelectPeer}
                  onReportProject={(project) =>
                    setModerationRequest({
                      action: 'report-project',
                      targetId: project.id,
                      targetLabel: project.title,
                      targetType: 'project',
                    })
                  }
                />
              </Suspense>
            )}

            {workspaceTab === 'groups' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <GroupsView
                  currentUser={user}
                  userRole={user.role}
                  groups={workspace.communityGroups}
                  sessions={workspace.sessions}
                  projects={workspace.projects}
                  initialCreateOpen={groupsInitialCreateOpen}
                  onHostCommunitySession={async (groupId, payload) => {
                    await apiRequest('/api/sessions', {
                      method: 'POST',
                      body: {
                        ...payload,
                        skillLevel: 'Intermediate',
                        language: 'English',
                        mode: 'Online',
                        groupId,
                      },
                    });
                    await refreshWorkspace();
                    showToast(`Hosted session "${payload.title}" in community.`);
                  }}
                  onUploadCommunityProject={async (groupId, payload) => {
                    const res = await apiRequest<{
                      ok: boolean;
                      workspace: HydratedWorkspacePayload;
                    }>('/api/projects', {
                      method: 'POST',
                      body: {
                        ...payload,
                        skillsUsed:
                          payload.skillsUsed.length > 0
                            ? payload.skillsUsed
                            : ['Software Engineering'],
                        status: 'Completed',
                        groupId,
                      },
                    });
                    if (res.workspace) setWorkspace(res.workspace);
                    showToast(`Published "${payload.title}" to community.`);
                  }}
                  onCreateGroup={handleCreateGroup}
                  onJoinGroup={handleJoinGroup}
                  onLeaveGroup={handleLeaveGroup}
                  onModerateRequest={handleModerateGroupRequest}
                  onRemoveMember={handleRemoveGroupMember}
                  onToggleGroupAdmin={async (groupId, userId, role) => {
                    const res = await apiRequest<{
                      ok: boolean;
                      workspace: HydratedWorkspacePayload;
                    }>(`/api/groups/${encodeURIComponent(groupId)}/admins`, {
                      method: 'POST',
                      body: { userId, role },
                    });
                    if (res.workspace) setWorkspace(res.workspace);
                    showToast(
                      role === 'admin'
                        ? 'Member promoted to Community Admin.'
                        : 'Admin role removed.'
                    );
                  }}
                  onReviewRecording={async (
                    groupId,
                    recordingId,
                    reviewStatus,
                    reviewNote
                  ) => {
                    const res = await apiRequest<{
                      ok: boolean;
                      workspace: HydratedWorkspacePayload;
                    }>(
                      `/api/groups/${encodeURIComponent(groupId)}/recordings/${encodeURIComponent(recordingId)}/review`,
                      {
                        method: 'PUT',
                        body: { reviewStatus, reviewNote },
                      }
                    );
                    if (res.workspace) setWorkspace(res.workspace);
                    showToast(
                      reviewStatus === 'approved'
                        ? 'Recording approved.'
                        : 'Recording flagged for review.'
                    );
                  }}
                  onCreateGroupPost={handleCreateGroupPost}
                  onAddPinnedResource={handleAddPinnedResource}
                  onSendGroupChat={handleSendGroupChat}
                  onJoinSession={handleJoinOrRequestSession}
                  onSelectPeer={handleSelectPeer}
                  onReportGroup={(group) =>
                    setModerationRequest({
                      action: 'report-group',
                      targetId: group.id,
                      targetLabel: group.name,
                      targetType: 'group',
                    })
                  }
                />
              </Suspense>
            )}

            {workspaceTab === 'explore' && (
              <ExploreSessions
                currentUserId={user.id}
                sessions={workspace.sessions}
                joinedSessionIds={workspace.joinedSessionIds}
                requestedSessionIds={workspace.requestedSessionIds}
                onJoinOrRequest={handleJoinOrRequestSession}
                onEnterLiveRoom={handleEnterLiveRoom}
                onReportSession={(session) =>
                  setModerationRequest({
                    action: 'report-session',
                    targetId: session.id,
                    targetLabel: session.title,
                    targetType: 'session',
                  })
                }
                onSelectPeer={handleSelectPeer}
                onHostNewSession={() => {
                  setWorkspaceTab('host');
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {workspaceTab === 'masterclasses' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <MasterclassesView
                  user={user}
                  planTier={workspace.planTier}
                  masterclasses={workspace.masterclasses}
                  bookings={workspace.masterclassBookings}
                  onRefreshWorkspace={async () => {
                    await refreshWorkspace();
                  }}
                  onSelectPeer={handleSelectPeer}
                  onEnterLiveRoom={handleEnterLiveRoom}
                />
              </Suspense>
            )}

            {workspaceTab === 'private-sessions' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <PrivateSessionsView
                  user={user}
                  planTier={workspace.planTier}
                  offers={workspace.privateOffers}
                  bookings={workspace.privateBookings}
                  myOffer={workspace.myPrivateOffer}
                  onUpdateMyOffer={handleUpdateMyPrivateOffer}
                  onRefreshWorkspace={async () => {
                    await refreshWorkspace();
                  }}
                  onSelectPeer={handleSelectPeer}
                  onEnterLiveRoom={handleEnterLiveRoom}
                />
              </Suspense>
            )}

            {workspaceTab === 'study-rooms' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <StudyRoomsView
                  user={user}
                  rooms={workspace.studyRooms}
                  onCreateRoom={handleCreateStudyRoom}
                  onJoinOrRequestRoom={handleJoinOrRequestStudyRoom}
                  onLeaveRoom={handleLeaveStudyRoom}
                  onSendRoomMessage={handleSendStudyRoomMessage}
                  onEnterLiveRoom={handleEnterLiveRoom}
                />
              </Suspense>
            )}

            {workspaceTab === 'host' && (
              <HostSessionForm
                user={user}
                onPublishSession={handlePublishSession}
                onGoExplore={() => {
                  setWorkspaceTab('explore');
                  window.scrollTo({ top: 0 });
                }}
                onGoDashboard={() => {
                  setWorkspaceTab('dashboard');
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {workspaceTab === 'community' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <CommunityView
                  user={user}
                  posts={workspace.communityPosts}
                  followedTopics={workspace.followedTopics}
                  blockedPeerIds={workspace.blockedPeerIds}
                  mutedPeerIds={workspace.mutedPeerIds}
                  onToggleFollowTopic={handleToggleFollowTopic}
                  onCreatePost={handleCreatePost}
                  onToggleLike={handleToggleLikePost}
                  onAddComment={handleAddComment}
                  onAddReply={handleAddReply}
                  onSelectPeer={handleSelectPeer}
                  onReportPost={(post) =>
                    setModerationRequest({
                      action: 'report-post',
                      targetId: post.id,
                      targetLabel: post.title,
                      targetType: 'post',
                    })
                  }
                />
              </Suspense>
            )}

            {workspaceTab === 'messages' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <MessagesView
                  currentUser={user}
                  peers={workspace.peers}
                  messages={workspace.directMessages}
                  initialPeerId={activeMessagePeerId}
                  typingPeerIds={typingPeerIds}
                  blockedPeerIds={workspace.blockedPeerIds}
                  mutedPeerIds={workspace.mutedPeerIds}
                  onSendMessage={handleSendDirectMessage}
                  onMarkThreadRead={handleMarkThreadRead}
                  onSelectPeerProfile={handleSelectPeer}
                  onMutePeer={(peer) =>
                    setModerationRequest({
                      action: 'mute-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                  onBlockPeer={(peer) =>
                    setModerationRequest({
                      action: 'block-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                  onReportPeer={(peer) =>
                    setModerationRequest({
                      action: 'report-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                />
              </Suspense>
            )}

            {workspaceTab === 'earnings' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <EarningsView
                  userId={user.id}
                  planTier={workspace.planTier}
                  transactions={workspace.transactions}
                  upcomingPaidMasterclasses={workspace.masterclasses.filter(
                    (m) => m.hostPeerId === user.id
                  )}
                  upcomingPrivateBookings={workspace.privateBookings.filter(
                    (b) => b.hostPeerId === user.id && b.status !== 'cancelled'
                  )}
                  onUpgradePlan={() => {
                    setWorkspaceTab('plans');
                    window.scrollTo({ top: 0 });
                  }}
                />
              </Suspense>
            )}

            {workspaceTab === 'plans' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <PremiumPlansView
                  currentPlan={workspace.planTier}
                  onRefreshWorkspace={async () => {
                    await refreshWorkspace();
                  }}
                />
              </Suspense>
            )}

            {workspaceTab === 'my-profile' && (
              <PeerProfileView
                peer={user}
                isOwnProfile
                reputationScore={myMetrics.score}
                earnedBadges={myMetrics.badges}
                followersCount={myMetrics.followersCount}
                reviews={myMetrics.peerReviews}
                hostedSessions={workspace.sessions.filter(
                  (s) => s.hostPeerId === user.id
                )}
                projects={workspace.projects.filter(
                  (p) => p.creatorPeerId === user.id
                )}
                isFollowing={false}
                isConnected={false}
                joinedSessionIds={workspace.joinedSessionIds}
                requestedSessionIds={workspace.requestedSessionIds}
                onEditOwnProfile={() => {
                  setView('profile-edit');
                  window.scrollTo({ top: 0 });
                }}
                onUpdateCertificates={async (nextCertificates: PeerCertificate[]) => {
                  await apiRequest('/api/profile', {
                    method: 'PUT',
                    body: { certificates: nextCertificates },
                  });
                  await refreshWorkspace();
                  showToast('Certificates updated on your profile.');
                }}
                onOpenAccountSettings={() => setAccountSettingsOpen(true)}
                onOpenProjects={() => {
                  setProjectsInitialTab('featured');
                  setWorkspaceTab('projects');
                  window.scrollTo({ top: 0 });
                }}
                onHostSession={() => {
                  setWorkspaceTab('host');
                  window.scrollTo({ top: 0 });
                }}
                onToggleFollow={() => {}}
                onToggleConnect={() => {}}
                onJoinOrRequestSession={handleJoinOrRequestSession}
                onEnterLiveRoom={handleEnterLiveRoom}
              />
            )}

            {workspaceTab === 'peer-profile' &&
              selectedPeer &&
              selectedPeerMetrics && (
                <PeerProfileView
                  peer={selectedPeer}
                  isOwnProfile={false}
                  reputationScore={selectedPeerMetrics.score}
                  earnedBadges={selectedPeerMetrics.badges}
                  followersCount={selectedPeerMetrics.followersCount}
                  reviews={selectedPeerMetrics.peerReviews}
                  hostedSessions={workspace.sessions.filter(
                    (s) => s.hostPeerId === selectedPeer.id
                  )}
                  projects={workspace.projects.filter(
                    (p) => p.creatorPeerId === selectedPeer.id
                  )}
                  onOpenProjects={() => {
                    setProjectsInitialTab('featured');
                    setWorkspaceTab('projects');
                    window.scrollTo({ top: 0 });
                  }}
                  isFollowing={workspace.followedPeerIds.includes(
                    selectedPeer.id
                  )}
                  isConnected={workspace.connectedPeerIds.includes(
                    selectedPeer.id
                  )}
                  isBlocked={workspace.blockedPeerIds.includes(selectedPeer.id)}
                  isMuted={workspace.mutedPeerIds.includes(selectedPeer.id)}
                  joinedSessionIds={workspace.joinedSessionIds}
                  requestedSessionIds={workspace.requestedSessionIds}
                  onBack={() => {
                    setWorkspaceTab(previousTab);
                    window.scrollTo({ top: 0 });
                  }}
                  onMessagePeer={handleOpenMessagesWithPeer}
                  onToggleFollow={(id) => handleToggleRelationship(id, 'follow')}
                  onToggleConnect={(id) =>
                    handleToggleRelationship(id, 'connect')
                  }
                  onJoinOrRequestSession={handleJoinOrRequestSession}
                  onEnterLiveRoom={handleEnterLiveRoom}
                  onReportPeer={(peer) =>
                    setModerationRequest({
                      action: 'report-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                  onBlockPeer={(peer) =>
                    setModerationRequest({
                      action: 'block-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                  onMutePeer={(peer) =>
                    setModerationRequest({
                      action: 'mute-user',
                      targetId: peer.id,
                      targetLabel: peer.name,
                      targetType: 'user',
                    })
                  }
                />
              )}

            {workspaceTab === 'admin' && user.role === 'admin' && (
              <Suspense fallback={<WorkspacePanelFallback />}>
                <AdminDashboardView
                  adminPeers={workspace.adminPeers}
                  sessions={workspace.sessions}
                  masterclasses={workspace.masterclasses}
                  transactions={workspace.transactions}
                  reports={workspace.moderationReports}
                  blockedPeerIds={workspace.blockedPeerIds}
                  posts={workspace.communityPosts}
                  auditActions={workspace.adminActions}
                  analyticsSummary={workspace.analyticsSummary}
                  onToggleVerifyPeer={(peerId) =>
                    handleAdminAction(
                      `/api/admin/peers/${encodeURIComponent(peerId)}/verify`,
                      {},
                      'Peer verification status updated.'
                    )
                  }
                  onSetPeerStatus={(peerId, status) =>
                    handleAdminAction(
                      `/api/admin/peers/${encodeURIComponent(peerId)}/status`,
                      { status },
                      `Peer account marked as ${status}.`
                    )
                  }
                  onSetMasterclassApproval={(mcId, approvalStatus) =>
                    handleAdminAction(
                      `/api/admin/masterclasses/${encodeURIComponent(mcId)}/approval`,
                      { approvalStatus },
                      `Masterclass set to ${approvalStatus}.`
                    )
                  }
                  onRefundPayment={(paymentId) =>
                    handleAdminAction(
                      `/api/admin/payments/${encodeURIComponent(paymentId)}/refund`,
                      {},
                      'Refund issued and logged.'
                    )
                  }
                  onUpdateReportStatus={(
                    reportId: string,
                    status: ModerationReport['status']
                  ) =>
                    handleAdminAction(
                      `/api/admin/reports/${encodeURIComponent(reportId)}`,
                      { status },
                      `Report marked as ${status}.`
                    )
                  }
                  onUnblockPeer={(peerId) =>
                    handleToggleRelationship(peerId, 'block')
                  }
                  onToggleRemovePost={(postId) =>
                    handleAdminAction(
                      `/api/admin/posts/${encodeURIComponent(postId)}/remove`,
                      {},
                      'Community thread visibility updated.'
                    )
                  }
                />
              </Suspense>
            )}
          </AppWorkspace>

          <NotificationsDrawer
            isOpen={notificationsOpen}
            notifications={workspace.richNotifications}
            onClose={() => setNotificationsOpen(false)}
            onMarkRead={(id) => {
              setWorkspace((prev) =>
                prev
                  ? {
                      ...prev,
                      richNotifications: prev.richNotifications.map((n) =>
                        n.id === id ? { ...n, read: true } : n
                      ),
                    }
                  : prev
              );
            }}
            onMarkAllRead={handleMarkAllNotificationsRead}
          />

          <AccountSettingsModal
            isOpen={accountSettingsOpen}
            email={user.email}
            emailVerified={user.emailVerified}
            privacySettings={user.privacySettings}
            onClose={() => setAccountSettingsOpen(false)}
            onUpdatePrivacy={async (next) => {
              await apiRequest('/api/profile', {
                method: 'PUT',
                body: { privacySettings: next },
              });
              await refreshWorkspace();
            }}
            onEmailVerified={() => {
              refreshWorkspace();
            }}
            onDeleteAccount={handleDeleteAccount}
          />

          <ModerationDialog
            request={moderationRequest}
            onClose={() => setModerationRequest(null)}
            onConfirm={handleConfirmModeration}
          />
        </>
      )}

      <LoginTransitionOverlay
        visible={transitionActive}
        reducedMotion={reducedMotion}
        title={transitionCopy.title}
        subtitle={transitionCopy.subtitle}
        onComplete={handleTransitionComplete}
      />
    </>
  );
}
