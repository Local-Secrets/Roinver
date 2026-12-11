// Cloudflare Pages Function: sirve los dossieres PDF y avisa por email de cada descarga.
// Ruta: /dossiers/<archivo>.pdf  (intercepta tanto el botón como los enlaces directos).
//
// Variables de entorno (Cloudflare Pages > Settings > Variables and Secrets):
//   Con Mailgun (preferente):
//     MAILGUN_API_KEY (secreto)  Clave privada de API de Mailgun.
//     MAILGUN_DOMAIN             Dominio de envío verificado en Mailgun, p. ej. mg.ejemplo.com
//     MAILGUN_REGION             "eu" si el dominio está en la región europea de Mailgun; si no, vacío (US).
//   Alternativa con Resend:
//     RESEND_API_KEY  (secreto)
//   Comunes:
//     NOTIFY_FROM     Remitente, p. ej. "Web Roinver <avisos@mg.ejemplo.com>" (debe ser del dominio verificado)
//     NOTIFY_TO       Destinatario. Por defecto fvazquez@roinver.com
// Sin credenciales, la descarga funciona igual pero no se envía aviso.

const DOSSIERS = {
  'plan-parcial-oratori-de-dalt-encamp-andorra.pdf': {
    title: 'Plan Parcial Oratori de Dalt – Encamp (Andorra)',
    page: 'https://www.roinver.com/es/proyectos/plan-parcial-oratori-de-dalt-encamp-andorra/',
  },
};

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|linkedin|curl|wget|python|headless|monitor|uptime/i;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function notify(env, request, file, info) {
  const useMailgun = env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN;
  if ((!useMailgun && !env.RESEND_API_KEY) || !env.NOTIFY_FROM) {
    console.warn('Aviso de descarga no enviado: faltan credenciales de Mailgun/Resend o NOTIFY_FROM');
    return;
  }
  const cf = request.cf || {};
  const now = new Date();
  const fecha = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'medium',
  }).format(now);
  const ip = request.headers.get('CF-Connecting-IP') || 'desconocida';
  const lugar = [cf.city, cf.region, cf.country].filter(Boolean).join(', ') || 'desconocida';
  const rows = [
    ['Documento', info.title],
    ['Archivo', file],
    ['Fecha y hora (Madrid)', fecha],
    ['Fecha y hora (UTC)', now.toISOString()],
    ['IP', ip],
    ['Ubicación aproximada', lugar],
    ['Código postal aprox.', cf.postalCode || '—'],
    ['Zona horaria del visitante', cf.timezone || '—'],
    ['Proveedor de red', cf.asOrganization || '—'],
    ['Página de origen', request.headers.get('Referer') || 'enlace directo'],
    ['Navegador', request.headers.get('User-Agent') || '—'],
    ['Idioma del navegador', request.headers.get('Accept-Language') || '—'],
  ];
  const html = `<div style="font-family:Arial,sans-serif;color:#123d68">
<h2 style="margin:0 0 12px">Descarga de dossier en roinver.com</h2>
<p style="margin:0 0 16px">Se ha descargado el dossier <strong>${esc(info.title)}</strong>.</p>
<table cellpadding="8" style="border-collapse:collapse;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="border-top:1px solid #d6dbe0;color:#5b6977;white-space:nowrap">${esc(k)}</td><td style="border-top:1px solid #d6dbe0">${esc(v)}</td></tr>`)
    .join('')}</table>
<p style="font-size:12px;color:#5b6977;margin-top:16px">La ubicación se calcula a partir de la IP y es aproximada (puede corresponder al proveedor o a una VPN).</p>
<p style="font-size:12px"><a href="${esc(info.page)}">Ver la ficha del proyecto</a></p></div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');

  const to = env.NOTIFY_TO || 'fvazquez@roinver.com';
  const subject = `Descarga de dossier: ${info.title} · ${lugar}`;
  let r;
  if (useMailgun) {
    const host = String(env.MAILGUN_REGION || '').toLowerCase() === 'eu' ? 'api.eu.mailgun.net' : 'api.mailgun.net';
    const form = new FormData();
    form.append('from', env.NOTIFY_FROM);
    form.append('to', to);
    form.append('subject', subject);
    form.append('text', text);
    form.append('html', html);
    form.append('o:tag', 'descarga-dossier');
    r = await fetch(`https://${host}/v3/${env.MAILGUN_DOMAIN}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + btoa(`api:${env.MAILGUN_API_KEY}`) },
      body: form,
    });
  } else {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.NOTIFY_FROM, to: [to], subject, html, text }),
    });
  }
  if (!r.ok) console.error('Error al enviar el aviso de descarga', r.status, await r.text());
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const file = String(params.file || '');
  const info = DOSSIERS[file];
  if (!info) return new Response('No encontrado', { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Método no permitido', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const asset = await env.ASSETS.fetch(new URL(`/dossiers/${file}`, request.url));
  if (!asset.ok) return new Response('No encontrado', { status: 404 });

  // Aviso solo para descargas reales: GET, no bots, y no peticiones parciales de continuación.
  const range = request.headers.get('Range');
  const isContinuation = range && !/^bytes=0-/.test(range);
  const ua = request.headers.get('User-Agent') || '';
  if (request.method === 'GET' && !isContinuation && !BOT_UA.test(ua)) {
    context.waitUntil(notify(env, request, file, info).catch((e) => console.error(e)));
  }

  const headers = new Headers(asset.headers);
  headers.set('Content-Type', 'application/pdf');
  headers.set('Content-Disposition', `attachment; filename="${file}"`);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(request.method === 'HEAD' ? null : asset.body, { status: 200, headers });
}
