// Edge Function "pizza-photos" (Supabase): fotos de MiPizzaLab.
// Se despliega con verify_jwt = false: la autenticación es la clave secreta de la app (cabecera x-sync-key).
// Solo su hash SHA-256 se usa, como nombre de carpeta dentro del bucket privado "pizza-photos".
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SRK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'pizza-photos';
const MAX_BYTES = 3_000_000; // por foto
const MAX_TOTAL = 450_000_000; // el plan gratis tiene 1 GB para todas las apps
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'x-sync-key, content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const sh = { apikey: SRK, Authorization: 'Bearer ' + SRK };
const js = { ...sh, 'Content-Type': 'application/json' };

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const u = new URL(req.url);
    const op = u.searchParams.get('op') || '';
    const key = req.headers.get('x-sync-key') || '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) return json({ error: 'clave' }, 401);
    const folder = await sha256(key);

    if (op === 'list') {
      const ids: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const r = await fetch(`${URL_}/storage/v1/object/list/${BUCKET}`, {
          method: 'POST', headers: js,
          body: JSON.stringify({ prefix: folder, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
        });
        if (!r.ok) return json({ error: 'storage' }, 502);
        const items: { name: string }[] = await r.json();
        ids.push(...items.map((o) => o.name.replace(/\.jpg$/, '')));
        if (items.length < 1000) return json({ ids });
      }
    }

    const id = u.searchParams.get('id') || '';
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(id)) return json({ error: 'id' }, 400);
    const path = `${BUCKET}/${folder}/${id}.jpg`;

    if (op === 'put' && req.method === 'POST') {
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length < 100 || bytes.length > MAX_BYTES) return json({ error: 'tamano' }, 413);
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ error: 'jpeg' }, 415);
      const t = await fetch(`${URL_}/rest/v1/rpc/pizza_photos_bytes`, { method: 'POST', headers: js, body: '{}' });
      if (!t.ok) return json({ error: 'cuota' }, 502);
      if (Number(await t.json()) + bytes.length > MAX_TOTAL) return json({ error: 'cuota' }, 507);
      const r = await fetch(`${URL_}/storage/v1/object/${path}`, {
        method: 'POST', headers: { ...sh, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: bytes,
      });
      return r.ok ? json({ ok: true }) : json({ error: 'storage' }, 502);
    }
    if (op === 'get') {
      const r = await fetch(`${URL_}/storage/v1/object/${path}`, { headers: sh });
      if (!r.ok) return json({ error: 'no existe' }, 404);
      return new Response(await r.arrayBuffer(), {
        headers: { ...CORS, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
      });
    }
    if (op === 'del' && req.method === 'POST') {
      const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE', headers: js, body: JSON.stringify({ prefixes: [`${folder}/${id}.jpg`] }),
      });
      return r.ok ? json({ ok: true }) : json({ error: 'storage' }, 502);
    }
    return json({ error: 'op' }, 400);
  } catch {
    return json({ error: 'interno' }, 500);
  }
});
