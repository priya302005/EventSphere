import React, { useState, useEffect } from "react";
import {
  Moon,
  Sun,
  CalendarDays,
  Clock3,
  ScanLine,
  Download,
} from "lucide-react";
import "./extras.css";

export function Theme() {
  const [dark, D] = useState(() => localStorage.theme === "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  return (
    <button
      className="theme-button"
      aria-label={dark ? "Light mode" : "Dark mode"}
      onClick={() => D(!dark)}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
export function Calendar({ event }) {
  const start = Date.parse(event.starts);
  const compact = (time) =>
    new Date(time).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    location: event.venue,
    dates: compact(start) + "/" + compact(start + 3600000),
    details: "Booked through EventSphere. End time is an estimate.",
  });
  return (
    <a
      className="calendar-link"
      href={"https://calendar.google.com/calendar/render?" + params}
      target="_blank"
      rel="noreferrer"
    >
      <CalendarDays />
      Add to Google Calendar
    </a>
  );
}
function csvCell(value) {
  const raw = String(value ?? "");
  const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function Export({ rows }) {
  function download() {
    const table = [
      [
        "Booking",
        "Event",
        "Email",
        "Date (UTC)",
        "Tickets",
        "INR",
        "Status",
        "Order",
        "Payment",
      ],
      ...rows.map((r) => [
        r.id,
        r.name,
        r.email,
        new Date(r.booked).toISOString(),
        r.tickets,
        (Number(r.total) / 100).toFixed(2),
        r.status,
        r.order_id,
        r.payment_id,
      ]),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF" +
            table.map((row) => row.map(csvCell).join(",")).join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    link.download = "EventSphere-transactions.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return (
    <button className="outline" disabled={!rows.length} onClick={download}>
      <Download />
      Export CSV
    </button>
  );
}
export function Recovery({ api, token, logout }) {
  const [message, M] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  async function submit(ev) {
    ev.preventDefault();
    B(true);
    E("");
    const input = Object.fromEntries(new FormData(ev.currentTarget));
    try {
      if (token && input.password !== input.repeat)
        throw Error("Passwords must match");
      const response = await api(
        token ? "auth/reset" : "auth/forgot",
        token ? { token, password: input.password } : input,
      );
      if (token) logout();
      M(response.message);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <div className="verify recovery">
      <b>EventSphere</b>
      <h2>{token ? "Choose a password" : "Forgot password?"}</h2>
      {message ? (
        <p role="status">{message}</p>
      ) : (
        <form onSubmit={submit}>
          {token ? (
            <>
              <label>
                New password
                <input
                  required
                  name="password"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
              <label>
                Confirm password
                <input
                  name="repeat"
                  required
                  type="password"
                  autoComplete="new-password"
                />
              </label>
            </>
          ) : (
            <label>
              Account email
              <input required name="email" type="email" autoComplete="email" />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {token ? "Update password" : "Send reset link"}
          </button>
        </form>
      )}
      <a className="back" href="#/user/login">
        Sign in
      </a>
      <a className="active" href="#/admin/login">
        Admin sign in
      </a>
    </div>
  );
}
export function CheckIn({ api }) {
  const [input, I] = useState(""),
    [ticket, T] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  async function check(value) {
    E("");
    T(null);
    B(true);
    try {
      const code = value.trim().split("#/verify/").pop();
      if (!/^[a-f0-9-]{36}$/.test(code))
        throw Error(
          "Choose a clear image of an EventSphere ticket QR or paste its link.",
        );
      const r = await fetch("/ticket/" + code, { cache: "no-store" });
      if (!r.ok) throw Error("Unknown ticket");
      const data = await r.json();
      T({ ...data, code });
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function read(file) {
    if (!file) return;
    T(null);
    E("");
    B(true);
    try {
      if (file.size > 12 * 1024 * 1024)
        throw Error("Choose an image under 12 MB");
      const { default: decode } = await import("jsqr");
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 1800 / Math.max(image.width, image.height));
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const result = decode(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        canvas.width,
        canvas.height,
      );
      if (!result) throw Error("QR not readable. Try a closer photo.");
      I(result.data);
      await check(result.data);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function admit() {
    B(true);
    try {
      const result = await api("admin/check-in", { code: ticket.code });
      T({
        ...ticket,
        valid: false,
        checked_in: result.checked_in,
        success: true,
      });
    } catch (e) {
      E(e.message);
      T(null);
    } finally {
      B(false);
    }
  }
  return (
    <div className="gate panel">
      <ScanLine />
      <h2>Ticket check-in</h2>
      <p>
        Photograph or upload the ticket QR, or paste the verification link.
        Check in the whole group together before the event starts.
      </p>
      <label>
        Ticket image
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            read(e.target.files[0]);
            e.target.value = "";
          }}
        />
      </label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check(input);
        }}
      >
        <label>
          QR link or code
          <input
            required
            value={input}
            disabled={busy}
            onChange={(e) => {
              I(e.target.value);
              T(null);
              E("");
            }}
          />
        </label>
        <button className="outline" disabled={busy}>
          Verify ticket
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {ticket && (
        <div role="status">
          <h3>{ticket.name}</h3>
          <p>
            #{ticket.id} · {ticket.venue} ·{" "}
            {new Date(ticket.starts).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}{" "}
            IST
          </p>
          {ticket.valid ? (
            <button disabled={busy} className="primary" onClick={admit}>
              Check in {ticket.tickets} attendee(s)
            </button>
          ) : (
            <b>
              {ticket.success
                ? "Checked in successfully"
                : ticket.checked_in
                  ? "Already checked in"
                  : ticket.status === "cancelled"
                    ? "Ticket cancelled"
                    : "Event started"}
            </b>
          )}
        </div>
      )}
    </div>
  );
}
export function Countdown({ order, resume, busy }) {
  const [now, N] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => N(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.ceil((Date.parse(order.expires) - now) / 1000));
  if (!s) return null;
  return (
    <div className={busy ? "hold floating" : "hold"}>
      <Clock3 />
      Seats held · {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      {!busy && <button onClick={resume}>Resume payment</button>}
    </div>
  );
}
