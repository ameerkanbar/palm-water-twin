// Runs the migrations in a real Postgres (PGlite + PostGIS) and checks every
// access rule with the roles Supabase uses. Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const repo = process.argv[2] ?? process.cwd();
const db = await PGlite.create({ extensions: { postgis } });
let passed = 0;
const failed = [];

const q = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, fn) {
  if (user === "anon") {
    await db.exec("set role anon; set request.jwt.claim.sub = ''");
  } else {
    await db.exec(`set request.jwt.claim.sub = '${user}'; set role authenticated`);
  }
  try {
    return await fn();
  } finally {
    await db.exec("reset role; set request.jwt.claim.sub = ''");
  }
}
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed.push(`${name} ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + detail}`);
}
async function ok(name, user, sql, params, test = () => true) {
  try {
    const rows = await as(user, () => q(sql, params));
    check(name, test(rows), JSON.stringify(rows).slice(0, 200));
    return rows;
  } catch (e) {
    check(name, false, e.message);
    return null;
  }
}
async function fails(name, user, sql, params, pattern) {
  try {
    const rows = await as(user, () => q(sql, params));
    check(name, false, "no error, got " + JSON.stringify(rows).slice(0, 150));
  } catch (e) {
    check(name, !pattern || pattern.test(e.message), e.message);
  }
}

await db.exec(readFileSync(new URL("./supabase-stub.sql", import.meta.url), "utf8"));
const dir = join(repo, "supabase/migrations");
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(dir, f), "utf8"));
}
await db.exec(readFileSync(new URL("./sample-zone.sql", import.meta.url), "utf8"));
check("migrations and seed apply", true);

const A = "aaaaaaaa-0000-0000-0000-000000000001"; // owner
const B = "bbbbbbbb-0000-0000-0000-000000000002"; // another owner
const T = "cccccccc-0000-0000-0000-000000000003"; // super admin
const R = "ffffffff-0000-0000-0000-000000000006"; // admin: reviews requests only
const J = "dddddddd-0000-0000-0000-000000000004"; // daily job
const W = "eeeeeeee-0000-0000-0000-000000000005"; // worker
for (const [id, email] of [[A, "a@test.local"], [B, "b@test.local"], [T, "t@test.local"], [J, "job@test.local"], [W, "w@test.local"], [R, "r@test.local"]]) {
  await q("insert into auth.users (id, email) values ($1, $2)", [id, email]);
}
await q("insert into public.team_members (user_id, role) values ($1, 'super_admin'), ($2, 'job'), ($3, 'admin')", [T, J, R]);
check("profiles made for new accounts", (await q("select count(*)::int as n from public.profiles"))[0].n === 6);
const plot = async (n) => (await q("select id from public.plots where number = $1", [n]))[0].id;
const P24 = await plot(24), P23 = await plot(23);
const status = async (id) => (await q("select status from public.plots where id = $1", [id]))[0].status;

// Visitors
await ok("visitor sees 24 numbered plots", "anon",
  "select code, status, area_m2 from public.plot_map order by number", [],
  (r) => r.length === 24 && r[0].code === "LW1-001" && r[23].code === "LW1-024" && r.every((p) => p.status === "available"));
await ok("plot area is about 1.8 ha", "anon", "select area_m2 from public.plot_map where number = 1", [],
  (r) => r[0].area_m2 > 17000 && r[0].area_m2 < 19000);
await fails("visitor cannot read requests", "anon", "select * from public.plot_requests", [], /permission denied/);
await fails("visitor cannot request a plot", "anon",
  "insert into public.plot_requests (plot_id, full_name, registry_number, document_path) values ($1, 'X', '1', 'x/y.pdf')", [P24], /permission denied/);
await fails("visitor cannot call team functions", "anon", "select public.decide_plot_request($1, true)", [P24], /permission denied/);
await ok("visitor sees the zone", "anon", "select code from public.zones", [], (r) => r.length === 1);

// Documents
await ok("owner uploads into own folder", A,
  "insert into storage.objects (bucket_id, name) values ('ownership-documents', $1) returning name", [`${A}/deed-1.pdf`]);
