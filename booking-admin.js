import {
  acceptBookingRequest,
  cancelBookingRequest,
  checkBookingAdmin,
  declineBookingRequest,
  isBookingConfigured,
  listBookingRequests,
  signIn
} from "./booking-api.js";

const loginSection = document.querySelector("#admin-login");
const dashboard = document.querySelector("#admin-dashboard");
const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");
const dashboardMessage = document.querySelector("#dashboard-message");
const list = document.querySelector("#request-list");
const filter = document.querySelector("#status-filter");
const loginButton = loginForm.querySelector('button[type="submit"]');
let accessToken = null;
let requests = [];

const resourceNames = {
  "domek-01": "Domek 01",
  "domek-02": "Domek 02",
  sala: "Sala bankietowo-konferencyjna"
};
const statusNames = {
  pending: "Oczekuje",
  accepted: "Zaakceptowana",
  declined: "Odrzucona",
  cancelled: "Anulowana"
};

function setMessage(element, message, type = "") {
  element.textContent = message;
  element.className = `admin-message${type ? ` is-${type}` : ""}`;
}

function formatDate(value) {
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

function dateRange(request) {
  const start = formatDate(request.start_date);
  if (request.resource === "sala") {
    return request.end_date === request.start_date ? start : `${start} — ${formatDate(request.end_date)}`;
  }
  return `${start} — ${formatDate(request.end_date)} (wyjazd)`;
}

function addDetail(parent, label, value) {
  const paragraph = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${label}: `;
  paragraph.append(strong, document.createTextNode(value));
  parent.append(paragraph);
}

function emailAction(request) {
  let subject = "Odpowiedź na zapytanie — Ceglane Wzgórza";
  let opening = "Dziękujemy za zapytanie o termin.";
  if (request.status === "accepted") {
    subject = "Potwierdzenie rezerwacji — Ceglane Wzgórza";
    opening = "Potwierdzamy rezerwację terminu.";
  } else if (request.status === "declined") {
    opening = "Niestety, nie możemy potwierdzić dostępności w wybranym terminie.";
  } else if (request.status === "cancelled") {
    subject = "Informacja o rezerwacji — Ceglane Wzgórza";
    opening = "Informujemy, że rezerwacja została anulowana.";
  }
  const body = [
    `Dzień dobry ${request.full_name},`,
    "",
    opening,
    `Obiekt: ${resourceNames[request.resource]}`,
    `Termin: ${dateRange(request)}`,
    `Liczba osób: ${request.guest_count}`,
    "",
    "Pozdrawiamy,",
    "Ceglane Wzgórza"
  ].join("\n");
  const link = document.createElement("a");
  link.className = "request-card__email";
  link.href = `mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  link.textContent = "Przygotuj wiadomość e-mail";
  return link;
}

function makeButton(label, primary, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = primary ? "admin-button admin-button--primary" : "admin-button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

async function updateRequest(request, action) {
  const labels = {
    accept: "zaakceptować",
    decline: "odrzucić",
    cancel: "anulować"
  };
  if (!window.confirm(`Czy na pewno chcesz ${labels[action]} tę prośbę?`)) return;
  setMessage(dashboardMessage, "Zapisywanie decyzji…");
  try {
    if (action === "accept") await acceptBookingRequest(accessToken, request.id);
    if (action === "decline") await declineBookingRequest(accessToken, request.id);
    if (action === "cancel") await cancelBookingRequest(accessToken, request.id);
    setMessage(dashboardMessage, "Decyzja została zapisana.", "success");
    await loadRequests();
  } catch (error) {
    setMessage(dashboardMessage, error.message || "Nie udało się zapisać decyzji.", "error");
  }
}

function renderRequest(request) {
  const card = document.createElement("article");
  card.className = "request-card";

  const top = document.createElement("div");
  top.className = "request-card__top";
  const heading = document.createElement("div");
  const resource = document.createElement("h2");
  resource.className = "request-card__resource";
  resource.textContent = resourceNames[request.resource] || "Obiekt";
  const date = document.createElement("p");
  date.className = "request-card__date";
  date.textContent = dateRange(request);
  heading.append(resource, date);

  const status = document.createElement("span");
  status.className = `request-card__status request-card__status--${request.status}`;
  status.textContent = statusNames[request.status] || request.status;
  top.append(heading, status);

  const details = document.createElement("div");
  details.className = "request-card__details";
  addDetail(details, "Goście", String(request.guest_count));
  addDetail(details, "Osoba", request.full_name);
  addDetail(details, "E-mail", request.email);
  addDetail(details, "Telefon", request.phone || "Nie podano");
  addDetail(details, "Wysłano", formatDate(request.created_at.slice(0, 10)));

  card.append(top, details);
  if (request.message) {
    const message = document.createElement("p");
    message.className = "request-card__message";
    message.textContent = request.message;
    card.append(message);
  }

  const actions = document.createElement("div");
  actions.className = "request-card__actions";
  if (request.status === "pending") {
    actions.append(
      makeButton("Akceptuj termin", true, () => updateRequest(request, "accept")),
      makeButton("Odrzuć", false, () => updateRequest(request, "decline"))
    );
  } else {
    actions.append(emailAction(request));
    if (request.status === "accepted") {
      actions.append(makeButton("Anuluj rezerwację", false, () => updateRequest(request, "cancel")));
    }
  }
  card.append(actions);
  return card;
}

async function loadRequests() {
  if (!accessToken) return;
  list.replaceChildren();
  setMessage(dashboardMessage, "Pobieranie próśb…");
  try {
    requests = await listBookingRequests(accessToken, filter.value);
    if (requests.length === 0) {
      const empty = document.createElement("p");
      empty.className = "request-empty";
      empty.textContent = "Brak próśb w tym widoku.";
      list.append(empty);
    } else {
      list.append(...requests.map(renderRequest));
    }
    setMessage(dashboardMessage, `${requests.length} ${requests.length === 1 ? "prośba" : "próśb"} w tym widoku.`);
  } catch (error) {
    setMessage(dashboardMessage, error.message || "Nie udało się pobrać próśb.", "error");
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginButton.disabled = true;
  setMessage(loginMessage, "Logowanie…");
  try {
    const email = loginForm.elements.namedItem("email").value.trim();
    const password = loginForm.elements.namedItem("password").value;
    const token = await signIn(email, password);
    if (!(await checkBookingAdmin(token))) {
      throw new Error("To konto nie ma uprawnień do panelu rezerwacji.");
    }
    accessToken = token;
    loginSection.hidden = true;
    dashboard.hidden = false;
    await loadRequests();
  } catch (error) {
    accessToken = null;
    setMessage(loginMessage, error.message || "Nie udało się zalogować.", "error");
  } finally {
    loginButton.disabled = false;
  }
});

document.querySelector("#sign-out").addEventListener("click", () => {
  accessToken = null;
  requests = [];
  loginForm.reset();
  dashboard.hidden = true;
  loginSection.hidden = false;
  setMessage(loginMessage, "Wylogowano.");
});
document.querySelector("#refresh-requests").addEventListener("click", loadRequests);
filter.addEventListener("change", loadRequests);

if (!isBookingConfigured()) {
  loginButton.disabled = true;
  setMessage(loginMessage, "Najpierw skonfiguruj booking-config.js i uruchom supabase/schema.sql.", "error");
}
