// Supabase Edge Function: notify-driver-whatsapp
// Triggered by a Supabase Database Webhook on INSERT into public.bookings
// Sends a WhatsApp message to the driver via Meta WhatsApp Cloud API (or Twilio).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

interface BookingWebhookPayload {
  type: "INSERT";
  table: "bookings";
  schema: "public";
  record: {
    id: string;
    ride_id: string;
    passenger_id: string;
    pickup_stop: string;
    seats_booked: number;
    fare_at_booking?: number;
    total_fare_pkr?: number;
    status: string;
    created_at: string;
  };
}

function normalizePakistanPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return `92${digits}`;
}

function timingSafeMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const webhookSecret = Deno.env.get("WEBHOOK_SECRET");
  if (!webhookSecret) {
    return new Response(JSON.stringify({ error: "Webhook not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const providedSecret = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!providedSecret || !timingSafeMatch(providedSecret, webhookSecret)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const payload = (await req.json()) as BookingWebhookPayload;
    const booking = payload.record;

    if (!booking || booking.status !== "confirmed") {
      return new Response(JSON.stringify({ skipped: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const appBaseUrl = Deno.env.get("ROUTEMATE_APP_URL") ?? "https://routemate.pk";

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: ride, error: rideError } = await supabase
      .from("rides")
      .select(
        `
        id, start_location, destination, departure_time, fare_per_seat, available_seats,
        driver:users!rides_driver_id_fkey (id, full_name, phone_whatsapp)
      `
      )
      .eq("id", booking.ride_id)
      .single();

    if (rideError || !ride) {
      throw new Error("Ride lookup failed");
    }

    const { data: passenger, error: passengerError } = await supabase
      .from("users")
      .select("id, full_name, phone_whatsapp, org_badge, is_verified")
      .eq("id", booking.passenger_id)
      .single();

    if (passengerError || !passenger) {
      throw new Error("Passenger lookup failed");
    }

    const driver = Array.isArray(ride.driver) ? ride.driver[0] : ride.driver;
    const driverPhone = normalizePakistanPhone(driver.phone_whatsapp);
    const totalFarePkr =
      booking.total_fare_pkr ?? (booking.fare_at_booking ?? ride.fare_per_seat) * booking.seats_booked;
    const profileUrl = `${appBaseUrl}/riders/${passenger.id}`;

    const messageText = [
      `RouteMate Booking Alert`,
      `Assalam-o-Alaikum ${driver.full_name},`,
      ``,
      `${passenger.full_name}${passenger.org_badge ? ` (${passenger.org_badge})` : ""} booked ${booking.seats_booked} seat(s) on your ${ride.start_location} -> ${ride.destination} ride (${ride.departure_time}).`,
      ``,
      `Pickup Stop: ${booking.pickup_stop}`,
      `Passenger WhatsApp: ${passenger.phone_whatsapp}`,
      `Fare: PKR ${totalFarePkr}`,
      `Remaining Seats: ${ride.available_seats}`,
      `Profile: ${profileUrl}`,
    ].join("\n");

    const provider = Deno.env.get("WHATSAPP_PROVIDER") ?? "meta";

    if (provider === "twilio") {
      const accountSid = Deno.env.get("TWILIO_ACCOUNT_SID")!;
      const authToken = Deno.env.get("TWILIO_AUTH_TOKEN")!;
      const twilioFrom = Deno.env.get("TWILIO_WHATSAPP_FROM")!;

      const form = new URLSearchParams({
        From: twilioFrom,
        To: `whatsapp:+${driverPhone}`,
        Body: messageText,
      });

      const twilioResp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
        }
      );

      if (!twilioResp.ok) {
        console.error(`Twilio WhatsApp delivery failed with status ${twilioResp.status}`);
        throw new Error("WhatsApp delivery failed");
      }
    } else {
      const metaToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN")!;
      const phoneNumberId = Deno.env.get("META_WHATSAPP_PHONE_NUMBER_ID")!;

      const metaResp = await fetch(
        `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${metaToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: driverPhone,
            type: "text",
            text: {
              preview_url: false,
              body: messageText,
            },
          }),
        }
      );

      if (!metaResp.ok) {
        console.error(`Meta WhatsApp delivery failed with status ${metaResp.status}`);
        throw new Error("WhatsApp delivery failed");
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        booking_id: booking.id,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: "Notification delivery failed" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
