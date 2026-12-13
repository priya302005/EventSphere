import { Theme, Calendar, CheckIn, Countdown, Recovery } from "./Extras.jsx";
import { Dashboard } from "./Overview.jsx";
import { Waitlist } from "./Waitlist.jsx";
import { Details, TicketActions, Verify } from "./Tickets.jsx";
import { AuthPage, Ledger } from "./Portals.jsx";
import { checkout, loadCheckout, poster } from "./checkout.js";
import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import {
  Search,
  Heart,
  Ticket,
  MapPin,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  SlidersHorizontal,
  X,
  Music2,
  Mic,
  Trophy,
  Drama,
  Users,
  LayoutGrid,
  Sparkles,
  LogOut,
  Plus,
  Minus,
  Settings,
} from "lucide-react";
const categories = {
  All: LayoutGrid,
  Music: Music2,
  Comedy: Mic,
  Sports: Trophy,
  Theatre: Drama,
  Conference: Users,
};
const art = (e) =>
  e.poster ||
  "/" +
    ([0, 6, 3, 2, 4, 5, 1, 7][e.code?.slice(2) || -1] ??
      { Comedy: 6, Sports: 3, Theatre: 2, Conference: 4 }[e.category] ??
      0) +
    ".jpg";
const money = (n) => "₹" + (n / 100).toLocaleString("en-IN");
const date = (e, opts) =>
  new Date(e.starts).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...opts,
  });
