import { claimSource } from "./waitlist.ts";
import { createHmac, timingSafeEqual } from "node:crypto";

export function configuration() {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!key && !secret) return null;
  if (!key?.startsWith("rzp_test_") || !secret)
    throw Error("Set both Razorpay test keys or leave both blank");
  return {
    key,
    secret,
    async gateway(path: string, body?: object) {
      const response = await fetch("https://api.razorpay.com/v1/" + path, {
        method: body ? "POST" : "GET",
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization:
            "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) throw Error("Razorpay request failed");
      return response.json();
    },
  };
}

export async function payments(config, query, route, fail, confirmation) {
  await query(
    "alter table bookings add column if not exists payment_id text unique, add column if not exists order_id text unique",
  );
  await query(
    `create table if not exists holds(id text primary key,owner int references users,event int references events,tickets int,total int,expires timestamptz default now()+interval '10 minutes')`,
  );
  await query(
    "create table if not exists expired_orders (id text, email text,name text,tickets int,total int,expires timestamptz)",
  );
  route("get", "admin/transactions", true, () =>
    query(`
    select b.id, u.email,e.name,b.tickets,b.total,b.booked,b.status,b.order_id,b.payment_id
    from bookings b join users u on u.id=b.owner join events e on e.id=b.event
    union all
    select null,u.email,e.name,h.tickets,h.total,h.expires-interval '10 minutes','pending',h.id,null
    from holds h join users u on u.id=h.owner join events e on e.id=h.event
    union all
    select null,email,name,tickets,total,expires-interval '10 minutes','expired',id,null from expired_orders
    order by booked desc`),
  );
  const release = async () =>
    query(`with expired as (delete from holds where expires<=now() returning *),
 archived as (insert into expired_orders select h.id,u.email,e.name,h.tickets,h.total,h.expires from expired h join users u on u.id=h.owner join events e on e.id=h.event),
 restored as (select event,sum(tickets) as n from expired group by event)
 update events set seats=seats+r.n from restored r where events.id=r.event`);
  route("get", "payments/config", false, () => ({ enabled: !!config }));
  if (!config) return release;
  const { key, secret, gateway } = config;
  async function request(path, body?) {
    try {
      return await gateway(path, body);
    } catch {
      fail(
        502,
        "Razorpay unavailable. Check your test account or retry verification.",
      );
    }
  }
  route(
    "post",
    "events/:id/order",
    false,
    async (id, { tickets, offer }, user) => {
      if (offer !== undefined && (!Number.isInteger(offer) || offer < 1))
        fail(400, "Invalid offer");
      if (!Number.isInteger(tickets) || tickets < 1)
        fail(400, "Choose a positive ticket quantity");
      const [event] = await query(
        "select price,seats,starts from events where id=$1 and starts>now()",
        [id],
      );
      if (
        offer &&
        !(
          await query(
            "select id from waitlist where event=$1 and owner=$2 and id=$3 and tickets=$4 and expires>now()",
            [id, user, offer, tickets],
          )
        )[0]
      )
        fail(409, "Offer unavailable");
      if (!event || (!offer && event.seats < tickets))
        fail(409, "Seats unavailable");
      const amount = event.price * tickets;
      if (amount < 100 || amount > 2147483647)
        fail(400, "Choose a total of at least ₹1 within the payment limit");
      const order = await request("orders", { amount, currency: "INR" });
      if (
        order.amount !== amount ||
        order.currency !== "INR" ||
        !/^order_[a-zA-Z0-9]+$/.test(order.id)
      )
        fail(502, "Invalid Razorpay order");
      const source = offer
        ? claimSource("e.price=$3")
        : "update events set seats=seats-$2 where id=$1 and seats>=$2 and starts>now() and price=$3 returning id";
      const [hold] = await query(
        `with reserved as (${source})
 insert into holds(id,event,tickets,total,owner) select ${offer ? "$6" : "$5"},id,$2,${offer ? "$7" : "$6"},$4 from reserved returning expires`,
        [
          id,
          tickets,
          event.price,
          user,
          ...(offer ? [offer] : []),
          order.id,
          amount,
        ],
      );
      if (!hold) fail(409, "Availability changed. Refresh and try again.");
      return {
        key,
        amount,
        currency: "INR",
        order_id: order.id,
        expires: new Date(
          Math.min(Date.parse(hold.expires), Date.parse(event.starts)),
        ),
      };
    },
  );
  route("post", "payments/verify", false, async (_, body, user) => {
    const {
      razorpay_payment_id: payment,
      razorpay_order_id: id,
      razorpay_signature: sig,
    } = body;
    if (
      typeof id !== "string" ||
      typeof payment !== "string" ||
      !/^pay_[a-zA-Z0-9]+$/.test(payment)
    )
      fail(400, "Invalid payment details");
    const previous = async () =>
      (
        await query(
          "select * from bookings where owner=$1 and order_id=$2 and payment_id=$3",
          [user, id, payment],
        )
      )[0];
    const [hold] = await query("select * from holds where id=$1 and owner=$2", [
      id,
      user,
    ]);
    if (!hold)
      return (
        (await previous()) ||
        fail(
          404,
          "Order missing or expired. Check payment status before paying again.",
        )
      );
    const expected = createHmac("sha256", secret)
      .update(hold.id + "|" + payment)
      .digest();
    if (
      typeof sig !== "string" ||
      !/^[a-f0-9]{64}$/.test(sig) ||
      !timingSafeEqual(Buffer.from(sig, "hex"), expected)
    )
      fail(400, "Invalid signature");
    const charge = await request("payments/" + payment);
    if (
      charge.id !== payment ||
      charge.order_id !== hold.id ||
      charge.amount !== hold.total ||
      charge.currency !== "INR" ||
      charge.status !== "captured"
    )
      fail(
        409,
        "Capture unconfirmed. Retry verification without paying again.",
      );
    const [booking] = await query(
      `with paid as (
 delete from holds h using events e where h.event=e.id and e.starts>now() and h.id=$1 and h.owner=$2 and h.expires>now() returning h.*)
 insert into bookings(owner,event,tickets,total,order_id,payment_id) select owner,event,tickets,total,id,$3 from paid returning *`,
      [id, user, payment],
    );
    if (booking) void confirmation(booking);
    return (
      booking ||
      (await previous()) ||
      fail(
        409,
        "Reservation expired. Contact the organizer with your payment ID.",
      )
    );
  });
  return release;
}
