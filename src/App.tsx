import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Compass,
  MapPin,
  MessageSquare,
  MessageSquareWarning,
  Moon,
  Navigation,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import heroEntrance from './assets/images/hero_routemate_entrance_1796758043051.jpg';
import bannerWithinCity from './assets/images/banner_within_city_commute_1796758043344.jpg';
import bannerMotorway from './assets/images/banner_motorway_intercity_1796758043457.jpg';
import { apiFetch, forgetRefreshToken, getSessionToken, getWsUrl, restoreNativeSession, setSessionToken } from './lib/api';
import {
  INTER_CITY_LOCATIONS,
  INTRA_CITY_LOCATIONS,
  POPULAR_ROUTES,
  TODAY_ISO,
} from './data/mockData';
import {
  AppNotification,
  AppScreen,
  Booking,
  Complaint,
  DemoAccountPreview,
  GeoPoint,
  LiveDriverLocation,
  OnlinePaymentChannel,
  PaymentMethod,
  PublicDriverProfile,
  Ride,
  RideType,
  UserProfile,
} from './types/routemate';
import { RouteMateNavMark } from './components/BrandMark';
import {
  LoginScreen,
  RegisterScreen,
  SplashScreen,
  WelcomeAuthScreen,
} from './components/AuthScreens';
import { RideCard } from './components/RideCard';
import { RideDetailsModal } from './components/RideDetailsModal';
import { PostRideModal } from './components/PostRideModal';
import { ComplaintModal } from './components/ComplaintModal';
import { BookingChatModal } from './components/BookingChatModal';
import { ChatsInboxView } from './components/ChatsInboxView';
import { AdminPanel } from './components/AdminPanel';
import { PublicSafetyTrackScreen } from './components/PublicSafetyTrackScreen';
import {
  MyRidesView,
  NotificationsView,
  ProfileView,
} from './components/MyRidesNotificationsProfile';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('splash');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('routemate_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [trackToken, setTrackToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('track') ?? '';
    } catch {
      return '';
    }
  });
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountPreview[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [driversById, setDriversById] = useState<Record<string, PublicDriverProfile>>({});
  const [rides, setRides] = useState<Ride[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [driverBookings, setDriverBookings] = useState<Booking[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);

  // Home Mode Selection Gate (Within City vs City-to-City)
  const [homeModeChosen, setHomeModeChosen] = useState(false);
  const [rideMode, setRideMode] = useState<RideType>('intra_city');
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [dateQuery, setDateQuery] = useState(TODAY_ISO);
  const [appliedSearch, setAppliedSearch] = useState<{
    from: string;
    to: string;
    date: string;
  }>({ from: '', to: '', date: '' });
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [onlyVerified, setOnlyVerified] = useState(false);

  // Modals & Toast
  const [selectedRide, setSelectedRide] = useState<Ride | null>(null);
  const [showPostRide, setShowPostRide] = useState(false);
  const [activeChatBooking, setActiveChatBooking] = useState<Booking | null>(null);
  const [complaintContext, setComplaintContext] = useState<{
    open: boolean;
    ride?: Ride | null;
    driver?: PublicDriverProfile | UserProfile | null;
  }>({ open: false });
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const usersById = driversById;

  const loadAuthenticatedData = useCallback(async () => {
    try {
      const [myRidesResp, notifsResp, complaintsResp] = await Promise.all([
        apiFetch('/api/my-rides'),
        apiFetch('/api/notifications'),
        apiFetch('/api/complaints/my'),
      ]);
      if (myRidesResp.ok) {
        const myRidesData = (await myRidesResp.json()) as {
          bookings: Booking[];
          driverBookings?: Booking[];
        };
        setBookings(myRidesData.bookings ?? []);
        setDriverBookings(myRidesData.driverBookings ?? []);
      }
      if (notifsResp.ok) {
        const notifsData = (await notifsResp.json()) as { notifications: AppNotification[] };
        setNotifications(notifsData.notifications ?? []);
      }
      if (complaintsResp.ok) {
        const complaintsData = (await complaintsResp.json()) as { complaints: Complaint[] };
        setComplaints(complaintsData.complaints ?? []);
      }
    } catch {
      // Ignore network hiccup on initial boot
    }
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const ws = new WebSocket(getWsUrl());
    ws.onopen = () => {
      const token = getSessionToken();
      ws.send(JSON.stringify({ type: 'chat:auth', token }));
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          ride?: Ride;
          rideId?: string;
          location?: LiveDriverLocation;
        };
        if (msg.type === 'trip:stage' && msg.ride) {
          setRides((prev) => prev.map((r) => (r.id === msg.ride!.id ? msg.ride! : r)));
        } else if (msg.type === 'ride:location' && msg.rideId && msg.location) {
          setRides((prev) =>
            prev.map((r) =>
              r.id === msg.rideId ? { ...r, live_driver_location: msg.location } : r
            )
          );
        }
      } catch {
        // Ignore malformed WS events
      }
    };
    return () => {
      ws.close();
    };
  }, [currentUser?.id]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    try {
      localStorage.setItem('routemate_theme', theme);
    } catch {
      // Ignore storage quota error
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await restoreNativeSession();
        const [demoResp, ridesResp, meResp] = await Promise.all([
          apiFetch('/api/demo-accounts'),
          apiFetch('/api/rides'),
          apiFetch('/api/auth/me'),
        ]);
        if (!active) return;

        if (demoResp.ok) {
          const demoData = (await demoResp.json()) as { accounts: DemoAccountPreview[] };
          setDemoAccounts(demoData.accounts ?? []);
        }
        if (ridesResp.ok) {
          const ridesData = (await ridesResp.json()) as {
            rides: Ride[];
            driversById: Record<string, PublicDriverProfile>;
          };
          setRides(ridesData.rides ?? []);
          setDriversById(ridesData.driversById ?? {});
        }
        if (meResp.ok) {
          const meData = (await meResp.json()) as {
            user?: UserProfile;
            sessionToken?: string;
          };
          if (meData.sessionToken) {
            setSessionToken(meData.sessionToken);
          }
          if (meData.user) {
            setCurrentUser(meData.user);
            void loadAuthenticatedData();
          }
        }
      } catch {
        // Initial boot fallback
      }
    })();

    return () => {
      active = false;
    };
  }, [loadAuthenticatedData]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const filteredRides = useMemo(() => {
    return rides.filter((ride) => {
      if (ride.status === 'completed') return false;
      if (ride.ride_type !== rideMode) return false;
      if (onlyAvailable && (ride.status === 'full' || ride.available_seats <= 0)) return false;

      const driver = usersById[ride.driver_id];
      if (onlyVerified && !driver?.is_verified) return false;

      const fromNeedle = appliedSearch.from.trim().toLowerCase();
      const toNeedle = appliedSearch.to.trim().toLowerCase();

      if (fromNeedle) {
        const matchesStart = ride.start_location.toLowerCase().includes(fromNeedle);
        const matchesStop = ride.waypoints.some((w) => w.name.toLowerCase().includes(fromNeedle));
        if (!matchesStart && !matchesStop) return false;
      }

      if (toNeedle) {
        const matchesDest = ride.destination.toLowerCase().includes(toNeedle);
        const matchesStop = ride.waypoints.some((w) => w.name.toLowerCase().includes(toNeedle));
        if (!matchesDest && !matchesStop) return false;
      }

      if (appliedSearch.date && ride.ride_date !== appliedSearch.date) {
        return false;
      }

      return true;
    });
  }, [rides, rideMode, onlyAvailable, onlyVerified, appliedSearch, usersById]);

  const previewLiveRides = useMemo(
    () => rides.filter((r) => r.status === 'active' && r.available_seats > 0).slice(0, 4),
    [rides]
  );

  const handleOpenModeBox = (mode: RideType) => {
    setRideMode(mode);
    setFromQuery('');
    setToQuery('');
    setAppliedSearch({ from: '', to: '', date: '' });
    setHomeModeChosen(true);
  };

  const handleFindRide = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch({
      from: fromQuery,
      to: toQuery,
      date: '',
    });
  };

  const handleQuickRoute = (from: string, to: string) => {
    setFromQuery(from);
    setToQuery(to);
    setAppliedSearch({ from, to, date: '' });
  };

  const handleSwapLocations = () => {
    const prevFrom = fromQuery;
    const prevTo = toQuery;
    setFromQuery(prevTo);
    setToQuery(prevFrom);
    setAppliedSearch((prev) => ({ ...prev, from: prevTo, to: prevFrom }));
  };

  // Seat Booking Transaction via Server (SMS alert + driver profile sync + mutual phone reveal)
  const handleConfirmSeat = async (params: {
    rideId: string;
    pickupStop: string;
    pickupCoords?: GeoPoint;
    seatsBooked: number;
    paymentMethod: PaymentMethod;
    paymentChannel?: OnlinePaymentChannel;
    paymentReference?: string;
    passengerName: string;
  }): Promise<{ booking?: Booking; driverPhone?: string } | null> => {
    try {
      const resp = await apiFetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = (await resp.json()) as {
        booking?: Booking;
        ride?: Ride;
        notifications?: AppNotification[];
        wallet_balance_pkr?: number;
        error?: string;
      };
      if (!resp.ok || !data.booking || !data.ride) {
        showToast(data.error ?? 'Could not confirm seat.');
        return null;
      }

      setRides((prev) => prev.map((r) => (r.id === params.rideId ? data.ride! : r)));
      setBookings((prev) => [data.booking!, ...prev]);
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              full_name: params.passengerName || prev.full_name,
              wallet_balance_pkr:
                typeof data.wallet_balance_pkr === 'number'
                  ? data.wallet_balance_pkr
                  : prev.wallet_balance_pkr,
            }
          : prev
      );
      if (data.notifications?.length) {
        setNotifications((prev) => [...data.notifications!, ...prev]);
      }

      showToast(
        data.ride.available_seats === 0
          ? 'Seat confirmed! Car Full · Driver SMS sent & chat unlocked.'
          : 'Seat confirmed! Driver SMS sent & in-app chat unlocked.'
      );
      return { booking: data.booking, driverPhone: data.booking.driver_phone };
    } catch {
      showToast('Network error while confirming seat.');
      return null;
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    try {
      const resp = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
      });
      const data = (await resp.json()) as {
        booking?: Booking;
        ride?: Ride | null;
        notification?: AppNotification;
        wallet_balance_pkr?: number;
        error?: string;
      };
      if (!resp.ok || !data.booking) {
        showToast(data.error ?? 'Could not cancel booking.');
        return;
      }

      setBookings((prev) => prev.map((b) => (b.id === bookingId ? data.booking! : b)));
      if (typeof data.wallet_balance_pkr === 'number') {
        setCurrentUser((prev) =>
          prev ? { ...prev, wallet_balance_pkr: data.wallet_balance_pkr! } : prev
        );
      }
      if (data.ride) {
        setRides((prev) => prev.map((r) => (r.id === data.ride!.id ? data.ride! : r)));
      }
      if (data.notification) {
        setNotifications((prev) => [data.notification!, ...prev]);
      }
      showToast('Booking cancelled and seat restored.');
    } catch {
      showToast('Network error while cancelling booking.');
    }
  };

  const handlePublishRide = async (
    newRide: Ride & { driverName?: string }
  ): Promise<string | null> => {
    try {
      const resp = await apiFetch('/api/rides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newRide),
      });
      const data = (await resp.json()) as {
        ride?: Ride;
        driver?: PublicDriverProfile;
        notification?: AppNotification;
        error?: string;
      };
      if (!resp.ok || !data.ride) {
        const msg = data.error ?? 'Could not publish ride.';
        showToast(msg);
        return msg;
      }

      if (newRide.driverName) {
        setCurrentUser((prev) =>
          prev ? { ...prev, full_name: newRide.driverName! } : prev
        );
      }
      if (data.driver) {
        setDriversById((prev) => ({ ...prev, [data.driver!.id]: data.driver! }));
      }
      setRides((prev) => [data.ride!, ...prev]);
      setRideMode(data.ride.ride_type);
      setHomeModeChosen(true);
      setAppliedSearch({ from: '', to: '', date: '' });
      setFromQuery('');
      setToQuery('');
      setShowPostRide(false);
      setScreen('home');
      if (data.notification) {
        setNotifications((prev) => [data.notification!, ...prev]);
      }
      showToast('Ride published! Passengers can now book seats.');
      return null;
    } catch {
      const msg = 'Network error while publishing ride.';
      showToast(msg);
      return msg;
    }
  };

  const handleSubmitRating = async (
    bookingId: string,
    driverId: string,
    stars: number,
    comment: string
  ) => {
    try {
      const resp = await apiFetch('/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, driverId, stars, comment }),
      });
      const data = (await resp.json()) as {
        booking?: Booking;
        driver?: PublicDriverProfile | null;
        error?: string;
      };
      if (!resp.ok || !data.booking) {
        showToast(data.error ?? 'Could not submit rating.');
        return;
      }

      setBookings((prev) => prev.map((b) => (b.id === bookingId ? data.booking! : b)));
      if (data.driver) {
        setDriversById((prev) => ({ ...prev, [data.driver!.id]: data.driver! }));
      }
      showToast(`Thank you! ${stars}-star rating submitted.`);
    } catch {
      showToast('Could not submit rating.');
    }
  };

  const handleSubmitComplaint = (complaint: Complaint) => {
    setComplaints((prev) => [complaint, ...prev]);
    if (currentUser) {
      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          user_id: currentUser.id,
          ride_id: complaint.ride_id,
          type: 'complaint_received',
          title: `Complaint Logged · ${complaint.ticket_code}`,
          message: `Your complaint has been sent directly to the RouteMate Support team.`,
          is_read: false,
          created_at: 'Just now',
        },
        ...prev,
      ]);
    }
    showToast(`Complaint ${complaint.ticket_code} sent directly to RouteMate Support.`);
  };

  const handleLoginSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    setHomeModeChosen(false);
    setScreen('home');
    void loadAuthenticatedData();
  };

  const handleRegisterSuccess = (newUser: UserProfile) => {
    setCurrentUser(newUser);
    setHomeModeChosen(false);
    setScreen('home');
    void loadAuthenticatedData();
    showToast(`Welcome to RouteMate, ${newUser.full_name}!`);
  };

  const handleUpdateProfile = async (updated: Partial<UserProfile>) => {
    try {
      const resp = await apiFetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      const data = (await resp.json()) as {
        user?: UserProfile;
        publicDriver?: PublicDriverProfile;
        error?: string;
      };
      if (!resp.ok) {
        showToast(data.error ?? 'Could not update profile.');
        return;
      }
      if (data.user) setCurrentUser(data.user);
      if (data.publicDriver) {
        setDriversById((prev) => ({ ...prev, [data.publicDriver!.id]: data.publicDriver! }));
      }
    } catch {
      showToast('Network error while saving profile.');
    }
  };

  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    setSessionToken(null);
    await forgetRefreshToken();
    setCurrentUser(null);
    setBookings([]);
    setDriverBookings([]);
    setNotifications([]);
    setComplaints([]);
    setActiveChatBooking(null);
    setHomeModeChosen(false);
    setScreen('welcome');
  };

  const locationOptions =
    rideMode === 'inter_city' ? INTER_CITY_LOCATIONS : INTRA_CITY_LOCATIONS;

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

  const quotaBanner = quotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950 flex items-center justify-center gap-2 z-50 relative">
      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
      <span>
        Google Maps quota reached — showing coordinate &amp; route previews while live map tiles
        pause.{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold underline"
        >
          Manage Maps Quota
        </a>
      </span>
    </div>
  ) : null;

  const wrapWithProviders = (children: React.ReactNode) => (
    <MotionConfig reducedMotion="user">
      <APIProvider
        apiKey={mapsApiKey}
        libraries={['places', 'marker', 'routes']}
        language="en"
        region="PK"
      >
        {quotaBanner}
        {children}
      </APIProvider>
    </MotionConfig>
  );

  if (trackToken) {
    return wrapWithProviders(
      <PublicSafetyTrackScreen
        shareToken={trackToken}
        quotaExceeded={quotaExceeded}
        onExitToApp={() => {
          setTrackToken('');
          try {
            window.history.replaceState({}, '', window.location.pathname);
          } catch {
            // Ignore history error
          }
        }}
      />
    );
  }

  if (screen === 'splash') {
    return wrapWithProviders(<SplashScreen onContinue={() => setScreen('welcome')} />);
  }

  if (screen === 'welcome' || (!currentUser && screen !== 'login' && screen !== 'register')) {
    return wrapWithProviders(
      <WelcomeAuthScreen
        onSelectLogin={() => setScreen('login')}
        onSelectRegister={() => setScreen('register')}
      />
    );
  }

  if (screen === 'login') {
    return wrapWithProviders(
      <LoginScreen
        demoAccounts={demoAccounts}
        onLoginSuccess={handleLoginSuccess}
        onGoToRegister={() => setScreen('register')}
        onBackToWelcome={() => setScreen('welcome')}
      />
    );
  }

  if (screen === 'register') {
    return wrapWithProviders(
      <RegisterScreen
        onRegisterSuccess={handleRegisterSuccess}
        onGoToLogin={() => setScreen('login')}
        onBackToWelcome={() => setScreen('welcome')}
      />
    );
  }

  if (!currentUser) {
    return wrapWithProviders(
      <WelcomeAuthScreen
        onSelectLogin={() => setScreen('login')}
        onSelectRegister={() => setScreen('register')}
      />
    );
  }

  const activeChatCount = new Set([
    ...bookings.filter((b) => b.status === 'confirmed').map((b) => b.id),
    ...driverBookings.filter((b) => b.status === 'confirmed').map((b) => b.id),
  ]).size;

  const navItems: {
    id: 'home' | 'my_rides' | 'chats' | 'notifications' | 'profile' | 'admin';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'home', label: 'Home', icon: Compass },
    { id: 'my_rides', label: 'Rides', icon: Car },
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: activeChatCount },
    { id: 'notifications', label: 'Alerts', icon: Bell, badge: unreadCount },
    { id: 'profile', label: 'Profile', icon: User },
    ...(currentUser.role === 'admin'
      ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldCheck }]
      : []),
  ];

  const activeBookedRideIds = new Set(
    bookings
      .filter((b) => b.passenger_id === currentUser.id && b.status === 'confirmed')
      .map((b) => b.ride_id)
  );

  const intraCount = rides.filter(
    (r) => r.ride_type === 'intra_city' && r.status !== 'completed'
  ).length;
  const interCount = rides.filter(
    (r) => r.ride_type === 'inter_city' && r.status !== 'completed'
  ).length;

  const activeChatRide = activeChatBooking
    ? rides.find((r) => r.id === activeChatBooking.ride_id)
    : undefined;
  const activeChatIsDriver = activeChatRide?.driver_id === currentUser.id;
  const activeChatCounterpart = activeChatRide
    ? activeChatIsDriver
      ? {
          name: activeChatBooking?.passenger_name ?? 'Passenger',
          phone: activeChatBooking?.passenger_phone,
          roleLabel: 'Passenger' as const,
        }
      : {
          name: usersById[activeChatRide.driver_id]?.full_name ?? 'Driver',
          phone: activeChatBooking?.driver_phone,
          roleLabel: 'Driver' as const,
        }
    : null;

  return wrapWithProviders(
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#050A14] text-[#050A14] dark:text-slate-100 pb-24 md:pb-12 transition-colors duration-200">
        {/* Top Bar: Clean 3-Zone Header Contract */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1324]/95 backdrop-blur-md border-b border-slate-200/90 dark:border-slate-800 transition-colors">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4 sm:gap-8">
            <button
              type="button"
              onClick={() => {
                setScreen('home');
                setHomeModeChosen(false);
              }}
              className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] rounded-lg shrink-0"
            >
              <RouteMateNavMark />
            </button>

            <nav className="hidden md:flex items-center gap-6" aria-label="Primary">
              {navItems.map((item) => {
                const isActive = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setScreen(item.id)}
                    className={`relative h-16 px-1 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 border-b-2 ${
                      isActive
                        ? 'border-[#059669] text-[#050A14] dark:text-white font-bold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#050A14] dark:hover:text-white'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge && item.badge > 0 ? (
                      <span className="font-mono text-xs font-bold text-[#059669] dark:text-[#10B981] tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPostRide(true)}
                className="hidden md:inline-flex min-h-[40px] px-4 py-2 rounded-xl bg-[#050A14] dark:bg-[#059669] hover:bg-slate-800 dark:hover:bg-[#047857] active:scale-[0.98] text-white text-xs font-bold items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 text-[#10B981] dark:text-white" />
                <span>Offer a Ride</span>
              </button>

              <button
                type="button"
                onClick={() => setScreen('chats')}
                className="md:hidden min-h-[36px] px-2.5 rounded-lg bg-[#059669] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chats{activeChatCount > 0 ? ` (${activeChatCount})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => setComplaintContext({ open: true })}
                className="md:hidden min-h-[36px] px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#050A14] dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquareWarning className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Report</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                className="min-h-[36px] w-9 md:min-h-[40px] md:w-10 rounded-lg md:rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#050A14] dark:text-amber-300 border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#050A14]" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
          <AnimatePresence mode="wait">
            {screen === 'home' && (
              <motion.div
                key="screen-home"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-8"
              >
                {!homeModeChosen ? (
                  /* Flagship Mobility Command Entrance */
                  <section className="space-y-7">
                    {/* Obsidian Command Hero */}
                    <div className="relative rounded-3xl overflow-hidden bg-[#050A14] text-white p-6 sm:p-8 lg:p-10 shadow-xl shadow-slate-900/15">
                      <img
                        src={heroEntrance}
                        alt="Evening Pakistan expressway commute"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover opacity-35"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#050A14] via-[#050A14]/85 to-[#050A14]/65" />

                      <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                        <div className="max-w-2xl space-y-2.5">
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#10B981]">
                            Assalam-o-Alaikum, {currentUser.full_name}
                          </p>
                          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-balance">
                            Where are you heading today?
                          </h1>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
                            Choose Within City or City-to-City below, or tap any live departure to
                            book a verified seat and unlock instant in-app chat.
                          </p>
                          <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono text-slate-300 tabular-nums">
                            <span>{intraCount} City Rides</span>
                            <span aria-hidden="true">·</span>
                            <span>{interCount} Motorway Rides</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#10B981]">{activeChatCount} Active Chats</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setScreen('chats')}
                            className="min-h-[44px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>Live Chats ({activeChatCount})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setComplaintContext({ open: true })}
                            className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                          >
                            <MessageSquareWarning className="w-4 h-4 text-amber-400" />
                            <span>Report Issue</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Two High-Craft Commute Corridors */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                      {/* Box 1: Within City */}
                      <motion.button
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => handleOpenModeBox('intra_city')}
                        className="group bg-white border border-slate-200/90 hover:border-[#059669] rounded-3xl overflow-hidden text-left transition-all flex flex-col justify-between cursor-pointer hover:shadow-lg hover:shadow-slate-900/5"
                      >
                        <div className="relative h-52 w-full bg-[#050A14] overflow-hidden">
                          <img
                            src={bannerWithinCity}
                            alt="Within City Daily Commutes across Islamabad and Rawalpindi"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#050A14]/90 via-[#050A14]/30 to-transparent" />
                          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-2 text-white">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-[#059669] flex items-center justify-center shrink-0">
                                <Building2 className="w-4 h-4 text-white" />
                              </div>
                              <h2 className="font-display text-xl sm:text-2xl font-extrabold">
                                Within City
                              </h2>
                            </div>
                            <span className="font-mono text-xs font-bold text-[#10B981] tabular-nums">
                              {intraCount} active
                            </span>
                          </div>
                        </div>

                        <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                          <p className="text-sm text-slate-600 leading-relaxed">
                            Daily university &amp; office commutes without switching 2–3 public vans.
                            Direct stops across Alipur, Khanna Pul, Faizabad, NUTECH, NUST, and
                            Blue Area.
                          </p>
                          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-bold text-[#059669]">
                            <span>Browse Within-City Rides</span>
                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </div>
                        </div>
                      </motion.button>

                      {/* Box 2: City-to-City */}
                      <motion.button
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => handleOpenModeBox('inter_city')}
                        className="group bg-white border border-slate-200/90 hover:border-[#050A14] rounded-3xl overflow-hidden text-left transition-all flex flex-col justify-between cursor-pointer hover:shadow-lg hover:shadow-slate-900/5"
                      >
                        <div className="relative h-52 w-full bg-[#050A14] overflow-hidden">
                          <img
                            src={bannerMotorway}
                            alt="City-to-City Motorway Express carpooling across Pakistan"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#050A14]/90 via-[#050A14]/30 to-transparent" />
                          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-2 text-white">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0">
                                <Navigation className="w-4 h-4 text-[#10B981]" />
                              </div>
                              <h2 className="font-display text-xl sm:text-2xl font-extrabold">
                                City-to-City
                              </h2>
                            </div>
                            <span className="font-mono text-xs font-bold text-slate-200 tabular-nums">
                              {interCount} active
                            </span>
                          </div>
                        </div>

                        <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                          <p className="text-sm text-slate-600 leading-relaxed">
                            Direct motorway &amp; highway carpooling between cities—skip crowded bus
                            addas. Verified cars on Abbottabad → Islamabad, Islamabad → Lahore, and
                            Wah Cantt.
                          </p>
                          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-bold text-[#050A14]">
                            <span>Browse Inter-City Rides</span>
                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </div>
                        </div>
                      </motion.button>
                    </div>

                    {/* Immediate Live Departures Feed */}
                    {previewLiveRides.length > 0 && (
                      <div className="space-y-4 pt-2">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#050A14]">
                              Live Upcoming Departures
                            </h2>
                            <p className="text-xs text-slate-500">
                              Instant verified seat reservations across Islamabad &amp; Motorway
                              corridors
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenModeBox('intra_city')}
                            className="text-xs sm:text-sm font-bold text-[#059669] hover:text-[#047857] inline-flex items-center gap-1 cursor-pointer min-h-[40px]"
                          >
                            <span>Search All Routes</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {previewLiveRides.map((ride, idx) => {
                            const driver = usersById[ride.driver_id];
                            if (!driver) return null;
                            return (
                              <RideCard
                                key={ride.id}
                                ride={ride}
                                driver={driver}
                                index={idx}
                                alreadyBooked={activeBookedRideIds.has(ride.id)}
                                isOwnRide={ride.driver_id === currentUser.id}
                                onSelect={setSelectedRide}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                ) : (
                  /* Chosen Mode Search & Matching Rides Flow */
                  <>
                    <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-8 shadow-sm">
                      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-6">
                        <div>
                          <button
                            type="button"
                            onClick={() => setHomeModeChosen(false)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] hover:text-[#047857] mb-2 cursor-pointer"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Back to Within City / City-to-City</span>
                          </button>
                          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1220] tracking-tight text-balance">
                            {rideMode === 'inter_city'
                              ? 'City-to-City Inter-City Rides'
                              : 'Within City Daily Commutes'}
                          </h1>
                          <p className="mt-1.5 text-sm text-slate-500">
                            {rideMode === 'inter_city'
                              ? 'Skip crowded bus addas — direct city-to-city carpooling across Pakistan.'
                              : 'One direct ride for your university or office commute — no 2–3 van transfers.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl w-full lg:w-72 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenModeBox('intra_city')}
                            className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                              rideMode === 'intra_city'
                                ? 'bg-white text-[#0B1220] shadow-xs'
                                : 'text-slate-600 hover:text-[#0B1220]'
                            }`}
                          >
                            Within City
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenModeBox('inter_city')}
                            className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                              rideMode === 'inter_city'
                                ? 'bg-white text-[#0B1220] shadow-xs'
                                : 'text-slate-600 hover:text-[#0B1220]'
                            }`}
                          >
                            City-to-City
                          </button>
                        </div>
                      </div>

                      <datalist id="home-location-list">
                        {locationOptions.map((loc) => (
                          <option key={loc} value={loc} />
                        ))}
                      </datalist>

                      <form
                        onSubmit={handleFindRide}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                      >
                        <div className="md:col-span-4 relative">
                          <label
                            htmlFor="search-from"
                            className="block text-xs font-semibold text-slate-600 mb-1.5"
                          >
                            From
                          </label>
                          <div className="relative">
                            <MapPin className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                              id="search-from"
                              list="home-location-list"
                              type="text"
                              placeholder={
                                rideMode === 'inter_city'
                                  ? 'e.g. Abbottabad'
                                  : 'e.g. Alipur Farash, Khanna Pul'
                              }
                              value={fromQuery}
                              onChange={(e) => setFromQuery(e.target.value)}
                              className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#0B1220] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="hidden md:flex md:col-span-1 justify-center pb-1">
                          <button
                            type="button"
                            onClick={handleSwapLocations}
                            aria-label="Swap From and To locations"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="md:col-span-4">
                          <label
                            htmlFor="search-to"
                            className="block text-xs font-semibold text-slate-600 mb-1.5"
                          >
                            To
                          </label>
                          <div className="relative">
                            <MapPin className="w-4 h-4 text-[#0B1220] absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                              id="search-to"
                              list="home-location-list"
                              type="text"
                              placeholder={
                                rideMode === 'inter_city'
                                  ? 'e.g. Islamabad, Lahore'
                                  : 'e.g. NUTECH University, Blue Area'
                              }
                              value={toQuery}
                              onChange={(e) => setToQuery(e.target.value)}
                              className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-slate-200 focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/15 text-sm text-[#0B1220] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="md:col-span-3 flex gap-2">
                          <div className="flex-1 min-w-0">
                            <label
                              htmlFor="search-date"
                              className="block text-xs font-semibold text-slate-600 mb-1.5"
                            >
                              Date
                            </label>
                            <div className="relative">
                              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="search-date"
                                type="date"
                                value={dateQuery}
                                onChange={(e) => setDateQuery(e.target.value)}
                                className="w-full min-h-[48px] pl-9 pr-2 rounded-xl border border-slate-200 focus:border-[#059669] font-mono text-xs text-[#0B1220] focus:outline-none"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            className="self-end min-h-[48px] px-5 rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Search className="w-4 h-4" />
                            <span>Find Ride</span>
                          </button>
                        </div>
                      </form>

                      <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                          <span className="font-medium text-slate-500">Popular routes:</span>
                          {POPULAR_ROUTES[rideMode].map((route) => (
                            <button
                              key={`${route.from}-${route.to}`}
                              type="button"
                              onClick={() => handleQuickRoute(route.from, route.to)}
                              className="text-left font-medium text-[#0B1220] hover:text-[#059669] transition-colors cursor-pointer py-1"
                            >
                              {route.from.split(' (')[0]} → {route.to.split(' (')[0]}{' '}
                              <span className="font-mono text-slate-500">({route.fare})</span>
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setComplaintContext({ open: true })}
                          className="text-amber-800 hover:text-amber-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer py-1"
                        >
                          <MessageSquareWarning className="w-3.5 h-3.5" />
                          <span>Add Complaint</span>
                        </button>
                      </div>
                    </section>

                    <section className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <h2 className="font-display text-lg font-bold text-[#0B1220]">
                          {rideMode === 'inter_city'
                            ? 'Available City-to-City Rides'
                            : 'Available Within-City Rides'}
                          <span className="ml-2 text-sm font-normal text-slate-500 tabular-nums">
                            ({filteredRides.length} found)
                          </span>
                        </h2>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setOnlyAvailable((v) => !v)}
                            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              onlyAvailable
                                ? 'bg-[#0B1220] text-white border-[#0B1220]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            Seats Available Only
                          </button>
                          <button
                            type="button"
                            onClick={() => setOnlyVerified((v) => !v)}
                            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              onlyVerified
                                ? 'bg-[#0B1220] text-white border-[#0B1220]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            Verified Drivers
                          </button>
                          {(appliedSearch.from ||
                            appliedSearch.to ||
                            onlyAvailable ||
                            onlyVerified) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFromQuery('');
                                setToQuery('');
                                setAppliedSearch({ from: '', to: '', date: '' });
                                setOnlyAvailable(false);
                                setOnlyVerified(false);
                              }}
                              className="min-h-[40px] px-3 text-xs font-semibold text-[#059669] hover:text-[#047857] cursor-pointer"
                            >
                              Clear Filters
                            </button>
                          )}
                        </div>
                      </div>

                      {filteredRides.length === 0 ? (
                        <div className="bg-white border border-slate-200/80 rounded-3xl p-8 text-center space-y-3">
                          <p className="font-display text-base font-bold text-[#0B1220]">
                            No matching rides for this route right now
                          </p>
                          <p className="text-sm text-slate-500 max-w-md mx-auto">
                            Try clearing your search filters or switch between City-to-City and
                            Within City commutes.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setFromQuery('');
                              setToQuery('');
                              setAppliedSearch({ from: '', to: '', date: '' });
                              setOnlyAvailable(false);
                              setOnlyVerified(false);
                            }}
                            className="min-h-[44px] px-5 rounded-xl bg-[#0B1220] text-white text-sm font-semibold cursor-pointer"
                          >
                            Show All {rideMode === 'inter_city' ? 'City-to-City' : 'Within City'}{' '}
                            Rides
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {filteredRides.map((ride, idx) => {
                            const driver = usersById[ride.driver_id];
                            if (!driver) return null;
                            return (
                              <RideCard
                                key={ride.id}
                                ride={ride}
                                driver={driver}
                                index={idx}
                                alreadyBooked={activeBookedRideIds.has(ride.id)}
                                isOwnRide={ride.driver_id === currentUser.id}
                                onSelect={setSelectedRide}
                              />
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </>
                )}
              </motion.div>
            )}

            {screen === 'my_rides' && (
              <motion.div
                key="screen-my-rides"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <MyRidesView
                  currentUser={currentUser}
                  rides={rides}
                  bookings={bookings}
                  driverBookings={driverBookings}
                  usersById={usersById}
                  quotaExceeded={quotaExceeded}
                  onCancelBooking={handleCancelBooking}
                  onSubmitRating={handleSubmitRating}
                  onOpenOfferRide={() => setShowPostRide(true)}
                  onOpenComplaint={(ride, driver) =>
                    setComplaintContext({ open: true, ride, driver })
                  }
                  onOpenChat={(booking) => setActiveChatBooking(booking)}
                  onRideUpdated={(updatedRide) =>
                    setRides((prev) =>
                      prev.map((r) => (r.id === updatedRide.id ? updatedRide : r))
                    )
                  }
                  onBookingUpdated={(updatedBooking) =>
                    setDriverBookings((prev) =>
                      prev.map((b) => (b.id === updatedBooking.id ? updatedBooking : b))
                    )
                  }
                  onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
                />
              </motion.div>
            )}

            {screen === 'chats' && (
              <motion.div
                key="screen-chats"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <ChatsInboxView
                  currentUser={currentUser}
                  rides={rides}
                  bookings={bookings}
                  driverBookings={driverBookings}
                  usersById={usersById}
                  onOpenChat={(booking) => setActiveChatBooking(booking)}
                  onBrowseRides={() => {
                    setScreen('home');
                    setHomeModeChosen(true);
                  }}
                />
              </motion.div>
            )}

            {screen === 'notifications' && (
              <motion.div
                key="screen-notifications"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <NotificationsView
                  notifications={notifications}
                  onMarkAllRead={() => {
                    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                    void apiFetch('/api/notifications/read', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({}),
                    });
                  }}
                  onMarkRead={(id) => {
                    setNotifications((prev) =>
                      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
                    );
                    void apiFetch('/api/notifications/read', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ id }),
                    });
                  }}
                />
              </motion.div>
            )}

            {screen === 'profile' && (
              <motion.div
                key="screen-profile"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <ProfileView
                  user={currentUser}
                  rides={rides}
                  driverBookings={driverBookings}
                  complaints={complaints}
                  onUpdateProfile={handleUpdateProfile}
                  onUserReplaced={setCurrentUser}
                  onSignOut={handleSignOut}
                  onOpenComplaint={() => setComplaintContext({ open: true })}
                  onOpenChat={(booking) => setActiveChatBooking(booking)}
                />
              </motion.div>
            )}

            {screen === 'admin' && currentUser.role === 'admin' && (
              <motion.div
                key="screen-admin"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <AdminPanel onToast={showToast} />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Floating "+ Offer Ride" Action Button on Home / Rides only */}
        {(screen === 'home' || screen === 'my_rides') && (
          <button
            type="button"
            onClick={() => setShowPostRide(true)}
            className="md:hidden fixed right-4 bottom-20 z-30 min-h-[44px] px-4 py-2 rounded-full bg-[#050A14] dark:bg-[#059669] hover:bg-slate-800 dark:hover:bg-[#047857] active:scale-95 text-white text-xs font-bold shadow-lg shadow-slate-900/25 flex items-center gap-1.5 transition-transform cursor-pointer border border-white/10"
          >
            <Plus className="w-4 h-4 text-[#10B981] dark:text-white" />
            <span>Offer Ride</span>
          </button>
        )}

        {/* Mobile Fixed Bottom Navigation Bar with Clear Shaded Active Tab */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B1324]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 pb-[env(safe-area-inset-bottom)]"
        >
          <div
            className={`grid ${
              navItems.length >= 7
                ? 'grid-cols-7'
                : navItems.length === 6
                ? 'grid-cols-6'
                : navItems.length === 5
                ? 'grid-cols-5'
                : 'grid-cols-4'
            } h-16 items-center gap-0.5`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
                    isActive
                      ? 'bg-[#059669]/18 text-[#047857] dark:text-[#34D399] font-bold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#06101F] dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-2 right-2 h-0.5 rounded-full bg-[#059669]"
                    />
                  )}
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {item.badge && item.badge > 0 ? (
                      <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#059669] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[10px] sm:text-[11px] tracking-tight truncate max-w-full px-0.5">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Ride Details Modal */}
        {selectedRide && (
          <RideDetailsModal
            ride={rides.find((r) => r.id === selectedRide.id) ?? selectedRide}
            driver={usersById[selectedRide.driver_id] ?? null}
            currentUser={currentUser}
            quotaExceeded={quotaExceeded}
            alreadyBookedStop={
              bookings.find(
                (b) =>
                  b.ride_id === selectedRide.id &&
                  b.passenger_id === currentUser.id &&
                  b.status === 'confirmed'
              )?.pickup_stop
            }
            onClose={() => setSelectedRide(null)}
            onConfirmSeat={handleConfirmSeat}
            onGoToMyRides={() => setScreen('my_rides')}
            onOpenChat={(booking) => setActiveChatBooking(booking)}
          />
        )}

        {/* Real-Time In-App Chat Modal */}
        <AnimatePresence>
          {activeChatBooking && activeChatRide && activeChatCounterpart && (
            <BookingChatModal
              booking={activeChatBooking}
              ride={activeChatRide}
              currentUserId={currentUser.id}
              counterpartName={activeChatCounterpart.name}
              counterpartPhone={activeChatCounterpart.phone}
              counterpartRoleLabel={activeChatCounterpart.roleLabel}
              onClose={() => setActiveChatBooking(null)}
            />
          )}
        </AnimatePresence>

        {/* Post a Ride Modal */}
        <AnimatePresence>
          {showPostRide && (
            <PostRideModal
              driverId={currentUser.id}
              driverDefaultName={currentUser.full_name}
              quotaExceeded={quotaExceeded}
              onClose={() => setShowPostRide(false)}
              onPublishRide={handlePublishRide}
            />
          )}
        </AnimatePresence>

        {/* Direct Complaint Modal */}
        <AnimatePresence>
          {complaintContext.open && (
            <ComplaintModal
              currentUser={currentUser}
              prefilledRide={complaintContext.ride}
              prefilledDriver={complaintContext.driver}
              onClose={() => setComplaintContext({ open: false })}
              onSubmitComplaint={handleSubmitComplaint}
            />
          )}
        </AnimatePresence>

        {/* Action Toast Feedback */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#0B1220] text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-xs sm:text-sm font-medium max-w-[90vw]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  );
}
