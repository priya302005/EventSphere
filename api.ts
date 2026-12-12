import express from "express";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
export async function create(storage?: string) {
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
  const secret = process.env.JWT_SECRET || randomBytes(32);
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  const fail = (status: number, message: string): never => {
    throw Object.assign(new Error(message), { status });
  };
  for (const action of ["register", "login"])
    app.post("/api/auth/" + action, async (req, res) => {
      let { email, password } = req.body || {};
      email = String(email || "")
        .trim()
        .toLowerCase();
      if (
        !/^\S+@\S+\.\S+$/.test(email) ||
        typeof password !== "string" ||
        Buffer.byteLength(password) > 72
      )
        fail(400, "Check your email and password");
      if (action === "register") {
        if (password.length < 8) fail(400, "Use at least 8 characters");
        await query("insert into users(email,password) values($1,$2)", [
          email,
          await bcrypt.hash(password, 10),
        ]);
      }
      const [u] = await query("select * from users where email=$1", [email]);
      if (!u || !(await bcrypt.compare(password, u.password)))
        fail(401, "Incorrect email or password");
      res
        .status(action === "register" ? 201 : 200)
        .json({
          email,
          admin: u.admin,
          token: jwt.sign({ id: u.id }, secret, { expiresIn: "12h" }),
        });
    });
  app.use("/api", async (req, res, next) => {
    try {
      const token = jwt.verify(
        req.get("authorization")?.split(" ")[1] || "",
        secret,
      ) as jwt.JwtPayload;
      [res.locals.user] = await query(
        "select id,admin from users where id=$1",
        [token.id],
      );
    } catch {}
    if (!res.locals.user) fail(401, "Please sign in");
    next();
  });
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
        const values = [
          b.code.trim().toUpperCase(),
          b.name,
          b.category,
          b.venue,
          b.starts,
          b.price,
          edit ? id : b.seats,
        ];
        return (
          await query(
            (edit
              ? "update events set code=$1,name=$2,category=$3,venue=$4,starts=$5,price=$6 where id=$7"
              : "insert into events(code,name,category,venue,starts,price,seats) values($1,$2,$3,$4,$5,$6,$7)") +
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
  // bookings
  app.use((err: any, req, res, next) => {
    if (err.code === "23505")
      return res
        .status(409)
        .json({ error: "Email or event code already exists" });
    if (err.code === "23503")
      return res.status(409).json({ error: "Event has booking history" });
    const status = err.status || (err.code?.startsWith("22") ? 400 : 500);
    res
      .status(status)
      .json({
        error: err.status
          ? err.message
          : status === 400
            ? "Invalid value"
            : "Server error",
      });
  });
  return { app, db };
}
