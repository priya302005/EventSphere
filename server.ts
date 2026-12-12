import express from "express";
import { create } from "./api.ts";
const { app, db } = await create(process.env.DATABASE_URL || "./data");
if (process.env.ADMIN_EMAIL)
  await db.query("update users set admin=true where email=$1", [
    process.env.ADMIN_EMAIL.trim().toLowerCase(),
  ]);
await db.query("create table if not exists seed_log(id int primary key)");
if (
  process.env.SEED !== "false" &&
  !(await db.query("select * from seed_log")).rows.length
) {
  const events = [
    ["Sunset Sounds", "Music", "Jio World Garden, Mumbai", 1499],
    ["Laugh Out Loud", "Comedy", "The Habitat, Mumbai", 599],
    [
      "Premier Cricket League",
      "Sports",
      "M. Chinnaswamy Stadium, Bengaluru",
      999,
    ],
    ["The Last Act", "Theatre", "Prithvi Theatre, Mumbai", 750],
    ["Future by Design", "Conference", "India Habitat Centre, Delhi", 1299],
    ["Neon Nights", "Music", "Palace Grounds, Bengaluru", 1999],
    ["Indie Under the Stars", "Music", "Phoenix Marketcity, Pune", 899],
    ["Bass District", "Music", "Jawaharlal Nehru Stadium, Delhi", 1199],
  ];
  for (const [i, [name, category, venue, price]] of events.entries()) {
    const starts = new Date();
    starts.setUTCDate(starts.getUTCDate() + [3, 5, 7, 8, 10, 12, 15, 18][i]);
    starts.setUTCHours(13 + (i % 3), 30, 0, 0);
    await db.query(
      "insert into events(code,name,category,venue,price,starts,seats) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing",
      [
        "ES" + i,
        name,
        category,
        venue,
        Number(price) * 100,
        starts,
        i === 4 ? 0 : 120 + i * 12,
      ],
    );
  }
  await db.query("insert into seed_log values(1)");
}
app.use(express.static("dist"));
app.listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1", () =>
  console.log("http://127.0.0.1:3000"),
);
