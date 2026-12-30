import { createBookingRequest, getPublicAvailability, isBookingConfigured } from "./booking-api.js";

const form = document.querySelector("#booking-form");
const status = document.querySelector("#booking-status");
const resource = form && form.elements.namedItem("resource");
const guests = form && form.elements.namedItem("guest_count");
const arrival = form && form.elements.namedItem("start_date");
const departure = form && form.elements.namedItem("end_date");
const daysContainer = document.querySelector("#availability-days");
const monthLabel = document.querySelector("#calendar-month");
const calendarStatus = document.querySelector("#availability-status");
const selectionLabel = document.querySelector("#calendar-selection");
const previousMonthButton = document.querySelector("#calendar-prev");
const nextMonthButton = document.querySelector("#calendar-next");
const refreshButton = document.querySelector("#refresh-availability");

const today = new Date();
today.setHours(0, 0, 0, 0);
const firstMonth = new Date(today.getFullYear(), today.getMonth(), 1);
const lastMonth = new Date(today.getFullYear(), today.getMonth() + 11, 1);
let displayedMonth = new Date(firstMonth);
let selectedStart = "";
let selectedEnd = "";
let selectingEnd = false;
let availabilityRequestId = 0;
const availabilityByMonth = new Map();

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromString(value) {
  return new Date(`${value}T12:00:00`);
}

function addDays(value, days) {
  const date = dateFromString(value);
  date.setDate(date.getDate() + days);
  return localDateString(date);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" }).format(dateFromString(value));
}

