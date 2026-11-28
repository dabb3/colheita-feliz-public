package br.com.colheitafeliz.server;

import br.com.colheitafeliz.domain.animal.AnimalType;
import br.com.colheitafeliz.domain.crop.Crop;
import br.com.colheitafeliz.domain.economy.Currency;
import br.com.colheitafeliz.domain.farm.PestState;
import br.com.colheitafeliz.domain.farm.TileState;
import br.com.colheitafeliz.domain.inventory.ItemLot;
import br.com.colheitafeliz.game.CropCatalogLoader;
import br.com.colheitafeliz.game.GameSnapshot;
import br.com.colheitafeliz.game.GameState;
import com.google.gson.JsonObject;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.junit.jupiter.api.Assertions.*;

@Tag("integration")
class GeneralImprovementsIntegrationTest {
    private final UUID actor = UUID.randomUUID(), owner = UUID.randomUUID();
    private final TestClock clock = new TestClock();
    private JdbcOnlineStore store;
    private OnlineGameService service;
    private String schema, url;

    @BeforeEach void setup() {
        url = System.getenv("TEST_DATABASE_URL");
        assertNotNull(url, "Disposable TEST_DATABASE_URL required");
        assertTrue(url.startsWith("jdbc:postgresql://127.0.0.1:") && url.endsWith("/colheita_test"));
        schema = "test_" + UUID.randomUUID().toString().replace("-", "");
        store = new JdbcOnlineStore(url, "postgres", "", schema);
        store.initialize(actor, clock.instant());
        service = new OnlineGameService(store, clock, bound -> bound - 1, 20);
        service.farm(actor);
        edit(actor, game -> {
            while (game.progress().level() < 60) game.progress().award(game.progress().xpToNext());
            game.wallet().credit(Currency.GOLD, new BigDecimal("10000000"));
            game.wallet().credit(Currency.GREEN, new BigDecimal("1000"));
            game.dailyMissions().restore("2026-11-28", Map.of("trade", 1), List.of("trade"), LocalDate.of(2026, 11, 28));
        });
    }

    @AfterEach void close() { if (store != null) store.close(); }
    private UUID request() { return RequestIds.issue(clock.instant()); }
    private Command command(String action, String item, String currency) {
        return new Command(request(), service.farm(actor).get("revision").getAsString(), action, item, currency, null, null, null);
    }
    private GameSnapshot persisted() { return store.transaction(actor, tx -> tx.farm(actor).snapshot()); }
    private void edit(UUID player, Consumer<GameState> change) {
        store.transaction(player, tx -> {
            tx.lockFarms(player);
            var saved = tx.farm(player);
            var game = GameState.restoreOnline(saved.time(), clock.instant(), CropCatalogLoader.load(), saved.snapshot(), bound -> bound - 1);
            change.accept(game);
            tx.save(player, game.snapshot(), saved.revision() + 1, clock.instant());
            return null;
        });
    }
    private void replayAfterReopen(Command command, JsonObject receipt, GameSnapshot expected) {
        assertEquals(receipt, service.command(actor, command));
        assertEquals(expected, persisted());
        store.close();
        store = new JdbcOnlineStore(url, "postgres", "", schema);
        service = new OnlineGameService(store, clock, bound -> bound - 1, 20);
        assertEquals(receipt, service.command(actor, command));
        assertEquals(expected, persisted());
    }

    @ParameterizedTest
    @ValueSource(strings = {"cachorro-robo", "cachorro-mastiff", "avestruz", "cabra", "cavalo"})
    void protectorGoldRefusalAndGreenPurchasePersistAndReplayWithoutAnotherDebit(String id) {
        var before = persisted();
        var gold = command("BUY_ANIMAL", id, "GOLD");
        var refused = service.command(actor, gold);
        assertFalse(refused.getAsJsonObject("result").get("success").getAsBoolean());
        assertTrue(refused.getAsJsonObject("result").get("message").getAsString().contains("não é vendido por ouro"));
        replayAfterReopen(gold, refused, before);

        var green = command("BUY_ANIMAL", id, "GREEN");
        var receipt = service.command(actor, green);
        assertTrue(receipt.getAsJsonObject("result").get("success").getAsBoolean());
        var after = persisted();
        var type = new GameState(clock::instant, clock, CropCatalogLoader.load(), bound -> bound - 1).animalType(id);
        assertEquals(AnimalType.Kind.PROTECTOR, type.kind());
        assertEquals(before.coins(), after.coins());
        assertEquals(0, before.greenCoins().subtract(type.prices().get(Currency.GREEN)).compareTo(after.greenCoins()));
        assertEquals(1, after.animals().size());
        assertEquals(Currency.GREEN, after.animals().getFirst().origin().currency());
        assertEquals(0, type.prices().get(Currency.GREEN).compareTo(after.animals().getFirst().origin().unitCost()));
        replayAfterReopen(green, receipt, after);
    }

