// Counts converted clips for the Balereon site. It receives only "+1": no clip, no name.
//   GET  /     -> {total, last, now, days:[7 counts, today last], today}
//   POST /hit  -> adds one, then the same answer
import { DurableObject } from 'cloudflare:workers';

const SITE = 'https://balereoncodm.github.io';
// Limits for one address. Mobile networks put many people behind one address, so they are not tight.
const GAP = 1000, PER_DAY = 500;
const DAY = 86400000, RIYADH = 3 * 3600000;
const dayOf = t => Math.floor((t + RIYADH) / DAY);

export class Counter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS days(day INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS info(k TEXT PRIMARY KEY, v INTEGER NOT NULL)');
    // Kept in memory, so an answer does not read the whole table each time.
    this.days = new Map(this.sql.exec('SELECT day,n FROM days ORDER BY day DESC LIMIT 8').toArray().map(r => [r.day, r.n]));
    this.total = this.sql.exec('SELECT COALESCE(SUM(n),0) AS n FROM days').one().n;
    const last = this.sql.exec("SELECT v FROM info WHERE k='last'").toArray()[0];
    this.last = last ? last.v : 0;
    this.seen = new Map(); // in memory only, never stored
    this.seenDay = 0;
  }
  allowed(who, now) {
    const day = dayOf(now);
    if (day !== this.seenDay || this.seen.size > 20000) { this.seen.clear(); this.seenDay = day; }
    const s = this.seen.get(who) || { n: 0, t: 0 };
    if (now - s.t < GAP || s.n >= PER_DAY) return false;
    this.seen.set(who, { n: s.n + 1, t: now });
    return true;
  }
  hit(who) {
    const now = Date.now();
    if (this.allowed(who, now)) {
      this.sql.exec('INSERT INTO days VALUES(?,1) ON CONFLICT(day) DO UPDATE SET n=n+1', dayOf(now));
      this.sql.exec("INSERT INTO info VALUES('last',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", now);
      const day = dayOf(now);
      this.days.set(day, (this.days.get(day) || 0) + 1);
      this.total++; this.last = now;
      for (const d of this.days.keys()) if (d < day - 7) this.days.delete(d);
    }
    return this.read();
  }
  read() {
    const now = Date.now(), today = dayOf(now), days = [];
    for (let i = 6; i >= 0; i--) days.push(this.days.get(today - i) || 0);
    return { total: this.total, today: days[6], days, last: this.last, now };
  }
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    const head = { 'Access-Control-Allow-Origin': SITE, 'Vary': 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const say = (o, status = 200) => Response.json(o, { status, headers: head });
    const counter = env.COUNTER.get(env.COUNTER.idFromName('main'));
    if (path === '/' && req.method === 'GET') return say(await counter.read());
    if (path === '/hit' && req.method === 'POST') {
      if (req.headers.get('Origin') !== SITE) return say({ error: 'origin' }, 403);
      return say(await counter.hit(req.headers.get('CF-Connecting-IP') || ''));
    }
    return say({ error: 'not found' }, 404);
  }
};
