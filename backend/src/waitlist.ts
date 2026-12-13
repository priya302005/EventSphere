export async function installWaitlist(query, route, fail) {
  await query(`create table if not exists waitlist(
 id serial primary key, event integer not null references events on delete cascade,
 owner integer not null references users, tickets integer not null check(tickets>0),
 expires timestamptz, unique(event,owner))`);
  // Inventory increases from any source pass through the same locked event row.
  await query(`create or replace function offer_released_seats() returns trigger language plpgsql as $$
 declare candidate record;
 begin
 if NEW.seats>OLD.seats and NEW.starts>now() then
 for candidate in select id,tickets from waitlist where event=NEW.id and expires is null order by id for update loop
 exit when NEW.seats=0;
 if candidate.tickets<=NEW.seats then
 update waitlist set expires=least(NEW.starts,now()+interval '10 minutes') where id=candidate.id;
 NEW.seats:=NEW.seats-candidate.tickets;
 end if;
 end loop;
 end if;
 return NEW;
 end $$`);
  await query(
    "create or replace trigger offer_waitlist before update of seats on events for each row execute function offer_released_seats()",
  );
  route("post", "events/:id/waitlist", false, async (id, { tickets }, user) => {
    if (!Number.isInteger(tickets) || tickets < 1 || tickets > 2147483647)
      fail(400, "Choose a positive whole number of tickets");
    const [row] = await query(
      `with eligible as (select id from events where id=$1 and starts>now() and seats=0 for update)
 insert into waitlist(event,owner,tickets) select id,$2,$3 from eligible on conflict do nothing returning id`,
      [id, user, tickets],
    );
    return (
      row ||
      fail(409, "Already on this waitlist or the event is no longer sold out")
    );
  });
  route("get", "waitlist/me", false, (_, b, user) =>
    query(
      `
 select w.id,w.event,w.tickets,w.expires,e.name,e.starts,e.venue,e.price,
 (select count(*)+1 from waitlist p where p.event=w.event and p.id<w.id and p.expires is null)::int as position
 from waitlist w join events e on w.event=e.id where owner=$1 and e.starts>now() order by w.expires,w.id`,
      [user],
    ),
  );
  route("get", "admin/waitlist", true, () =>
    query(
      `select event,count(*) filter(where expires is null)::int as waiting,count(expires)::int as offered from waitlist group by event`,
    ),
  );
  route("delete", "waitlist/:id", false, async (id, b, user) => {
    const [row] = await query(
      `with removed as (delete from waitlist where id=$1 and owner=$2 returning *),
 released as (update events e set seats=seats+w.tickets from removed w where e.id=w.event and w.expires is not null)
 select id from removed`,
      [id, user],
    );
    return row;
  });
  return () =>
    query(`with expired as (delete from waitlist w using events e where w.event=e.id and (w.expires<=now() or e.starts<=now()) returning w.*),
 released as (select event,sum(tickets) n from expired where expires is not null group by event)
 update events e set seats=seats+r.n from released r where e.id=r.event`);
}

// A claim consumes an existing reservation, never a second batch of seats.
export function claimSource(condition: string) {
  return `delete from waitlist w using events e where w.event=$1 and w.event=e.id and w.tickets=$2 and w.owner=$4 and w.id=$5 and w.expires>now() and e.starts>now() and ${condition} returning e.id,e.price`;
}
