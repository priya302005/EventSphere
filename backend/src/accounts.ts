import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { ticketPdf, publicOrigin } from "./tickets.ts";

const digest = (token) => createHash("sha256").update(token).digest("hex");
export const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export async function accounts(app, query, fail, send) {
  await query(`alter table users add column if not exists display_name text default '',
 add column if not exists city text default '',add column if not exists session_version integer default 0,
 add column if not exists reset_hash text,add column if not exists reset_until timestamptz,
 add column if not exists reset_sent timestamptz`);
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    message: { error: "Too many attempts. Try again in 15 minutes." },
  });
  app.post("/api/auth/forgot", limit, async (req, res) => {
    if (!send)
      fail(
        503,
        "Email recovery is unavailable. Contact the site administrator.",
      );
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    if (!emailPattern.test(email)) fail(400, "Enter a valid email address");
    const token = randomBytes(32).toString("hex");
    const [account] = await query(
      `update users set reset_hash=$2,reset_until=now()+interval '15 minutes',reset_sent=now()
 where email=$1 and (reset_sent is null or reset_sent<now()-interval '1 minute') returning id`,
      [email, digest(token)],
    );
    res.json({
      message:
        "If the account exists, a reset link will arrive shortly. Check your spam folder.",
    });
    if (account)
      deliver({
        to: email,
        subject: "Reset your EventSphere password",
        text:
          "Open this single-use link within 15 minutes to choose a new password.\n\n" +
          publicOrigin() +
          "/#/reset/" +
          token +
          "\n\nIf you did not request a reset, ignore this message.",
      });
  });
  app.post("/api/auth/reset", limit, async (req, res) => {
    const { token, password } = req.body || {};
    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password) > 72
    )
      fail(400, "Check the reset link and password (8–72 bytes).");
    const [row] = await query(
      `update users set password=$2,reset_until=null,reset_hash=null,session_version=session_version+1
 where reset_hash=$1 and reset_until>now() returning id`,
      [digest(token), await bcrypt.hash(password, 10)],
    );
    if (!row) fail(400, "This link has expired or has already been used.");
    res.json({ message: "Password updated. Please sign in again." });
  });
  function deliver(mail) {
    Promise.resolve()
      .then(() => send(mail))
      .catch(() =>
        console.warn("Email delivery failed. Check the SMTP configuration."),
      );
  }
  function profile(route) {
    const fields = "email,admin,display_name as name,city";
    route(
      "get",
      "profile",
      false,
      async (_, b, user) =>
        (
          await query("select " + fields + " from users where id=$1", [user])
        )[0],
    );
    route("put", "profile", false, async (_, { name, city }, user) => {
      if (
        [name, city].some(
          (v) => typeof v !== "string" || v.length > 80 || /[\r\n]/.test(v),
        )
      )
        fail(400, "Enter a name and city up to 80 characters each");
      return (
        await query(
          "update users set display_name=$1,city=$2 where id=$3 returning " +
            fields,
          [name.trim(), city.trim(), user],
        )
      )[0];
    });
  }
  async function confirmation(booking) {
    if (!send || !booking) return;
    try {
      const [row] = await query(
        "select b.*,u.email,e.name,e.venue,e.starts from bookings b join events e on e.id=b.event join users u on u.id=b.owner where b.id=$1",
        [booking.id],
      );
      if (!row || !emailPattern.test(row.email)) return;
      const content = await ticketPdf(row);
      deliver({
        to: row.email,
        subject: "EventSphere booking #" + row.id + " confirmed",
        text: [
          row.name,
          row.venue,
          new Date(row.starts).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }) + " IST",
          row.tickets +
            " ticket(s) · INR " +
            (Number(row.total) / 100).toFixed(2),
          "Your group ticket is attached. Keep the QR code private.",
        ].join("\n"),
        attachments: [
          {
            filename: "EventSphere-" + row.id + ".pdf",
            content,
            contentType: "application/pdf",
          },
        ],
      });
    } catch {
      console.warn(
        "Ticket email preparation failed. Ticket remains available in My bookings.",
      );
    }
  }
  return { profile, confirmation };
}
