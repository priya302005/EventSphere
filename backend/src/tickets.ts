import PDFDocument from "pdfkit";
import QRCode from "qrcode";

export async function installTickets(app, query, fail) {
  await query(
    "alter table bookings add column if not exists ticket_key uuid default gen_random_uuid() not null unique",
  );
  await query(
    "alter table bookings add column if not exists checked_in timestamptz,add column if not exists admitted_by integer references users",
  );
  app.get("/ticket/:key", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const key = req.params.key;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key))
      fail(404, "Unknown ticket");
    const [row] = await query(
      `select b.checked_in,b.id,b.status,b.tickets,e.name,e.starts,e.venue,
 (b.checked_in is null and b.status='confirmed' and e.starts>now()) as valid from bookings b join events e on b.event=e.id where b.ticket_key=$1`,
      [key],
    );
    if (!row) fail(404, "Unknown ticket");
    res.json(row);
  });
  // Mount the owner-only download routes after the authentication middleware.
  return () => {
    for (const extension of ["pdf", "png"])
      app.get("/api/bookings/:id/ticket." + extension, async (req, res) => {
        const [row] = await query(
          `select b.*,e.name,e.starts,e.venue,e.starts>now() as upcoming from bookings b join events e on b.event=e.id where b.id=$1 and b.owner=$2`,
          [req.params.id, res.locals.user.id],
        );
        if (!row) fail(404, "Booking not found");
        if (row.checked_in || row.status !== "confirmed" || !row.upcoming)
          fail(409, "Ticket no longer valid");
        res.set("Cache-Control", "private, no-store");
        if (extension === "png") return res.type("png").send(await qr(row));
        res.attachment("EventSphere-" + row.id + ".pdf");
        res.send(await ticketPdf(row));
      });
  };
}
export const publicOrigin = () =>
  new URL(
    process.env.PUBLIC_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
  ).origin;
function qr(row) {
  return QRCode.toBuffer(publicOrigin() + "/#/verify/" + row.ticket_key, {
    scale: 10,
    margin: 4,
    errorCorrectionLevel: "M",
  });
}
export async function ticketPdf(row) {
  const code = await qr(row);
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: [420, 640],
      margin: 0,
      info: { Title: "EventSphere ticket " + row.id },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc
      .rect(0, 0, 420, 640)
      .fill("#f5f3ff")
      .roundedRect(18, 18, 384, 604, 18)
      .fill("white");
    doc.roundedRect(18, 18, 384, 154, 18).fill("#422199");
    function line(value, x, y, size, color, width = 330, align = "left") {
      doc
        .font("Helvetica-Bold")
        .fontSize(size)
        .fillColor(color)
        .text(value, x, y, { width, align });
    }
    const ink = "#1e1834",
      purple = "#6137ce";
    line("EventSphere", 42, 40, 17, "white");
    line("PASS  /  " + row.id, 204, 43, 11, "#ded5ff", 172, "right");
    function fit(value, y, height, size, color) {
      doc.fontSize(size);
      while (size > 8 && doc.heightOfString(value, { width: 332 }) > height)
        doc.fontSize(--size);
      line(value, 42, y, size, color, 332);
    }
    fit(row.name, 82, 82, 26, "white");
    line("DATE & TIME  /  IST", 42, 193, 10, purple);
    line(
      new Date(row.starts).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      }),
      42,
      209,
      15,
      ink,
    );
    line("VENUE", 42, 242, 10, purple);
    fit(row.venue, 258, 47, 15, ink);
    line("ADMIT", 42, 314, 10, purple);
    line(String(row.tickets), 42, 330, 16, ink);
    line("BOOKING TOTAL", 164, 314, 10, purple);
    line(
      "INR " +
        (Number(row.total) / 100).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
        }),
      164,
      330,
      14,
      ink,
      222,
    );
    doc.moveTo(36, 368).lineTo(384, 368).dash(4).stroke("#b2a4d8");
    doc.image(code, 112, 374, { width: 196 });
    line("Scan to verify admission", 36, 570, 13, ink, 348, "center");
    line(
      "Valid until event start unless cancelled",
      36,
      591,
      10,
      purple,
      348,
      "center",
    );
    doc.end();
  });
}
