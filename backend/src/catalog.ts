const programs = [
  [
    "Music",
    "Indie bands and acoustic sets",
    "City Lights|Coastal Chords|Vinyl Sessions|Monsoon Radio|Golden Hour|Midnight Strings|The Sound Yard",
  ],
  [
    "Comedy",
    "A stand-up showcase with local comics",
    "No Filter Friday|The Punchline Club|Crowd Work Live|Late Checkout|The Funny Side|Unscripted India|Mic Check",
  ],
  [
    "Sports",
    "A live tournament featuring regional teams",
    "City Badminton Open|Court Kings|Street Football Cup|Weekend Cricket Clash|Kabaddi All Stars|Basketball Classic|Volley League",
  ],
  [
    "Theatre",
    "An original stage production followed by a cast conversation",
    "Letters Home|The Third Door|Platform Seven|After the Rain|An Empty Chair|The Paper Moon|A Quiet Storm",
  ],
  [
    "Conference",
    "Practitioner talks, workshops and networking",
    "Build India Summit|Product Forum|Cloud Connect|Design Assembly|Open Source Day|Founders Circle|AI in Practice",
  ],
  [
    "Music",
    "An evening of electronic music and live visuals",
    "Night Shift|Signal Festival|Chromatic Waves|Echo Park Live|Afterglow|Electric Garden|Pulse Arena",
  ],
];
const cities = [
  "Mumbai",
  "Bengaluru",
  "Delhi",
  "Pune",
  "Chennai",
  "Hyderabad",
  "Kolkata",
];
const venues = [
  "Riverfront Stage",
  "The Comedy Room",
  "City Sports Arena",
  "Civic Theatre",
  "Innovation Centre",
  "Festival Grounds",
];
export async function seed(db) {
  await db.query("create table if not exists seed_log(id int primary key)");
  const done = new Set(
    (await db.query("select id from seed_log")).rows.map((r) => r.id),
  );
  const original = [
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
  const entries = programs.flatMap(([category, description, titles], group) =>
    titles
      .split("|")
      .map((name, city) => [
        name,
        category,
        venues[group] + ", " + cities[(city + group) % 7],
        299 + ((city + 3 * group) % 9) * 150,
        description + ".",
      ]),
  );
  for (const [i, [name, category, venue, price, description]] of [
    ...original,
    ...entries,
  ].entries()) {
    if (done.has(i < 8 ? 1 : 2)) continue;
    const starts = new Date();
    starts.setUTCDate(
      starts.getUTCDate() + ([3, 5, 7, 8, 10, 12, 15, 18][i] ?? i + 11),
    );
    starts.setUTCHours(13 + (i % 3), 30, 0, 0);
    await db.query(
      "insert into events(code,name,category,venue,price,starts,seats,description) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing",
      [
        "ES" + i,
        name,
        category,
        venue,
        Number(price) * 100,
        starts,
        i % 11 === 4 ? 0 : 120 + i * 3,
        description ?? null,
      ],
    );
  }
  await db.query("insert into seed_log values(1),(2) on conflict do nothing");
}
