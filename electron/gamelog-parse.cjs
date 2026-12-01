// Reconoce en el Game.log de Star Citizen las líneas de contratos aceptados y terminados.
// Sin dependencias, para poder probarlo con `node --test` (test/gamelog.test.mjs).
//
// Formatos (parche 4.x, comprobados en 137 sesiones reales):
//   <ts> [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  <título> <EM4>[… Rep]</EM4>: " [3]
//        to queue. New queue size: 1, MissionId: [<uuid>], ObjectiveId: [] …
//   <ts> [Notice] <EndMission> Ending mission for player. MissionId[<uuid>] Player[…] PlayerId[…]
//        CompletionType[Complete|Abandon|Fail] Reason[…] …
// La notificación aparece repetida en otras líneas (sin MissionId); solo cuenta la de «Added notification».
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ACCEPTED = new RegExp(`<SHUDEvent_OnNotification> Added notification "Contract Accepted:\\s*([^"]*)".*?MissionId: \\[(${UUID})\\]`, 'i');
const ENDED = new RegExp(`<EndMission>.*?MissionId\\[(${UUID})\\].*?CompletionType\\[(\\w+)\\]`, 'i');
const TIME = /^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)>/;
const NULL_ID = /^0{8}-0{4}-0{4}-0{4}-0{12}$/;

// «Member | Stellar Medium Haul | to Ruin Station <EM4>[50/200 Rep]</EM4>: » → «Member | Stellar Medium Haul | to Ruin Station»
function cleanTitle(raw) {
  return String(raw)
    .replace(/<(EM\d+)>[\s\S]*?<\/\1>/gi, '') // marcas de reputación y similares
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s:]+$/, '')
    .trim();
}

const timeOf = (line) => { const m = TIME.exec(line); return m ? m[1] : null; };

// Devuelve { type: 'accepted', id, title, time } | { type: 'ended', id, result, time } | null
function parseLine(line) {
  if (line.includes('Contract Accepted')) {
    const m = ACCEPTED.exec(line);
    if (m && !NULL_ID.test(m[2])) return { type: 'accepted', id: m[2].toLowerCase(), title: cleanTitle(m[1]) || 'Contrato', time: timeOf(line) };
  } else if (line.includes('<EndMission>')) {
    const m = ENDED.exec(line);
    if (m && !NULL_ID.test(m[1])) return { type: 'ended', id: m[1].toLowerCase(), result: m[2].toLowerCase(), time: timeOf(line) };
  }
  return null;
}

module.exports = { parseLine, cleanTitle };
