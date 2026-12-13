import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import { seed } from "./catalog.ts";
import express from "express";
import { create } from "./api.ts";
const { EMAIL_USER: user, EMAIL_PASS: pass } = process.env;
const smtp =
  user && pass
    ? nodemailer.createTransport({
        service: "gmail",
        auth: { user, pass: pass.replace(/\s/g, "") },
        disableFileAccess: true,
        disableUrlAccess: true,
      })
    : null;
const send = smtp
  ? (mail) =>
      smtp.sendMail({
        ...mail,
        from: { name: "EventSphere", address: user },
        to: { address: mail.to, name: "" },
      })
  : undefined;
const { app, db } = await create(
  process.env.DATABASE_URL || "./data",
  undefined,
  undefined,
  send,
);
if (process.env.ADMIN_EMAIL)
  await db.query("update users set admin=true where email=$1", [
    process.env.ADMIN_EMAIL.trim().toLowerCase(),
  ]);
if (process.env.SEED !== "false") await seed(db);
app.use(
  express.static(
    fileURLToPath(new URL("../../frontend/dist/", import.meta.url)),
  ),
);
app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => console.log("http://127.0.0.1:" + (process.env.PORT || 3000)),
);
