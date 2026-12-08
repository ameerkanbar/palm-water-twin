// Every scenario against the real Supabase project, through the same API the
// app uses (publishable key + each person's login). Run: npm run test:api
// It withdraws, revokes and removes what it creates; see tests/README.md.
import { env } from "./env.mjs";
import { login, newClient, pdf, plotByNumber, requestPlot } from "./helpers.mjs";

let passed = 0;
const failed = [];
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed.push(`${name}: ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + detail}`);
}
const msg = (r) => r?.error?.message ?? "";

const anon = newClient();
// ADMIN is a super admin; REVIEWER has the admin role (reviews requests only).
const [a, b, w, admin, job, reviewer] = await Promise.all(["OWNER_A", "OWNER_B", "WORKER", "ADMIN", "JOB", "REVIEWER"].map(login));
// The demo plots 20 and 24 are taken; the tests use whichever other plots are free.
const P20 = await plotByNumber(anon, 20);
const P24 = await plotByNumber(anon, 24);
const free = (await anon.from("plot_map").select("*").eq("zone_code", "LW1").eq("status", "available").order("number")).data ?? [];
if (free.length < 8) throw new Error(`Need at least 8 free sample plots, found ${free.length}`);
const [P7, P8, ...spare] = free;
const statusOf = async (plot) => (await anon.from("plots").select("status").eq("id", plot.id).single()).data?.status;
const uploaded = []; // [client, path] to remove at the end

// --- Visitors
{
  const r = await anon.from("plot_map").select("code, status").eq("zone_code", "LW1");
  check("visitor sees the sample plots", (r.data?.length ?? 0) >= 20, msg(r));
  check("visitor sees plot 20 and 24 as taken", (await plotByNumber(anon, 20)).status === "taken" && P24.status === "taken");
  check("plot codes are ZONE-NNN", /^LW1-\d{3}$/.test(P7.code), P7.code);
  const req = await anon.from("plot_requests").select("*");
  check("visitor cannot read requests", !!req.error, "no error");
  const members = await anon.from("plot_members").select("*");
  check("visitor cannot see who owns plots", !!members.error, "no error");
  const up = await anon.storage.from("ownership-documents").upload(`anon/${crypto.randomUUID()}.pdf`, pdf, { contentType: "application/pdf" });
  check("visitor cannot upload documents", !!up.error, "upload worked");
  const rpc = await anon.rpc("decide_plot_request", { request_id: crypto.randomUUID(), approve: true });
  check("visitor cannot call team actions", !!rpc.error, "no error");
  const helper = await anon.rpc("is_team_member");
  check("helper functions are not in the API", !!helper.error, "helper callable");
  const weather = await anon.from("weather_daily").select("day").limit(1);
  check("weather is public", !weather.error && weather.data.length === 1, msg(weather));
}