const when = (e) =>
  date(e, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }) +
  " · " +
  date(e, { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
const ist = (s) =>
  new Date(Date.parse(s) + 19800000).toISOString().slice(0, 16);
const started = (e) => Date.parse(e.starts) <= Date.now();
function App() {
  const [user, U] = state(JSON.parse(sessionStorage.user || "null")),
    [events, E] = state([]),
    [bookings, B] = state([]),
    [tab, T] = state(
      user?.admin && !location.hash.startsWith("#/events/")
        ? "Dashboard"
        : "Discover",
    ),
    [modal, M] = state(""),
    [item, I] = state({}),
    [error, R] = state(""),
    [busy, L] = state(false),
    [idx, D] = state(0),
    [count, N] = state(1),
    [q, Q] = state(""),
    [cat, C] = state("All"),
    [filters, F] = state({}),
    [saved, S] = state(JSON.parse(localStorage.saved || "[]")),
    [tick, K] = state(0);
  const [queue, setQueue] = state([]),
    [stats, setStats] = state({});
  useEffect(() => {
    if (!user) return;
    let active = true;
    async function refresh() {
      try {
        const rows = await api("waitlist/me");
        if (active) setQueue(rows);
        if (active && user.admin && tab === "Manage") {
          const counts = await api("admin/waitlist");
          if (active)
            setStats(Object.fromEntries(counts.map((r) => [r.event, r])));
        }
      } catch (e) {
        if (active) R(e.message);
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, tick, tab]);
  function session(u) {
    setQueue([]);
    setStats({});
    sessionStorage.user = JSON.stringify(u);
    U(u);
    B([]);
    T("Discover");
  }
  async function api(path, body, method = body ? "POST" : "GET") {
    const res = await fetch(path === "preview" ? "/preview" : "/api/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + user?.token,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    const data = await res.json();
    if (res.status === 401 && user) session(null);
    if (!res.ok) throw Error(data.error);
    return data;
  }
  const [paid, setPaid] = state(false),
    [image, setImage] = state(null);
  const pendingKey = "pending:" + user?.email;
  const pending = sessionStorage.getItem(pendingKey);
  const holdKey = "checkout:" + user?.email;
  const [hold, setHold] = state(() =>
    JSON.parse(sessionStorage.getItem(holdKey) || "null"),
  );
  const [profile, setProfile] = state(null);
  useEffect(() => {
    setHold(JSON.parse(sessionStorage.getItem(holdKey) || "null"));
    setProfile(null);
  }, [holdKey]);
  async function pay(order) {
    await loadCheckout();
    const proof = await checkout(order, user.email);
    sessionStorage.setItem(pendingKey, JSON.stringify(proof));
    sessionStorage.removeItem(holdKey);
    setHold(null);
    await verify(proof);
  }
  async function resume() {
    L(true);
    R("");
    try {
      await pay(hold);
    } catch (e) {
      R(e.message);
    } finally {
      L(false);
    }
  }
  async function openProfile() {
    try {
      setProfile(await api("profile"));
      show("Profile");
    } catch (e) {
      R(e.message);
    }
  }
  useEffect(() => {
    if (user)
      api("payments/config")
        .then((c) => setPaid(c.enabled))
        .catch((e) => R(e.message));
  }, [user]);
  async function verify(proof) {
    await api("payments/verify", proof);
    sessionStorage.removeItem(pendingKey);
    go("My bookings");
    K((x) => x + 1);
  }
  function show(name = "", e = {}) {
    R("");
    setImage(e.poster || null);
    I(e);
    if (name === "Sign in") {
      location.hash = "/user/login";
      return;
    }
    M(name);
    N(e.offer ? e.tickets : 1);
  }
  useEffect(() => {
    let active = true;
    api(user ? "events" : "preview")
      .then((v) => {
        if (active) {
          E(v);
          ready(true);
        }
      })
      .catch((e) => R(e.message));
    if (user)
      api("bookings/me")
        .then((v) => active && B(v))
        .catch((e) => R(e.message));
    return () => {
      active = false;
    };
  }, [user, tick]);
  useEffect(() => {
    const timer = setInterval(() => K((x) => x + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  function go(t) {
    if (location.hash.startsWith("#/events/")) location.hash = "/";
    if (t === "My bookings" && !user) return show("Sign in");
    T(t);
    Q("");
    F({});
    C("All");
    window.scrollTo(0, 0);
  }
  function book(e) {
    if (!e.seats && queue.some((row) => row.event === e.id))
      return go("My bookings");
    show(user ? (e.seats ? "Book tickets" : "Join waitlist") : "Sign in", e);
  }
  const featured = [
    events.find((e) => e.code === "ES5"),
    ...events.filter((e) => e.code !== "ES5"),
  ]
    .filter((e) => e && e.seats && !started(e))
    .slice(0, 4);
  const hero = featured[idx % featured.length];
  const visible = events.filter(
    (e) =>
      (tab !== "Saved" || saved.includes(e.id)) &&
      (cat === "All" || cat === e.category) &&
      (e.name + " " + e.venue).toLowerCase().includes(q.toLowerCase()) &&
      Object.entries(filters).every(
        ([k, v]) =>
          !v ||
          {
            min: e.price >= v * 100,
            max: e.price <= v * 100,
            from: ist(e.starts).slice(0, 10) >= v,
            to: ist(e.starts).slice(0, 10) <= v,
          }[k],
      ),
  );

  const edit = ["New event", "Edit event"].includes(modal);
  const path = "events/" + item.id;
  async function submit(ev) {
    ev.preventDefault();
    if (busy) return;
    L(true);
    R("");
    const d = Object.fromEntries(new FormData(ev.target));
    try {
      if (modal === "Profile") setProfile(await api("profile", d, "PUT"));
      if (modal === "Filters") F(d);
      if (edit)
        await api(
          item.id ? path : "events",
          {
            ...d,
            poster: image,
            starts: d.starts + "+05:30",
            seats: Number(d.seats),
            price: Math.round(d.price * 100),
          },
          item.id ? "PUT" : "POST",
        );
      if (modal === "Delete event") await api(path, null, "DELETE");
      if (modal === "Add seats")
        await api(path + "/add-seats", { seats: Number(d.seats) });
      if (modal === "Join waitlist") {
        await api(path + "/waitlist", { tickets: count });
        go("My bookings");
      }
      if (modal === "Leave waitlist")
        await api("waitlist/" + item.offer, null, "DELETE");
      if (modal === "Book tickets") {
        if (pending)
          throw Error("Retry your previous payment verification first.");
        if (item.price > 0 && (await api("payments/config")).enabled) {
          if (hold && Date.parse(hold.expires) > Date.now())
            throw Error(
              "Resume your existing reservation or wait for it to expire.",
            );
          await loadCheckout();
          const order = await api(path + "/order", {
            tickets: count,
            offer: item.offer,
          });
          M("");
          sessionStorage.setItem(holdKey, JSON.stringify(order));
          setHold(order);
          await pay(order);
        } else await api(path + "/book", { tickets: count, offer: item.offer });
        go("My bookings");
      }
      if (modal === "Cancel booking")
        await api("bookings/" + item.id + "/cancel", {});
      K((x) => x + 1);
      show();
    } catch (e) {
      R(e.message);
    } finally {
      L(false);
    }
  }
  function field(name, label, type = "text", value = "", props = {}) {
    return (
      <label>
        {label}
        <input
          required={modal !== "Filters"}
          name={name}
          type={type}
          defaultValue={value}
          {...props}
        />
      </label>
    );
  }
  const [loaded, ready] = state(false);
  const [page, setPage] = state(location.hash);
  useEffect(() => {
    const change = () => {
      setPage(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (page === "#/forgot" || page.startsWith("#/reset/"))
    return (
      <Recovery
        key={page}
        api={api}
        logout={() => session(null)}
        token={page.split("/")[2]}
      />
    );
  if (!user && /^#\/(user|admin)\/(signup|login)$/.test(page))
    return (
      <AuthPage
        page={page}
        key={page}
        api={api}
        done={(u) => {
          session(u);
          history.replaceState(null, "", location.pathname);
          setPage("");
          if (u.admin) {
            show();
            go("Dashboard");
          } else
            show(
              item.id ? (item.seats ? "Book tickets" : "Join waitlist") : "",
              item,
            );
        }}
      />
    );
  if (page.startsWith("#/verify/"))
    return <Verify key={page} code={page.slice(9)} when={when} />;
  const detail = page.match(/^#\/events\/(\d+)$/);
  const staff =
    user?.admin &&
    !detail &&
    ["Dashboard", "Manage", "Transactions", "Check-in"].includes(tab);
  const nav = staff
    ? ["Dashboard", "Manage", "Transactions", "Check-in"]
    : ["Discover", "My bookings"];
  const home = staff ? "Dashboard" : "Discover";
  return (
    <>
      <header className={staff ? "staff" : user?.admin ? "personal" : ""}>
        <div className="wrap flex items-center gap-6">
          <button className="logo" onClick={() => go(home)}>
            <i />
            Event<span>Sphere</span>
          </button>
          <nav>
            {nav.map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => go(t)}
              >
                {t === "Manage" ? "Manage events" : t}
              </button>
            ))}
            {!user && (
              <a href="#/admin/login" onClick={() => I({})}>
                Admin
              </a>
            )}
          </nav>
          {user?.admin && (
            <button
              className="switch-view"
              onClick={() => go(staff ? "Discover" : "Dashboard")}
            >
              {staff ? "Attendee view" : "Dashboard"}
            </button>
          )}
          {!staff && (
            <>
              <label className="search">
                <Search />
                <input
                  placeholder="Search events or venues"
                  value={q}
                  onChange={(e) => {
                    if (detail || tab !== "Discover") go("Discover");
                    Q(e.target.value);
                  }}
                />
              </label>
              <button
                aria-label="Saved"
                className={tab === "Saved" ? "active" : ""}
                onClick={() => go("Saved")}
              >
                <Heart />
              </button>
            </>
          )}
          <Theme />
          {user && !staff && (
            <button aria-label="Profile" title="Profile" onClick={openProfile}>
              <b className="avatar">{user.email[0].toUpperCase()}</b>
            </button>
          )}
          {user ? (
            <button
              aria-label="Logout"
              title={user.email + " • Sign out"}
              onClick={() => {
                session(null);
                go("Discover");
              }}
            >
              <LogOut />
              {staff && <span>Logout</span>}
            </button>
          ) : (
            <button className="primary" onClick={() => show("Sign in")}>
              Sign in
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        {user && hold && !pending && (
          <Countdown order={hold} busy={busy} resume={resume} />
        )}
        {user && tab !== "My bookings" && queue.some((w) => w.expires) && (
          <button className="offer-banner" onClick={() => go("My bookings")}>
            Seats reserved for you · View waitlist offers <ArrowUpRight />
          </button>
        )}
        {user && pending && (
          <>
            <button
              className="outline my-3"
              onClick={() =>
                verify(JSON.parse(pending)).catch((e) => R(e.message))
              }
            >
              Retry payment verification ·{" "}
              {JSON.parse(pending).razorpay_payment_id}
            </button>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Only clear after checking payment status. This removes the saved verification details.",
                  )
                ) {
                  sessionStorage.removeItem(pendingKey);
                  R("");
                  K((x) => x + 1);
                }
              }}
            >
              Clear saved test payment
            </button>
          </>
        )}
        {error && !modal && <p role="alert">{error}</p>}
        {staff && tab === "Check-in" ? (
          <CheckIn api={api} />
        ) : staff && tab === "Dashboard" ? (
          <Dashboard
            api={api}
            tick={tick}
            go={go}
            show={show}
            money={money}
            art={art}
          />
        ) : detail ? (
          <Details
            loaded={loaded}
            event={events.find((e) => e.id === Number(detail[1]))}
            art={art}
            when={when}
            money={money}
            started={started}
            book={book}
          />
        ) : tab === "Transactions" && user?.admin ? (
          <Ledger api={api} money={money} tick={tick} />
        ) : (
          <>
            {tab === "Discover" && hero && !q && (
              <section
                style={{
                  backgroundImage:
                    "linear-gradient(90deg,#10082bf5,rgba(23,8,57,.62) 40%,transparent 80%),linear-gradient(0deg,#09001975,transparent 52%),url(" +
                    art(hero) +
                    ")",
                }}
              >
                <small>
                  <Sparkles /> Featured event
                </small>
                <h1>
                  <a href={"#/events/" + hero.id}>{hero.name}</a>
                </h1>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <span>
                    <CalendarDays />
                    {when(hero)}
                  </span>
                  <span>
                    <MapPin />
                    {hero.venue}
                  </span>
                </div>
                <div className="flex items-center gap-5 mt-7">
                  <button className="primary" onClick={() => book(hero)}>
                    Book tickets <ArrowUpRight />
                  </button>
                  <a className="hero-link" href={"#/events/" + hero.id}>
                    View details · {money(hero.price)}
                  </a>
                </div>
                <div className="slides">
                  {featured.map((f, i) => (
                    <button
                      aria-label={"Slide " + (i + 1)}
                      key={f.id}
                      onClick={() => D(i)}
                      className={idx % featured.length === i ? "on" : ""}
                    />
                  ))}
                </div>
                <aside>
                  {[-1, 1].map((n) => (
                    <button
                      key={n}
                      aria-label={n === 1 ? "Next" : "Previous"}
                      onClick={() =>
                        D((idx + n + featured.length) % featured.length)
                      }
                    >
                      {n === 1 ? <ChevronRight /> : <ChevronLeft />}
                    </button>
                  ))}
                </aside>
              </section>
            )}
            <div className="flex justify-between items-center">
              <h2>
                {tab === "Discover"
                  ? q
                    ? "Search results"
                    : "Upcoming events"
                  : tab === "Manage"
                    ? "Manage events"
                    : tab}
              </h2>
              {tab === "Manage" && (
                <button className="primary" onClick={() => show("New event")}>
                  Add event
                </button>
              )}
            </div>
            {tab === "Manage" && (
              <label className="search manager-search">
                <Search />
                <input
                  placeholder="Search events or venues"
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
              </label>
            )}
            {tab === "My bookings" ? (
              <Waitlist rows={queue} show={show} when={when} money={money} />
            ) : (
              <div className="grid-count">
                {visible.length} upcoming{" "}
                {visible.length === 1 ? "event" : "events"}
              </div>
            )}
            {tab !== "My bookings" && (
              <div className="pills">
                {Object.entries(categories).map(([c, Icon]) => (
                  <button
                    key={c}
                    className={cat === c ? "selected" : ""}
                    onClick={() => C(c)}
                  >
                    <Icon />
                    {c === "All" ? "All events" : c}
                  </button>
                ))}
                <button className="ml-auto" onClick={() => show("Filters")}>
                  <SlidersHorizontal /> Filters{" "}
                  {Object.values(filters).filter(Boolean).length || ""}
                </button>
              </div>
            )}
            <div className="cards">
              {(tab === "My bookings" ? bookings : visible).map((e) => {
                const ticket = !!e.status,
                  liked = saved.includes(e.id);
                return (
                  <article key={e.id}>
                    <div
                      className="photo"
                      style={{ backgroundImage: "url(" + art(e) + ")" }}
                    >
                      <div className="stamp">
                        {date(e, { month: "short" })}
                        <b>{date(e, { day: "2-digit" })}</b>
                      </div>
                      {!ticket && (
                        <button
                          aria-label="Save event"
                          aria-pressed={liked}
                          onClick={() => {
                            const next = liked
                              ? saved.filter((x) => x !== e.id)
                              : [...saved, e.id];
                            S(next);
                            localStorage.saved = JSON.stringify(next);
                          }}
                        >
                          <Heart fill={liked ? "#7544ed" : "none"} />
                        </button>
                      )}
                    </div>
                    <div className="info">
                      <em>
                        {ticket
                          ? e.status[0].toUpperCase() + e.status.slice(1)
                          : e.category}
                      </em>
                      <h3>
                        {ticket ? (
                          e.name
                        ) : (
                          <a href={"#/events/" + e.id}>{e.name}</a>
                        )}
                      </h3>
                      <p>
                        <CalendarDays />
                        {when(e)}
                      </p>
                      <p>
                        <MapPin />
                        {e.venue}
                      </p>
                      {ticket ? (
                        <>
                          <strong>
                            {e.tickets} ticket(s) · {money(e.total)}
                          </strong>
                          {e.checked_in && (
                            <p>
                              Checked in ·{" "}
                              {new Date(e.checked_in).toLocaleString()}
                            </p>
                          )}
                          {e.status === "confirmed" &&
                            !e.checked_in &&
                            !started(e) && (
                              <>
                                <TicketActions token={user.token} booking={e} />
                                <Calendar event={e} />
                              </>
                            )}
                          {!started(e) &&
                            !e.checked_in &&
                            e.status === "confirmed" && (
                              <button
                                className="outline mt-3"
                                onClick={() => show("Cancel booking", e)}
                              >
                                Cancel booking
                              </button>
                            )}
                        </>
                      ) : tab === "Manage" ? (
                        <>
                          <p>
                            {e.code} · {e.seats} seats · {money(e.price)}
                          </p>
                          <p>
                            {stats[e.id]?.waiting || 0} waiting ·{" "}
                            {stats[e.id]?.offered || 0} offers
                          </p>
                          <div className="flex flex-wrap gap-3">
                            {["Edit event", "Add seats", "Delete event"].map(
                              (a) => (
                                <button key={a} onClick={() => show(a, e)}>
                                  {a}
                                </button>
                              ),
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <footer>
                            {money(e.price)}
                            <a
                              className="detail-link"
                              href={"#/events/" + e.id}
                            >
                              Details
                            </a>
                            <button
                              className="outline"
                              disabled={!e.seats || started(e)}
                              onClick={() => book(e)}
                            >
                              {started(e)
                                ? "Started"
                                : e.seats
                                  ? "Book"
                                  : "Sold out"}
                            </button>
                          </footer>
                          {!e.seats && !started(e) && (
                            <button className="join" onClick={() => book(e)}>
                              {queue.some((row) => row.event === e.id)
                                ? "View waitlist"
                                : "Join waitlist"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            {!(tab === "My bookings" ? [...bookings, ...queue] : visible)
              .length && (
              <div className="py-12 text-center">
                Nothing here yet.
                <button
                  className="outline mx-auto mt-4"
                  onClick={() => go("Discover")}
                >
                  Browse all events
                </button>
              </div>
            )}
          </>
        )}
      </main>
      {modal && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(ev) => (busy ? ev.preventDefault() : show())}
        >
          <form key={modal} onSubmit={submit}>
            <button
              type="button"
              className="float-right"
              disabled={busy}
              aria-label="Close"
              onClick={() => show()}
            >
              <X />
            </button>
            <h3>{modal}</h3>
            {modal === "Profile" && user && (
              <>
                <b>{user.email}</b>
                <label>
                  Display name
                  <input
                    name="name"
                    maxLength={80}
                    defaultValue={profile?.name || ""}
                  />
                </label>
                <label>
                  City
                  <input
                    name="city"
                    maxLength={80}
                    defaultValue={profile?.city || ""}
                  />
                </label>
                <p>{user.admin ? "Administrator" : "Attendee"}</p>
                <p>
                  {bookings.filter((b) => b.status === "confirmed").length}{" "}
                  confirmed bookings · {queue.length} waitlist entries
                </p>
              </>
            )}
            {item.id && !edit && (
              <>
                <b>{item.name}</b>
                <p>{when(item)} IST</p>
                <p>{item.venue}</p>
              </>
            )}
            {modal === "Filters" &&
              [
                ["from", "From", "date"],
                ["to", "Until", "date"],
                ["min", "Minimum ₹", "number"],
                ["max", "Maximum ₹", "number"],
              ].map(([k, l, t]) => (
                <div key={k}>
                  {field(
                    k,
                    l,
                    t,
                    filters[k],
                    t === "number" ? { min: 0, step: 0.01 } : {},
                  )}
                </div>
              ))}
            {modal === "Filters" && (
              <button
                type="button"
                onClick={() => {
                  F({});
                  show();
                }}
              >
                Clear filters
              </button>
            )}
            {edit && (
              <>
                <label>
                  Event poster · up to 5 MB
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (ev) => {
                      const file = ev.target.files[0];
                      if (!file) return;
                      L(true);
                      R("");
                      try {
                        setImage(await poster(file));
                      } catch (e) {
                        R(e.message);
                      } finally {
                        L(false);
                      }
                    }}
                  />
                </label>
                {image && (
                  <>
                    <img
                      src={image}
                      className="w-full h-32 object-cover rounded-xl"
                      alt="Event poster preview"
                    />
                    <button
                      type="button"
                      className="active my-2"
                      onClick={() => setImage(null)}
                    >
                      Remove poster
                    </button>
                  </>
                )}
                {["name", "code", "venue"].map((k) => (
                  <div key={k}>{field(k, k, "text", item[k])}</div>
                ))}
                <label>
                  Description
                  <textarea
                    name="description"
                    rows={4}
                    maxLength={2500}
                    defaultValue={item.description || ""}
                    placeholder="Lineup, doors, accessibility and other event details"
                  />
                </label>
                <label>
                  Category
                  <select name="category" defaultValue={item.category}>
                    {Object.keys(categories)
                      .slice(1)
                      .map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                  </select>
                </label>
                {field(
                  "starts",
                  "Date and time (IST)",
                  "datetime-local",
                  item.starts ? ist(item.starts) : "",
                )}
                {field(
                  "price",
                  "Price ₹",
                  "number",
                  item.price != null ? item.price / 100 : "",
                  { min: 0, step: 0.01 },
                )}
              </>
            )}
            {["New event", "Add seats"].includes(modal) &&
              field("seats", "Seats", "number", "", {
                min: modal === "New event" ? 0 : 1,
              })}
            {modal === "Leave waitlist" && (
              <p>Leaving removes your place and releases any reserved seats.</p>
            )}
            {(modal === "Book tickets" || modal === "Join waitlist") && (
              <>
                <p>
                  {modal === "Join waitlist"
                    ? "Choose your group size. Check My bookings for a 10-minute offer when seats open. No charge to join."
                    : item.offer
                      ? item.tickets + " reserved for you"
                      : item.seats + " available"}{" "}
                  · {money(item.price)} each
                </p>
                <footer>
                  <button
                    type="button"
                    aria-label="Decrease"
                    disabled={!!item.offer || count <= 1}
                    onClick={() => N(count - 1)}
                  >
                    <Minus />
                  </button>
                  {count}
                  <button
                    type="button"
                    aria-label="Increase"
                    disabled={
                      !!item.offer ||
                      (modal !== "Join waitlist" && count >= item.seats)
                    }
                    onClick={() => N(count + 1)}
                  >
                    <Plus />
                  </button>
                  {modal === "Join waitlist" ? "Estimate" : "Total"}{" "}
                  {money(item.price * count)}
                </footer>
              </>
            )}
            {modal === "Book tickets" && paid && item.price > 0 && (
              <p>
                Test mode · Seats held for 10 minutes. No real money is charged.
              </p>
            )}
            {item.payment_id && (
              <p>
                Test payment · Cancellation releases seats only. No refund is
                issued.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary w-full mt-4" disabled={busy}>
              {{
                Profile: "Save profile",
                "Cancel booking": "Yes, cancel",
                "Book tickets":
                  paid && item.price > 0
                    ? "Pay with Razorpay · Test"
                    : "Confirm booking",
                "Create account": "Register",
                Filters: "Apply filters",
                "New event": "Create event",
                "Edit event": "Save changes",
              }[modal] || modal}
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
