export type UserRole = 'passenger' | 'driver_and_passenger' | 'admin';
export type DriverVerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type RideType = 'inter_city' | 'intra_city';
export type RideStatus = 'active' | 'full' | 'completed' | 'cancelled';
export type TripStage =
  | 'scheduled'
  | 'driver_on_way'
  | 'driver_arrived'
  | 'in_progress'
  | 'completed';
export type BookingStatus = 'confirmed' | 'cancelled';
export type PaymentMethod = 'online' | 'cash' | 'wallet';
export type OnlinePaymentChannel = 'jazzcash' | 'easypaisa' | 'bank_raast';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';

export type DriverDocKind = 'cnic' | 'license' | 'vehicle_card' | 'face_selfie';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface LiveDriverLocation {
  lat: number;
  lng: number;
  heading?: number;
  updated_at: string;
}

export type ComplaintCategory =
  | 'fare_overcharge'
  | 'driver_behavior'
  | 'route_issue'
  | 'safety_concern'
  | 'other';

export interface Complaint {
  id: string;
  ticket_code: string;
  reporter_id: string;
  reporter_name: string;
  reporter_phone: string;
  ride_id?: string;
  driver_name?: string;
  driver_plate?: string;
  route_summary?: string;
  category: ComplaintCategory;
  description: string;
  status: 'received' | 'under_review' | 'resolved';
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  phone_whatsapp: string;
  phone_verified?: boolean;
  avatar_url?: string;
  is_verified: boolean;
  org_badge?: string;
  role: UserRole;
  driver_verification_status?: DriverVerificationStatus;
  car_model?: string;
  car_color?: string;
  plate_number?: string;
  cnic_verified?: boolean;
  license_verified?: boolean;
  vehicle_card_verified?: boolean;
  face_verified?: boolean;
  cnic_doc_id?: string;
  license_doc_id?: string;
  vehicle_card_doc_id?: string;
  face_selfie_doc_id?: string;
  cnic_file_name?: string;
  license_file_name?: string;
  vehicle_card_file_name?: string;
  face_selfie_file_name?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  terms_accepted_at?: string;
  terms_version?: string;
  wallet_balance_pkr: number;
  rating: number;
  total_ratings: number;
}

export type PublicDriverProfile = Omit<
  UserProfile,
  | 'phone_whatsapp'
  | 'phone_verified'
  | 'cnic_doc_id'
  | 'license_doc_id'
  | 'vehicle_card_doc_id'
  | 'face_selfie_doc_id'
  | 'cnic_file_name'
  | 'license_file_name'
  | 'vehicle_card_file_name'
  | 'face_selfie_file_name'
  | 'emergency_contact_name'
  | 'emergency_contact_phone'
  | 'terms_accepted_at'
  | 'terms_version'
  | 'wallet_balance_pkr'
>;

export interface DemoAccountPreview {
  id: string;
  full_name: string;
  avatar_url?: string;
  is_verified: boolean;
  org_badge?: string;
  role: UserRole;
}

export interface RouteStop {
  name: string;
  eta: string;
  coords?: GeoPoint;
}

export interface Ride {
  id: string;
  driver_id: string;
  ride_type: RideType;
  start_location: string;
  destination: string;
  start_coords?: GeoPoint;
  dest_coords?: GeoPoint;
  waypoints: RouteStop[];
  ride_date: string; // YYYY-MM-DD
  departure_time: string;
  is_recurring: boolean;
  total_seats: number;
  available_seats: number;
  fare_per_seat: number;
  status: RideStatus;
  trip_stage?: TripStage;
  stage_updated_at?: string;
  live_driver_location?: LiveDriverLocation;
  notes?: string;
}

export interface Booking {
  id: string;
  ride_id: string;
  passenger_id: string;
  pickup_stop: string;
  pickup_coords?: GeoPoint;
  seats_booked: number;
  fare_at_booking: number;
  total_fare_pkr: number;
  payment_method: PaymentMethod;
  payment_channel?: OnlinePaymentChannel;
  payment_reference?: string;
  payment_status: PaymentStatus;
  status: BookingStatus;
  created_at: string;
  // Security & live trip tools
  ride_pin?: string;
  pin_verified_at?: string;
  live_share_token?: string;
  // Mutually revealed ONLY after booking confirmation
  driver_phone?: string;
  passenger_phone?: string;
  passenger_name?: string;
  passenger_avatar?: string;
  sms_dispatch_status?: 'sent_gateway' | 'queued_local_sms';
  rating_submitted?: number;
  rating_comment?: string;
}

export interface BookingChatMessage {
  id: string;
  booking_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: 'driver' | 'passenger';
  message: string;
  created_at: string;
}

export interface SafetyTrackPayload {
  token: string;
  active: boolean;
  route_from: string;
  route_to: string;
  pickup_stop: string;
  departure_time: string;
  trip_stage: TripStage;
  driver_first_name: string;
  driver_rating: number;
  car_model?: string;
  car_color?: string;
  plate_number?: string;
  start_coords?: GeoPoint;
  dest_coords?: GeoPoint;
  pickup_coords?: GeoPoint;
  live_driver_location?: LiveDriverLocation;
  updated_at?: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  ride_id?: string;
  booking_id?: string;
  type:
    | 'booking_confirmed'
    | 'sms_booking_alert'
    | 'car_full'
    | 'ride_reminder'
    | 'booking_cancelled'
    | 'complaint_received'
    | 'verification_update'
    | 'trip_stage'
    | 'sos_alert';
  title: string;
  message: string;
  sms_preview?: string;
  whatsapp_preview?: string;
  is_read: boolean;
  created_at: string;
}

export type AppScreen =
  | 'splash'
  | 'welcome'
  | 'login'
  | 'register'
  | 'home'
  | 'my_rides'
  | 'chats'
  | 'notifications'
  | 'profile'
  | 'admin';