function monthKey(resourceValue, month) {
  return `${resourceValue}:${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
}

function monthQueryRange(month) {
  const monthStart = localDateString(new Date(month.getFullYear(), month.getMonth(), 1));
  const nextMonth = localDateString(new Date(month.getFullYear(), month.getMonth() + 1, 1));
  const todayValue = localDateString(today);
  return {
    from: monthStart < todayValue ? todayValue : monthStart,
    to: nextMonth,
    key: monthKey(resource.value, month)
  };
}

function knownBookings(resourceValue) {
  const unique = new Map();
  for (const [key, bookings] of availabilityByMonth) {
    if (!key.startsWith(`${resourceValue}:`)) continue;
    for (const booking of bookings) {
      unique.set(`${booking.resource}:${booking.start_date}:${booking.end_date}`, booking);
    }
  }
  return [...unique.values()];
}

function dateIsOccupied(date, bookings, resourceValue) {
  return bookings.some((booking) => (
    date >= booking.start_date
    && (resourceValue === "sala" ? date <= booking.end_date : date < booking.end_date)
  ));
}

function dateRangesOverlap(resourceValue, start, end, booking) {
  const requestedEndExclusive = resourceValue === "sala" ? addDays(end, 1) : end;
  const bookedEndExclusive = resourceValue === "sala" ? addDays(booking.end_date, 1) : booking.end_date;
  return start < bookedEndExclusive && requestedEndExclusive > booking.start_date;
}

function selectedRangeHasConflict(resourceValue, start, end, bookings) {
  return bookings.some((booking) => (
    booking.resource === resourceValue && dateRangesOverlap(resourceValue, start, end, booking)
  ));
}

function setCalendarStatus(message, type = "") {
  calendarStatus.textContent = message;
  calendarStatus.className = `availability-calendar__status${type ? ` is-${type}` : ""}`;
}

function setSelectionMessage() {
  if (!selectedStart) {
    selectionLabel.textContent = "Wybierz dzień przyjazdu lub początek spotkania.";
  } else if (selectingEnd) {
    selectionLabel.textContent = `Początek: ${formatDate(selectedStart)}. Wybierz dzień wyjazdu lub koniec spotkania.`;
  } else {
    const endDescription = resource.value === "sala" ? "Koniec" : "Wyjazd";
    selectionLabel.textContent = `Wybrany termin: ${formatDate(selectedStart)} — ${formatDate(selectedEnd)} (${endDescription.toLowerCase()}).`;
  }
}

function updateDateLimits() {
  if (!arrival || !departure || !resource) return;
  const todayValue = localDateString(today);
  const maximumDate = localDateString(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 365));
  arrival.min = todayValue;
  arrival.max = maximumDate;
  departure.min = arrival.value
    ? (resource.value === "sala" ? arrival.value : addDays(arrival.value, 1))
    : todayValue;
  departure.max = maximumDate;
  if (departure.value && departure.value < departure.min) departure.value = "";
  const label = departure.closest("label").querySelector("span");
  label.textContent = resource.value === "sala" ? "Data końca" : "Wyjazd / koniec";
}

function updateGuestLimit() {
  if (!guests || !resource) return;
  if (resource.value === "sala") {
    guests.removeAttribute("max");
  } else {
    guests.max = "5";
    if (Number(guests.value) > 5) guests.value = "5";
  }
}

function displayMonthForDate(value) {
  if (!value) return false;
  const date = dateFromString(value);
  const month = new Date(date.getFullYear(), date.getMonth(), 1);
  if (month < firstMonth || month > lastMonth || month.getTime() === displayedMonth.getTime()) return false;
  displayedMonth = month;
  return true;
}

function renderCalendar() {
  if (!daysContainer || !monthLabel || !resource) return;

  monthLabel.textContent = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" }).format(displayedMonth);
  previousMonthButton.disabled = displayedMonth <= firstMonth;
  nextMonthButton.disabled = displayedMonth >= lastMonth;
  daysContainer.replaceChildren();

  const { key } = monthQueryRange(displayedMonth);
  const loaded = availabilityByMonth.has(key);
  const visibleBookings = loaded ? availabilityByMonth.get(key) : [];
  const allBookings = knownBookings(resource.value);
  const firstDay = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const count = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + 1, 0).getDate();

  for (let index = 0; index < offset; index += 1) {
    const blank = document.createElement("span");
    blank.className = "calendar-day--empty";
    blank.setAttribute("aria-hidden", "true");
    daysContainer.append(blank);
  }

  for (let day = 1; day <= count; day += 1) {
    const date = localDateString(new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), day));
    const occupied = loaded && dateIsOccupied(date, visibleBookings, resource.value);
    const overlapsKnownRange = selectingEnd
      && selectedStart
      && date >= selectedStart
      && selectedRangeHasConflict(resource.value, selectedStart, date, allBookings);
    const checkoutBoundary = resource.value !== "sala"
      && selectingEnd
      && date > selectedStart
      && occupied
      && !overlapsKnownRange;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "calendar-day";
    button.textContent = String(day);
    button.dataset.date = date;
    button.setAttribute("aria-pressed", String(date === selectedStart || date === selectedEnd));
    const availabilityLabel = !loaded ? " — dostępność nieznana" : occupied ? " — zajęty" : " — dostępny";
    button.setAttribute("aria-label", `${formatDate(date)}${availabilityLabel}`);
    if (date === localDateString(today)) {
      button.classList.add("is-today");
      button.setAttribute("aria-current", "date");
    }
    if (occupied) button.classList.add("is-unavailable");
    if (checkoutBoundary) {
      button.classList.add("is-checkout-boundary");
      button.setAttribute("aria-label", `${formatDate(date)} — dzień wyjazdu, kolejna rezerwacja zaczyna się tego dnia`);
    }
    if (date === selectedStart || date === selectedEnd) button.classList.add("is-selected");
    if (selectedStart && selectedEnd && date > selectedStart && date < selectedEnd) {
      button.classList.add("is-in-range");
    }
    button.disabled = !loaded
      || date < localDateString(today)
      || (occupied && !checkoutBoundary)
      || Boolean(overlapsKnownRange);
    button.addEventListener("click", () => selectCalendarDate(date));
    daysContainer.append(button);
  }

  setSelectionMessage();
}

async function loadVisibleAvailability(force = false) {
  if (!daysContainer || !resource) return;
  const { from, to, key } = monthQueryRange(displayedMonth);
  const requestId = ++availabilityRequestId;
  if (!isBookingConfigured()) {
    setCalendarStatus("Kalendarz zostanie uruchomiony po skonfigurowaniu systemu.", "error");
    renderCalendar();
    return;
  }
  if (!force && availabilityByMonth.has(key)) {
    setCalendarStatus(`${availabilityByMonth.get(key).length} zaakceptowanych rezerwacji w tym miesiącu.`);
    renderCalendar();
    return;
  }

  setCalendarStatus("Pobieranie dostępności…");
  renderCalendar();
  try {
    const bookings = await getPublicAvailability(resource.value, from, to);
    if (!Array.isArray(bookings)) throw new Error("Nieprawidłowa odpowiedź kalendarza.");
    availabilityByMonth.set(key, bookings);
    if (requestId !== availabilityRequestId) return;
    setCalendarStatus(bookings.length
      ? `${bookings.length} zaakceptowanych rezerwacji w tym miesiącu. Dane nie zawierają informacji o gościach.`
      : "Brak zaakceptowanych rezerwacji w tym miesiącu.", "success");
    renderCalendar();
  } catch (error) {
    if (requestId !== availabilityRequestId) return;
    setCalendarStatus(error.message || "Nie udało się pobrać dostępności.", "error");
    renderCalendar();
  }
}

function chooseStartDate(date) {
  selectedStart = date;
  selectedEnd = "";
  selectingEnd = true;
  arrival.value = date;
  departure.value = "";
  arrival.setCustomValidity("");
  departure.setCustomValidity("");
  updateDateLimits();
  setSelectionMessage();
}

async function verifySelectedRange() {
  if (!selectedStart || !selectedEnd) return false;
  const resourceValue = resource.value;
  const to = resourceValue === "sala" ? addDays(selectedEnd, 1) : selectedEnd;
  departure.setCustomValidity("");
  setCalendarStatus("Sprawdzanie wybranego okresu…");

  try {
    const bookings = await getPublicAvailability(resourceValue, selectedStart, to);
    if (!Array.isArray(bookings)) throw new Error("Nieprawidłowa odpowiedź kalendarza.");
    const conflict = selectedRangeHasConflict(resourceValue, selectedStart, selectedEnd, bookings);
    if (conflict) {
      departure.setCustomValidity("Wybrane daty kolidują z zaakceptowaną rezerwacją.");
      setCalendarStatus("Część wybranego okresu jest zajęta. Wybierz inny termin.", "error");
      return false;
    }
    departure.setCustomValidity("");
    setCalendarStatus("W tym okresie nie ma zaakceptowanych rezerwacji. Termin wymaga jeszcze potwierdzenia przez gospodarza.", "success");
    return true;
  } catch (error) {
    departure.setCustomValidity("");
    setCalendarStatus(error.message || "Nie udało się sprawdzić dostępności. Spróbuj ponownie.", "error");
    return null;
  }
}

function selectCalendarDate(date) {
  if (!selectingEnd || !selectedStart || date < selectedStart
    || (resource.value !== "sala" && date === selectedStart)) {
    chooseStartDate(date);
    renderCalendar();
    return;
  }

  selectedEnd = date;
  selectingEnd = false;
  departure.value = date;
  updateDateLimits();
  renderCalendar();
  void verifySelectedRange();
}

function clearSelection() {
  selectedStart = "";
  selectedEnd = "";
  selectingEnd = false;
  arrival.value = "";
  departure.value = "";
  arrival.setCustomValidity("");
  departure.setCustomValidity("");
  updateDateLimits();
  setCalendarStatus("Wybierz dzień przyjazdu lub początek spotkania.");
  setSelectionMessage();
}

if (form && status && resource && guests && arrival && departure
  && daysContainer && monthLabel && calendarStatus && selectionLabel) {
  const submitButton = form.querySelector('button[type="submit"]');
  updateDateLimits();
  updateGuestLimit();
  renderCalendar();
  if (!isBookingConfigured()) {
    submitButton.disabled = true;
    status.textContent = "Formularz zostanie uruchomiony po skonfigurowaniu systemu. W międzyczasie zadzwoń pod +48 601 847 145 lub napisz na edmund-lipinski-remix@wp.pl.";
    status.classList.add("is-warning");
  } else {
    void loadVisibleAvailability();
  }

  previousMonthButton.addEventListener("click", () => {
    if (displayedMonth <= firstMonth) return;
    displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() - 1, 1);
    renderCalendar();
    void loadVisibleAvailability();
  });
  nextMonthButton.addEventListener("click", () => {
    if (displayedMonth >= lastMonth) return;
    displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + 1, 1);
    renderCalendar();
    void loadVisibleAvailability();
  });
  refreshButton.addEventListener("click", () => {
    availabilityByMonth.delete(monthQueryRange(displayedMonth).key);
    void loadVisibleAvailability(true);
  });

  resource.addEventListener("change", () => {
    clearSelection();
    updateGuestLimit();
    renderCalendar();
    void loadVisibleAvailability();
  });

  arrival.addEventListener("change", () => {
    selectedStart = arrival.value;
    selectedEnd = "";
    selectingEnd = Boolean(selectedStart);
    departure.value = "";
    departure.setCustomValidity("");
    arrival.setCustomValidity("");
    updateDateLimits();
    if (displayMonthForDate(selectedStart)) void loadVisibleAvailability();
    renderCalendar();
    setCalendarStatus(selectedStart
      ? `Początek: ${formatDate(selectedStart)}. Wybierz dzień wyjazdu lub koniec spotkania.`
      : "Wybierz dzień przyjazdu lub początek spotkania.");
  });

  departure.addEventListener("change", () => {
    selectedStart = arrival.value;
    selectedEnd = departure.value;
    selectingEnd = false;
    updateDateLimits();
    if (displayMonthForDate(selectedEnd)) void loadVisibleAvailability();
    renderCalendar();
    if (selectedStart && selectedEnd && selectedEnd >= selectedStart) {
      void verifySelectedRange();
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!isBookingConfigured()) return;
    status.textContent = "";
    status.className = "reservation-form__status";

    if (form.elements.namedItem("website").value) {
      status.textContent = "Nie można przesłać formularza.";
      status.classList.add("is-error");
      return;
    }

    if (departure.value < arrival.value || (resource.value !== "sala" && departure.value === arrival.value)) {
      status.textContent = resource.value === "sala"
        ? "Data końca nie może przypadać przed datą początku."
        : "Data wyjazdu musi być późniejsza niż data przyjazdu.";
      status.classList.add("is-error");
      return;
    }

    selectedStart = arrival.value;
    selectedEnd = departure.value;
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    status.textContent = "Sprawdzanie dostępności…";

    const payload = {
      resource: resource.value,
      start_date: arrival.value,
      end_date: departure.value,
      guest_count: Number(guests.value),
      full_name: form.elements.namedItem("full_name").value.trim(),
      email: form.elements.namedItem("email").value.trim(),
      phone: form.elements.namedItem("phone").value.trim(),
      message: form.elements.namedItem("message").value.trim()
    };

    try {
      const availabilityVerified = await verifySelectedRange();
      if (availabilityVerified === false) {
        status.textContent = "Nie wysłano prośby — popraw termin lub spróbuj ponownie po sprawdzeniu dostępności.";
        status.classList.add("is-error");
        departure.focus();
        return;
      }

      status.textContent = "Wysyłanie prośby…";
      await createBookingRequest(payload);
      form.reset();
      clearSelection();
      updateGuestLimit();
      void loadVisibleAvailability(true);
      status.textContent = availabilityVerified
        ? "Prośba została zapisana. Gospodarz sprawdzi dostępność i odpowie na podany adres e-mail. Do tego czasu termin nie jest zarezerwowany."
        : "Prośba została zapisana, ale nie udało się sprawdzić kalendarza. Gospodarz zweryfikuje termin ręcznie i odpowie na podany adres e-mail. Do tego czasu termin nie jest zarezerwowany.";
      status.classList.add("is-success");
    } catch (error) {
      status.textContent = error.message || "Nie udało się wysłać prośby. Spróbuj ponownie.";
      status.classList.add("is-error");
    } finally {
      submitButton.disabled = false;
    }
  });
}
