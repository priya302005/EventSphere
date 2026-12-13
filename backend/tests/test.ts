import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { create } from "../src/api.ts";
const { app, db } = await create(undefined, null, "test-invite-123456789");
const api = request(app);
const call = (method, path, token = "", data = {}) =>
  api[method]("/api/" + path)
    .set("Authorization", "Bearer " + token)
    .send(data);
const register = async (email) =>
  (
    await call("post", "auth/register", "", {
      email,
      password: "password1",
      role: "admin",
    }).expect(201)
  ).body.token;
const user = await register("a@test.in");
const other = await register("b@test.in");
await db.query("update users set admin=true where email='b@test.in'");
const event = {
  code: "ABC",
  name: "Show",
  category: "Music",
  venue: "Delhi",
  starts: "2099-01-01T10:00Z",
  price: 12550,
  seats: 2,
};
test("authentication and admin permissions", async () => {
  await call("get", "events").expect(401);
  await call("post", "auth/login", "", {
    email: "a@test.in",
    password: "wrong",
  }).expect(401);
  await call("post", "auth/login", "", {
    email: "a@test.in",
    password: "password1",
  }).expect(200);
  await call("post", "events", user, event).expect(403);
});
test("unique codes, filters and inventory", async () => {
  await call("post", "events", other, event).expect(201);
  await call("post", "events", other, event).expect(409);
  const second = (
    await call("post", "events", other, {
      ...event,
      code: "OLD",
      starts: "2020-01-01",
    }).expect(201)
  ).body;
  await call("put", "events/" + second.id, other, event).expect(409);
  await call("delete", "events/" + second.id, other).expect(200);
  assert.equal(
    (await call("get", "events/search?venue=del&max=120", user)).body.length,
    0,
  );
  const [e] = (await call("get", "events/search?name=show&min=125", user)).body;
  await call("post", "events/" + e.id + "/add-seats", other, {
    seats: 1,
  }).expect(200);
  assert.equal((await call("get", "events", user)).body[0].seats, 3);
});
test("reject invalid quantities and prevent concurrent overselling", async () => {
  const book = (tickets) => call("post", "events/1/book", user, { tickets });
  for (const n of [0, -1, 1.2, "1", 4])
    assert.ok([400, 409].includes((await book(n)).status));
  assert.equal((await call("get", "events", user)).body[0].seats, 3);
  const results = await Promise.all([book(2), book(2)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});
test("preserve price and return seats exactly once to the owner", async () => {
  await call("put", "events/1", other, { ...event, price: 300 }).expect(200);
  const [b] = (await call("get", "bookings/me", user)).body;
  assert.equal(Number(b.total), 25100);
  const cancel = (token) => call("post", "bookings/" + b.id + "/cancel", token);
  await cancel(other).expect(403);
  await cancel(user).expect(200);
  await cancel(user).expect(409);
  assert.equal((await call("get", "events", user)).body[0].seats, 3);
});
test("block booking and cancellation after start", async () => {
  const b = (
    await call("post", "events/1/book", user, { tickets: 1 }).expect(200)
  ).body;
  await db.query("update events set starts=now()-interval '1 hour'");
  await call("post", "events/1/book", user, { tickets: 1 }).expect(409);
  await call("post", "bookings/" + b.id + "/cancel", user).expect(409);
});
test.after(() => db.close());
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
test("admin poster validation, persistence and replacement", async () => {
  const poster =
    "data:image/jpeg;base64," +
    readFileSync(
      new URL("../../frontend/public/0.jpg", import.meta.url),
      "base64",
    );
  const body = { ...event, code: "ART", poster };
  await call("post", "events", user, body).expect(403);
  await call("post", "events", other, {
    ...body,
    poster: "data:text/html,unsafe",
  }).expect(400);
  const e = (await call("post", "events", other, body).expect(201)).body;
  assert.equal(e.poster === poster, true);
  const response = await call("put", "events/" + e.id, other, {
    ...body,
    poster: null,
  }).expect(200);
  assert.equal(response.body.poster, null);
});
test("checkout enforces ownership, amount, signature, capture and idempotency", async () => {
  let amount = 2;
  const secret = "fixture";
  const gateway = async (path, body) =>
    body
      ? { id: "order_123", amount: body.amount, currency: "INR" }
      : {
          id: "pay_123",
          order_id: "order_123",
          amount,
          currency: "INR",
          status: "captured",
        };
  const service = await create(undefined, {
    key: "rzp_test_fixture",
    secret,
    gateway,
  });
  try {
    const client = request(service.app);
    const login = async (email) =>
      (
        await client
          .post("/api/auth/register")
          .send({ email, password: "password1" })
      ).body.token;
    const token = await login("test@test.in"),
      stranger = await login("other@test.in");
    await service.db.query(
      "insert into events(price,starts,seats) values(2000,'2099-01-01',3)",
    );
    const post = (path, data, t = token) =>
      client
        .post("/api/" + path)
        .set("Authorization", "Bearer " + t)
        .send(data);
    await post("events/1/book", { tickets: 2 }).expect(402);
    await post("events/1/order", { tickets: 3 }).expect(200);
    await post("events/1/order", { tickets: 1 }).expect(409);
    const entry = (await post("events/1/waitlist", { tickets: 2 }).expect(200))
      .body;
    await service.db.query(
      "update holds set expires=now()-interval '1 minute'",
    );
    const order = (
      await post("events/1/order", {
        tickets: 2,
        amount: 1,
        offer: entry.id,
      }).expect(200)
    ).body;
    assert.equal(order.amount, 4000);
    assert.ok(Date.parse(order.expires) > Date.now());
    const proof = {
      razorpay_payment_id: "pay_123",
      razorpay_order_id: "order_123",
      razorpay_signature: "bad",
    };
    await post("payments/verify", proof).expect(400);
    proof.razorpay_signature = createHmac("sha256", secret)
      .update("order_123|pay_123")
      .digest("hex");
    await post("payments/verify", proof, stranger).expect(404);
    await post("payments/verify", proof).expect(409);
    amount = 4000;
    await post("payments/verify", proof).expect(200);
    await post("payments/verify", proof).expect(200);
    await service.db.query(
      "update users set admin=true where email='other@test.in'",
    );
    const log = (
      await client
        .get("/api/admin/transactions")
        .set("Authorization", "Bearer " + stranger)
        .expect(200)
    ).body;
    assert.ok(log.some((t) => t.payment_id === "pay_123" && t.total == 4000));
    assert.ok(log.some((t) => t.status === "expired"));

    assert.equal(
      (await service.db.query("select * from bookings")).rows.length,
      1,
    );
    assert.equal(
      (await service.db.query("select seats from events")).rows[0].seats,
      1,
    );
  } finally {
    await service.db.close();
  }
});
test("admin signup requires an invite and transactions are private", async () => {
  const account = {
    email: "manager@test.in",
    password: "testPassword",
    portal: "admin",
  };
  await call("post", "auth/register", "", account).expect(403);
  await call("post", "auth/register", "", {
    ...account,
    invite: "wrong",
  }).expect(403);
  await call("post", "auth/register", "", {
    ...account,
    invite: "test-invite-123456789",
  }).expect(201);
  const result = await call("post", "auth/login", "", account).expect(200);
  assert.equal(result.body.admin, true);
  await call("post", "auth/login", "", { ...account, portal: "user" }).expect(
    403,
  );
  await call("post", "auth/login", "", {
    ...account,
    email: "a@test.in",
    password: "password1",
  }).expect(403);
  await call("get", "admin/transactions").expect(401);
  await call("get", "admin/transactions", user).expect(403);
  const history = (
    await call("get", "admin/transactions", result.body.token).expect(200)
  ).body;
  assert.ok(
    history.some((t) => t.email === "a@test.in" && t.status === "cancelled"),
  );
  assert.ok(history.every((t) => !("password" in t)));
});
test("event details and private PDF tickets with unique, revocable QR codes", async () => {
  const data = { ...event, code: "LIVE", description: "Doors open at six." };
  const e = (await call("post", "events", other, data).expect(201)).body;
  assert.equal(e.description, data.description);
  const reserve = async () =>
    (
      await call("post", "events/" + e.id + "/book", user, {
        tickets: 1,
      }).expect(200)
    ).body;
  const a = await reserve(),
    b = await reserve();
  assert.match(a.ticket_key, /^[a-f0-9-]{36}$/);
  assert.notEqual(a.ticket_key, b.ticket_key);
  const path = "bookings/" + a.id + "/ticket.pdf";
  await call("get", path).expect(401);
  await call("get", path, other).expect(404);
  const pdf = await call("get", path, user)
    .expect("Content-Type", /pdf/)
    .expect(200);
  assert.equal(pdf.body.subarray(0, 4).toString(), "%PDF");
  const check = () => api.get("/ticket/" + a.ticket_key);
  const info = (await check().expect(200)).body;
  assert.equal(info.valid, true);
  assert.equal(info.owner, undefined);
  await call("post", "bookings/" + a.id + "/cancel", user).expect(200);
  assert.equal((await check().expect(200)).body.valid, false);
  await call("get", path, user).expect(409);
  await api.get("/ticket/unknown").expect(404);
});
test("waitlist offers seats to first fitting party, prevents theft and double claims", async () => {
  const e = (
    await call("post", "events", other, { ...event, code: "QUEUE", seats: 1 })
  ).body;
  const path = "events/" + e.id;
  const b = (await call("post", path + "/book", other, { tickets: 1 })).body;
  const join = (who, tickets) =>
    call("post", path + "/waitlist", who, { tickets });
  await join(user, 0).expect(400);
  await join(user, 2).expect(200);
  await join(user, 2).expect(409);
  await join(other, 1).expect(200);
  await call("post", "bookings/" + b.id + "/cancel", other).expect(200);
  const list = async (who) =>
    (await call("get", "waitlist/me", who).expect(200)).body;
  const [offer] = await list(other);
  assert.ok(offer.expires);
  assert.equal((await list(user))[0].expires, null);
  await call("post", path + "/book", user, { tickets: 1 }).expect(409);
  const claim = (who) =>
    call("post", path + "/book", who, { tickets: 1, offer: offer.id });
  await claim(user).expect(409);
  assert.deepEqual(
    (await Promise.all([claim(other), claim(other)]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  await call("post", path + "/add-seats", other, { seats: 2 }).expect(200);
  assert.ok((await list(user))[0].expires);
  await join(other, 1).expect(200);
  await db.query(
    "update waitlist set expires=now()-interval '1 minute' where expires is not null",
  );
  const [next] = await list(other);
  assert.ok(next.expires);
  await call("delete", "waitlist/" + next.id, user).expect(404);
  await call("delete", "waitlist/" + next.id, other).expect(200);
  assert.equal(
    (await db.query("select seats from events where id=$1", [e.id])).rows[0]
      .seats,
    2,
  );
  await join(user, 1).expect(409);
});
test("demo catalog upgrades once to 50 distinct events without resetting inventory", async () => {
  const { seed } = await import("../src/catalog.ts");
  const service = await create(undefined, null);
  try {
    await seed(service.db);
    const rows = async () => (await request(service.app).get("/preview")).body;
    const all = await rows();
    assert.equal(new Set(all.map((e) => e.code)).size, 50);
    await service.db.query("update events set seats=17 where code='ES0'");
    await seed(service.db);
    assert.equal((await rows()).length, 50);
    assert.equal((await rows()).find((e) => e.code === "ES0").seats, 17);
  } finally {
    await service.db.close();
  }
});
test("dashboard is admin only and separates captured amounts, cancellations, and active demand", async () => {
  await call("get", "admin/dashboard").expect(401);
  await call("get", "admin/dashboard", user).expect(403);
  const snapshot = async () =>
    (await call("get", "admin/dashboard", other).expect(200)).body;
  const before = await snapshot();
  const { id } = (
    await call("post", "events", other, {
      ...event,
      code: "REPORT",
      seats: 100,
    })
  ).body;
  const b = (
    await call("post", "events/" + id + "/book", user, { tickets: 100 })
  ).body;
  await call("post", "events/" + id + "/waitlist", other, {
    tickets: 2,
  }).expect(200);
  const full = await snapshot();
  assert.equal(full.events, before.events + 1);
  assert.equal(full.confirmed, before.confirmed + 1);
  assert.equal(full.tickets, before.tickets + 100);
  assert.equal(full.captured, before.captured);
  assert.equal(full.waiting, before.waiting + 1);
  assert.equal(full.top[0].id, id);
  assert.ok(full.low.some((e) => e.id === id && e.seats === 0));
  await db.query(
    "update bookings set payment_id='pay_demo_dashboard' where id=$1",
    [b.id],
  );
  await call("post", "bookings/" + b.id + "/cancel", user).expect(200);
  const after = await snapshot();
  assert.equal(after.captured, before.captured + 1255000);
  assert.equal(after.confirmed, before.confirmed);
  assert.equal(after.cancelled, before.cancelled + 1);
  assert.equal(after.offered, before.offered + 1);
  assert.equal(after.daily.length, 30);
  assert.equal(after.daily.at(-1).amount, before.daily.at(-1).amount + 1255000);
  assert.ok(!after.low.some((e) => e.id === id));
});
test("only admins can admit a confirmed group once, even with simultaneous scans", async () => {
  const e = (await call("post", "events", other, { ...event, code: "ENTRY" }))
    .body;
  const b = (
    await call("post", "events/" + e.id + "/book", user, { tickets: 2 })
  ).body;
  const scan = (t) => call("post", "admin/check-in", t, { code: b.ticket_key });
  await scan(user).expect(403);
  const result = await Promise.all([scan(other), scan(other)]);
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await api.get("/ticket/" + b.ticket_key)).body.valid, false);
  await call("post", "bookings/" + b.id + "/cancel", user).expect(409);
});
test("editable profile, booking email with PDF, expiring single-use recovery and session revocation", async () => {
  const messages = [];
  const service = await create(undefined, null, undefined, async (mail) =>
    messages.push(mail),
  );
  try {
    const client = request(service.app);
    const account = { email: "mail@example.org", password: "Testing123" };
    const { token } = (await client.post("/api/auth/register").send(account))
      .body;
    const auth = "Bearer " + token;
    await client
      .put("/api/profile")
      .set("Authorization", auth)
      .send({ name: "Priya", city: "Delhi", admin: true })
      .expect(200);
    const profile = (
      await client.get("/api/profile").set("Authorization", auth)
    ).body;
    assert.equal(profile.name, "Priya");
    assert.equal(profile.admin, false);
    await service.db.query(
      "insert into events(name,venue,price,starts,seats) values('Show','Delhi',2000,'2099-01-01',3)",
    );
    await client
      .post("/api/events/1/book")
      .set("Authorization", auth)
      .send({ tickets: 2 })
      .expect(200);
    const waitFor = async (n) => {
      for (let i = 0; i < 100 && messages.length < n; i++)
        await new Promise((r) => setTimeout(r, 20));
    };
    await waitFor(1);
    assert.equal(messages[0].to, account.email);
    assert.equal(
      messages[0].attachments[0].content.subarray(0, 4).toString(),
      "%PDF",
    );
    const forgot = (email) => client.post("/api/auth/forgot").send({ email });
    assert.deepEqual(
      (await forgot("missing@example.org")).body,
      (await forgot(account.email)).body,
    );
    await waitFor(2);
    const reset = {
      token: messages[1].text.match(/reset\/([a-f0-9]{64})/)[1],
      password: "Updated123",
    };
    await client.post("/api/auth/reset").send(reset).expect(200);
    await client.post("/api/auth/reset").send(reset).expect(400);
    await client.get("/api/profile").set("Authorization", auth).expect(401);
    await client
      .post("/api/auth/login")
      .send({ ...account, password: reset.password })
      .expect(200);
    await service.db.query("update users set reset_sent=null");
    await forgot(account.email);
    await waitFor(3);
    await service.db.query(
      "update users set reset_until=now()-interval '1 minute'",
    );
    await client
      .post("/api/auth/reset")
      .send({
        ...reset,
        token: messages[2].text.match(/reset\/([a-f0-9]{64})/)[1],
      })
      .expect(400);
  } finally {
    await service.db.close();
  }
});
