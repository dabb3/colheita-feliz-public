package br.com.colheitafeliz.server;

import com.google.gson.JsonObject;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

@Tag("integration")
class DecorationsIntegrationTest {
    private final UUID alice = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private final UUID bob = UUID.fromString("00000000-0000-0000-0000-000000000002");
    private final TestClock clock = new TestClock();
    private JdbcOnlineStore store;
    private String testSchema;
    private OnlineGameService service;

    @BeforeEach void setUp() {
        String url = System.getenv("TEST_DATABASE_URL");
        assertNotNull(url, "integrationTest requires TEST_DATABASE_URL pointing to disposable PostgreSQL");
        assertTrue(url.startsWith("jdbc:postgresql://127.0.0.1:") || url.startsWith("jdbc:postgresql://localhost:"));
        assertTrue(url.contains("/colheita_test"));
        testSchema = "test_" + UUID.randomUUID().toString().replace("-", "");
        store = new JdbcOnlineStore(url, "postgres", "", testSchema);
        store.initialize(alice);
        service = new OnlineGameService(store, clock, bound -> bound - 1, 5);
        Decorations.installTestFixtures();
    }

    @AfterEach void tearDown() {
        Decorations.clearTestFixtures();
        if (store != null) store.close();
    }

    @Test void oldAndNewAccountsDefaultToClassicWithoutPrivateCatalogOnVisits() {
        var farm = service.farm(alice);
        assertEquals("default", farm.get("activeMainHouseId").getAsString());
        assertEquals("default", farm.get("activeDogHouseId").getAsString());
        assertEquals("default", farm.get("activeFenceId").getAsString());
        assertEquals(java.util.List.of("default"), ids(farm.getAsJsonArray("ownedMainHouseIds")));
        assertNotNull(farm.getAsJsonArray("decorationCatalog"));
        assertTrue(farm.getAsJsonArray("decorationCatalog").size() >= 21);
        var catalogJson = farm.getAsJsonArray("decorationCatalog").toString();
        for (String id : List.of(
                Decorations.FLORESTA_ENCANTADA,
                Decorations.JARDIM_ORIENTAL,
                Decorations.MUNDO_DOS_DOCES,
                Decorations.PLANETA_ALIENIGENA,
                Decorations.TERRA_VULCANICA,
                Decorations.TROPICAL)) {
            assertTrue(catalogJson.contains(id), id);
        }

        connectFriends();
        var visit = service.visit(bob, alice);
        assertEquals("default", visit.get("activeMainHouseId").getAsString());
        assertNull(visit.get("ownedMainHouseIds"));
        assertNull(visit.get("decorationCatalog"));
    }