    private void stealThreeVipProducts() {
        var invite = service.createInvitation(actor, request()).get("code").getAsString();
        service.acceptInvitation(owner, "Dono", invite, request());
        service.farm(owner);
        edit(owner, game -> {
            game.wallet().credit(Currency.GREEN, new BigDecimal("100"));
            assertTrue(game.buyVip().success());
            var type = game.catalog().get("amendoim");
            var origin = type.plantingOrigin(new ItemLot(type.id(), Currency.GREEN, type.seedPrices().get(Currency.GREEN), 1, true));
            var at = clock.instant().minusSeconds(600);
            for (int row = 0; row < 3; row++) {
                var crop = new Crop(type, at, origin).water(at).advance(at, type.growthTime(1).toMillis());
                game.farm().tile(0, row).restore(TileState.READY, crop, PestState.NONE, null, 0, null, null, false, 1);
            }
        });
        for (int row = 0; row < 3; row++) {
            var visit = service.visit(actor, owner);
            var tile = visit.getAsJsonArray("tiles").get(row * GameState.COLUMNS).getAsJsonObject();
            var steal = new Command(request(), visit.get("revision").getAsString(), "STEAL", null, null, 0, row, tile.get("harvestRevision").getAsString());
            var reply = service.visitAction(actor, owner, steal);
            assertTrue(reply.getAsJsonObject("result").get("success").getAsBoolean(), reply.toString());
            if (row < 2) clock.now = clock.now.plusSeconds(3 * 3600);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"SELL_ITEM", "SELL_ITEM_ALL", "SELL_ALL"})
    void stolenVipSalesMatchQuotesAndPersistWithoutVipOrDuplicatePayment(String action) {
        stealThreeVipProducts();
        edit(actor, game -> {
            var type = game.catalog().get("nabo");
            var origin = type.plantingOrigin(new ItemLot(type.id(), Currency.GOLD, type.seedPrice().getValue(), 1, false));
            game.inventory().addProduceLot(origin.harvested(1).withQuantity(2));
        });
        var farm = service.farm(actor);
        assertFalse(farm.get("vipActive").getAsBoolean());
        var before = persisted();
        assertEquals(3, before.produce().stream().filter(lot -> lot.itemId().equals("amendoim")).mapToInt(ItemLot::quantity).sum());
        assertTrue(before.produce().stream().filter(lot -> lot.itemId().equals("amendoim")).allMatch(ItemLot::vipOnly));
        var quote = action.equals("SELL_ALL") ? farm.getAsJsonObject("depositTotals")
                : farm.getAsJsonObject(action.equals("SELL_ITEM") ? "itemSaleSingles" : "itemSaleTotals").getAsJsonObject("amendoim");
        assertEquals(0, new BigDecimal(action.equals("SELL_ITEM") ? "3.6" : "10.8").compareTo(quote.get("GREEN").getAsBigDecimal()));
        if (action.equals("SELL_ALL")) assertEquals(0, new BigDecimal("690.0").compareTo(quote.get("GOLD").getAsBigDecimal()));
        else assertFalse(quote.has("GOLD"));
        var sale = command(action, action.equals("SELL_ALL") ? null : "amendoim", null);
        var receipt = service.command(actor, sale);
        assertTrue(receipt.getAsJsonObject("result").get("success").getAsBoolean());
        var after = persisted();
        assertEquals(0, before.greenCoins().add(quote.get("GREEN").getAsBigDecimal()).compareTo(after.greenCoins()));
        assertEquals(0, before.coins().add(quote.has("GOLD") ? quote.get("GOLD").getAsBigDecimal() : BigDecimal.ZERO).compareTo(after.coins()));
        assertEquals(action.equals("SELL_ITEM") ? 2 : 0, after.produce().stream().filter(lot -> lot.itemId().equals("amendoim")).mapToInt(ItemLot::quantity).sum());
        assertEquals(action.equals("SELL_ALL") ? 0 : 2, after.produce().stream().filter(lot -> lot.itemId().equals("nabo")).mapToInt(ItemLot::quantity).sum());
        assertEquals(0, after.seeds().size());
        replayAfterReopen(sale, receipt, after);
    }

    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-11-28T12:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
