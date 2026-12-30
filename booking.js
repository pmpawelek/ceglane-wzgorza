import { createBookingRequest, isBookingConfigured } from "./booking-api.js";

const form = document.querySelector("#booking-form");
const status = document.querySelector("#booking-status");
const resource = form && form.elements.namedItem("resource");
const guests = form && form.elements.namedItem("guest_count");
const arrival = form && form.elements.namedItem("start_date");
const departure = form && form.elements.namedItem("end_date");

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function minimumDepartureDate() {
  const date = new Date(`${arrival.value}T12:00:00`);
  if (resource.value !== "sala") date.setDate(date.getDate() + 1);
  return localDateString(date);
}

function updateDateLimits() {
  if (!arrival || !departure || !resource) return;
  const today = localDateString(new Date());
  arrival.min = today;
  departure.min = arrival.value ? minimumDepartureDate() : today;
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

if (form && status && resource && guests && arrival && departure) {
  const submitButton = form.querySelector('button[type="submit"]');
  updateDateLimits();
  updateGuestLimit();
  if (!isBookingConfigured()) {
    submitButton.disabled = true;
    status.textContent = "Formularz zostanie uruchomiony po skonfigurowaniu systemu. W międzyczasie zadzwoń pod +48 601 847 145 lub napisz na edmund-lipinski-remix@wp.pl.";
    status.classList.add("is-warning");
  }
  resource.addEventListener("change", () => {
    updateGuestLimit();
    updateDateLimits();
  });
  arrival.addEventListener("change", updateDateLimits);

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

    submitButton.disabled = true;
    status.textContent = "Wysyłanie prośby…";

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
      await createBookingRequest(payload);
      form.reset();
      updateGuestLimit();
      updateDateLimits();
      status.textContent = "Prośba została zapisana. Gospodarz sprawdzi dostępność i odpowie na podany adres e-mail. Do tego czasu termin nie jest zarezerwowany.";
      status.classList.add("is-success");
    } catch (error) {
      status.textContent = error.message || "Nie udało się wysłać prośby. Spróbuj ponownie.";
      status.classList.add("is-error");
    } finally {
      submitButton.disabled = false;
    }
  });
}
