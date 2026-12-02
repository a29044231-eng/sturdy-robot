
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

const clean = (v, max = 5000) => String(v ?? "").trim().slice(0, max);
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID().replaceAll("-", "");
const ready = (row) => !row.deliver_at || new Date(row.deliver_at).getTime() <= Date.now();

async function getLetter(env, letterId) {
  return env.DB.prepare("SELECT * FROM letters WHERE id = ?").bind(letterId).first();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });

    try {
      // PUBLIC: Get the latest active announcement
      if (url.pathname === "/api/announcements" && request.method === "GET") {
        const announcement = await env.DB.prepare(
          "SELECT id, title, message, created_at FROM announcements WHERE active = 1 ORDER BY created_at DESC, id DESC LIMIT 1"
        ).first();

        return json({ announcement: announcement || null });
      }

      // ADMIN: Publish an announcement
      if (url.pathname === "/api/admin/announcements" && request.method === "POST") {
        const password = request.headers.get("authorization") || "";
        if (!env.ADMIN_PASSWORD || password !== `Bearer ${env.ADMIN_PASSWORD}`) {
          return json({ error: "Unauthorised." }, 401);
        }

        const body = await request.json();
        const title = clean(body.title, 120);
        const message = clean(body.message, 2000);

        if (!title || !message) {
          return json({ error: "Enter a title and message." }, 400);
        }

        await env.DB.prepare("UPDATE announcements SET active = 0 WHERE active = 1").run();

        const result = await env.DB.prepare(
          "INSERT INTO announcements (title, message, active) VALUES (?, ?, 1)"
        ).bind(title, message).run();

        return json({ ok: true, id: result.meta?.last_row_id }, 201);
      }

      if (url.pathname === "/api/letters" && request.method === "POST") {
        const body = await request.json();
        const sender = clean(body.sender, 70), recipient = clean(body.recipient, 70);
        const title = clean(body.title, 120), message = clean(body.message, 12000);
        const visibility = body.visibility === "private" ? "private" : "public";
        const opening = ["wax", "cutter", "classic"].includes(body.opening_style) ? body.opening_style : "wax";
        const theme = ["rose", "lavender", "blue", "vintage", "cream"].includes(body.theme) ? body.theme : "rose";

        if (!sender || !recipient || !title || !message) return json({ error: "Please complete the sender, recipient, title and letter." }, 400);

        const deliverAt = body.deliver_at ? new Date(body.deliver_at).toISOString() : null;
        const letterId = id();

        await env.DB.prepare(`INSERT INTO letters
          (id,sender,recipient,title,message,closing,song_url,voice_url,theme,opening_style,visibility,anonymous,deliver_at,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(letterId, sender, recipient, title, message, clean(body.closing, 500), clean(body.song_url, 500), clean(body.voice_url, 500), theme, opening, visibility, body.anonymous ? 1 : 0, deliverAt, now()).run();

        return json({ id: letterId, url: `${url.origin}/letter/${letterId}` }, 201);
      }

      if (url.pathname === "/api/letters" && request.method === "GET") {
        const q = clean(url.searchParams.get("q"), 80);
        const query = `%${q}%`;

        const result = await env.DB.prepare(`SELECT id, sender, recipient, title, message, theme, created_at, likes
          FROM letters WHERE visibility='public' AND (deliver_at IS NULL OR deliver_at <= ?)
          AND (? = '%%' OR title LIKE ? OR message LIKE ? OR recipient LIKE ?)
          ORDER BY featured DESC, created_at DESC LIMIT 60`)
          .bind(now(), query, query, query, query).all();

        return json({ letters: result.results || [] });
      }

      const letterMatch = url.pathname.match(/^\/api\/letters\/([a-f0-9]+)$/);

      if (letterMatch && request.method === "GET") {
        const row = await getLetter(env, letterMatch[1]);

        if (!row || !ready(row)) return json({ error: "This Songmail isn't available yet." }, 404);

        const entries = await env.DB.prepare("SELECT name,message,created_at FROM guestbook WHERE letter_id=? ORDER BY created_at DESC LIMIT 30").bind(row.id).all();

        return json({
          letter: { ...row, sender: row.anonymous ? "Someone special" : row.sender },
          guestbook: entries.results || []
        });
      }

      const likeMatch = url.pathname.match(/^\/api\/letters\/([a-f0-9]+)\/like$/);

      if (likeMatch && request.method === "POST") {
        const row = await getLetter(env, likeMatch[1]);

        if (!row || !ready(row) || row.visibility !== "public") return json({ error: "This public letter could not be found." }, 404);

        const body = await request.json();
        const visitor = clean(body.visitor, 100);

        if (!visitor) return json({ error: "Missing visitor key." }, 400);

        const inserted = await env.DB.prepare("INSERT OR IGNORE INTO reactions(letter_id,visitor_key,reaction,created_at) VALUES(?,?,?,?)").bind(row.id, visitor, "heart", now()).run();

        if (inserted.meta?.changes) await env.DB.prepare("UPDATE letters SET likes=likes+1 WHERE id=?").bind(row.id).run();

        const updated = await getLetter(env, row.id);

        return json({ liked: true, likes: updated.likes });
      }

      const guestMatch = url.pathname.match(/^\/api\/letters\/([a-f0-9]+)\/guestbook$/);

      if (guestMatch && request.method === "POST") {
        const row = await getLetter(env, guestMatch[1]);

        if (!row || !ready(row)) return json({ error: "Letter not found." }, 404);

        const body = await request.json();
        const name = clean(body.name, 50) || "A reader";
        const message = clean(body.message, 400);

        if (!message) return json({ error: "Write a message first." }, 400);

        await env.DB.prepare("INSERT INTO guestbook(letter_id,name,message,created_at) VALUES(?,?,?,?)").bind(row.id, name, message, now()).run();

        return json({ ok: true }, 201);
      }

      const reportMatch = url.pathname.match(/^\/api\/letters\/([a-f0-9]+)\/report$/);

      if (reportMatch && request.method === "POST") {
        const row = await getLetter(env, reportMatch[1]);

        if (!row || row.visibility !== "public") return json({ error: "Letter not found." }, 404);

        const body = await request.json();

        await env.DB.prepare("INSERT INTO reports(letter_id,reason,created_at) VALUES(?,?,?)").bind(row.id, clean(body.reason, 250) || "Other", now()).run();

        return json({ ok: true }, 201);
      }

      return json({ error: "Not found." }, 404);

    } catch (error) {
      return json({ error: error?.message || "Something went wrong." }, 500);
    }
  }
};

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization"
  };
}
