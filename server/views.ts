import type {
  DemoAccountPreview,
  PublicDriverProfile,
  UserProfile,
} from '../src/types/routemate';
import type { BookingRecord, RideRecord, UserRecord } from './domain';

/**
 * Every object that leaves the server goes through one of these functions.
 * They are allow-lists: a new column added to the database is never exposed
 * by accident.
 */

export function toClientUser(u: UserRecord): UserProfile {
  return {
    id: u.id,
    full_name: u.full_name,
    phone_whatsapp: u.phone_whatsapp,
    phone_verified: u.phone_verified,
    avatar_url: u.avatar_url,
    is_verified: u.is_verified,
    org_badge: u.org_badge,
    role: u.role,
    driver_verification_status: u.driver_verification_status,
    car_model: u.car_model,
    car_color: u.car_color,
    plate_number: u.plate_number,
    cnic_verified: u.cnic_verified,
    license_verified: u.license_verified,
    vehicle_card_verified: u.vehicle_card_verified,
    face_verified: u.face_verified,
    cnic_doc_id: u.cnic_doc_id,
    license_doc_id: u.license_doc_id,
    vehicle_card_doc_id: u.vehicle_card_doc_id,
    face_selfie_doc_id: u.face_selfie_doc_id,
    cnic_file_name: u.cnic_file_name,
    license_file_name: u.license_file_name,
    vehicle_card_file_name: u.vehicle_card_file_name,
    face_selfie_file_name: u.face_selfie_file_name,
    emergency_contact_name: u.emergency_contact_name,
    emergency_contact_phone: u.emergency_contact_phone,
    terms_accepted_at: u.terms_accepted_at,
    terms_version: u.terms_version,
    wallet_balance_pkr: u.wallet_balance_pkr,
    rating: u.rating,
    total_ratings: u.total_ratings,
  };
}

/** What any visitor may see about a driver: no phone, documents, wallet or contacts. */
export function toPublicDriver(u: UserRecord): PublicDriverProfile {
  return {
    id: u.id,
    full_name: u.full_name,
    avatar_url: u.avatar_url,
    is_verified: u.is_verified,
    org_badge: u.org_badge,
    role: u.role,
    driver_verification_status: u.driver_verification_status,
    car_model: u.car_model,
    car_color: u.car_color,
    plate_number: u.plate_number,
    cnic_verified: u.cnic_verified,
    license_verified: u.license_verified,
    vehicle_card_verified: u.vehicle_card_verified,
    face_verified: u.face_verified,
    rating: u.rating,
    total_ratings: u.total_ratings,
  };
}

export function toDemoPreview(u: UserRecord): DemoAccountPreview {
  return {
    id: u.id,
    full_name: u.full_name,
    avatar_url: u.avatar_url,
    is_verified: u.is_verified,
    org_badge: u.org_badge,
    role: u.role,
  };
}

/** Ride for listings. The live GPS position is only included for trip participants. */
export function toClientRide(ride: RideRecord, includeLiveLocation: boolean) {
  return {
    id: ride.id,
    driver_id: ride.driver_id,
    ride_type: ride.ride_type,
    start_location: ride.start_location,
    destination: ride.destination,
    start_coords: ride.start_coords,
    dest_coords: ride.dest_coords,
    waypoints: ride.waypoints,
    ride_date: ride.ride_date,
    departure_time: ride.departure_time,
    is_recurring: ride.is_recurring,
    total_seats: ride.total_seats,
    available_seats: ride.available_seats,
    fare_per_seat: ride.fare_per_seat,
    status: ride.status,
    trip_stage: ride.trip_stage,
    stage_updated_at: ride.stage_updated_at,
    live_driver_location: includeLiveLocation ? ride.live_driver_location : undefined,
    notes: ride.notes,
  };
}

function bookingBase(b: BookingRecord) {
  return {
    id: b.id,
    ride_id: b.ride_id,
    passenger_id: b.passenger_id,
    pickup_stop: b.pickup_stop,
    pickup_coords: b.pickup_coords,
    seats_booked: b.seats_booked,
    fare_at_booking: b.fare_at_booking,
    total_fare_pkr: b.total_fare_pkr,
    payment_method: b.payment_method,
    payment_channel: b.payment_channel,
    payment_reference: b.payment_reference,
    payment_status: b.payment_status,
    status: b.status,
    created_at: b.created_at,
    pin_verified_at: b.pin_verified_at,
    sms_dispatch_status: b.sms_dispatch_status,
    rating_submitted: b.rating_submitted,
    rating_comment: b.rating_comment,
  };
}

/** The passenger's own view: includes their pickup PIN and trip share token. */
export function toPassengerBooking(
  b: BookingRecord,
  extra: { driver_phone?: string; passenger_name?: string } = {}
) {
  const confirmed = b.status === 'confirmed';
  return {
    ...bookingBase(b),
    ride_pin: confirmed ? b.ride_pin : undefined,
    live_share_token: confirmed ? b.live_share_token : undefined,
    driver_phone: confirmed ? extra.driver_phone : undefined,
    passenger_name: extra.passenger_name,
  };
}

/** The driver's view: never includes the passenger's PIN (the driver must ask for it) or share token. */
export function toDriverBooking(
  b: BookingRecord,
  extra: { passenger?: UserRecord; driver?: UserRecord }
) {
  const confirmed = b.status === 'confirmed';
  return {
    ...bookingBase(b),
    passenger_name: extra.passenger?.full_name ?? 'Passenger',
    passenger_avatar: extra.passenger?.avatar_url,
    passenger_phone: confirmed ? extra.passenger?.phone_whatsapp : undefined,
    driver_phone: confirmed ? extra.driver?.phone_whatsapp : undefined,
  };
}