await fails("owner cannot upload into another folder", A,
  "insert into storage.objects (bucket_id, name) values ('ownership-documents', $1)", [`${B}/fake.pdf`], /row-level security/);
await ok("owner uploads second document", A,
  "insert into storage.objects (bucket_id, name) values ('ownership-documents', $1) returning name", [`${A}/deed-2.pdf`]);
await ok("B uploads own document", B,
  "insert into storage.objects (bucket_id, name) values ('ownership-documents', $1) returning name", [`${B}/deed.pdf`]);
await ok("B cannot see A's documents", B,
  "select name from storage.objects where name like $1", [`${A}/%`], (r) => r.length === 0);
await ok("super admin sees all documents", T, "select name from storage.objects", [], (r) => r.length === 3);
await ok("admin sees all documents", R, "select name from storage.objects", [], (r) => r.length === 3);

// Requests
const insertRequest = "insert into public.plot_requests (plot_id, full_name, registry_number, document_path) values ($1, $2, $3, $4) returning id, status";
await fails("request needs an uploaded document", A, insertRequest, [P24, "Salem Ahmed", "4471", `${A}/missing.pdf`], /row-level security/);
await fails("request cannot use someone else's document", A, insertRequest, [P24, "Salem Ahmed", "4471", `${B}/deed.pdf`], /row-level security/);
const r1 = await ok("owner requests plot 24", A, insertRequest, [P24, "Salem Ahmed", "4471", `${A}/deed-1.pdf`], (r) => r[0].status === "pending");
check("plot 24 turns yellow (pending)", (await status(P24)) === "pending");
await fails("someone else cannot request a pending plot", B, insertRequest, [P24, "Other", "9", `${B}/deed.pdf`], /row-level security/);
await fails("cannot set own status to approved", A,
  "insert into public.plot_requests (plot_id, full_name, registry_number, document_path, status) values ($1, 'X', '1', $2, 'approved')",
  [P23, `${A}/deed-2.pdf`], /permission denied/);
await ok("B cannot see A's request", B, "select id from public.plot_requests", [], (r) => r.length === 0);
await ok("A sees own request", A, "select status from public.request_list", [], (r) => r.length === 1 && r[0].status === "pending");
await fails("owner cannot approve own request", A, "select public.decide_plot_request($1, true)", [r1[0].id], /Only an admin/);
await fails("owner cannot edit requests directly", A, "update public.plot_requests set status = 'approved'", [], /permission denied/);
await ok("team sees request with email and plot code", T,
  "select plot_code, email, registry_number from public.request_list", [],
  (r) => r.length === 1 && r[0].plot_code === "LW1-024" && r[0].email === "a@test.local");
await fails("turning down needs a reason", T, "select public.decide_plot_request($1, false, '  ')", [r1[0].id], /reason/);
await ok("team turns down with a reason", T, "select status from public.decide_plot_request($1, false, 'Document unclear')", [r1[0].id],
  (r) => r[0].status === "rejected");
check("plot 24 is available again", (await status(P24)) === "available");
await ok("owner reads the reason", A, "select decision_reason from public.plot_requests where id = $1", [r1[0].id],
  (r) => r[0].decision_reason === "Document unclear");
await fails("a decided request cannot be decided again", T, "select public.decide_plot_request($1, true)", [r1[0].id], /no longer waiting/);
const r2 = await ok("owner requests plot 24 again", A, insertRequest, [P24, "Salem Ahmed", "4471", `${A}/deed-2.pdf`]);
await ok("team confirms", T, "select status from public.decide_plot_request($1, true)", [r2[0].id], (r) => r[0].status === "approved");
check("plot 24 turns grey (taken)", (await status(P24)) === "taken");
await ok("plot 24 joins owner's plots", A, "select code, role from public.my_plots", [],
  (r) => r.length === 1 && r[0].code === "LW1-024" && r[0].role === "owner");
await ok("B has no plots", B, "select * from public.my_plots", [], (r) => r.length === 0);
await ok("visitor sees plot 24 as taken, without the owner", "anon",
  "select * from public.plot_map where number = 24", [], (r) => r[0].status === "taken" && !("user_id" in r[0]));
