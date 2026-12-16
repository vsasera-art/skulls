import { chromium } from 'playwright';

const URLS = [
  'https://www.hockeylinea.fpcv.es/league/570?liga=563&vista=calendar&filtro=842',
  'https://www.hockeylinea.fpcv.es/league/570?liga=564&filtro=822',
  'https://www.hockeylinea.fpcv.es/league/570?liga=564&filtro=823'
  // Añade aquí el resto de URLs de ligas/categorías de tu club
];

const CLUB_ID = '70';
const SHEETS_WEBHOOK = process.env.SHEETS_WEBHOOK;
const SHEETS_TOKEN = process.env.SHEETS_TOKEN;

function extraerPartidos(data, clubId) {
  let fase = '';
  let jornada = '';
  const salida = [];

  for (const g of data.games || []) {
    if (g.idp === '0') {
      if (g.dia_partido === 'FASE') fase = g.home_name;
      if (g.dia_partido === 'JORNADA') jornada = g.home_name;
      continue;
    }

    if (String(g.home_club_id) !== clubId && String(g.away_club_id) !== clubId) continue;

    const [dd, mm, yyyy] = (g.dia_partido || '').split('/');
    const [golesLocal = '', golesVisitante = ''] = g.result ? g.result.split(':') : [];

    salida.push({
      idp: g.idp,
      fase,
      jornada,
      fecha: yyyy ? `${yyyy}-${mm}-${dd}` : '',
      hora: g.hora_partido || '',
      local: g.home_name,
      visitante: g.away_name,
      logo_local: g.home_logo,
      logo_visitante: g.away_logo,
      resultado: g.result || '',
      goles_local: golesLocal,
      goles_visitante: golesVisitante,
      bonus_local: g.home_bonus === 'true',
      bonus_visitante: g.away_bonus === 'true',
      pista: g.pista || '',
      url_video: g.url_video || ''
    });
  }

  return salida;
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'es-ES'
});
const page = await context.newPage();

page.on('response', (res) => {
  if (res.url().includes('sidgad')) {
    console.log('SIDGAD:', res.status(), res.url());
  }
});

const porIdp = new Map();

for (const url of URLS) {
  console.log('Abriendo:', url);
  const promesa = page.waitForResponse(
    (res) =>
      res.url().includes('https://sidgad.com') &&
      res.url().includes('calendar') &&
      res.request().method() === 'GET' &&
      res.status() === 200,
    { timeout: 60000 }
  );

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});

  let data;
  try {
    data = await (await promesa).json();
  } catch (err) {
    console.log('Título cargado:', await page.title());
    throw err;
  }

  for (const partido of extraerPartidos(data, CLUB_ID)) {
    porIdp.set(String(partido.idp), partido);
  }
}

await browser.close();
console.log('Partidos filtrados:', porIdp.size);


const partidos = [...porIdp.values()];
const res = await fetch(SHEETS_WEBHOOK, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ token: SHEETS_TOKEN, partidos })
});

console.log('Respuesta Sheets:', await res.text());