    @Test void buyApplyRejectsAndPreservesBackgroundsIndependently() {
        connectFriends();
        grantGold(alice, new BigDecimal("749000"));
        var farm = service.farm(alice);
        assertEquals("749500", farm.get("coins").getAsString());

        var revision = farm.get("revision").getAsString();
        assertEquals(400, assertThrows(ApiFailure.class, () -> service.command(alice,
                buy("MAIN_HOUSE", "missing_item", "GOLD", revision))).status());
        assertEquals(400, assertThrows(ApiFailure.class, () -> service.command(alice,
                buy("GARAGE", "test_main_house", "GOLD", revision))).status());
        assertEquals(400, assertThrows(ApiFailure.class, () -> service.command(alice,
                buy("MAIN_HOUSE", "test_unavailable", "GOLD", revision))).status(), "item indisponível");
        assertEquals(400, assertThrows(ApiFailure.class, () -> service.command(alice,
                buy("MAIN_HOUSE", "test_main_house", "GREEN", revision))).status());

        var poor = service.command(alice, buy("MAIN_HOUSE", "test_main_house", "GOLD", revision));
        assertFalse(poor.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("749500", poor.getAsJsonObject("farm").get("coins").getAsString());

        grantGold(alice, new BigDecimal("500"));
        farm = service.farm(alice);
        assertEquals("750000", farm.get("coins").getAsString());
        var buy = buy("MAIN_HOUSE", "test_main_house", "GOLD", farm.get("revision").getAsString());
        var bought = service.command(alice, buy);
        assertTrue(bought.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("0", bought.getAsJsonObject("farm").get("coins").getAsString());
        assertEquals("test_main_house", bought.getAsJsonObject("farm").get("activeMainHouseId").getAsString());
        assertEquals(java.util.List.of("default", "test_main_house"),
                ids(bought.getAsJsonObject("farm").getAsJsonArray("ownedMainHouseIds")));
        assertEquals("default", bought.getAsJsonObject("farm").get("activeFenceId").getAsString());
        assertEquals(bought, service.command(alice, buy), "retry não cobra de novo");

        farm = bought.getAsJsonObject("farm");
        grantGold(alice, new BigDecimal("750000"));
        farm = service.farm(alice);
        var again = service.command(alice, buy("MAIN_HOUSE", "test_main_house", "GOLD", farm.get("revision").getAsString()));
        assertFalse(again.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("750000", again.getAsJsonObject("farm").get("coins").getAsString());

        farm = again.getAsJsonObject("farm");
        var locked = service.command(alice, equip("FENCE", "test_fence", farm.get("revision").getAsString()));
        assertFalse(locked.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("default", locked.getAsJsonObject("farm").get("activeFenceId").getAsString());

        var classic = service.command(alice, equip("MAIN_HOUSE", "default", locked.getAsJsonObject("farm").get("revision").getAsString()));
        assertTrue(classic.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("default", classic.getAsJsonObject("farm").get("activeMainHouseId").getAsString());
        assertEquals("750000", classic.getAsJsonObject("farm").get("coins").getAsString());

        var reapply = service.command(alice, equip("MAIN_HOUSE", "test_main_house",
                classic.getAsJsonObject("farm").get("revision").getAsString()));
        assertEquals("test_main_house", reapply.getAsJsonObject("farm").get("activeMainHouseId").getAsString());

        grantGold(alice, new BigDecimal("250000"));
        farm = service.farm(alice);
        var dog = service.command(alice, buy("DOG_HOUSE", "test_dog_house", "GOLD", farm.get("revision").getAsString()));
        assertTrue(dog.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("test_dog_house", dog.getAsJsonObject("farm").get("activeDogHouseId").getAsString());
        assertEquals("test_main_house", dog.getAsJsonObject("farm").get("activeMainHouseId").getAsString());

        grantGold(alice, new BigDecimal("1000000"));
        farm = service.farm(alice);
        var background = service.command(alice, new Command(requestId(), farm.get("revision").getAsString(),
                "BUY_BACKGROUND", "savana", "GOLD", null, null, null));
        assertTrue(background.getAsJsonObject("result").get("success").getAsBoolean());
        farm = background.getAsJsonObject("farm");
        assertEquals("savana", farm.get("activeBackgroundId").getAsString());
        assertEquals("test_main_house", farm.get("activeMainHouseId").getAsString());

        var visit = service.visit(bob, alice);
        assertEquals("test_main_house", visit.get("activeMainHouseId").getAsString());
        assertEquals("test_dog_house", visit.get("activeDogHouseId").getAsString());
        assertEquals("default", visit.get("activeFenceId").getAsString());
        assertEquals("savana", visit.get("activeBackgroundId").getAsString());
        assertNull(visit.get("ownedMainHouseIds"));
        assertNull(visit.get("ownedBackgroundIds"));
    }

    @Test void concurrentDecorationPurchasesChargeOnlyOnceAndSurviveReload() throws Exception {
        grantGold(alice, new BigDecimal("1499500"));
        var farm = service.farm(alice);
        assertEquals("1500000", farm.get("coins").getAsString());
        var revision = farm.get("revision").getAsString();
        var one = buy("MAIN_HOUSE", "test_main_house", "GOLD", revision);
        var two = buy("MAIN_HOUSE", "test_main_house", "GOLD", revision);
        var start = new java.util.concurrent.CyclicBarrier(2);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> { start.await(5, java.util.concurrent.TimeUnit.SECONDS); return confirmed(() -> service.command(alice, one)); });
            var second = executor.submit(() -> { start.await(5, java.util.concurrent.TimeUnit.SECONDS); return confirmed(() -> service.command(alice, two)); });
            assertEquals(1, (first.get() ? 1 : 0) + (second.get() ? 1 : 0));
        }
        farm = service.farm(alice);
        assertEquals("750000", farm.get("coins").getAsString());
        assertEquals(java.util.List.of("default", "test_main_house"), ids(farm.getAsJsonArray("ownedMainHouseIds")));

        store.close();
        store = new JdbcOnlineStore(System.getenv("TEST_DATABASE_URL"), "postgres", "", testSchema);
        service = new OnlineGameService(store, clock, bound -> bound - 1, 5);
        farm = service.farm(alice);
        assertEquals("test_main_house", farm.get("activeMainHouseId").getAsString());
        assertEquals(java.util.List.of("default", "test_main_house"), ids(farm.getAsJsonArray("ownedMainHouseIds")));
        assertEquals("750000", farm.get("coins").getAsString());
    }

    @Test void mundoDosDocesCollectionBuysAppliesAndVisitsIndependently() {
        connectFriends();
        grantGold(alice, new BigDecimal("1349500"));
        var farm = service.farm(alice);
        assertEquals("1350000", farm.get("coins").getAsString());

        var house = service.command(alice, buy("MAIN_HOUSE", Decorations.MUNDO_DOS_DOCES, "GOLD",
                farm.get("revision").getAsString()));
        assertTrue(house.getAsJsonObject("result").get("success").getAsBoolean());
        farm = house.getAsJsonObject("farm");
        assertEquals("600000", farm.get("coins").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());
        assertEquals(java.util.List.of("default", Decorations.MUNDO_DOS_DOCES),
                ids(farm.getAsJsonArray("ownedMainHouseIds")));

        var dog = service.command(alice, buy("DOG_HOUSE", Decorations.MUNDO_DOS_DOCES, "GOLD",
                farm.get("revision").getAsString()));
        assertTrue(dog.getAsJsonObject("result").get("success").getAsBoolean());
        farm = dog.getAsJsonObject("farm");
        assertEquals("350000", farm.get("coins").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());

        var fence = service.command(alice, buy("FENCE", Decorations.MUNDO_DOS_DOCES, "GOLD",
                farm.get("revision").getAsString()));
        assertTrue(fence.getAsJsonObject("result").get("success").getAsBoolean());
        farm = fence.getAsJsonObject("farm");
        assertEquals("0", farm.get("coins").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());

        var duplicate = service.command(alice, buy("MAIN_HOUSE", Decorations.MUNDO_DOS_DOCES, "GOLD",
                farm.get("revision").getAsString()));
        assertFalse(duplicate.getAsJsonObject("result").get("success").getAsBoolean());
        assertEquals("0", duplicate.getAsJsonObject("farm").get("coins").getAsString());

        grantGold(alice, new BigDecimal("1000000"));
        farm = service.farm(alice);
        var background = service.command(alice, new Command(requestId(), farm.get("revision").getAsString(),
                "BUY_BACKGROUND", "savana", "GOLD", null, null, null));
        assertTrue(background.getAsJsonObject("result").get("success").getAsBoolean());
        farm = background.getAsJsonObject("farm");
        assertEquals("savana", farm.get("activeBackgroundId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());

        var visit = service.visit(bob, alice);
        assertEquals(Decorations.MUNDO_DOS_DOCES, visit.get("activeMainHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, visit.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, visit.get("activeFenceId").getAsString());
        assertEquals("savana", visit.get("activeBackgroundId").getAsString());
        assertNull(visit.get("ownedMainHouseIds"));
        assertNull(visit.get("decorationCatalog"));

        var classic = service.command(alice, equip("MAIN_HOUSE", "default", farm.get("revision").getAsString()));
        assertTrue(classic.getAsJsonObject("result").get("success").getAsBoolean());
        farm = classic.getAsJsonObject("farm");
        assertEquals("default", farm.get("activeMainHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());
        assertEquals("savana", farm.get("activeBackgroundId").getAsString());

        store.close();
        store = new JdbcOnlineStore(System.getenv("TEST_DATABASE_URL"), "postgres", "", testSchema);
        service = new OnlineGameService(store, clock, bound -> bound - 1, 5);
        farm = service.farm(alice);
        assertEquals("default", farm.get("activeMainHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());
        assertEquals("savana", farm.get("activeBackgroundId").getAsString());
        assertEquals(java.util.List.of("default", Decorations.MUNDO_DOS_DOCES),
                ids(farm.getAsJsonArray("ownedMainHouseIds")));
    }

    @Test void mundoDosDocesHttpRoundTripKeepsSameItemIdIndependentPerCategory() throws Exception {
        connectFriends();
        grantGold(alice, new BigDecimal("1349500"));
        Authenticator auth = header -> {
            if ("Bearer alice".equals(header)) return new Authenticator.Identity(alice, "Alice");
            if ("Bearer bob".equals(header)) return new Authenticator.Identity(bob, "Bob");
            throw new ApiFailure(401, "unauthorized");
        };
        try (var http = new GameHttpServer(new java.net.InetSocketAddress("127.0.0.1", 0), service, auth,
                java.util.Set.of("http://127.0.0.1:5173"), true, clock);
             var client = java.net.http.HttpClient.newHttpClient()) {
            http.start();
            String base = "http://127.0.0.1:" + http.port();

            var farm = getFarm(client, base, "alice");
            assertEquals("1350000", farm.get("coins").getAsString());
            assertTrue(farm.getAsJsonArray("decorationCatalog").toString().contains(Decorations.MUNDO_DOS_DOCES));

            farm = postAction(client, base, "alice", buyBody("MAIN_HOUSE", Decorations.MUNDO_DOS_DOCES, farm));
            assertEquals("600000", farm.get("coins").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());

            farm = postAction(client, base, "alice", buyBody("DOG_HOUSE", Decorations.MUNDO_DOS_DOCES, farm));
            assertEquals("350000", farm.get("coins").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());

            farm = postAction(client, base, "alice", buyBody("FENCE", Decorations.MUNDO_DOS_DOCES, farm));
            assertEquals("0", farm.get("coins").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());

            var duplicate = postActionRaw(client, base, "alice", buyBody("MAIN_HOUSE", Decorations.MUNDO_DOS_DOCES, farm));
            assertFalse(duplicate.getAsJsonObject("result").get("success").getAsBoolean());
            farm = duplicate.getAsJsonObject("farm");
            assertEquals("0", farm.get("coins").getAsString());

            farm = postAction(client, base, "alice", equipBody("MAIN_HOUSE", "default", farm));
            assertEquals("default", farm.get("activeMainHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeDogHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeFenceId").getAsString());

            farm = postAction(client, base, "alice", equipBody("MAIN_HOUSE", Decorations.MUNDO_DOS_DOCES, farm));
            assertEquals(Decorations.MUNDO_DOS_DOCES, farm.get("activeMainHouseId").getAsString());
            assertEquals("0", farm.get("coins").getAsString());

            var reloaded = getFarm(client, base, "alice");
            assertEquals(Decorations.MUNDO_DOS_DOCES, reloaded.get("activeMainHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, reloaded.get("activeDogHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, reloaded.get("activeFenceId").getAsString());
            assertEquals(java.util.List.of("default", Decorations.MUNDO_DOS_DOCES),
                    ids(reloaded.getAsJsonArray("ownedMainHouseIds")));
            assertEquals(java.util.List.of("default", Decorations.MUNDO_DOS_DOCES),
                    ids(reloaded.getAsJsonArray("ownedDogHouseIds")));
            assertEquals(java.util.List.of("default", Decorations.MUNDO_DOS_DOCES),
                    ids(reloaded.getAsJsonArray("ownedFenceIds")));

            var visit = client.send(java.net.http.HttpRequest.newBuilder(
                            java.net.URI.create(base + "/v1/farms/" + alice + "/visit"))
                    .header("Authorization", "Bearer bob").GET().build(),
                    java.net.http.HttpResponse.BodyHandlers.ofString());
            assertEquals(200, visit.statusCode(), visit.body());
            var visited = com.google.gson.JsonParser.parseString(visit.body()).getAsJsonObject();
            assertEquals(Decorations.MUNDO_DOS_DOCES, visited.get("activeMainHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, visited.get("activeDogHouseId").getAsString());
            assertEquals(Decorations.MUNDO_DOS_DOCES, visited.get("activeFenceId").getAsString());
            assertNull(visited.get("ownedMainHouseIds"));
            assertNull(visited.get("decorationCatalog"));
        }

        store.close();
        store = new JdbcOnlineStore(System.getenv("TEST_DATABASE_URL"), "postgres", "", testSchema);
        service = new OnlineGameService(store, clock, bound -> bound - 1, 5);
        var afterRestart = service.farm(alice);
        assertEquals(Decorations.MUNDO_DOS_DOCES, afterRestart.get("activeMainHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, afterRestart.get("activeDogHouseId").getAsString());
        assertEquals(Decorations.MUNDO_DOS_DOCES, afterRestart.get("activeFenceId").getAsString());
    }

    @Test void failedDecorationReceiptRollsBackBalanceAndOwnership() {
        grantGold(alice, new BigDecimal("1500000"));
        var original = service.farm(alice);
        UUID request = requestId();
        var seeded = service.command(alice, new Command(request, original.get("revision").getAsString(),
                "BUY_SEED", "nabo", "GOLD", null, null, null)).getAsJsonObject("farm");
        assertEquals(503, assertThrows(ApiFailure.class, () -> store.transaction(alice, tx -> {
            tx.lockFarms(alice);
            var saved = tx.farm(alice);
            var game = br.com.colheitafeliz.game.GameState.restore(clock::instant, clock,
                    br.com.colheitafeliz.game.CropCatalogLoader.load(), saved.snapshot(), bound -> bound - 1);
            var item = Decorations.require(Decorations.Category.MAIN_HOUSE, "test_main_house");
            game.wallet().debit(br.com.colheitafeliz.domain.economy.Currency.GOLD, item.price());
            tx.saveDecorations(alice, Decorations.Category.MAIN_HOUSE,
                    Decorations.State.initial().buy(item), clock.instant());
            tx.collectSaves();
            tx.save(alice, game.snapshot(), saved.revision() + 1, clock.instant());
            tx.remember(alice, request, "duplicate", new JsonObject(), clock.instant().plusSeconds(86400));
            return null;
        })).status());
        var after = service.farm(alice);
        assertEquals(seeded.get("coins"), after.get("coins"));
        assertEquals(seeded.get("revision"), after.get("revision"));
        assertEquals("default", after.get("activeMainHouseId").getAsString());
        assertEquals(java.util.List.of("default"), ids(after.getAsJsonArray("ownedMainHouseIds")));
    }

    private Command buy(String category, String itemId, String currency, String revision) {
        return new Command(requestId(), revision, "BUY_DECORATION", itemId, currency, null, null, null, null, null, null, category);
    }

    private Command equip(String category, String itemId, String revision) {
        return new Command(requestId(), revision, "EQUIP_DECORATION", itemId, null, null, null, null, null, null, null, category);
    }

    private String buyBody(String category, String itemId, JsonObject farm) {
        return "{\"requestId\":\"" + requestId() + "\",\"expectedRevision\":\"" + farm.get("revision").getAsString()
                + "\",\"action\":\"BUY_DECORATION\",\"itemId\":\"" + itemId + "\",\"currency\":\"GOLD\",\"category\":\""
                + category + "\"}";
    }

    private String equipBody(String category, String itemId, JsonObject farm) {
        return "{\"requestId\":\"" + requestId() + "\",\"expectedRevision\":\"" + farm.get("revision").getAsString()
                + "\",\"action\":\"EQUIP_DECORATION\",\"itemId\":\"" + itemId + "\",\"category\":\"" + category + "\"}";
    }

    private JsonObject getFarm(java.net.http.HttpClient client, String base, String bearer) throws Exception {
        var response = client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(base + "/v1/me/farm"))
                .header("Authorization", "Bearer " + bearer).GET().build(),
                java.net.http.HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return com.google.gson.JsonParser.parseString(response.body()).getAsJsonObject();
    }

    private JsonObject postAction(java.net.http.HttpClient client, String base, String bearer, String body) throws Exception {
        var raw = postActionRaw(client, base, bearer, body);
        assertTrue(raw.getAsJsonObject("result").get("success").getAsBoolean(), raw.toString());
        return raw.getAsJsonObject("farm");
    }

    private JsonObject postActionRaw(java.net.http.HttpClient client, String base, String bearer, String body) throws Exception {
        var response = client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(base + "/v1/me/actions"))
                .header("Authorization", "Bearer " + bearer).header("Content-Type", "application/json")
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString(body)).build(),
                java.net.http.HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return com.google.gson.JsonParser.parseString(response.body()).getAsJsonObject();
    }

    private void grantGold(UUID player, BigDecimal amount) {
        service.farm(player);
        store.transaction(player, tx -> {
            tx.lockFarms(player);
            var saved = tx.farm(player);
            var game = br.com.colheitafeliz.game.GameState.restore(clock::instant, clock,
                    br.com.colheitafeliz.game.CropCatalogLoader.load(), saved.snapshot(), bound -> bound - 1);
            game.wallet().credit(br.com.colheitafeliz.domain.economy.Currency.GOLD, amount);
            tx.save(player, game.snapshot(), saved.revision() + 1, clock.instant());
            return null;
        });
    }

    private void connectFriends() {
        service.farm(alice);
        var invite = service.createInvitation(alice, requestId());
        service.acceptInvitation(bob, "Bob", invite.get("code").getAsString(), requestId());
        service.farm(bob);
    }

    private static java.util.List<String> ids(com.google.gson.JsonArray array) {
        var result = new java.util.ArrayList<String>();
        for (var item : array) result.add(item.getAsString());
        return result;
    }

    private static boolean confirmed(java.util.function.Supplier<JsonObject> action) {
        try { return action.get().getAsJsonObject("result").get("success").getAsBoolean(); }
        catch (ApiFailure e) { if (e.status() == 409) return false; throw e; }
    }

    private UUID requestId() { return UUID.fromString(service.requestId().get("requestId").getAsString()); }

    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-01-01T12:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