await fails("visitor cannot read members", "anon", "select * from public.plot_members", [], /permission denied/);

// Withdraw and the waiting limit
const r3 = await ok("owner requests plot 23", A, insertRequest, [P23, "Salem Ahmed", "4472", `${A}/deed-2.pdf`]);
await fails("B cannot withdraw A's request", B, "select public.withdraw_plot_request($1)", [r3[0].id], /No request of yours/);
await ok("owner withdraws", A, "select status from public.withdraw_plot_request($1)", [r3[0].id], (r) => r[0].status === "withdrawn");
check("plot 23 is available after withdrawing", (await status(P23)) === "available");
for (const n of [1, 2, 3, 4, 5]) {
  const id = await plot(n);
  await as(A, () => q(insertRequest, [id, "Salem Ahmed", String(n), `${A}/deed-2.pdf`]));
}
await fails("sixth waiting request is refused", A, insertRequest, [await plot(6), "Salem Ahmed", "6", `${A}/deed-2.pdf`], /5 requests waiting/);

// Plot details and water data
await ok("owner saves plot details", A,
  "insert into public.plot_details (plot_id, palm_count, irrigation_type, current_litres_per_palm_day) values ($1, 130, 'drip', 330) returning palm_count", [P24]);
await fails("B cannot add details to A's plot", B,
  "insert into public.plot_details (plot_id, palm_count) values ($1, 5)", [P23], /row-level security/);
await ok("B cannot read A's details", B, "select * from public.plot_details", [], (r) => r.length === 0);
await ok("job sees confirmed plots with details", J, "select id, palm_count, area_m2 from public.job_plots", [],
  (r) => r.length === 1 && r[0].palm_count === 130);
await ok("job sees the zone centre", J, "select latitude, longitude from public.zone_centres", [],
  (r) => Math.abs(r[0].latitude - 23.1667) < 0.01 && Math.abs(r[0].longitude - 53.7193) < 0.01);
const zone = (await q("select id from public.zones where code = 'LW1'"))[0].id;
await ok("job saves weather", J, "insert into public.weather_daily (zone_id, day, et0_mm) values ($1, current_date, 4.16) returning day", [zone]);
await ok("job saves a satellite reading", J,
  "insert into public.satellite_readings (plot_id, scene_id, scene_date, ndvi, ndmi, mndwi) values ($1, 'S2A_TEST', current_date, 0.55, 0.2, -0.3) returning scene_id", [P24]);
await ok("job saves water needs", J,
  "insert into public.water_needs (plot_id, day, et0_mm, litres_per_palm) values ($1, private.uae_today(), 4.16, 253) returning litres_per_palm", [P24]);
const al = await ok("job raises an alert", J,
  "insert into public.alerts (plot_id, kind, scene_id, scene_date) values ($1, 'over_watering', 'S2A_TEST', current_date) returning id", [P24]);
await fails("owner cannot write water needs", A,
  "insert into public.water_needs (plot_id, day, et0_mm, litres_per_palm) values ($1, current_date + 1, 4, 200)", [P24], /row-level security/);
await ok("job cannot read requests", J, "select * from public.plot_requests", [], (r) => r.length === 0);
await ok("job cannot read documents", J, "select * from storage.objects", [], (r) => r.length === 0);
await ok("owner reads water needs and alerts", A,
  "select (select count(*) from public.water_needs)::int as needs, (select count(*) from public.alerts)::int as alerts", [],
  (r) => r[0].needs === 1 && r[0].alerts === 1);
await fails("B cannot mark A's alert seen", B, "select public.mark_alert_seen($1)", [al[0].id], /Alert not found/);
await ok("owner marks alert seen", A, "select public.mark_alert_seen($1)", [al[0].id]);
await ok("alert has seen time", A, "select seen_at from public.alerts", [], (r) => r[0].seen_at !== null);

