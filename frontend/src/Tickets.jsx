import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  Ticket,
  Download,
  QrCode,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import "./tickets.css";

export function Details({ event: e, art, book, money, when, started, loaded }) {
  if (!e)
    return (
      <p>
        {loaded ? "Event unavailable or already started." : "Loading event…"}{" "}
        <a className="active" href="#/">
          Browse events
        </a>
      </p>
    );
  return (
    <div className="details">
      <a href="#/" className="back">
        <ArrowLeft />
        Back to events
      </a>
      <div
        className="detail-cover"
        style={{
          backgroundImage:
            "linear-gradient(0deg,#100729eb,transparent 95%),url(" +
            art(e) +
            ")",
        }}
      >
        <b>{e.category}</b>
        <h1>{e.name}</h1>
      </div>
      <div className="detail-body">
        <div>
          <h2>About the event</h2>
          <p>
            {e.description ||
              "Join us for " +
                e.name +
                " at " +
                e.venue +
                ". Your group can enter together with a single QR ticket. Download it from My bookings after confirmation."}
          </p>
          <h3>Plan your visit</h3>
          <p>
            <CalendarDays />
            {when(e)} IST
          </p>
          <p>
            <MapPin />
            {e.venue}
          </p>
          <a
            className="active"
            target="_blank"
            rel="noreferrer"
            href={
              "https://www.google.com/maps/search/?api=1&query=" +
              encodeURIComponent(e.venue)
            }
          >
            Get directions ↗
          </a>
        </div>
        <div className="pricebox">
          <em>General admission</em>
          <h3>{money(e.price)} per ticket</h3>
          <p>
            <Ticket />
            {e.seats} seats available
          </p>
          <button
            className="primary"
            disabled={!e.seats || started(e)}
            onClick={() => book(e)}
          >
            {started(e) ? "Started" : e.seats ? "Book tickets" : "Sold out"}
          </button>
          {!e.seats && !started(e) && (
            <button className="join" onClick={() => book(e)}>
              Join waitlist
            </button>
          )}
          <p>
            Cancel before the event starts. Test payments are not refunded
            automatically.
          </p>
        </div>
      </div>
    </div>
  );
}
export function TicketActions({ booking, token }) {
  const [qr, set] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  useEffect(
    () => () => {
      if (qr) URL.revokeObjectURL(qr);
    },
    [qr],
  );
  async function load(ext) {
    if (ext === "png" && qr) return set("");
    B(true);
    E("");
    try {
      const r = await fetch("/api/bookings/" + booking.id + "/ticket." + ext, {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      if (!r.ok) throw Error((await r.json()).error);
      const url = URL.createObjectURL(await r.blob());
      if (ext === "png") set(url);
      else {
        const a = document.createElement("a");
        a.href = url;
        a.download = "EventSphere-" + booking.id + ".pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <div className="ticket-actions">
      <button className="primary" disabled={busy} onClick={() => load("pdf")}>
        <Download />
        Download PDF
      </button>
      <button disabled={busy} onClick={() => load("png")}>
        <QrCode />
        {qr ? "Hide QR" : "Show QR"}
      </button>
      {qr && <img alt="Booking QR code" src={qr} />}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Verify({ code, when }) {
  const [ticket, T] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const r = await fetch("/ticket/" + encodeURIComponent(code), {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!r.ok)
          throw Error(
            r.status === 404 ? "Unknown ticket" : "Unable to verify ticket",
          );
        T(await r.json());
        E("");
      } catch (e) {
        if (!controller.signal.aborted) E(e.message);
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [code]);
  return (
    <div className="verify">
      <b>EventSphere · Ticket verification</b>
      {error ? (
        <h2>{error}</h2>
      ) : !ticket ? (
        <p>Checking ticket…</p>
      ) : (
        <>
          {ticket.valid ? (
            <CheckCircle2 color="#198155" />
          ) : (
            <XCircle color="#be2346" />
          )}
          <h2>
            {ticket.valid
              ? "Valid ticket"
              : ticket.checked_in
                ? "Already checked in"
                : ticket.status === "cancelled"
                  ? "Ticket cancelled"
                  : "Event started"}
          </h2>
          <h3>{ticket.name}</h3>
          <p>{when(ticket)} IST</p>
          <p>{ticket.venue}</p>
          <strong>
            Booking #{ticket.id} · Admit {ticket.valid ? ticket.tickets : 0}
          </strong>
        </>
      )}
      <a className="back" href="#/">
        Browse events
      </a>
    </div>
  );
}
