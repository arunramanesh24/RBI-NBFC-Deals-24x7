// Fetches feeds server-side (no CORS), filters for NBFC deal news, merges into news.json
import fs from "node:fs";

const OUT = "news.json", DAY = 864e5, KEEP = 365 * DAY, MAX = 800;
const CORE = '(NBFC OR "non-banking financial" OR "housing finance" OR "microfinance" OR "gold loan" OR "asset reconstruction")';
const DEALS = '(merger OR acquisition OR acquire OR buyout OR "stake sale" OR amalgamation OR alliance OR takeover OR "change in control")';
const gn = (x = "") => "https://news.google.com/rss/search?q=" +
  encodeURIComponent(`${CORE} ${DEALS} ${x} when:90d`.replace(/\s+/g, " ")) + "&hl=en-IN&gl=IN&ceid=IN:en";

// native = general feed, so items must also match NBFC terms
const SOURCES = [
  { name: "RBI", url: "https://rbi.org.in/pressreleases_rss.xml", native: true },
  { name: "RBI", url: gn("site:rbi.org.in") },
  { name: "Bloomberg", url: gn("site:bloomberg.com") },
  { name: "Yahoo Finance", url: "https://finance.yahoo.com/news/rssindex", native: true },
  { name: "Yahoo Finance", url: gn("site:finance.yahoo.com") },
  { name: "Moneycontrol", url: "https://www.moneycontrol.com/rss/business.xml", native: true },
  { name: "Moneycontrol", url: gn("site:moneycontrol.com") },
  { name: "Mint", url: "https://www.livemint.com/rss/companies", native: true },
  { name: "Mint", url: gn("site:livemint.com") },
  { name: "Finshots", url: gn("site:finshots.in") },
  { name: "Wider web", url: gn("") },
  { name: "Wider web", url: gn("RBI approval") },
  { name: "Wider web", url: gn("Reuters OR \"Economic Times\" OR \"Business Standard\" OR \"BusinessLine\"") },
];

const NBFC_RE = /nbfc|non[- ]banking|housing finance|\bhfc\b|microfinance|gold loan|asset reconstruction|core investment|certificate of registration|fincorp|finserv|finance (ltd|limited)|bajaj finance|shriram|muthoot|manappuram|piramal|poonawalla|cholamandalam|l&t finance|aditya birla capital|iifl|tata capital|mahindra finance|sundaram finance|edelweiss|hdb financial|creditaccess|ugro|aavas|aptus|home first|indiabulls|reliance capital|credila|avanse|incred|kogta|veritas finance|fullerton india|sammaan/i;
const DEAL_RE = /merg|acqui|buy-?out|buys|to buy|stake|amalgam|alliance|takeover|take over|change in control|tie-?up|partnership|joint venture|\bjv\b|demerger|divest|scheme of arrangement|open offer|bid for|sells|sale of|invest/i;
const RBI_RE = /nbfc|non[- ]banking|housing finance|asset reconstruction|core investment|certificate of registration|amalgamation|merger|scheme of arrangement|change in control|acquisition/i;

const CATS = [
  ["Merger / integration", /merg|amalgam|demerger|scheme of arrangement|integrat/i],
  ["Strategic alliance", /alliance|tie-?up|partnership|joint venture|\bjv\b|collaborat/i],
  ["Acquisition / buy-out", /acqui|buy-?out|takeover|take over|open offer|change in control|buys|to buy|bid for/i],
  ["Stake deal", /stake|divest|sells|sale of|invest/i],
];
const categorize = (t, src) => src === "RBI" ? "RBI / regulatory" : (CATS.find(([, r]) => r.test(t)) || ["Stake deal"])[0];

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const strip = s => decode(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (x, n) => { const m = x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, "i")); return m ? m[1] : ""; };
const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70);

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { "User-Agent": "Mozilla/5.0 (compatible; NBFCDealWire/1.0)", Accept: "application/rss+xml, application/xml, text/xml, */*" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const txt = await r.text();
  if (!/<(rss|feed|rdf)/i.test(txt)) throw new Error("not a feed");
  return txt;
}

function parse(xml) {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(m => m[0]).map(x => {
    let t = strip(tag(x, "title")), pub = strip(tag(x, "source"));
    const mm = t.match(/^(.*) - ([^-]{2,40})$/);
    if (mm) { t = mm[1]; pub = pub || mm[2]; }
    const body = strip(tag(x, "description"));
    return { t, u: strip(tag(x, "link")), d: Date.parse(strip(tag(x, "pubDate"))), pub, x: body };
  }).filter(i => i.t && i.u && !isNaN(i.d));
}

const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { items: [] };
const status = {}, found = [];

for (const s of SOURCES) {
  const st = status[s.name] ||= { name: s.name, ok: 0, fail: 0, items: 0 };
  try {
    const items = parse(await get(s.url)).filter(i =>
      s.name === "RBI" && s.native ? RBI_RE.test(i.t) : s.native ? NBFC_RE.test(i.t) && DEAL_RE.test(i.t) : DEAL_RE.test(i.t));
    st.ok++;
    for (const i of items) {
      const src = s.name === "Wider web" && i.pub ? i.pub : s.name;
      const snippet = i.x && i.x.length > i.t.length + 40 && !i.x.startsWith(i.t.slice(0, 30)) ? i.x.slice(0, 260) : "";
      found.push({ t: i.t, u: i.u, d: i.d, s: src, c: categorize(i.t, s.name), x: snippet });
      st.items++;
    }
  } catch (e) {
    st.fail++;
    console.log(`FAIL ${s.name}: ${s.url.slice(0, 80)} (${e.message})`);
  }
}

const map = new Map();
for (const i of [...(prev.items || []), ...found]) {
  const k = norm(i.t);
  if (!map.has(k) || (!map.get(k).x && i.x)) map.set(k, { ...map.get(k), ...i });
}
const items = [...map.values()].filter(i => i.d > Date.now() - KEEP && i.d < Date.now() + DAY)
  .sort((a, b) => b.d - a.d).slice(0, MAX);

fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), sources: Object.values(status), items }, null, 1));
console.log(`Wrote ${items.length} items (${found.length} found this run)`);