// Done button
const logSql = "insert into public.water_logs (plot_id, litres_per_palm) values ($1, 253) returning day";
await ok("owner presses Done", A, logSql, [P24]);
await fails("Done twice the same day is refused", A, logSql, [P24], /duplicate key/);
await fails("B cannot press Done on A's plot", B, logSql, [P24], /row-level security/);
await fails("Done cannot be back-dated", A,
  "insert into public.water_logs (plot_id, day) values ($1, private.uae_today() - 3)", [P24], /row-level security/);
await ok("owner can undo today's Done", A, "delete from public.water_logs where plot_id = $1 returning id", [P24], (r) => r.length === 1);

// Workers
await fails("B cannot add workers to A's plot", B, "select public.add_plot_worker($1, 'w@test.local')", [P24], /Only the plot owner/);
await fails("adding an unknown email explains what to do", A, "select public.add_plot_worker($1, 'nobody@test.local')", [P24], /sign up first/);
await ok("owner adds a worker", A, "select public.add_plot_worker($1, ' W@test.local ')", [P24]);
await ok("worker sees the plot", W, "select code, role from public.my_plots", [], (r) => r.length === 1 && r[0].role === "worker");
await ok("worker presses Done", W, logSql, [P24]);
await ok("anyone sees the water saved so far, as totals only", "anon", "select * from public.water_impact()", [],
  (r) => r.length === 1 && r[0].plots === 1 && r[0].palms === 130 && r[0].waterings === 1 &&
    Number(r[0].litres_before) === 42900 && Number(r[0].litres_given) === 32890);
await ok("worker's update changes nothing", W, "update public.plot_details set palm_count = 1 where plot_id = $1 returning plot_id", [P24], (r) => r.length === 0);
await ok("owner lists people on the plot", A, "select email, role from public.plot_people($1)", [P24], (r) => r.length === 2);
await ok("B gets no people list", B, "select * from public.plot_people($1)", [P24], (r) => r.length === 0);
await ok("owner removes the worker", A, "select public.remove_plot_worker($1, $2)", [P24, W]);
await ok("removed worker loses the plot", W, "select * from public.my_plots", [], (r) => r.length === 0);

