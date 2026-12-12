import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { create } from "./api.ts";
const { app, db } = await create();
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
