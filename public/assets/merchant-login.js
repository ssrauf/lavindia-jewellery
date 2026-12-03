const form = document.querySelector("[data-login]");
const message = document.querySelector("[role=status]");
let busy = false;
async function signIn(fields) {
  if (busy) return;
  busy = true;
  form.querySelector("button").disabled = true;
  message.textContent = "Signing in…";
  try {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    });
    const result = await response.json();
    if (!response.ok || !result.admin)
      throw new Error(result.error || "Sign-in was not completed.");
    location.reload();
  } catch (error) {
    message.textContent =
      error instanceof Error ? error.message : "Please try again.";
  } finally {
    busy = false;
    form.querySelector("button").disabled = false;
  }
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (form.reportValidity()) {
    const data = new FormData(form);
    void signIn({ email: data.get("email"), password: data.get("password") });
  }
});
const container = document.querySelector("[data-client]");
if (container) {
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = () => {
    const gis = globalThis.google?.accounts?.id;
    if (!gis) return;
    gis.initialize({
      client_id: container.dataset.client,
      callback: ({ credential }) => signIn({ credential }),
    });
    gis.renderButton(container, {
      theme: "outline",
      size: "large",
      text: "signin_with",
    });
  };
  document.head.append(script);
}
