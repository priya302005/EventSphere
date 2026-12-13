import React, { useState, useEffect } from "react";
import { Clock3, Users } from "lucide-react";
import "./waitlist.css";
export function Waitlist({ rows, show, when, money }) {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!rows.length) return null;
  return (
    <div className="queue">
      <h3>My waitlist</h3>
      {rows.map((row) => {
        const seconds = Math.max(
          0,
          Math.ceil((Date.parse(row.expires) - now) / 1000),
        );
        const time =
          Math.floor(seconds / 60) +
          ":" +
          String(seconds % 60).padStart(2, "0");
        const event = { ...row, id: row.event, offer: row.id };
        return (
          <div
            key={row.id}
            className={"request " + (row.expires ? "reserved" : "")}
          >
            <div>
              <em>
                {row.expires ? (
                  <>
                    <Clock3 /> {seconds ? time + " left" : "Offer expired"}
                  </>
                ) : (
                  <>
                    <Users /> Waitlist position #{row.position}
                  </>
                )}
              </em>
              <h3>{row.name}</h3>
              <p>
                {when(row)} IST · {row.venue}
              </p>
              <b>
                {row.tickets} ticket(s) · {money(row.tickets * row.price)}
              </b>
            </div>
            <div>
              {row.expires && seconds > 0 && (
                <button
                  className="primary"
                  onClick={() => show("Book tickets", event)}
                >
                  Claim tickets
                </button>
              )}
              <button
                className="outline"
                onClick={() => show("Leave waitlist", event)}
              >
                Leave waitlist
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
