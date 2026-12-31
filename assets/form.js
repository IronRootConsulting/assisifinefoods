(() => {
  "use strict";
  const config = window.ASSISI_FORM_CONFIG || {};
  const form = document.getElementById("inquiry-form");
  const submit = document.getElementById("inquiry-submit");
  const status = document.getElementById("form-status");
  const notice = document.getElementById("form-unavailable");

  let enabled = false;
  try {
    const url = new URL(config.endpoint || "");
    enabled = config.enabled === true &&
      url.protocol === "https:" &&
      !/placeholder/i.test(config.endpoint) &&
      url.hostname !== "iri-quote-form.ironrootconsulting.workers.dev" &&
      typeof config.turnstileSiteKey === "string" &&
      config.turnstileSiteKey.trim() !== "" &&
      !/placeholder/i.test(config.turnstileSiteKey);
  } catch {
    enabled = false;
  }

  let token = "";
  let widgetId = null;
  let sending = false;
  const genericError = "We could not send your message. Please try again or email us directly.";

  const phoneInput = document.getElementById("phone");
  const phoneHint = document.getElementById("phone-hint");
  const phoneHintDefault = phoneHint ? phoneHint.textContent : "";

  function phoneDigits(value) { return String(value || "").replace(/\D/g, ""); }

  function formatPhone(value) {
    const raw = String(value || "");
    if (raw.trim().startsWith("+")) {
      const d = phoneDigits(raw).slice(0, 15);
      if (d.startsWith("1")) {
        const us = d.slice(1, 11);
        return "+1" + (us ? " " + formatUs(us) : "");
      }
      let count = 0;
      const kept = raw.trim().slice(1).replace(/[^\d\s-]/g, "").replace(/\d/g, (c) => (++count <= 15 ? c : ""));
      return "+" + kept.replace(/\s{2,}/g, " ").replace(/^[\s-]+/, "");
    }
    let d = phoneDigits(raw);
    if (d.length > 10 && d.startsWith("1")) d = d.slice(1);
    return formatUs(d.slice(0, 10));
  }

  function formatUs(d) {
    if (d.length <= 3) return d.length === 3 ? "(" + d + ")" : d;
    if (d.length <= 6) return "(" + d.slice(0, 3) + ") " + d.slice(3);
    return "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6);
  }

  function phoneIsValid(value) {
    if (!value) return true;
    const digits = phoneDigits(value);
    const international = value.startsWith("+") && !digits.startsWith("1");
    return international
      ? digits.length >= 7 && digits.length <= 15
      : digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
  }

  function showPhoneState(force) {
    if (!phoneInput || !phoneHint) return true;
    const value = phoneInput.value.trim();
    const ok = phoneIsValid(value);
    const show = !ok && (force || phoneDigits(value).length > 0);
    phoneInput.setAttribute("aria-invalid", show ? "true" : "false");
    phoneHint.classList.toggle("is-error", show);
    phoneHint.textContent = show
      ? (value.startsWith("+") ? "Enter the full international number, 7 to 15 digits." : "Enter a 10-digit US number, like (239) 555-0123.")
      : phoneHintDefault;
    return ok;
  }

  if (phoneInput) {
    phoneInput.addEventListener("input", (event) => {
      const deleting = event.inputType && event.inputType.startsWith("delete");
      if (!deleting) phoneInput.value = formatPhone(phoneInput.value);
      if (phoneInput.getAttribute("aria-invalid") === "true") showPhoneState(false);
    });
    phoneInput.addEventListener("blur", () => {
      if (phoneInput.value.trim()) phoneInput.value = formatPhone(phoneInput.value);
      showPhoneState(false);
    });
  }

  const success = document.getElementById("inquiry-success");
  const again = document.getElementById("inquiry-again");

  function showSuccess(values) {
    if (!success) {
      status.textContent = "Thank you. We received your inquiry. Our standard response time is 1 to 2 business days.";
      return;
    }
    const first = (values.name || "").split(/\s+/)[0];
    document.getElementById("success-name").textContent = first ? ", " + first : "";
    document.getElementById("success-category").textContent =
      values.category && values.category !== "Other" ? " about " + values.category.charAt(0).toLowerCase() + values.category.slice(1) : "";
    document.getElementById("success-email").textContent = values.email;
    form.hidden = true;
    success.hidden = false;
    success.scrollIntoView({ behavior: "smooth", block: "center" });
    success.focus({ preventScroll: true });
  }

  if (again) {
    again.addEventListener("click", () => {
      success.hidden = true;
      form.hidden = false;
      if (typeof showPhoneState === "function") showPhoneState(false);
      document.getElementById("name").focus();
    });
  }

  function resetCheck() {
    token = "";
    if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!enabled) {
      status.textContent = "The online form is not available yet. Please email orders@assisifinefoods.com.";
      return;
    }
    if (sending) return;
    const data = new FormData(form);
    const get = (key) => String(data.get(key) || "").trim();
    const values = {
      name: get("name"),
      company: get("company"),
      email: get("email"),
      phone: get("phone"),
      category: get("category"),
      message: get("message"),
      website: get("website"),
      turnstileToken: token
    };
    status.textContent = "";
    const fail = (message) => { status.textContent = message; };
    if (!values.name || values.name.length > 120) return fail("Please enter your name (120 characters or fewer).");
    if (values.company.length > 160) return fail("Company must be 160 characters or fewer.");
    if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(values.email) || values.email.length > 200)
      return fail("Please enter a complete email address.");
    if (values.phone && !showPhoneState(true)) {
      phoneInput.focus();
      return fail("Please check the phone number, or leave it blank.");
    }
    if (!values.category) return fail("Please choose a product line.");
    if (!values.message || values.message.length > 4000)
      return fail("Please enter a message (4000 characters or fewer).");
    if (values.website) {
      form.reset();
      status.textContent = "Thank you. We received your inquiry.";
      return;
    }
    if (!token) return fail("Please complete the verification check.");

    sending = true;
    submit.disabled = true;
    submit.textContent = "Sending…";
    try {
      const response = await fetch(config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok !== true) {
        if (response.status < 500 && /turnstile/i.test(body.error || ""))
          fail("The spam check expired. Please try again.");
        else if (response.status === 400)
          fail("Please check the form and try again.");
        else
          fail(genericError);
        return;
      }
      form.reset();
      status.textContent = "";
      showSuccess(values);
    } catch {
      fail(genericError);
    } finally {
      sending = false;
      submit.disabled = false;
      submit.textContent = "Send inquiry";
      resetCheck();
    }
  });

  if (!enabled) return;
  submit.disabled = false;
  submit.removeAttribute("aria-describedby");
  notice.hidden = true;

  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  script.onload = () => {
    widgetId = window.turnstile.render(document.getElementById("turnstile"), {
      sitekey: config.turnstileSiteKey,
      size: "flexible",
      callback: (value) => { token = value; },
      "expired-callback": () => { token = ""; },
      "error-callback": () => { token = ""; }
    });
  };
  script.onerror = () => {
    status.textContent = "The verification check could not load. Please email us instead.";
  };
  document.head.appendChild(script);
})();
