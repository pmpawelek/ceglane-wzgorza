import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./booking-config.js";

const API_URL = SUPABASE_URL.replace(/\/+$/, "");

export function isBookingConfigured() {
  return Boolean(API_URL && SUPABASE_ANON_KEY);
}

function assertConfigured() {
  if (!isBookingConfigured()) {
    throw new Error("System rezerwacji nie jest jeszcze skonfigurowany. Zadzwoń pod numer +48 601 847 145 lub napisz na edmund-lipinski-remix@wp.pl.");
  }
}

function getErrorMessage(data, status) {
  if (status === 401) return "Sesja wygasła lub dane logowania są nieprawidłowe. Zaloguj się ponownie.";
  if (status === 403) return "Brak uprawnień do tej operacji.";
  if (status === 400 && data && data.error === "invalid_grant") return "Nieprawidłowy adres e-mail albo hasło.";
  if (data && data.code === "PGRST202" && data.message && data.message.includes("get_public_availability")) {
    return "Kalendarz dostępności wymaga uruchomienia najnowszego pliku supabase/schema.sql w Supabase.";
  }
  if (status === 409 || (data && data.code === "23P01")) return "Ten termin został już zajęty. Odśwież listę i zaproponuj inny termin.";
  if (data && typeof data.message === "string" && data.message.includes("Ten termin został już zajęty")) {
    return "Ten termin został już zajęty. Odśwież listę i zaproponuj inny termin.";
  }
  if (status >= 500) return "Usługa rezerwacji chwilowo nie odpowiada. Spróbuj ponownie później.";
  return "Nie udało się wykonać operacji. Sprawdź dane i spróbuj ponownie.";
}

async function request(path, options = {}) {
  assertConfigured();
  const headers = new Headers(options.headers || {});
  headers.set("apikey", SUPABASE_ANON_KEY);
  headers.set("Content-Type", "application/json");
  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  } else {
    headers.set("Authorization", `Bearer ${SUPABASE_ANON_KEY}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });

  let data = null;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = new Error(getErrorMessage(data, response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}

export function createBookingRequest(payload) {
  return request("/rest/v1/booking_requests", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: payload
  });
}

export function getPublicAvailability(resource, from, to) {
  return request("/rest/v1/rpc/get_public_availability", {
    method: "POST",
    body: { p_resource: resource, p_from: from, p_to: to }
  });
}

export async function signIn(email, password) {
  const result = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password }
  });
  if (!result || !result.access_token) {
    throw new Error("Logowanie nie zwróciło aktywnej sesji.");
  }
  return result.access_token;
}

export function listBookingRequests(accessToken, status) {
  const query = new URLSearchParams({
    select: "id,created_at,resource,start_date,end_date,guest_count,full_name,email,phone,message,status,decided_at",
    order: "created_at.desc"
  });
  if (status && status !== "all") query.set("status", `eq.${status}`);
  return request(`/rest/v1/booking_requests?${query}`, { accessToken });
}

export function checkBookingAdmin(accessToken) {
  return request("/rest/v1/rpc/is_booking_admin", {
    method: "POST",
    accessToken,
    body: {}
  });
}

export function acceptBookingRequest(accessToken, requestId) {
  return request("/rest/v1/rpc/accept_booking_request", {
    method: "POST",
    accessToken,
    body: { request_id: requestId }
  });
}

export function declineBookingRequest(accessToken, requestId) {
  return request("/rest/v1/rpc/decline_booking_request", {
    method: "POST",
    accessToken,
    body: { request_id: requestId }
  });
}

export function cancelBookingRequest(accessToken, requestId) {
  return request("/rest/v1/rpc/cancel_booking_request", {
    method: "POST",
    accessToken,
    body: { request_id: requestId }
  });
}
