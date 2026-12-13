import { accounts, emailPattern } from "./accounts.ts";
import { dashboard } from "./dashboard.ts";
import { installWaitlist, claimSource } from "./waitlist.ts";
import { installTickets } from "./tickets.ts";
import { configuration, payments } from "./payments.ts";
import express from "express";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
export async function create(
  storage?: string,
  config = configuration(),
  invite = process.env.ADMIN_INVITE_CODE,
  send?: Function,
) {
  const db: any = storage?.startsWith("postgres")
    ? new pg.Pool({ connectionString: storage })
    : new PGlite(storage);
  const query = async (sql: string, args: any[] = []) =>
    (await db.query(sql, args)).rows;
  await query(
    `create table if not exists users(id serial primary key,email text unique,password text,admin boolean default false)`,
  );
  await query(
    `create table if not exists events(id serial primary key,code text unique,name text,venue text,category text,starts timestamptz,price integer check(price>=0),seats integer check(seats>=0))`,
  );
  await query("alter table events add column if not exists poster text");
  const app = express();
  const fail = (status: number, message: string): never => {
    throw Object.assign(new Error(message), { status });
  };
  // bookings
  await query(
    `create table if not exists bookings(id serial primary key,owner integer references users,event integer references events,tickets integer,total bigint,booked timestamptz default now(),status text default 'confirmed')`,
  );
  await query("alter table events add column if not exists description text");
  const mountDownloads = await installTickets(app, query, fail);
  const secret = process.env.JWT_SECRET || randomBytes(32);

  app.use(express.json({ limit: "1mb" }));

  const { profile, confirmation } = await accounts(app, query, fail, send);
  for (const action of ["register", "login"])
    app.post("/api/auth/" + action, async (req, res) => {
      let { email, password } = req.body || {};
      email = String(email || "")
        .trim()
        .toLowerCase();
      if (
        !emailPattern.test(email) ||
        typeof password !== "string" ||
        Buffer.byteLength(password) > 72
      )
        fail(400, "Check your email and password");
      const admin = req.body.portal === "admin";
      if (action === "register") {
        if (
          admin &&
          (!invite || invite.length < 16 || req.body.invite !== invite)
        )
          fail(403, "A valid administrator invitation is required");
        if (!admin && email === process.env.ADMIN_EMAIL?.trim().toLowerCase())
          fail(403, "This address is reserved for the admin portal");
        if (password.length < 8) fail(400, "Use at least 8 characters");
        await query(
          "insert into users(email,password,admin) values($1,$2,$3)",
          [email, await bcrypt.hash(password, 10), admin],
        );
      }
      const [u] = await query("select * from users where email=$1", [email]);
      if (!u || !(await bcrypt.compare(password, u.password)))
        fail(401, "Incorrect email or password");
      if (admin && !u.admin)
        fail(403, "Use the attendee sign-in for this account");
      if (req.body.portal === "user" && u.admin)
        fail(403, "Use the admin sign-in for this account");
      res.status(action === "register" ? 201 : 200).json({
        email,
        admin: u.admin,
        token: jwt.sign({ id: u.id, version: u.session_version }, secret, {
          expiresIn: "12h",
        }),
      });
    });
  app.use(async (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path === "/preview") {
      await expireOffers();
      await release();
    }
    next();
  });
  app.get("/preview", async (req, res) =>
    res.json(
      await query("select * from events where starts>now() order by starts,id"),
    ),
  );
  app.use("/api", async (req, res, next) => {
    try {
      const token = jwt.verify(
        req.get("authorization")?.split(" ")[1] || "",
        secret,
      ) as jwt.JwtPayload;
      [res.locals.user] = await query(
        "select id,admin from users where id=$1 and session_version=$2",
        [token.id, token.version ?? 0],
      );
    } catch {}
    if (!res.locals.user) fail(401, "Please sign in");
    next();
  });
  mountDownloads();
  const route = (
    method: string,
    path: string,
    admin: boolean,
    fn: Function,
  ) => {
    app.route("/api/" + path)[method](async (req, res) => {
      const u = res.locals.user;
      if (admin && !u.admin) fail(403, "Admin access required");
      const id = Number(req.params.id);
      if (req.params.id && (!Number.isSafeInteger(id) || id < 1))
        fail(400, "Invalid ID");
      const result = await fn(id, req.body || {}, u.id, req.query);
      if (!result) fail(404, "Record unavailable");
      res
        .status(method === "post" && path === "events" ? 201 : 200)
        .json(result);
    });
  };
  for (const path of ["events", "events/search"])
    route("get", path, false, (_, b, u, q) => {
      const terms = ["starts>now()"],
        args: any[] = [];
      for (const key of [
        "name",
        "category",
        "venue",
        "q",
        "from",
        "to",
        "min",
        "max",
      ]) {
        if (!q[key]) continue;
        args.push(
          ["min", "max"].includes(key)
            ? Math.round(Number(q[key]) * 100)
            : q[key],
        );
        const p = "$" + args.length;
        terms.push(
          {
            from: "starts >= " + p,
            to: "starts <= " + p,
            min: "price >= " + p,
            max: "price <= " + p,
          }[key] ||
            (key === "q" ? "(name||' '||venue)" : key) +
              " ilike '%'||" +
              p +
              "||'%'",
        );
      }
      return query(
        "select * from events where " +
          terms.join(" and ") +
          " order by starts,id",
        args,
      );
    });
  const valid = (n: number) => Number.isInteger(n) && n >= 0 && n <= 2147483647;
  for (const edit of [true, false])
    route(
      edit ? "put" : "post",
      edit ? "events/:id" : "events",
      true,
      async (id, b) => {
        const fields = [b.code, b.name, b.category, b.venue];
        if (
          fields.some(
            (v) => typeof v !== "string" || !v.trim() || v.length > 120,
          ) ||
          !Number.isFinite(Date.parse(b.starts)) ||
          !valid(b.price) ||
          (!edit && !valid(b.seats))
        )
          fail(400, "Check event fields, price and seats");
        if (b.poster != null) {
          if (
            typeof b.poster !== "string" ||
            b.poster.length > 900000 ||
            !b.poster.startsWith("data:image/jpeg;base64,/9j/") ||
            /[^a-zA-Z0-9+/=]/.test(b.poster.slice(23)) ||
            !Buffer.from(b.poster.slice(23), "base64")
              .subarray(-2)
              .equals(Buffer.from([255, 217]))
          )
            fail(400, "Invalid JPEG poster");
        }
        if (
          b.description !== undefined &&
          (typeof b.description !== "string" || b.description.length > 2500)
        )
          fail(400, "Description must be at most 2500 characters");
        const values = [
          b.code.trim().toUpperCase(),
          b.name,
          b.category,
          b.venue,
          b.starts,
          b.price,
          edit ? id : b.seats,
          b.poster ?? null,
          b.description?.trim() ?? null,
          ...(edit ? [Object.hasOwn(b, "poster")] : []),
        ];
        return (
          await query(
            (edit
              ? "update events set code=$1,name=$2,category=$3,venue=$4,starts=$5,price=$6,description=coalesce($9,description),poster=case when $10 then $8 else poster end where id=$7"
              : "insert into events(code,name,category,venue,starts,price,seats,poster,description) values($1,$2,$3,$4,$5,$6,$7,$8,$9)") +
              " returning *",
            values,
          )
        )[0];
      },
    );
  route(
    "delete",
    "events/:id",
    true,
    async (id) =>
      (await query("delete from events where id=$1 returning id", [id]))[0],
  );
  route("post", "events/:id/add-seats", true, async (id, { seats }) => {
    if (!valid(seats) || !seats) fail(400, "Enter a positive whole number");
    return (
      await query("update events set seats=seats+$2 where id=$1 returning *", [
        id,
        seats,
      ])
    )[0];
  });
  route("get", "admin/dashboard", true, () => dashboard(query));
  const expireOffers = await installWaitlist(query, route, fail);
  profile(route);
  route("post", "admin/check-in", true, async (_, { code }, user) => {
    if (
      typeof code !== "string" ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(code)
    )
      fail(400, "Invalid ticket code");
    const [row] = await query(
      `update bookings b set checked_in=now(),admitted_by=$2 from events e
 where e.id=b.event and b.ticket_key=$1 and b.status='confirmed' and b.checked_in is null and e.starts>now()
 returning b.id,b.checked_in,b.tickets,e.name`,
      [code, user],
    );
    return (
      row || fail(409, "Ticket already used, cancelled, expired or unknown")
    );
  });
  const release = await payments(config, query, route, fail, confirmation);
  route(
    "post",
    "events/:id/book",
    false,
    async (id, { tickets, offer }, user) => {
      if (offer !== undefined && (!valid(offer) || !offer))
        fail(400, "Invalid offer");
      if (!valid(tickets) || tickets < 1)
        fail(400, "Choose a whole number of tickets above zero");
      if (
        config &&
        (await query("select price from events where id=$1", [id]))[0]?.price >
          0
      )
        fail(402, "Use Razorpay checkout");
      const source = offer
        ? claimSource("($3=false or e.price=0)")
        : "update events set seats=seats-$2 where id=$1 and seats>=$2 and starts>now() and ($3=false or price=0) returning id,price";
      const [booking] = await query(
        `with reserved as (${source})
 insert into bookings(owner,event,tickets,total) select $4,id,$2,price::bigint*$2 from reserved returning *`,
        [id, tickets, !!config, user, ...(offer ? [offer] : [])],
      );
      if (booking) void confirmation(booking);
      return booking || fail(409, "Event started or insufficient seats");
    },
  );
  route("get", "bookings/me", false, (_, b, user) =>
    query(
      "select b.*,e.starts,e.name,e.venue,e.category,e.poster,e.code from bookings b join events e on e.id=b.event where owner=$1 order by b.id desc",
      [user],
    ),
  );
  route("post", "bookings/:id/cancel", false, async (id, b, user) => {
    const [record] = await query("select owner from bookings where id=$1", [
      id,
    ]);
    if (record?.owner !== user) fail(403, "Only the booking owner can cancel");
    const [result] = await query(
      `with cancelled as (
 update bookings b set status='cancelled' from events e where b.id=$1 and b.owner=$2 and b.event=e.id and e.starts>now() and b.status='confirmed' and b.checked_in is null returning b.event,b.tickets)
 update events e set seats=seats+c.tickets from cancelled c where e.id=c.event returning e.seats`,
      [id, user],
    );
    return result || fail(409, "Booking already cancelled or event started");
  });
  app.use((err: any, req, res, next) => {
    if (err.code === "23505")
      return res
        .status(409)
        .json({ error: "Email or event code already exists" });
    if (err.code === "23503")
      return res.status(409).json({ error: "Event has booking history" });
    const status = err.status || (err.code?.startsWith("22") ? 400 : 500);
    res.status(status).json({
      error: err.status
        ? err.message
        : status === 400
          ? "Invalid value"
          : "Server error",
    });
  });
  return { app, db };
}
