package br.com.colheitafeliz.server;

import java.math.BigDecimal;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DecorationsTest {
    @AfterEach void clearFixtures() { Decorations.clearTestFixtures(); }

    @Test void productionCatalogExposesClassicFreeAndKeepsPaidItemsUnavailable() {
        for (var category : Decorations.Category.values()) {
            var classic = Decorations.require(category, Decorations.DEFAULT);
            assertTrue(classic.available());
            assertEquals(0, classic.price().compareTo(BigDecimal.ZERO));
            assertTrue(classic.classic());
        }
        var paid = Decorations.items().stream().filter(item -> !item.classic()).toList();
        assertFalse(paid.isEmpty());
        assertTrue(paid.stream().noneMatch(Decorations.Item::available), "itens pagos ficam indisponíveis sem asset oficial");
        assertEquals(0, Decorations.require(Decorations.Category.MAIN_HOUSE, "main_house_ref").price()
                .compareTo(new BigDecimal("750000")));
        assertEquals(0, Decorations.require(Decorations.Category.DOG_HOUSE, "dog_house_ref").price()
                .compareTo(new BigDecimal("250000")));
        assertEquals(0, Decorations.require(Decorations.Category.FENCE, "fence_ref").price()
                .compareTo(new BigDecimal("350000")));
    }

    @Test void testFixturesMakePaidPurchasesAvailableWithoutChangingProductionDefaults() {
        Decorations.installTestFixtures();
        var house = Decorations.require(Decorations.Category.MAIN_HOUSE, "test_main_house");
        assertTrue(house.available());
        assertEquals("GOLD", house.currency());
        assertEquals(0, house.price().compareTo(new BigDecimal("750000")));
        assertTrue(Decorations.require(Decorations.Category.MAIN_HOUSE, "main_house_ref").available() == false);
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
