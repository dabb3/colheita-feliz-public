package br.com.colheitafeliz.server;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DecorationsTest {
    private static final List<String> PAID = List.of(
            Decorations.FLORESTA_ENCANTADA,
            Decorations.JARDIM_ORIENTAL,
            Decorations.MUNDO_DOS_DOCES,
            Decorations.PLANETA_ALIENIGENA,
            Decorations.TERRA_VULCANICA,
            Decorations.TROPICAL);

    @AfterEach void clearFixtures() { Decorations.clearTestFixtures(); }

    @Test void productionCatalogExposesClassicAndSixPaidCollections() {
        for (var category : Decorations.Category.values()) {
            var classic = Decorations.require(category, Decorations.DEFAULT);
            assertTrue(classic.available());
            assertEquals(0, classic.price().compareTo(BigDecimal.ZERO));
            assertTrue(classic.classic());
            for (String id : PAID) {
                var item = Decorations.require(category, id);
                assertTrue(item.available());
                assertEquals("GOLD", item.currency());
                assertFalse(item.classic());
                assertEquals(id, item.id());
            }
        }
        assertEquals(0, Decorations.require(Decorations.Category.MAIN_HOUSE, Decorations.MUNDO_DOS_DOCES).price()
                .compareTo(new BigDecimal("750000")));
        assertEquals(0, Decorations.require(Decorations.Category.DOG_HOUSE, Decorations.FLORESTA_ENCANTADA).price()
                .compareTo(new BigDecimal("250000")));
        assertEquals(0, Decorations.require(Decorations.Category.FENCE, Decorations.TROPICAL).price()
                .compareTo(new BigDecimal("350000")));
        assertEquals(3 + PAID.size() * 3, Decorations.items().size());
        assertTrue(Decorations.items().stream().filter(item -> !item.classic()).allMatch(Decorations.Item::available));
        assertNull(Decorations.find(Decorations.Category.MAIN_HOUSE, "main_house_ref"));
        assertNull(Decorations.find(Decorations.Category.DOG_HOUSE, "dog_house_ref"));
        assertNull(Decorations.find(Decorations.Category.FENCE, "fence_ref"));
    }

    @Test void testFixturesMakePaidPurchasesAvailableWithoutChangingProductionDefaults() {
        Decorations.installTestFixtures();
        var house = Decorations.require(Decorations.Category.MAIN_HOUSE, "test_main_house");
        assertTrue(house.available());
        assertEquals("GOLD", house.currency());
        assertEquals(0, house.price().compareTo(new BigDecimal("750000")));
        assertFalse(Decorations.require(Decorations.Category.MAIN_HOUSE, "test_unavailable").available());
        assertTrue(Decorations.require(Decorations.Category.MAIN_HOUSE, Decorations.MUNDO_DOS_DOCES).available());
        assertTrue(Decorations.require(Decorations.Category.FENCE, Decorations.JARDIM_ORIENTAL).available());
    }

    @Test void stateRejectsUnknownOwnedOrActiveNotOwned() {
        Decorations.installTestFixtures();
        assertThrows(IllegalArgumentException.class, () -> new Decorations.State(Set.of("missing"), Decorations.DEFAULT));
        assertThrows(IllegalArgumentException.class,
                () -> new Decorations.State(Set.of(), "test_main_house"));
        var bought = Decorations.State.initial().buy(Decorations.require(Decorations.Category.MAIN_HOUSE, "test_main_house"));
        assertEquals("test_main_house", bought.active());
        assertEquals(Set.of("test_main_house"), bought.owned());
        assertEquals(java.util.List.of(Decorations.DEFAULT, "test_main_house"),
                bought.ownedIds(Decorations.Category.MAIN_HOUSE));
    }

    @Test void categoryParseAcceptsOnlyStableIdentifiers() {
        assertEquals(Decorations.Category.MAIN_HOUSE, Decorations.Category.parse("MAIN_HOUSE"));
        assertEquals(Decorations.Category.DOG_HOUSE, Decorations.Category.parse("DOG_HOUSE"));
        assertEquals(Decorations.Category.FENCE, Decorations.Category.parse("FENCE"));
        assertThrows(IllegalArgumentException.class, () -> Decorations.Category.parse("HOUSE"));
        assertThrows(IllegalArgumentException.class, () -> Decorations.Category.parse("main_house"));
    }
}
