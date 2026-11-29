package br.com.colheitafeliz.server;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * Catálogo autoritativo de decorações por categoria (casa, casinha, cerca).
 * Fundos continuam em {@link Backgrounds}. Coleções oficiais entram com
 * {@code available=true}; testes também podem instalar fixtures locais.
 */
final class Decorations {
    static final String DEFAULT = "default";
    /** Preços aprovados pelo proprietário (Task 8): casa 750000, casinha 250000, cerca 350000 GOLD. */
    static final String FLORESTA_ENCANTADA = "floresta_encantada";
    static final String JARDIM_ORIENTAL = "jardim_oriental";
    static final String MUNDO_DOS_DOCES = "mundo_dos_doces";
    static final String PLANETA_ALIENIGENA = "planeta_alienigena";
    static final String TERRA_VULCANICA = "terra_vulcanica";
    static final String TROPICAL = "tropical";

    private static final List<String> PAID_COLLECTIONS = List.of(
            FLORESTA_ENCANTADA,
            JARDIM_ORIENTAL,
            MUNDO_DOS_DOCES,
            PLANETA_ALIENIGENA,
            TERRA_VULCANICA,
            TROPICAL);

    private static final List<Item> PRODUCTION = buildProduction();
    private static final List<Item> TEST_FIXTURES = List.of(
            available(Category.MAIN_HOUSE, "test_main_house", "Casa teste", "750000"),
            available(Category.DOG_HOUSE, "test_dog_house", "Casinha teste", "250000"),
            available(Category.FENCE, "test_fence", "Cerca teste", "350000"),
            paid(Category.MAIN_HOUSE, "test_unavailable", "Casa indisponível", "1"));
    /** Flag de processo para testes; não usar ThreadLocal — compras concorrentes rodam em outras threads. */
    private static final java.util.concurrent.atomic.AtomicBoolean FIXTURES = new java.util.concurrent.atomic.AtomicBoolean(false);

    enum Category {
        MAIN_HOUSE, DOG_HOUSE, FENCE;

        static Category parse(String value) {
            try { return Category.valueOf(Objects.requireNonNull(value)); }
            catch (RuntimeException e) { throw new IllegalArgumentException("Unknown decoration category"); }
        }

        String activeField() {
            return switch (this) {
                case MAIN_HOUSE -> "activeMainHouseId";
                case DOG_HOUSE -> "activeDogHouseId";
                case FENCE -> "activeFenceId";
            };
        }

        String ownedField() {
            return switch (this) {
                case MAIN_HOUSE -> "ownedMainHouseIds";
                case DOG_HOUSE -> "ownedDogHouseIds";
                case FENCE -> "ownedFenceIds";
            };
        }
    }

    record Item(String id, Category category, String name, BigDecimal price, String currency, boolean available) {
        Item {
            Objects.requireNonNull(id);
            Objects.requireNonNull(category);
            Objects.requireNonNull(name);
            Objects.requireNonNull(price);
            Objects.requireNonNull(currency);
            if (!id.matches("[a-z0-9_]{1,40}")) throw new IllegalArgumentException("Invalid decoration id");
            if (price.signum() < 0) throw new IllegalArgumentException("Negative decoration price");
        }
        boolean classic() { return DEFAULT.equals(id); }
    }

    /** Packs comprados e o ativo; contas sem registro usam o clássico. */
    record State(Set<String> owned, String active) {
        State {
            owned = Set.copyOf(owned);
            if (owned.contains(DEFAULT)) throw new IllegalArgumentException("Default is never stored in owned");
            if (!owned.stream().allMatch(Decorations::knownPaidId)) throw new IllegalArgumentException("Unknown decoration");
            if (!active.equals(DEFAULT) && !owned.contains(active)) throw new IllegalArgumentException("Active decoration not owned");
        }
        static State initial() { return new State(Set.of(), DEFAULT); }
        State buy(Item item) {
            if (item.classic()) throw new IllegalArgumentException("Classic decoration is free");
            var next = new LinkedHashSet<>(owned);
            next.add(item.id());
            return new State(next, item.id());
        }
        State equip(String id) { return new State(owned, id); }
        List<String> ownedIds(Category category) {
            var ids = new ArrayList<String>();
            ids.add(DEFAULT);
            for (Item item : items(category)) if (!item.classic() && owned.contains(item.id())) ids.add(item.id());
            return ids;
        }
    }

    private Decorations() {}

    static void installTestFixtures() { FIXTURES.set(true); }
    static void clearTestFixtures() { FIXTURES.set(false); }

    static List<Item> items() {
        if (!FIXTURES.get()) return PRODUCTION;
        var all = new ArrayList<>(PRODUCTION);
        all.addAll(TEST_FIXTURES);
        return List.copyOf(all);
    }

    static List<Item> items(Category category) {
        return items().stream().filter(item -> item.category() == category).toList();
    }

    static Item find(Category category, String id) {
        return items(category).stream().filter(item -> item.id().equals(id)).findFirst().orElse(null);
    }

    static Item require(Category category, String id) {
        var item = find(category, id);
        if (item == null) throw new IllegalArgumentException("Unknown decoration");
        return item;
    }

    static boolean known(Category category, String id) { return find(category, id) != null; }

    static boolean knownPaidId(String id) {
        return items().stream().anyMatch(item -> !item.classic() && item.id().equals(id));
    }

    private static List<Item> buildProduction() {
        var items = new ArrayList<Item>();
        items.add(classic(Category.MAIN_HOUSE, "Casa clássica"));
        items.add(classic(Category.DOG_HOUSE, "Casinha clássica"));
        items.add(classic(Category.FENCE, "Cerca clássica"));
        for (String id : PAID_COLLECTIONS) {
            items.add(available(Category.MAIN_HOUSE, id, "Casa " + displayName(id), "750000"));
            items.add(available(Category.DOG_HOUSE, id, "Casinha " + displayName(id), "250000"));
            items.add(available(Category.FENCE, id, "Cerca " + displayName(id), "350000"));
        }
        return List.copyOf(items);
    }

    private static String displayName(String id) {
        return switch (id) {
            case FLORESTA_ENCANTADA -> "Floresta Encantada";
            case JARDIM_ORIENTAL -> "Jardim Oriental";
            case MUNDO_DOS_DOCES -> "Mundo dos Doces";
            case PLANETA_ALIENIGENA -> "Planeta Alienígena";
            case TERRA_VULCANICA -> "Terra Vulcânica";
            case TROPICAL -> "Tropical";
            default -> id;
        };
    }

    private static Item classic(Category category, String name) {
        return new Item(DEFAULT, category, name, BigDecimal.ZERO, "GOLD", true);
    }

    private static Item paid(Category category, String id, String name, String price) {
        return new Item(id, category, name, new BigDecimal(price), "GOLD", false);
    }

    private static Item available(Category category, String id, String name, String price) {
        return new Item(id, category, name, new BigDecimal(price), "GOLD", true);
    }
}