// --- Documents
{
  const wrongFolder = await a.storage.from("ownership-documents").upload(`${b.userId}/x.pdf`, pdf, { contentType: "application/pdf" });
  check("owner cannot upload into someone else's folder", !!wrongFolder.error, "upload worked");
  const exe = await a.storage.from("ownership-documents").upload(`${a.userId}/x.exe`, Buffer.from("MZ"), { contentType: "application/x-msdownload" });
  check("bucket refuses non-document files", !!exe.error, "upload worked");
  const big = await a.storage.from("ownership-documents").upload(`${a.userId}/big.pdf`, Buffer.alloc(10 * 1024 * 1024 + 10), { contentType: "application/pdf" });
  check("bucket refuses files over 10 MB", !!big.error, "upload worked");
  const list = await a.storage.from("ownership-documents").list(b.userId);
  check("owner cannot list someone else's documents", (list.data ?? []).length === 0, JSON.stringify(list.data));
  const publicUrl = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/ownership-documents/${b.userId}/x.pdf`);
  check("documents have no public links", publicUrl.status >= 400, String(publicUrl.status));
}

// --- Request, turn down, request again, confirm
let r7;
{
  const missingDoc = await a.from("plot_requests").insert({ plot_id: P7.id, full_name: "Test A", registry_number: "1", document_path: `${a.userId}/missing.pdf` });
  check("request needs an uploaded document", !!missingDoc.error, "insert worked");
  const sent = await requestPlot(a, P7, { name: "Test A", registry: "777" });
  uploaded.push([a, sent.path]);
  check("owner requests a free plot", !sent.error, msg(sent));
  check("the plot turns yellow", (await statusOf(P7)) === "pending");
  const other = await requestPlot(b, P7, { name: "Test B", registry: "888" });
  uploaded.push([b, other.path]);
  check("second person cannot request a yellow plot", !!other.error, "request worked");
  const taken = await requestPlot(b, P20, { name: "Test B", registry: "999" });
  uploaded.push([b, taken.path]);
  check("nobody can request a grey plot", !!taken.error, "request worked");
  const seen = await b.from("request_list").select("id").eq("plot_id", P7.id);
  check("others cannot see the request", (seen.data ?? []).length === 0, JSON.stringify(seen.data));
  r7 = (await a.from("request_list").select("*").eq("plot_id", P7.id).eq("status", "pending").single()).data;
  check("owner sees own request with plot code", r7?.plot_code === P7.code, r7?.plot_code);
  const self = await a.rpc("decide_plot_request", { request_id: r7.id, approve: true });
  check("owner cannot confirm own request", !!self.error, "confirmed");
  const direct = await a.from("plot_requests").update({ status: "approved" }).eq("id", r7.id).select();
  check("owner cannot change status directly", !!direct.error || (direct.data ?? []).length === 0, JSON.stringify(direct.data));
  const signed = await admin.storage.from("ownership-documents").createSignedUrl(r7.document_path, 60);
  const fileOk = signed.data ? (await fetch(signed.data.signedUrl)).ok : false;
  check("team opens the document with a short link", fileOk, msg(signed));
  const peek = await b.storage.from("ownership-documents").createSignedUrl(r7.document_path, 60);
  check("other owners cannot open the document", !!peek.error, "link made");
  const noReason = await admin.rpc("decide_plot_request", { request_id: r7.id, approve: false, reason: " " });
  check("turning down needs a reason", !!noReason.error, "worked");
  const down = await admin.rpc("decide_plot_request", { request_id: r7.id, approve: false, reason: "Document unclear (test)" });
  check("team turns down with a reason", !down.error && down.data?.status === "rejected", msg(down));
  check("the plot is white again", (await statusOf(P7)) === "available");
  const reason = await a.from("plot_requests").select("decision_reason").eq("id", r7.id).single();
  check("owner reads the reason", reason.data?.decision_reason === "Document unclear (test)");
  const again = await requestPlot(a, P7, { name: "Test A", registry: "777" });
  uploaded.push([a, again.path]);
  check("owner can request again", !again.error, msg(again));
  r7 = (await a.from("request_list").select("*").eq("plot_id", P7.id).eq("status", "pending").single()).data;
  const ok = await admin.rpc("decide_plot_request", { request_id: r7.id, approve: true });
  check("team confirms", !ok.error && ok.data?.status === "approved", msg(ok));
  check("the plot turns grey", (await statusOf(P7)) === "taken");
  const mine = await a.from("my_plots").select("code, role").eq("plot_id", P7.id);
  check("the plot joins the owner's plots", mine.data?.[0]?.role === "owner", JSON.stringify(mine.data));
  const twice = await admin.rpc("decide_plot_request", { request_id: r7.id, approve: false, reason: "x" });
  check("a decided request cannot be decided again", !!twice.error, "decided twice");
}

// --- Withdraw and waiting limit
{
  const sent = await requestPlot(b, P8, { name: "Test B", registry: "8" });
  uploaded.push([b, sent.path]);
  const r8 = (await b.from("request_list").select("id").eq("plot_id", P8.id).eq("status", "pending").single()).data;
  const notMine = await a.rpc("withdraw_plot_request", { request_id: r8.id });
  check("cannot withdraw someone else's request", !!notMine.error, "withdrawn");
  const back = await b.rpc("withdraw_plot_request", { request_id: r8.id });
  check("owner withdraws a waiting request", back.data?.status === "withdrawn", msg(back));
  check("withdrawn plot is white again", (await statusOf(P8)) === "available");
  for (const plot of spare.slice(0, 5)) {
    const s = await requestPlot(b, plot, { name: "Test B", registry: String(plot.number) });
    uploaded.push([b, s.path]);
  }
  const sixth = await requestPlot(b, spare[5], { name: "Test B", registry: String(spare[5].number) });
  uploaded.push([b, sixth.path]);
  check("a sixth waiting request is refused", /5 requests waiting/.test(msg(sixth)), msg(sixth));
  const mineB = await b.from("request_list").select("id").eq("status", "pending");
  for (const row of mineB.data ?? []) await b.rpc("withdraw_plot_request", { request_id: row.id });
  check("all test requests withdrawn", (await b.from("request_list").select("id").eq("status", "pending")).data.length === 0);
}

// --- Plot details, water data, Done, workers
{
  const det = await a.from("plot_details").upsert({ plot_id: P7.id, palm_count: 280, irrigation_type: "flood", current_litres_per_palm_day: 300 });
  check("owner saves plot details", !det.error, msg(det));
  const bad = await a.from("plot_details").upsert({ plot_id: P7.id, palm_count: -5 });
  check("impossible palm counts are refused", !!bad.error, "saved");
  const foreign = await b.from("plot_details").upsert({ plot_id: P7.id, palm_count: 1 });
  check("others cannot edit the details", !!foreign.error, "saved");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const need = await job.from("water_needs").upsert({ plot_id: P7.id, day: today, et0_mm: 4, litres_per_palm: 246 });
  check("job writes water needs", !need.error, msg(need));
  const reading = await job.from("satellite_readings").upsert({ plot_id: P7.id, scene_id: "TEST_SCENE", scene_date: today, ndvi: 0.5, ndmi: 0.2, mndwi: 0.1 });
  check("job writes satellite readings", !reading.error, msg(reading));
  const alert = await job.from("alerts").insert({ plot_id: P7.id, kind: "over_watering", scene_id: "TEST_SCENE", scene_date: today }).select("id").single();
  check("job raises an alert", !alert.error, msg(alert));
  const jobDocs = await job.storage.from("ownership-documents").list(a.userId);
  check("job cannot see documents", (jobDocs.data ?? []).length === 0);
  const jobReq = await job.from("plot_requests").select("id");
  check("job cannot see requests", (jobReq.data ?? []).length === 0);
  const ownerNeed = await a.from("water_needs").insert({ plot_id: P7.id, day: "2030-01-01", et0_mm: 1, litres_per_palm: 1 });
  check("owners cannot write water needs", !!ownerNeed.error, "written");
  const bSees = await b.from("water_needs").select("*").eq("plot_id", P7.id);
  check("others cannot read the plot's water needs", (bSees.data ?? []).length === 0);
  const notMineAlert = await b.rpc("mark_alert_seen", { alert_id: alert.data.id });
  check("others cannot mark the alert", !!notMineAlert.error, "marked");
  const seen = await a.rpc("mark_alert_seen", { alert_id: alert.data.id });
  check("owner marks the alert seen", !seen.error, msg(seen));

  const done = await a.from("water_logs").insert({ plot_id: P7.id, litres_per_palm: 246 });
  check("owner presses Done", !done.error, msg(done));
  const twice = await a.from("water_logs").insert({ plot_id: P7.id, litres_per_palm: 246 });
  check("Done twice the same day is refused", !!twice.error, "logged twice");
  const old = await a.from("water_logs").insert({ plot_id: P7.id, day: "2026-01-01" });
  check("Done cannot be back-dated", !!old.error, "logged");
  const foreignDone = await b.from("water_logs").insert({ plot_id: P7.id });
  check("others cannot press Done", !!foreignDone.error, "logged");
  const undo = await a.from("water_logs").delete().eq("plot_id", P7.id).eq("day", today).select();
  check("owner undoes today's Done", undo.data?.length === 1, msg(undo));

  const unknown = await a.rpc("add_plot_worker", { plot: P7.id, worker_email: "nobody-here@example.com" });
  check("unknown worker email explains what to do", /sign up first/.test(msg(unknown)), msg(unknown));
  const notOwner = await b.rpc("add_plot_worker", { plot: P7.id, worker_email: env.TEST_WORKER_EMAIL });
  check("only the owner adds workers", !!notOwner.error, "added");
  const add = await a.rpc("add_plot_worker", { plot: P7.id, worker_email: env.TEST_WORKER_EMAIL.toUpperCase() });
  check("owner adds a worker", !add.error, msg(add));
  const wPlots = await w.from("my_plots").select("code, role");
  check("worker sees the plot", wPlots.data?.some((p) => p.code === P7.code && p.role === "worker"), JSON.stringify(wPlots.data));
  const wDone = await w.from("water_logs").insert({ plot_id: P7.id, litres_per_palm: 246 });
  check("worker presses Done", !wDone.error, msg(wDone));
  const wEdit = await w.from("plot_details").update({ palm_count: 1 }).eq("plot_id", P7.id).select();
  check("worker cannot edit details", !!wEdit.error || (wEdit.data ?? []).length === 0, JSON.stringify(wEdit.data));
  const aUndoW = await a.from("water_logs").delete().eq("plot_id", P7.id).select();
  check("owner cannot undo the worker's Done", (aUndoW.data ?? []).length === 0);
  await w.from("water_logs").delete().eq("plot_id", P7.id);
  const people = await a.rpc("plot_people", { plot: P7.id });
  check("owner lists the plot's people", people.data?.length === 2, msg(people));
  const peopleB = await b.rpc("plot_people", { plot: P7.id });
  check("others get no people list", (peopleB.data ?? []).length === 0);
  const rm = await a.rpc("remove_plot_worker", { plot: P7.id, worker: w.userId });
  check("owner removes the worker", !rm.error, msg(rm));
  check("removed worker loses the plot", ((await w.from("my_plots").select("code")).data ?? []).length === 0);
}

// --- Team plot tools (on a throwaway zone)
{
  const square = (w0, s0, e0, n0) => ({ type: "Polygon", coordinates: [[[w0, s0], [e0, s0], [e0, n0], [w0, n0], [w0, s0]]] });
  const zone = await admin.from("zones").insert({ code: "TST", name_en: "Test zone", name_ar: "منطقة اختبار", is_sample: true }).select("id").single();
  check("team adds a zone", !zone.error, msg(zone));
  const ownerZone = await a.from("zones").insert({ code: "HACK", name_en: "x", name_ar: "x" });
  check("owners cannot add zones", !!ownerZone.error, "added");
  const z = zone.data.id;
  const p1 = await admin.rpc("create_plot", { zone: z, shape_geojson: square(53.80, 23.10, 53.801, 23.101) });
  const p2 = await admin.rpc("create_plot", { zone: z, shape_geojson: square(53.70, 23.10, 53.701, 23.101) });
  const p3 = await admin.rpc("create_plot", { zone: z, shape_geojson: square(53.75, 23.12, 53.751, 23.121) });
  check("team draws plots", !p1.error && !p2.error && !p3.error, msg(p1) + msg(p2) + msg(p3));
  const overlap = await admin.rpc("create_plot", { zone: z, shape_geojson: square(53.8005, 23.1005, 53.802, 23.102) });
  check("overlapping plot is refused", /overlaps/.test(msg(overlap)), msg(overlap));
  const tiny = await admin.rpc("create_plot", { zone: z, shape_geojson: square(53.9, 23.2, 53.90001, 23.20001) });
  check("tiny plot is refused", /smaller/.test(msg(tiny)), msg(tiny));
  const ownerDraw = await a.rpc("create_plot", { zone: z, shape_geojson: square(53.6, 23.0, 53.601, 23.001) });
  check("owners cannot draw plots", !!ownerDraw.error, "drawn");
  const renum = await admin.rpc("renumber_zone", { zone: z });
  check("renumber works before any request", renum.data === 3, msg(renum));
  const order = await anon.from("plot_map").select("number, geojson").eq("zone_id", z).order("number");
  const xs = (order.data ?? []).map((p) => p.geojson.coordinates[0][0][0]);
  check("numbers run north to south, then west to east", xs[0] === 53.75 && xs[1] === 53.7 && xs[2] === 53.8, JSON.stringify(xs));
  const locked = await admin.rpc("renumber_zone", { zone: (await anon.from("zones").select("id").eq("code", "LW1").single()).data.id });
  check("renumbering is locked in a zone with requests", /stay fixed/.test(msg(locked)), msg(locked));
  const delReq = await admin.rpc("delete_plot", { plot: P7.id });
  check("a plot with requests cannot be removed", /has requests/.test(msg(delReq)), msg(delReq));
  for (const id of [p1.data, p2.data, p3.data]) await admin.rpc("delete_plot", { plot: id });
  const left = await anon.from("plot_map").select("id").eq("zone_id", z);
  check("team removes unrequested plots", (left.data ?? []).length === 0);
}

// --- Roles: admin (reviewer) vs super admin vs normal user
{
  const sent = await requestPlot(a, P8, { name: "Test A", registry: "808" });
  uploaded.push([a, sent.path]);
  const r8 = (await reviewer.from("request_list").select("*").eq("plot_id", P8.id).eq("status", "pending").single()).data;
  check("admin sees requests with the owner's email", r8?.email === env.TEST_OWNER_A_EMAIL, JSON.stringify(r8));
  const doc = await reviewer.storage.from("ownership-documents").createSignedUrl(r8.document_path, 60);
  check("admin opens the document", !!doc.data?.signedUrl, msg(doc));
  const ok8 = await reviewer.rpc("decide_plot_request", { request_id: r8.id, approve: true });
  check("admin confirms a request", ok8.data?.status === "approved", msg(ok8));
  const rev = await reviewer.rpc("revoke_plot", { request_id: r8.id, reason: "x" });
  check("admin cannot revoke", rev.error?.code === "42501", msg(rev));
  const zoneId = (await anon.from("zones").select("id").eq("code", "LW1").single()).data.id;
  const draw = await reviewer.rpc("create_plot", { zone: zoneId, shape_geojson: { type: "Polygon", coordinates: [[[53.74, 23.15], [53.741, 23.15], [53.741, 23.151], [53.74, 23.151], [53.74, 23.15]]] } });
  check("admin cannot draw plots", draw.error?.code === "42501", msg(draw));
  const renum = await reviewer.rpc("renumber_zone", { zone: zoneId });
  check("admin cannot number plots", renum.error?.code === "42501", msg(renum));
  const zone = await reviewer.from("zones").insert({ code: "RVW", name_en: "x x", name_ar: "x x" });
  check("admin cannot add zones", !!zone.error, "added");
  const water = await reviewer.from("plot_details").select("*");
  const members = await reviewer.from("plot_members").select("*");
  check("admin cannot see farms' water data or owners", (water.data ?? []).length === 0 && (members.data ?? []).length === 0);
  const overviewR = await reviewer.from("plot_overview").select("*");
  check("admin gets no all-plots overview", (overviewR.data ?? []).length === 0, JSON.stringify(overviewR.data));
  const teamR = await reviewer.from("team_list").select("role");
  check("admin sees only own team role", teamR.data?.length === 1 && teamR.data[0].role === "admin", JSON.stringify(teamR.data));
  const promote = await reviewer.rpc("set_team_role", { member_email: env.TEST_OWNER_B_EMAIL, new_role: "admin" });
  check("admin cannot manage the team", promote.error?.code === "42501", msg(promote));

  const overview = await admin.from("plot_overview").select("code, owner_email");
  check("super admin sees every confirmed plot with its owner", (overview.data ?? []).some((row) => row.code === P8.code && row.owner_email === env.TEST_OWNER_A_EMAIL), JSON.stringify(overview.data));
  const overviewA = await a.from("plot_overview").select("code");
  check("an owner sees only own plots in the overview", (overviewA.data ?? []).every((row) => [P7.code, P8.code, "LW1-020"].includes(row.code)), JSON.stringify(overviewA.data));
  const teamS = await admin.from("team_list").select("email, role");
  check("super admin sees the whole team", (teamS.data ?? []).length >= 3, JSON.stringify(teamS.data));
  const makeB = await admin.rpc("set_team_role", { member_email: env.TEST_OWNER_B_EMAIL, new_role: "admin" });
  check("super admin makes owner B an admin", !makeB.error, msg(makeB));
  const bSees = await b.from("request_list").select("id");
  check("owner B now sees all requests", (bSees.data ?? []).length > 0);
  const dropB = await admin.rpc("remove_team_member", { member: b.userId });
  check("super admin removes owner B from the team", !dropB.error, msg(dropB));
  const bAgain = await b.from("request_list").select("user_id");
  check("owner B is a normal user again (sees only own requests)", (bAgain.data ?? []).every((row) => row.user_id === b.userId), JSON.stringify(bAgain.data));
  const self = await admin.rpc("set_team_role", { member_email: env.TEST_ADMIN_EMAIL, new_role: "admin" });
  check("the last super admin cannot step down", /at least one super admin/.test(msg(self)), msg(self));
  const jobRole = await admin.rpc("set_team_role", { member_email: env.TEST_JOB_EMAIL, new_role: "admin" });
  check("the job account cannot be changed", /daily job/.test(msg(jobRole)), msg(jobRole));
  const nobody = await admin.rpc("set_team_role", { member_email: "nobody-here@example.com", new_role: "admin" });
  check("unknown emails cannot join the team", nobody.error?.code === "PT404", msg(nobody));
  const back = await admin.rpc("revoke_plot", { request_id: r8.id, reason: "Role test finished" });
  check("super admin revokes", back.data?.status === "revoked", msg(back));
}

// --- Revoke, profiles, team list
{
  const rev = await admin.rpc("revoke_plot", { request_id: r7.id, reason: "Test finished" });
  check("team revokes a confirmed plot", rev.data?.status === "revoked", msg(rev));
  check("revoked plot is white again", (await statusOf(P7)) === "available");
  const lost = await a.from("water_needs").select("*").eq("plot_id", P7.id);
  check("former owner loses the plot's data", (lost.data ?? []).length === 0);
  const name = await a.from("profiles").update({ full_name: "Test A" }).eq("id", a.userId).select("full_name");
  check("user edits own name", name.data?.[0]?.full_name === "Test A", msg(name));
  const email = await a.from("profiles").update({ email: "x@y.z" }).eq("id", a.userId);
  check("user cannot change the stored email", !!email.error, "changed");
  const others = await a.from("profiles").select("id");
  check("user sees only own profile", others.data?.length === 1);
  const team = await a.from("team_members").select("*");
  check("normal users see no team list", (team.data ?? []).length === 0);
  const adminRequests = await admin.from("request_list").select("id, email").limit(50);
  check("team sees all requests with emails", (adminRequests.data ?? []).some((row) => row.email?.endsWith("@example.com")));
}

// Clean up: documents removed by their owners, test zone kept out of the map.
for (const [client, path] of uploaded) if (path) await client.storage.from("ownership-documents").remove([path]);
console.log(`\n${passed} passed, ${failed.length} failed`);
if (failed.length) console.log(failed.join("\n"));
process.exit(failed.length ? 1 : 0);

/* Clean-up SQL for the Supabase SQL editor, after a run. It removes only what
   the two test owners made outside the demo plots 20 and 24.
with test_users as (
  select id from auth.users where email in ('pwt-owner-a@example.com', 'pwt-owner-b@example.com')
), test_plots as (
  select distinct r.plot_id from public.plot_requests r join public.plots p on p.id = r.plot_id
  where r.user_id in (select id from test_users) and p.number not in (20, 24)
), m as (delete from public.plot_members where plot_id in (select plot_id from test_plots) returning 1
), d as (delete from public.plot_details where plot_id in (select plot_id from test_plots) returning 1
), w as (delete from public.water_needs where plot_id in (select plot_id from test_plots) returning 1)
delete from public.plot_requests r where r.user_id in (select id from test_users) and r.plot_id in (select plot_id from test_plots);
delete from public.zones where code in ('TST', 'RVW') and not exists (select 1 from public.plots p where p.zone_id = zones.id);
delete from public.alerts where scene_id = 'TEST_SCENE';
delete from public.satellite_readings where scene_id = 'TEST_SCENE';
*/
