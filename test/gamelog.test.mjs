// Pruebas del lector de contratos del Game.log (electron/gamelog-parse.cjs).
// Las líneas siguen el formato real del juego (parche 4.x) con datos inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { parseLine, cleanTitle } = createRequire(import.meta.url)('../electron/gamelog-parse.cjs');
const ID = '0f1e2d3c-4b5a-4968-8776-655443322110';
const accepted = (title, id = ID) => `<2026-12-01T18:31:12.556Z> [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  ${title}: " [3] to queue. New queue size: 1, MissionId: [${id}], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]`;
const ended = (type, id = ID) => `<2026-12-01T19:02:40.101Z> [Notice] <EndMission> Ending mission for player. MissionId[${id}] Player[Tester] PlayerId[123456] CompletionType[${type}] Reason[Mission Ended] [Team_MissionFeatures][Missions]`;

test('contrato aceptado: id, título limpio y hora', () => {
  const ev = parseLine(accepted('Member | Stellar Medium Haul | to Ruin Station <EM4>[50/200/250/500/1000/2000/4000 Rep]</EM4>'));
  assert.deepEqual(ev, { type: 'accepted', id: ID, title: 'Member | Stellar Medium Haul | to Ruin Station', time: '2026-12-01T18:31:12.556Z' });
});

test('las repeticiones de la notificación (sin MissionId) se ignoran', () => {
  assert.equal(parseLine('<2026-12-01T18:31:12.556Z>    "Contract Accepted:  Rookie | Planetary Small Haul: " [3]'), null);
  assert.equal(parseLine('<2026-12-01T18:31:14.000Z> [Notice] <UpdateNotificationItem> Notification "Contract Accepted:  Rookie | Planetary Small Haul: " [3], Action: Remove [Team_CoreGameplayFeatures][Missions][Comms]'), null);
});

test('fin del contrato: completado, abandonado y fallido', () => {
  assert.deepEqual(parseLine(ended('Complete')), { type: 'ended', id: ID, result: 'complete', time: '2026-12-01T19:02:40.101Z' });
  assert.equal(parseLine(ended('Abandon')).result, 'abandon');
  assert.equal(parseLine(ended('Fail')).result, 'fail');
});

test('identificadores nulos y líneas ajenas no cuentan', () => {
  assert.equal(parseLine(accepted('Algo', '00000000-0000-0000-0000-000000000000')), null);
  assert.equal(parseLine('<2026-12-01T18:31:12.556Z> [Notice] <SHUDEvent_OnNotification> Added notification "New Objective: Deliver 0/123 SCU of Potassium to Ruin Station: " [4] to queue. New queue size: 2, MissionId: [' + ID + '], ObjectiveId: [dropoff_x_0]'), null);
  assert.equal(parseLine(''), null);
});

test('título: quita marcas de reputación y los dos puntos finales', () => {
  assert.equal(cleanTitle('Salvage Job: Large <EM4>[600 Rep] [BP]*</EM4>: '), 'Salvage Job: Large');
  assert.equal(cleanTitle('  <EM4>[1 Rep]</EM4>: '), '');
  assert.equal(parseLine(accepted('<EM4>[1 Rep]</EM4>')).title, 'Contrato');
});