// Team plot tools
const square = (w, s, e, n) => JSON.stringify({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
await fails("owner cannot draw plots", A, "select public.create_plot($1, $2)", [zone, square(53.72, 23.15, 53.721, 23.151)], /Only a super admin/);
await fails("overlapping plot is refused", T, "select public.create_plot($1, $2)", [zone, square(53.7131, 23.1691, 53.7140, 23.1699)], /overlaps/);
await fails("tiny plot is refused", T, "select public.create_plot($1, $2)", [zone, square(53.7300, 23.1500, 53.73001, 23.15001)], /smaller than/);
await fails("self-crossing plot is refused", T, "select public.create_plot($1, $2)",
  [zone, JSON.stringify({ type: "Polygon", coordinates: [[[53.73, 23.15], [53.732, 23.152], [53.732, 23.15], [53.73, 23.152], [53.73, 23.15]]] })], /crosses itself/);
await fails("plot outside the UAE is refused", T, "select public.create_plot($1, $2)", [zone, square(10, 10, 10.01, 10.01)], /in the UAE/);
const made = await ok("team draws a new plot", T, "select public.create_plot($1, $2) as id",
  [zone, square(53.7200, 23.1600, 53.7215, 23.1610)]);
check("new plot gets the next number (25)", made && (await q("select number from public.plots where id = $1", [made[0].id]))[0].number === 25);
await fails("renumbering is locked once requests exist", T, "select public.renumber_zone($1)", [zone], /stay fixed/);
await fails("a requested plot cannot be removed", T, "select public.delete_plot($1)", [P24], /has requests/);
await ok("team adds a second zone", T, "insert into public.zones (code, name_en, name_ar) values ('LW2', 'Zone two', 'المنطقة 2') returning id");
const zone2 = (await q("select id from public.zones where code = 'LW2'"))[0].id;
for (const [w, s] of [[53.80, 23.10], [53.70, 23.10], [53.75, 23.12]]) {
  await as(T, () => q("select public.create_plot($1, $2)", [zone2, square(w, s, w + 0.001, s + 0.001)]));
}
await ok("renumber orders north to south, west to east", T, "select public.renumber_zone($1) as n", [zone2], (r) => r[0].n === 3);
await ok("numbers follow the map", T,
  "select number, round(extensions.st_x(extensions.st_centroid(shape::extensions.geometry))::numeric, 4) as x from public.plots where zone_id = $1 order by number", [zone2],
  (r) => r[0].x > 53.75 && r[0].x < 53.76 && r[1].x < r[2].x);
const free = (await q("select id from public.plots where zone_id = $1 order by number limit 1", [zone2]))[0].id;
await ok("team removes an unrequested plot", T, "select public.delete_plot($1)", [free]);

// Roles: an admin reviews requests and nothing else; a super admin runs everything.
for (const row of await as(A, () => q("select id from public.plot_requests where status = 'pending'"))) {
  await as(A, () => q("select public.withdraw_plot_request($1)", [row.id]));
}
const r9 = await ok("owner requests plot 9", A, insertRequest, [await plot(9), "Salem Ahmed", "9", `${A}/deed-2.pdf`]);
await ok("admin sees the request with the email", R, "select email from public.request_list where id = $1", [r9[0].id], (r) => r[0]?.email === "a@test.local");
await ok("admin turns it down", R, "select status from public.decide_plot_request($1, false, 'Test')", [r9[0].id], (r) => r[0].status === "rejected");
const r9b = await ok("owner asks again", A, insertRequest, [await plot(9), "Salem Ahmed", "9", `${A}/deed-2.pdf`]);
await ok("admin confirms", R, "select status from public.decide_plot_request($1, true)", [r9b[0].id], (r) => r[0].status === "approved");
await fails("admin cannot revoke", R, "select public.revoke_plot($1, 'x')", [r9b[0].id], /super admin/);
await fails("admin cannot draw plots", R, "select public.create_plot($1, $2)", [zone, square(53.74, 23.15, 53.741, 23.151)], /super admin/);
await fails("admin cannot number plots", R, "select public.renumber_zone($1)", [zone], /super admin/);
await fails("admin cannot add zones", R, "insert into public.zones (code, name_en, name_ar) values ('RZ', 'x', 'x')", [], /row-level security/);
await ok("admin cannot read water data", R,
  "select (select count(*) from public.plot_details)::int as d, (select count(*) from public.water_needs)::int as n, (select count(*) from public.plot_members)::int as m", [],
  (r) => r[0].d === 0 && r[0].n === 0 && r[0].m === 0);
await ok("admin sees only own team row", R, "select role from public.team_list", [], (r) => r.length === 1 && r[0].role === "admin");
await fails("admin cannot manage the team", R, "select public.set_team_role('b@test.local', 'admin')", [], /super admin/);
await ok("super admin sees the whole team with emails", T, "select email, role from public.team_list order by email", [],
  (r) => r.length === 3 && r.some((m) => m.email === "r@test.local" && m.role === "admin"));
await ok("super admin makes B an admin", T, "select public.set_team_role(' B@test.local ', 'admin')");
await ok("B now reviews requests", B, "select count(*)::int as n from public.request_list", [], (r) => r[0].n > 1);
await ok("super admin removes B from the team", T, "select public.remove_team_member($1)", [B]);
await ok("B is a normal user again", B, "select count(*)::int as n from public.request_list", [], (r) => r[0].n === 0);
await fails("unknown emails cannot join the team", T, "select public.set_team_role('nobody@test.local', 'admin')", [], /create an account/);
await fails("the last super admin cannot step down", T, "select public.set_team_role('t@test.local', 'admin')", [], /at least one super admin/);
await fails("the last super admin cannot be removed", T, "select public.remove_team_member($1)", [T], /at least one super admin/);
await fails("the job account cannot be changed", T, "select public.set_team_role('job@test.local', 'admin')", [], /daily job/);
await ok("super admin sees every confirmed plot with its owner", T, "select code, owner_email from public.plot_overview order by code", [],
  (r) => r.some((p) => p.code === "LW1-009" && p.owner_email === "a@test.local"));
await ok("admin gets no plot overview", R, "select * from public.plot_overview", [], (r) => r.length === 0);
await ok("owner sees only own plots in the overview", B, "select * from public.plot_overview", [], (r) => r.length === 0);

// Revoke
await ok("team revokes plot 24", T, "select status from public.revoke_plot($1, 'Wrong document')", [r2[0].id], (r) => r[0].status === "revoked");
check("plot 24 is available after revoking", (await status(P24)) === "available");
await ok("former owner loses access to its data", A,
  "select (select count(*) from public.my_plots where plot_id = $1)::int as plots, (select count(*) from public.water_needs where plot_id = $1)::int as needs", [P24],
  (r) => r[0].plots === 0 && r[0].needs === 0);

// Profiles
await ok("user updates own name", A, "update public.profiles set full_name = 'Salem' where id = $1 returning full_name", [A]);
await fails("user cannot change own email field", A, "update public.profiles set email = 'x@y.z' where id = $1", [A], /permission denied/);
await ok("user cannot see other profiles", A, "select id from public.profiles", [], (r) => r.length === 1);
await ok("user sees own team role only", A, "select * from public.team_members", [], (r) => r.length === 0);
await ok("super admin sees the team", T, "select * from public.team_members", [], (r) => r.length === 3);

// Land requests: an owner draws land that is not on the map; a super admin adds it as their plot
const land = square(53.7600, 23.1500, 53.7610, 23.1510);
const submitLand = "select public.submit_land_request($1, 'Salem Ahmed', 'L-77', $2, 'Next to the Moreeb road') as id";
await ok("owner uploads a land document", A,
  "insert into storage.objects (bucket_id, name) values ('ownership-documents', $1) returning name", [`${A}/land-1.pdf`]);
await fails("land request needs an uploaded document", A, submitLand, [land, `${A}/missing.pdf`], /Upload the ownership document/);
await fails("land request cannot use someone else's document", A, submitLand, [land, `${B}/deed.pdf`], /Upload the ownership document/);
await fails("land on top of a plot is refused", A, submitLand, [square(53.7131, 23.1691, 53.7140, 23.1699), `${A}/land-1.pdf`], /overlaps a plot/);
await fails("visitors cannot send land requests", "anon", submitLand, [land, `${A}/land-1.pdf`], /permission denied/);
await fails("owners cannot write land requests directly", A,
  "insert into public.land_requests (shape, full_name, registry_number, document_path) values ('SRID=4326;POLYGON((53.76 23.15,53.761 23.15,53.761 23.151,53.76 23.15))', 'X', '1', 'x/y.pdf')", [], /permission denied/);
const land1 = (await ok("owner sends a land request", A, submitLand, [land, `${A}/land-1.pdf`]))[0].id;
await ok("owner sees own land request", A, "select status, area_m2 from public.land_request_list", [],
  (r) => r.length === 1 && r[0].status === "pending" && r[0].area_m2 > 11000 && r[0].area_m2 < 12500);
await ok("others cannot see it", B, "select * from public.land_request_list", [], (r) => r.length === 0);
await ok("admins do not handle land requests", R, "select * from public.land_request_list", [], (r) => r.length === 0);
await ok("super admin sees it with email, outline and nearest zone", T,
  "select email, note, geojson, nearest_zone_id from public.land_request_list", [],
  (r) => r.length === 1 && r[0].email === "a@test.local" && r[0].geojson.type === "Polygon" && r[0].nearest_zone_id === zone);
await fails("owner cannot decide own land request", A, "select public.decide_land_request($1, true, $2)", [land1, zone], /Only a super admin/);
await fails("admin cannot decide land requests", R, "select public.decide_land_request($1, true, $2)", [land1, zone], /Only a super admin/);
await fails("turning land down needs a reason", T, "select public.decide_land_request($1, false)", [land1], /reason/);
await ok("super admin turns land down with a reason", T,
  "select status from public.decide_land_request($1, false, null, 'Outline is off')", [land1], (r) => r[0].status === "rejected");
await ok("owner reads the reason", A, "select decision_reason from public.land_requests where id = $1", [land1],
  (r) => r[0].decision_reason === "Outline is off");
const land2 = (await ok("owner sends it again", A, submitLand, [land, `${A}/land-1.pdf`]))[0].id;
await fails("approving needs a zone", T, "select public.decide_land_request($1, true)", [land2], /Choose the zone/);
const editShape = "select round(area_m2)::int as area from public.update_land_request_shape($1, $2) u join public.land_request_list l on l.id = u.id";
await fails("owner cannot change the outline", A, "select public.update_land_request_shape($1, $2)", [land2, square(53.7600, 23.1500, 53.7605, 23.1510)], /Only a super admin/);
await fails("admin cannot change the outline", R, "select public.update_land_request_shape($1, $2)", [land2, square(53.7600, 23.1500, 53.7605, 23.1510)], /Only a super admin/);
await fails("a corrected outline cannot cover a plot", T, "select public.update_land_request_shape($1, $2)", [land2, square(53.7131, 23.1691, 53.7140, 23.1699)], /overlaps a plot/);
await fails("a corrected outline must be a real shape", T, "select public.update_land_request_shape($1, $2)", [land2, square(53.7600, 23.1500, 53.76001, 23.15001)], /smaller than/);
await ok("super admin corrects the outline", T, "select public.update_land_request_shape($1, $2)", [land2, square(53.7600, 23.1500, 53.7605, 23.1510)]);
await ok("the list shows the corrected size and keeps the owner's drawing", T,
  "select area_m2, drawn_geojson, edited_at from public.land_request_list where id = $1", [land2],
  (r) => r[0].area_m2 > 5500 && r[0].area_m2 < 6200 && r[0].drawn_geojson?.type === "Polygon" && !!r[0].edited_at);
await ok("a second correction keeps the first drawing", T, "select public.update_land_request_shape($1, $2)", [land2, square(53.7600, 23.1500, 53.7606, 23.1510)]);
await ok("the owner's drawing is still the first one", T,
  "select round(extensions.st_area(drawn_shape))::int as a from public.land_requests where id = $1", [land2], (r) => r[0].a > 11000);
const before = (await q("select max(number)::int as n from public.plots where zone_id = $1", [zone]))[0].n;
await ok("super admin adds the land to the zone", T, "select status, plot_id from public.decide_land_request($1, true, $2)", [land2, zone],
  (r) => r[0].status === "approved" && !!r[0].plot_id);
await ok("it is a new numbered plot, taken, with the corrected outline", "anon", "select number, status, area_m2 from public.plot_map where zone_id = $1 order by number desc limit 1", [zone],
  (r) => r[0].number === before + 1 && r[0].status === "taken" && r[0].area_m2 > 6500 && r[0].area_m2 < 7400);
await ok("it joins the owner's plots", A, "select pm.code, pm.role from public.my_plots pm join public.land_requests l on l.plot_id = pm.plot_id", [],
  (r) => r.length === 1 && r[0].role === "owner");
await ok("its confirmed request carries the owner's details", T,
  "select r.status, r.registry_number from public.plot_requests r join public.land_requests l on l.plot_id = r.plot_id where l.id = $1", [land2],
  (r) => r[0].status === "approved" && r[0].registry_number === "L-77");
await fails("land already on the map cannot be sent again", A, submitLand, [land, `${A}/land-1.pdf`], /overlaps a plot/);
const land3 = (await ok("owner sends other land", A, submitLand, [square(53.7700, 23.1500, 53.7710, 23.1510), `${A}/land-1.pdf`]))[0].id;
await fails("others cannot withdraw it", B, "select public.withdraw_land_request($1)", [land3], /No waiting/);
await ok("owner withdraws it", A, "select public.withdraw_land_request($1)", [land3]);
await fails("a withdrawn request cannot be decided", T, "select public.decide_land_request($1, true, $2)", [land3, zone], /no longer waiting/);

// Helpers are not part of the API
await fails("helpers cannot be called by visitors", "anon", "select private.is_team_member()", [], /permission denied/);
await fails("trigger helpers cannot be called by users", A, "select private.plot_overlaps($1, null)", [zone], /permission denied/);

console.log(`\n${passed} passed, ${failed.length} failed`);
if (failed.length) console.log(failed.join("\n"));
await db.close();
process.exit(failed.length ? 1 : 0);
