interface BookingPayload {
  name: string;
  phone: string;
  email: string;
  address: string;
  preferredDate: string;
  preferredTime: string;
  petName: string;
  petType: string;
  breed?: string;
  petSize?: string;
  packageId: string;
  notes?: string;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const TENANT_ID = import.meta.env.VITE_TENANT_ID;

const form = document.querySelector<HTMLFormElement>("#booking-form")!;
const submitButton = document.querySelector<HTMLButtonElement>("#submit-button")!;
const statusEl = document.querySelector<HTMLDivElement>("#status")!;

function setStatus(message: string, kind: "success" | "error" | "info"): void {
  statusEl.textContent = message;
  statusEl.className = `status status--${kind}`;
}

function readPayload(data: FormData): BookingPayload {
  const get = (key: string): string => (data.get(key) as string | null)?.trim() ?? "";
  const optional = (key: string): string | undefined => {
    const value = get(key);
    return value === "" ? undefined : value;
  };

  return {
    name: get("name"),
    phone: get("phone"),
    email: get("email"),
    address: get("address"),
    preferredDate: get("preferredDate"),
    preferredTime: get("preferredTime"),
    petName: get("petName"),
    petType: get("petType"),
    breed: optional("breed"),
    petSize: optional("petSize"),
    packageId: get("packageId"),
    notes: optional("notes"),
  };
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  setStatus("Submitting your booking request…", "info");

  try {
    const payload = readPayload(new FormData(form));
    const res = await fetch(`${API_BASE_URL}/api/v1/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": TENANT_ID,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.message ?? `Request failed with status ${res.status}`);
    }

    setStatus("Booking request received! We'll call you shortly to confirm your appointment.", "success");
    form.reset();
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "Something went wrong. Please try again.", "error");
  } finally {
    submitButton.disabled = false;
  }
});
