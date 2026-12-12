// Finds openly licensed Wikimedia Commons photos for the seeded Amsterdam/Kolkata
// places. Dry run by default (prints candidates); pass --upload to store them.
//   node scripts/seed-city-photos.mjs            # list candidates
//   node scripts/seed-city-photos.mjs --upload   # upload + insert photo rows
// Upload needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the env.
import { createClient } from "@supabase/supabase-js";

const UPLOAD = process.argv.includes("--upload");
const BUCKET = "place-photos";
const UA = "waypoint-seed/1.0 (open-licensed image seeding script)";

const PLACES = [
  ["a2000000-0000-4000-8000-000000000101", "a1000000-0000-4000-8000-000000000001", "Rijksmuseum Amsterdam building", /rijksmuseum/i],
  ["a2000000-0000-4000-8000-000000000102", "a1000000-0000-4000-8000-000000000001", "Van Gogh Museum Museumplein building exterior", /van gogh museum/i],
  ["a2000000-0000-4000-8000-000000000103", "a1000000-0000-4000-8000-000000000001", "Anne Frank House Prinsengracht", /anne.?frank/i],
  ["a2000000-0000-4000-8000-000000000104", "a1000000-0000-4000-8000-000000000001", "Vondelpark Amsterdam pond", /vondelpark/i],
  ["a2000000-0000-4000-8000-000000000105", "a1000000-0000-4000-8000-000000000001", "Begijnhof Amsterdam courtyard", /begijnhof/i],
  ["a2000000-0000-4000-8000-000000000106", "a1000000-0000-4000-8000-000000000001", "Noordermarkt Amsterdam market", /noordermarkt/i],
  ["a2000000-0000-4000-8000-000000000107", "a1000000-0000-4000-8000-000000000001", "Albert Cuyp Market Amsterdam", /albert cuyp/i],
  ["a2000000-0000-4000-8000-000000000108", "a1000000-0000-4000-8000-000000000001", "NEMO Science Museum Amsterdam", /nemo/i],
  ["a2000000-0000-4000-8000-000000000201", "a1000000-0000-4000-8000-000000000002", "Victoria Memorial Kolkata", /victoria memorial/i],
  ["a2000000-0000-4000-8000-000000000202", "a1000000-0000-4000-8000-000000000002", "Howrah Bridge Kolkata", /howrah bridge|howrah.*bridge/i],
  ["a2000000-0000-4000-8000-000000000203", "a1000000-0000-4000-8000-000000000002", "Prinsep Ghat Kolkata", /prinsep/i],
  ["a2000000-0000-4000-8000-000000000204", "a1000000-0000-4000-8000-000000000002", "College Street Kolkata books", /college.?street|boi.?para|coffee.?house|book/i],
  ["a2000000-0000-4000-8000-000000000205", "a1000000-0000-4000-8000-000000000002", "Kumartuli Kolkata idol", /kumartuli|kumortuli/i],
  ["a2000000-0000-4000-8000-000000000206", "a1000000-0000-4000-8000-000000000002", "Indian Museum Kolkata building", /indian museum/i],
  ["a2000000-0000-4000-8000-000000000207", "a1000000-0000-4000-8000-000000000002", "Dakshineswar Kali Temple", /dakshineswar|dakshineshwar/i],
  ["a2000000-0000-4000-8000-000000000208", "a1000000-0000-4000-8000-000000000002", "Park Street Kolkata", /park street/i],
];

const OK_LICENSE = /^(cc0|public domain|pd|cc[ -]by(?![ -](nc|nd))|cc[ -]by[ -]sa)/i;
const BAD_TITLE = /(bestanddeel|almond|amandel|bhairava|buddha|starry|sculpture|statue|map|logo|plan|diagram|poster|stamp|coat|flag|svg|drawing|painting|postcard|scan)/i;

const strip = (html) => (html ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

async function findImage(term, must, attempt = 0) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: `${term} filetype:bitmap`,
    gsrnamespace: "6", gsrlimit: "20", prop: "imageinfo",
    iiprop: "url|extmetadata|mime|size", iiurlwidth: "1600",
  });
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (res.status === 429 && attempt < 5) {
    await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
    return findImage(term, must, attempt + 1);
  }
  if (!res.ok) throw new Error(`Commons ${res.status}`);
  const pages = Object.values((await res.json()).query?.pages ?? {}).sort((a, b) => a.index - b.index);

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    const license = strip(meta.LicenseShortName?.value);
    if (!info || info.mime !== "image/jpeg") continue;
    if (info.width < 1200 || info.width < info.height * 1.1) continue; // landscape, decent size
    if (!must.test(page.title) || BAD_TITLE.test(page.title) || !OK_LICENSE.test(license)) continue;
    const artist = strip(meta.Artist?.value) || "Unknown author";
    return {
      title: page.title,
      src: info.thumburl ?? info.url,
      license,
      artist: artist.slice(0, 80),
      page: info.descriptionurl,
    };
  }
  return null;
}

const results = [];
for (const [placeId, guideId, term, must] of PLACES) {
  const hit = await findImage(term, must).catch((e) => ({ error: String(e) }));
  results.push({ placeId, guideId, term, hit });
  console.log(`${term}\n   -> ${hit?.title ?? "NONE"} [${hit?.license ?? ""}] ${hit?.artist ?? hit?.error ?? ""}`);
  await new Promise((r) => setTimeout(r, 2000));
}

if (UPLOAD) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const firstByGuide = new Map();
  for (const { placeId, guideId, hit } of results) {
    if (!hit?.src) continue;
    const { count } = await supabase.from("waypoint_photos").select("id", { count: "exact", head: true }).eq("place_id", placeId);
    if (count) { console.log(`skip ${placeId} (has photo)`); continue; }

    const img = await fetch(hit.src, { headers: { "User-Agent": UA } });
    if (!img.ok) { console.log(`download failed ${hit.title}`); continue; }
    const bytes = Buffer.from(await img.arrayBuffer());
    const path = `${guideId}/${placeId}/${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" });
    if (up.error) { console.log(`upload failed ${hit.title}: ${up.error.message}`); continue; }

    const caption = `Photo: ${hit.artist}, ${hit.license}, via Wikimedia Commons`;
    const ins = await supabase.from("waypoint_photos").insert({ place_id: placeId, storage_path: path, caption, sort_order: 0 });
    if (ins.error) { console.log(`insert failed: ${ins.error.message}`); continue; }
    if (!firstByGuide.has(guideId)) firstByGuide.set(guideId, path);
    console.log(`uploaded ${hit.title}`);
  }
  for (const [guideId, path] of firstByGuide) {
    await supabase.from("waypoint_guides").update({ cover_photo_url: path }).eq("id", guideId).is("cover_photo_url", null);
  }
}
