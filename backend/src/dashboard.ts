// One snapshot keeps each breakdown consistent with the summary, even mid-checkout.
export async function dashboard(query) {
  const [result] = await query(`
 with totals as (
   select count(*) filter (where status='confirmed') as confirmed,
          count(*) filter (where status='cancelled') as cancelled,
          coalesce(sum(tickets) filter (where status='confirmed'),0) as tickets,
          coalesce(sum(total) filter (where payment_id is not null),0) as captured
   from bookings
 ), calendar as (
   select (now() at time zone 'Asia/Kolkata')::date - n as day from generate_series(0,29) n
 ), daily as (
   select c.day,coalesce(sum(b.total),0) as amount
   from calendar c left join bookings b on (b.booked at time zone 'Asia/Kolkata')::date=c.day and b.payment_id is not null
   group by c.day
 ), ranking as (
   select e.id,e.name,e.category,e.code,sum(b.tickets) as tickets
   from bookings b join events e on e.id=b.event where b.status='confirmed'
   group by e.id order by tickets desc,e.id limit 5
 ), low as (
   select id,name,code,seats,starts from events where starts>now() and seats<=10
 )
 select json_build_object(
   'users',(select count(*) from users),'events',(select count(*) from events),
   'upcoming',(select count(*) from events where starts>now()),
   'confirmed',confirmed,'tickets',tickets,'captured',captured,'cancelled',cancelled,
   'waiting',(select count(*) from waitlist where expires is null),
   'offered',(select count(*) from waitlist where expires is not null),
   'daily',(select json_agg(daily order by day) from daily),
   'low',coalesce((select json_agg(low order by starts,id) from low),'[]'),
   'top',coalesce((select json_agg(ranking order by tickets desc,id) from ranking),'[]')
 ) as summary from totals`);
  return result.summary;
}
