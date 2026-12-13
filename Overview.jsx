import React, { useEffect, useState } from "react";
import {
  CalendarDays,
  Users,
  Ticket,
  IndianRupee,
  Plus,
  RefreshCw,
  ArrowUpRight,
  ChartColumn,
  Clock3,
} from "lucide-react";
import "./overview.css";

function Trend({ daily, money }) {
  const [range, change] = useState(7);
  const [selected, pick] = useState(null);
  const series = daily.slice(-range);
  const peak = Math.max(...series.map((d) => d.amount), 1);
  const date = (d) =>
    new Date(d.day + "T00:00:00Z").toLocaleDateString("en-IN", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <div className="panel">
      <div className="panel-title">
        <h3>Captured payments</h3>
        <select
          aria-label="Chart period"
          value={range}
          onChange={(e) => {
            change(Number(e.target.value));
            pick(null);
          }}
        >
          {[7, 30].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </select>
      </div>
      <div className="period">
        {money(series.reduce((sum, d) => sum + d.amount, 0))}
      </div>
      <div className="muted">
        {selected
          ? date(selected) + " · " + money(selected.amount)
          : "Razorpay test payments · IST"}
      </div>
      <div className="bar-chart">
        {series.map((d, i) => (
          <button
            key={d.day}
            aria-label={date(d) + " " + money(d.amount)}
            title={date(d) + " · " + money(d.amount)}
            onMouseEnter={() => pick(d)}
            onFocus={() => pick(d)}
            onClick={() => pick(d)}
          >
            <div
              style={{
                height: d.amount
                  ? Math.max(4, (100 * d.amount) / peak) + "%"
                  : "2px",
                background: d.amount ? "" : "#ddd7f7",
              }}
            />
            <label>{range === 7 || i % 7 === 0 ? date(d) : ""}</label>
          </button>
        ))}
        {!series.some((d) => d.amount) && (
          <strong>No payments captured in this period</strong>
        )}
      </div>
    </div>
  );
}
export function Dashboard({ api, tick, go, show, money, art }) {
  const [data, set] = useState(null),
    [error, E] = useState(""),
    [version, V] = useState(0),
    [loading, L] = useState(true);
  useEffect(() => {
    let active = true;
    L(true);
    api("admin/dashboard")
      .then((r) => {
        if (active) {
          set(r);
          E("");
        }
      })
      .catch((e) => active && E(e.message))
      .finally(() => active && L(false));
    return () => {
      active = false;
    };
  }, [tick, version]);
  const d = data;
  const total = d && d.confirmed + d.cancelled;
  return (
    <div className="overview">
      <div className="overview-head">
        <div>
          <em>ORGANIZER</em>
          <h2>Dashboard</h2>
        </div>
        <div>
          <button
            className="outline"
            disabled={loading}
            onClick={() => V(version + 1)}
          >
            <RefreshCw />
            {loading ? "Updating" : "Refresh"}
          </button>
          <button className="primary" onClick={() => show("New event")}>
            <Plus />
            Add event
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {d && (
        <>
          <div className="metrics">
            {[
              [
                IndianRupee,
                "Captured · Test",
                money(d.captured),
                "Includes cancelled bookings",
                "#6636df",
              ],
              [
                Ticket,
                "Tickets sold",
                d.tickets,
                d.confirmed +
                  (d.confirmed === 1
                    ? " confirmed booking"
                    : " confirmed bookings"),
                "#087d72",
              ],
              [
                CalendarDays,
                "Total events",
                d.events,
                d.upcoming + " upcoming",
                "#325dc8",
              ],
              [
                Users,
                "Registered users",
                d.users,
                "Includes administrators",
                "#b0570d",
              ],
            ].map(([Icon, label, value, sub, color]) => (
              <div key={label} className="panel metric">
                <span>
                  <Icon style={{ color, background: color + "12" }} />
                  {label}
                </span>
                <strong>{value}</strong>
                <div className="muted">{sub}</div>
              </div>
            ))}
          </div>
          <div className="dash-pair">
            <Trend daily={d.daily} money={money} />
            <div className="panel">
              <div className="panel-title">
                <h3>Booking status</h3>
                <button onClick={() => go("Transactions")}>
                  Transactions <ArrowUpRight />
                </button>
              </div>
              <div className="ring-wrap">
                <div
                  className="ring"
                  style={{
                    background: total
                      ? "conic-gradient(#6a3dec " +
                        (100 * d.confirmed) / total +
                        "%,#fb9979 0)"
                      : "#eeeaf7",
                  }}
                >
                  <div>
                    <strong>{total}</strong>Bookings
                  </div>
                </div>
                <div className="legend">
                  <span>
                    Confirmed <b>{d.confirmed}</b>
                  </span>
                  <span>
                    Cancelled <b>{d.cancelled}</b>
                  </span>
                </div>
              </div>
              <div className="wait-summary">
                <Clock3 />
                Waitlist{" "}
                <b>
                  {d.waiting} waiting · {d.offered} offers
                </b>
              </div>
            </div>
          </div>
          <div className="dash-pair bottom-pair">
            <div className="panel">
              <h3>Top events by tickets sold</h3>
              {!d.top.length && (
                <p>
                  <ChartColumn />
                  Rankings appear after the first confirmed booking.
                </p>
              )}
              {d.top.map((e) => (
                <div className="event-line" key={e.id}>
                  <img alt="" src={art(e)} />
                  <div>
                    <b>{e.name}</b>
                    <div className="meter">
                      <div
                        style={{
                          width: (100 * e.tickets) / d.top[0].tickets + "%",
                        }}
                      />
                    </div>
                  </div>
                  <strong>{e.tickets}</strong>
                </div>
              ))}
            </div>
            <div className="panel">
              <div className="panel-title">
                <h3>Low availability</h3>
                <button onClick={() => go("Manage")}>
                  Manage events <ArrowUpRight />
                </button>
              </div>
              <div className="muted">
                Upcoming events with 10 or fewer seats
              </div>
              {!d.low.length && <p>No low-seat alerts.</p>}
              <div className="alerts">
                {d.low.map((e) => (
                  <div className="alert-line" key={e.id}>
                    <b>{e.name}</b>
                    <em>{e.seats ? e.seats + " left" : "Sold out"}</em>
                    <button onClick={() => show("Add seats", e)}>
                      Add seats
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <p>
            All-time figures unless a date range is shown. Cancelling a booking
            does not refund a payment.
          </p>
        </>
      )}
    </div>
  );
}
