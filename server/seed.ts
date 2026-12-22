import crypto from 'crypto';
import { resolveLocationCoords } from '../src/data/mockData';
import type { AppContext } from './context';
import type { RideRecord, UserRecord } from './domain';
import { TERMS_VERSION } from './routes/auth';
import { hashPassword } from './security/passwords';

/**
 * Demo data for local development and investor demos (ENABLE_DEMO_ACCOUNTS).
 * Never runs in production: config refuses to start with demo accounts enabled.
 */
export async function seedDemoData(ctx: AppContext): Promise<boolean> {
  if ((await ctx.repo.countUsers()) > 0) return false;
  const today = new Date().toISOString().slice(0, 10);
  const passwordHash = await hashPassword(ctx.config.demoUserPassword || crypto.randomBytes(16).toString('hex'));
  const now = new Date().toISOString();

  const base = {
    phone_verified: true,
    is_verified: true,
    terms_accepted_at: '2026-11-01T08:00:00.000Z',
    terms_version: TERMS_VERSION,
    mfa_enabled: false,
    status: 'active' as const,
    created_at: now,
    password_hash: passwordHash,
  };
  const driver = (
    id: string,
    name: string,
    phone: string,
    avatar: string,
    badge: string,
    car: [string, string, string],
    wallet: number,
    rating: number,
    total: number
  ): UserRecord => ({
    ...base,
    id,
    full_name: name,
    phone_e164: `+92${phone}`,
    phone_whatsapp: `+92 ${phone.slice(0, 3)} ${phone.slice(3)}`,
    avatar_url: avatar,
    org_badge: badge,
    role: 'driver_and_passenger',
    driver_verification_status: 'approved',
    driver_decided_at: now,
    car_model: car[0],
    car_color: car[1],
    plate_number: car[2],
    cnic_verified: true,
    license_verified: true,
    vehicle_card_verified: true,
    face_verified: true,
    wallet_balance_pkr: wallet,
    rating,
    total_ratings: total,
  });

  const users: UserRecord[] = [
    {
      ...base,
      id: 'user-passenger-1',
      full_name: 'Zainab Tariq',
      phone_e164: '+923125489210',
      phone_whatsapp: '+92 312 5489210',
      avatar_url: '/src/assets/images/avatar_zainab_1795817900440.jpg',
      org_badge: 'NUTECH CS',
      role: 'passenger',
      driver_verification_status: 'none',
      emergency_contact_name: 'Tariq Mehmood (Father)',
      emergency_contact_phone: '+92 312 0009911',
      wallet_balance_pkr: 2500,
      rating: 4.9,
      total_ratings: 14,
    },
    driver('driver-1', 'Hamza Abbasi', '3009514208', '/src/assets/images/avatar_hamza_1795817900895.jpg', 'NUTECH Faculty', ['Honda City 1.5 Aspire', 'Lunar Silver', 'ICT-4821'], 4200, 4.9, 42),
    driver('driver-2', 'Usman Jadoon', '3335028491', '/src/assets/images/avatar_usman_1795817901660.jpg', 'Hazara Verified', ['Toyota Corolla GLi', 'Attitude Black', 'ABT-719'], 3100, 4.8, 67),
    driver('driver-3', 'Bilal Qureshi', '3218841203', '/src/assets/images/avatar_bilal_1795817900895.jpg', 'NUST Alumni', ['Suzuki Alto VXL AGS', 'Pearl White', 'ISB-9024'], 1850, 4.7, 29),
    driver('driver-4', 'Ayesha Malik', '3455192044', '/src/assets/images/avatar_ayesha_1795817901627.jpg', 'PTCL HQ', ['Kia Picanto AT', 'Sparkling Silver', 'ICT-3310'], 3900, 5.0, 31),
    driver('driver-5', 'Saad Gondal', '3017763419', '/src/assets/images/avatar_saad_1795817901658.jpg', 'FAST-NUCES', ['Toyota Yaris 1.3', 'Super White', 'LHR-6412'], 5400, 4.8, 53),
  ];
  if (ctx.config.devAdminPassword) {
    users.push({
      ...base,
      id: 'admin-1',
      full_name: 'RouteMate Trust & Safety Admin',
      phone_e164: '+923000000001',
      phone_whatsapp: '+92 300 0000001',
      org_badge: 'RouteMate HQ',
      role: 'admin',
      driver_verification_status: 'none',
      wallet_balance_pkr: 0,
      rating: 5,
      total_ratings: 1,
      password_hash: await hashPassword(ctx.config.devAdminPassword),
    });
  }
  for (const u of users) await ctx.repo.createUser(u);

  const stops = (list: Array<[string, string]>) => list.map(([name, eta]) => ({ name, eta, coords: resolveLocationCoords(name) }));
  const ride = (r: Omit<RideRecord, 'start_coords' | 'dest_coords'>): RideRecord => ({
    ...r,
    start_coords: resolveLocationCoords(r.start_location),
    dest_coords: resolveLocationCoords(r.destination),
  });
  const rides: RideRecord[] = [
    ride({ id: 'ride-1', driver_id: 'driver-1', ride_type: 'intra_city', start_location: 'Alipur Farash', destination: 'NUTECH University (I-12)', waypoints: stops([['Khanna Pul', '07:45 AM'], ['Faizabad Interchange', '08:00 AM'], ['G-11 Markaz', '08:15 AM']]), ride_date: today, departure_time: '07:30 AM', is_recurring: true, total_seats: 4, available_seats: 2, fare_per_seat: 250, status: 'active', trip_stage: 'scheduled', notes: 'AC on, punctual departure from Alipur main stop. Students preferred.' }),
    ride({ id: 'ride-2', driver_id: 'driver-2', ride_type: 'inter_city', start_location: 'Abbottabad (Mandian)', destination: 'Islamabad (Zero Point)', waypoints: stops([['Abbottabad (Fawara Chowk)', '06:45 AM'], ['Havelian Interchange', '07:10 AM'], ['Taxila / Brahma Bahtar', '08:05 AM']]), ride_date: today, departure_time: '06:30 AM', is_recurring: false, total_seats: 3, available_seats: 1, fare_per_seat: 850, status: 'active', trip_stage: 'scheduled', notes: 'Via Hazara Motorway (M-15). Smooth 1h 50m drive, one small bag per person.' }),
    ride({ id: 'ride-3', driver_id: 'driver-4', ride_type: 'intra_city', start_location: 'Bahria Town Phase 7', destination: 'Blue Area (Jinnah Ave)', waypoints: stops([['PWD / Korang Road', '08:20 AM'], ['Khanna Pul', '08:35 AM'], ['Zero Point', '08:50 AM']]), ride_date: today, departure_time: '08:05 AM', is_recurring: true, total_seats: 3, available_seats: 3, fare_per_seat: 300, status: 'active', trip_stage: 'scheduled', notes: 'Office commute Monday to Friday. Direct Islamabad Expressway route.' }),
    ride({ id: 'ride-4', driver_id: 'driver-3', ride_type: 'intra_city', start_location: 'Khanna Pul', destination: 'NUST H-12 (Gate 2)', waypoints: stops([['Faizabad Interchange', '08:15 AM'], ['IJP Road / Sector I-10', '08:30 AM']]), ride_date: today, departure_time: '08:00 AM', is_recurring: true, total_seats: 3, available_seats: 0, fare_per_seat: 220, status: 'full', trip_stage: 'scheduled', notes: 'Full for today — check tomorrow morning slot.' }),
    ride({ id: 'ride-5', driver_id: 'driver-5', ride_type: 'inter_city', start_location: 'Islamabad (Faizabad)', destination: 'Lahore (Kalma Chowk)', waypoints: stops([['Chakri Interchange (M-2)', '02:35 PM'], ['Kallar Kahar Rest Area', '03:45 PM'], ['Lahore (Thokar Niaz Baig)', '06:00 PM']]), ride_date: today, departure_time: '02:00 PM', is_recurring: false, total_seats: 3, available_seats: 2, fare_per_seat: 1900, status: 'active', trip_stage: 'scheduled', notes: 'M-2 Motorway express trip. M-Tag active, no delays.' }),
    ride({ id: 'ride-6', driver_id: 'driver-1', ride_type: 'intra_city', start_location: 'COMSATS Chak Shahzad', destination: 'G-11 Markaz', waypoints: stops([['Rawal Dam Chowk', '04:45 PM'], ['Zero Point', '05:00 PM'], ['G-9 Markaz', '05:12 PM']]), ride_date: today, departure_time: '04:30 PM', is_recurring: true, total_seats: 4, available_seats: 3, fare_per_seat: 240, status: 'active', trip_stage: 'driver_on_way', stage_updated_at: new Date(Date.now() - 6 * 60_000).toISOString(), live_driver_location: { lat: 33.6745, lng: 73.1332, updated_at: new Date(Date.now() - 60_000).toISOString() }, notes: 'Evening return commute after 4:15 PM lectures.' }),
    ride({ id: 'ride-past-1', driver_id: 'driver-2', ride_type: 'inter_city', start_location: 'Islamabad (Zero Point)', destination: 'Abbottabad (Mandian)', waypoints: stops([['Taxila Bypass', '05:35 PM'], ['Havelian Interchange', '06:30 PM']]), ride_date: '2026-11-24', departure_time: '05:00 PM', is_recurring: false, total_seats: 3, available_seats: 2, fare_per_seat: 850, status: 'active', trip_stage: 'scheduled', notes: 'Evening weekend trip back to Abbottabad.' }),
  ];
  for (const r of rides) await ctx.repo.createRide(r);

  // Demo bookings go through the real booking path, then the past ride is completed.
  const active = await ctx.repo.bookSeat({ bookingId: 'booking-active-demo-1', rideId: 'ride-6', passengerId: 'user-passenger-1', pickupStop: 'Rawal Dam Chowk', pickupCoords: resolveLocationCoords('Rawal Dam Chowk'), seats: 1, method: 'cash', ridePin: '4829', shareToken: '7f4e91c2a3b8d0154c6e8f2a901b3d7e' });
  await ctx.repo.bookSeat({ bookingId: 'booking-past-1', rideId: 'ride-past-1', passengerId: 'user-passenger-1', pickupStop: 'Islamabad (Zero Point)', pickupCoords: resolveLocationCoords('Islamabad (Zero Point)'), seats: 1, method: 'cash', ridePin: '1904', shareToken: 'a19c4d7e8b2f30916d5e7a4c2b8f0e13' });
  await ctx.repo.updateRide('ride-past-1', { status: 'completed', trip_stage: 'completed', completed_at: '2026-11-24T13:30:00.000Z', stage_updated_at: '2026-11-24T13:30:00.000Z' });
  await ctx.repo.updateBooking('booking-past-1', { payment_status: 'paid', pin_verified_at: '2026-11-24T12:02:00.000Z' });

  if (active.ok) {
    await ctx.repo.addMessage({ id: 'msg-seed-1', booking_id: 'booking-active-demo-1', sender_id: 'driver-1', sender_name: 'Hamza Abbasi', sender_role: 'driver', message: 'Assalam-o-Alaikum Zainab! Your seat from Rawal Dam Chowk at 04:45 PM is confirmed. Please reach 5 mins early.', created_at: new Date(Date.now() - 12 * 60_000).toISOString() });
    await ctx.repo.addMessage({ id: 'msg-seed-2', booking_id: 'booking-active-demo-1', sender_id: 'user-passenger-1', sender_name: 'Zainab Tariq', sender_role: 'passenger', message: 'Walaikum Assalam! Thank you, I will be at the Rawal Dam Chowk stop at 04:40 PM.', created_at: new Date(Date.now() - 8 * 60_000).toISOString() });
  }

  await ctx.repo.addNotifications([
    { id: 'notif-driver-demo-sms', user_id: 'driver-1', ride_id: 'ride-6', booking_id: 'booking-active-demo-1', type: 'sms_booking_alert', title: 'Seat Confirmed · Zainab Tariq (1 seat)', message: 'Zainab Tariq confirmed 1 seat from Rawal Dam Chowk on your COMSATS Chak Shahzad → G-11 Markaz ride (04:30 PM). Direct in-app chat & phone number unlocked.', is_read: false, created_at: new Date(Date.now() - 12 * 60_000).toISOString() },
    { id: 'notif-1', user_id: 'user-passenger-1', ride_id: 'ride-1', type: 'ride_reminder', title: 'Morning Commute Available', message: 'Hamza Abbasi (NUTECH Faculty) departs Alipur Farash at 07:30 AM with 2/4 seats left.', is_read: false, created_at: new Date(Date.now() - 10 * 60_000).toISOString() },
    { id: 'notif-2', user_id: 'user-passenger-1', ride_id: 'ride-4', type: 'car_full', title: 'Car Full — Khanna Pul to NUST H-12', message: 'Bilal Qureshi’s 08:00 AM Suzuki Alto is now Car Full (0/3 seats left).', is_read: true, created_at: new Date(Date.now() - 60 * 60_000).toISOString() },
  ]);
  return true;
}
