// Edge Function "cuenta" (Supabase): correo y contraseña para MiPizzaLab (y MiGymApp, con la misma cuenta).
// La cuenta guarda la clave secreta con la que la app lee y escribe sus copias; al entrar, la app la recibe.
// Se despliega con verify_jwt = false: cada operación comprueba por su cuenta quién llama.
//   crear  {email, password}         crea el usuario ya confirmado (sin correo de confirmación)
//   entrar Bearer + x-sync-key       devuelve la clave de la cuenta; si aún no tiene, guarda la de este dispositivo
//          &ver=1 no guarda nada (clave null si no tiene); &cambiar=1 pone la de este dispositivo y conserva la anterior
//   clave  x-sync-key + {password}   cambia la contraseña desde un dispositivo que ya tiene la clave
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SRK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APPS = ['pizza', 'gym'];
const MAX_CUENTAS = 20; // apps personales: evita que un desconocido llene el proyecto de cuentas
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'x-sync-key, content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const js = { apikey: SRK, Authorization: 'Bearer ' + SRK, 'Content-Type': 'application/json' };

async function clavesDe(filtro: string): Promise<{ user_id: string; clave: string; anteriores: string[] }[]> {
  const r = await fetch(`${URL_}/rest/v1/cuentas_apps?select=user_id,clave,anteriores&${filtro}`, { headers: js });
  if (!r.ok) throw new Error('tabla');
  return await r.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'op' }, 405);
  try {
    const u = new URL(req.url);
    const op = u.searchParams.get('op') || '';
    const app = u.searchParams.get('app') || '';
    if (!APPS.includes(app)) return json({ error: 'app' }, 400);
    const body = await req.json().catch(() => ({}));
    const password = String(body.password || '');
    if (op !== 'entrar' && (password.length < 8 || password.length > 72)) return json({ error: 'contrasena' }, 400);

    if (op === 'crear') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: 'correo' }, 400);
      const l = await fetch(`${URL_}/auth/v1/admin/users?page=1&per_page=${MAX_CUENTAS}`, { headers: js });
      if (!l.ok) return json({ error: 'interno' }, 502);
      const { users } = await l.json();
      if (users.some((x: { email?: string }) => x.email === email)) return json({ error: 'existe' }, 409);
      if (users.length >= MAX_CUENTAS) return json({ error: 'lleno' }, 403);
      const r = await fetch(`${URL_}/auth/v1/admin/users`, {
        method: 'POST', headers: js, body: JSON.stringify({ email, password, email_confirm: true }),
      });
      if (r.ok) return json({ ok: true });
      const e = await r.json().catch(() => ({}));
      return json({ error: e.error_code === 'email_exists' ? 'existe' : e.error_code === 'weak_password' ? 'contrasena' : 'interno' },
        e.error_code === 'email_exists' ? 409 : e.error_code === 'weak_password' ? 400 : 502);
    }

    const key = req.headers.get('x-sync-key') || '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) return json({ error: 'clave' }, 401);

    if (op === 'entrar') {
      const w = await fetch(`${URL_}/auth/v1/user`, {
        headers: { apikey: SRK, Authorization: req.headers.get('authorization') || '' },
      });
      if (!w.ok) return json({ error: 'sesion' }, 401);
      const id = (await w.json()).id;
      if (!/^[0-9a-f-]{36}$/.test(id || '')) return json({ error: 'sesion' }, 401);
      const mia = `user_id=eq.${id}&app=eq.${app}`;
      if (u.searchParams.get('ver') === '1') return json({ clave: (await clavesDe(mia))[0]?.clave ?? null });
      if (u.searchParams.get('cambiar') === '1') {
        const v = (await clavesDe(mia))[0];
        if (v && v.clave !== key) {
          const c = await fetch(`${URL_}/rest/v1/cuentas_apps?${mia}&clave=eq.${v.clave}`, {
            method: 'PATCH', headers: { ...js, Prefer: 'return=minimal' },
            body: JSON.stringify({ clave: key, anteriores: [...v.anteriores, v.clave] }),
          });
          if (!c.ok) return json({ error: 'interno' }, 502);
        }
      }
      const i = await fetch(`${URL_}/rest/v1/cuentas_apps?on_conflict=user_id,app`, {
        method: 'POST', headers: { ...js, Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: id, app, clave: key }),
      });
      if (!i.ok) return json({ error: 'interno' }, 502);
      return json({ clave: (await clavesDe(mia))[0].clave });
    }

    if (op === 'clave') {
      const c = await clavesDe(`app=eq.${app}&clave=eq.${key}`);
      if (c.length !== 1) return json({ error: 'cuenta' }, 404);
      const r = await fetch(`${URL_}/auth/v1/admin/users/${c[0].user_id}`, {
        method: 'PUT', headers: js, body: JSON.stringify({ password }),
      });
      return r.ok ? json({ ok: true }) : json({ error: 'contrasena' }, 400);
    }
    return json({ error: 'op' }, 400);
  } catch {
    return json({ error: 'interno' }, 500);
  }
});
