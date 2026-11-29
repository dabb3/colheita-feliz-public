/**
 * Task 4.1 — fluxo HTTP real contra API local (sem mock de compra/equip).
 * Pré-requisitos: API AUTH_MODE=development em :8080, Postgres descartável.
 * Uso: node scripts/decoration-real-api-flow.mjs
 */
const API = "http://127.0.0.1:8080";
const ALICE = "Bearer dev-alice";
const BOB = "Bearer dev-bob";

async function json(path, { method = "GET", token = ALICE, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return data;
}

async function requestId() {
  return (await json("/v1/request-id")).requestId;
}

async function action(fields, token = ALICE) {
  return json("/v1/me/actions", {
    method: "POST",
    token,
    body: { requestId: await requestId(), ...fields },
  });
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const health = await json("/health");
assert(health.development === true, "API precisa de AUTH_MODE=development");

let farm = await json("/v1/me/farm");
const startCoins = Number(farm.coins);
console.log(`alice start coins=${startCoins}`);

// Creditar ouro via compras negativas não existe; exigir saldo prévio ou seed SQL.
if (startCoins < 1_350_000) {
  throw new Error(
    `Saldo insuficiente para o fluxo (${startCoins}). Credite GOLD na fazenda local (snapshot.coins >= 1350000) e rode de novo.`,
  );
}

const before = startCoins;
farm = (await action({
  expectedRevision: farm.revision,
  action: "BUY_DECORATION",
  itemId: "mundo_dos_doces",
  category: "MAIN_HOUSE",
  currency: "GOLD",
})).farm;
assert(farm.activeMainHouseId === "mundo_dos_doces", "casa ativa");
assert(Number(farm.coins) === before - 750_000, `casa cobrou 750k, coins=${farm.coins}`);

farm = (await action({
  expectedRevision: farm.revision,
  action: "BUY_DECORATION",
  itemId: "mundo_dos_doces",
  category: "DOG_HOUSE",
  currency: "GOLD",
})).farm;
assert(farm.activeDogHouseId === "mundo_dos_doces", "casinha ativa");
assert(farm.activeMainHouseId === "mundo_dos_doces", "casa permanece");
assert(Number(farm.coins) === before - 1_000_000, `casinha cobrou 250k, coins=${farm.coins}`);

farm = (await action({
  expectedRevision: farm.revision,
  action: "BUY_DECORATION",
  itemId: "mundo_dos_doces",
  category: "FENCE",
  currency: "GOLD",
})).farm;
assert(farm.activeFenceId === "mundo_dos_doces", "cerca ativa");
assert(Number(farm.coins) === before - 1_350_000, `total 1.35M, coins=${farm.coins}`);

const dup = await action({
  expectedRevision: farm.revision,
  action: "BUY_DECORATION",
  itemId: "mundo_dos_doces",
  category: "MAIN_HOUSE",
  currency: "GOLD",
});
assert(dup.result.success === false, "duplicata deve falhar");
assert(Number(dup.farm.coins) === Number(farm.coins), "duplicata não cobra");

farm = (await action({
  expectedRevision: dup.farm.revision,
  action: "EQUIP_DECORATION",
  itemId: "default",
  category: "MAIN_HOUSE",
})).farm;
assert(farm.activeMainHouseId === "default", "retorno clássico");
assert(farm.activeDogHouseId === "mundo_dos_doces", "outras categorias intactas");

farm = (await action({
  expectedRevision: farm.revision,
  action: "EQUIP_DECORATION",
  itemId: "mundo_dos_doces",
  category: "MAIN_HOUSE",
})).farm;
assert(farm.activeMainHouseId === "mundo_dos_doces", "reaplicar sem cobrança");
assert(Number(farm.coins) === before - 1_350_000, "reaplicar não cobra");

const reloaded = await json("/v1/me/farm");
assert(reloaded.activeMainHouseId === "mundo_dos_doces", "persistência reload");
assert(reloaded.activeDogHouseId === "mundo_dos_doces", "persistência dog");
assert(reloaded.activeFenceId === "mundo_dos_doces", "persistência fence");

await json("/v1/me/farm", { token: BOB }).catch(async () => {
  // Bob pode precisar de um GET inicial para existir.
});
const friends = await json("/v1/friends");
assert(Array.isArray(friends), "friends list");

console.log("OK real API flow Mundo dos Doces");
console.log(JSON.stringify({
  coins: reloaded.coins,
  activeMainHouseId: reloaded.activeMainHouseId,
  activeDogHouseId: reloaded.activeDogHouseId,
  activeFenceId: reloaded.activeFenceId,
  ownedMainHouseIds: reloaded.ownedMainHouseIds,
  ownedDogHouseIds: reloaded.ownedDogHouseIds,
  ownedFenceIds: reloaded.ownedFenceIds,
}, null, 2));
