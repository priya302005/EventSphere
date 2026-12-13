import { Export, Theme } from "./Extras.jsx";
import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Ticket,
  ShieldCheck,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import "./portals.css";
export function AuthPage({ page, api, done }) {
  const admin = page.includes("admin"),
    signup = page.endsWith("signup");
  const [visible, V] = useState(false),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const role = admin ? "admin" : "user";
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    B(true);
    E("");
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      if (signup && data.password !== data.repeat)
        throw Error("Passwords must match");
      delete data.repeat;
      done(
        await api("auth/" + (signup ? "register" : "login"), {
          ...data,
          portal: role,
        }),
      );
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  const link = (r, s) => "#/" + r + "/" + (s ? "signup" : "login");
  return (
    <div className={"access " + (admin ? "organizer" : "")}>
      <div className="scene">
        <a href="#/" className="logo">
          <i />
          EventSphere
        </a>
        <div>
          <span>
            {admin ? <ShieldCheck /> : <Ticket />}
            {admin ? "Organizer access" : "Attendee access"}
          </span>
          <h1>
            {admin ? (
              <>Run the show.</>
            ) : (
              <>
                Be there. <br />
                Feel it live.
              </>
            )}
          </h1>
          <div className="caption">
            {admin
              ? "Publish events, update posters and track bookings."
              : "Find your next gig and keep your tickets together."}
          </div>
        </div>
      </div>
      <div className="entry">
        <Theme />
        <a href="#/" className="return">
          <ArrowLeft /> Back to events
        </a>
        <form onSubmit={submit}>
          <div className="switcher">
            {["user", "admin"].map((r) => (
              <a
                href={link(r, signup)}
                key={r}
                aria-current={role === r ? "page" : undefined}
              >
                {r === "admin" ? <ShieldCheck /> : <Ticket />}
                {r === "admin" ? "Admin" : "Attendee"}
              </a>
            ))}
          </div>
          <h2>
            {signup
              ? admin
                ? "Create admin account"
                : "Create your account"
              : admin
                ? "Admin sign in"
                : "Welcome back"}
          </h2>
          <p>
            {admin
              ? signup
                ? "Use the invitation code from your site owner."
                : "Sign in to manage events and transactions."
              : signup
                ? "Sign up to reserve tickets and manage bookings."
                : "Sign in to book events and access your tickets."}
          </p>
          <label>
            Email address
            <span>
              <Mail />
              <input
                type="email"
                required
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
              />
            </span>
          </label>
          <label>
            Password
            <span>
              <LockKeyhole />
              <input
                name="password"
                required
                type={visible ? "text" : "password"}
                minLength={8}
                autoComplete={signup ? "new-password" : "current-password"}
                placeholder={
                  signup ? "At least 8 characters" : "Enter your password"
                }
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => V(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>
          {signup && (
            <label>
              Confirm password
              <span>
                <LockKeyhole />
                <input
                  name="repeat"
                  required
                  type={visible ? "text" : "password"}
                  placeholder="Repeat your password"
                  autoComplete="new-password"
                />
              </span>
            </label>
          )}
          {signup && admin && (
            <label>
              Admin invitation code
              <span>
                <KeyRound />
                <input
                  required
                  name="invite"
                  type="password"
                  placeholder="Private invitation code"
                  autoComplete="off"
                />
              </span>
            </label>
          )}
          {!signup && (
            <a className="forgot" href="#/forgot">
              Forgot password?
            </a>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy ? "Please wait…" : signup ? "Register" : "Sign in"}
            <ArrowRight />
          </button>
          <div className="alternate">
            {signup ? "Already registered?" : "New to EventSphere?"}{" "}
            <a href={link(role, !signup)}>
              {signup ? "Sign in" : "Create account"}
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
export function Ledger({ api, money, tick }) {
  const [rows, set] = useState(null),
    [term, Q] = useState(""),
    [filter, F] = useState(""),
    [error, E] = useState(""),
    [version, V] = useState(0);
  useEffect(() => {
    let active = true;
    E("");
    api("admin/transactions")
      .then((data) => active && set(data))
      .catch((e) => active && E(e.message));
    return () => {
      active = false;
    };
  }, [tick, version]);
  const matches = (rows || []).filter(
    (r) =>
      (!filter || filter === r.status) &&
      [r.name, r.email, r.order_id, r.payment_id, r.id]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  );
  return (
    <div className="ledger">
      <h2>
        Transactions
        <button className="outline" onClick={() => V(version + 1)}>
          <RefreshCw />
          Refresh
        </button>
      </h2>
      <p>
        All attendees · Times in IST · Cancelling a booking does not refund a
        payment.
      </p>
      <div className="tools">
        <Export rows={matches} />
        <input
          aria-label="Search transactions"
          placeholder="Event, email, order or payment ID"
          value={term}
          onChange={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Booking status"
          value={filter}
          onChange={(e) => F(e.target.value)}
        >
          <option value="">All statuses</option>
          {["confirmed", "cancelled", "pending", "expired"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        "Loading…"
      ) : !matches.length ? (
        "No matching transactions."
      ) : (
        <div className="sheet">
          <table>
            <thead>
              <tr>
                {[
                  "Event / attendee",
                  "Date & time",
                  "Tickets",
                  "Amount",
                  "Booking",
                  "Payment / order",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matches.map((r, i) => (
                <tr key={i}>
                  <td>
                    <b>{r.name}</b>
                    <div>{r.email}</div>
                  </td>
                  <td>
                    {new Date(r.booked).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </td>
                  <td>{r.tickets}</td>
                  <td>{money(r.total)}</td>
                  <td>
                    <b className={"badge " + r.status}>{r.status}</b>
                  </td>
                  <td>
                    {r.payment_id
                      ? "Captured · Test"
                      : r.order_id
                        ? "Unverified"
                        : Number(r.total)
                          ? "Local booking"
                          : "Free"}
                    <div>{r.payment_id}</div>
                    <div>{r.order_id || "#" + r.id}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
