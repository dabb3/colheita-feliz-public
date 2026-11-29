package br.com.colheitafeliz.server;

import br.com.colheitafeliz.game.GameSnapshot;
import br.com.colheitafeliz.persistence.GameSave;
import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.function.Function;

/** Persistência exclusivamente do online; não lê nem importa arquivos locais do jogador. */
final class JdbcOnlineStore implements AutoCloseable {
    static final int RECEIPTS_PER_ACTOR = 1000;
    record Player(UUID id, String name, boolean active, Instant registeredAt) {}
    record Friend(UUID id,String name,boolean active,br.com.colheitafeliz.game.PlayerAvatar avatar,boolean vipActive,String equippedTitle) {}
    record Farm(GameSnapshot snapshot, long revision, Instant time, LocalDate allowanceDay) {}
    record LoginRewardProgress(LocalDate lastClaimDate, int completedDay, long cycle, long totalClaims) {}
    record Receipt(String hash, JsonObject response) {}
    record Invitation(UUID owner, UUID usedBy, Instant expiresAt) {}
    record Gift(UUID id, UUID sender, String senderName, UUID recipient, String recipientName, String cropId, int quantity, Instant createdAt, String state) {}
    record PestOrigin(UUID actor, long harvestRevision, String arrivedAt) {}
    private record FarmWrite(UUID owner, GameSnapshot snapshot, long revision, Instant time) {}
    private static final Gson JSON = new Gson();
    private final String schema;
    private final HikariDataSource pool;
    private final CropPushStore crops;

    JdbcOnlineStore(String url, String user, String password, String schema) {
        if (!url.startsWith("jdbc:postgresql://") || !schema.matches("[a-z][a-z0-9_]{0,50}"))
            throw new IllegalArgumentException("Invalid PostgreSQL configuration");
        this.schema = schema;
        this.pool = pool(url, user, password);
        this.crops = new CropPushStore(schema);
    }

    JdbcOnlineStore(HikariDataSource pool, String schema) {
        if (!schema.matches("[a-z][a-z0-9_]{0,50}")) throw new IllegalArgumentException("Invalid schema");
        this.pool = pool;
        this.schema = schema;
        this.crops = new CropPushStore(schema);
    }

    static HikariDataSource pool(String url, String user, String password) {
        var properties = new Properties();
        properties.setProperty("user", user);
        properties.setProperty("password", password);
        properties.setProperty("connectTimeout", "5");
        properties.setProperty("socketTimeout", "15");
        properties.setProperty("prepareThreshold", "0");
        var pool = new HikariDataSource();
        pool.setJdbcUrl(url);
        pool.setDataSourceProperties(properties);
        pool.setMaximumPoolSize(4);
        pool.setMinimumIdle(1);
        pool.setConnectionTimeout(5000);
        pool.setValidationTimeout(2000);
        pool.setMaxLifetime(600_000);
        return pool;
    }

    PushStore pushStore() { return new PushStore(schema); }
    SocialPushStore socialPushStore() { return new SocialPushStore(schema); }
    CropPushStore cropPushStore() { return crops; }
    @Override public void close() { pool.close(); }

    void initialize(UUID owner) {
        initialize(owner,Instant.now());
    }
    void initialize(UUID owner,Instant registeredAt) {
        transaction(owner, tx -> {
            tx.execute("CREATE SCHEMA IF NOT EXISTS " + schema);
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".players (id uuid PRIMARY KEY, name varchar(80) NOT NULL, active boolean NOT NULL)");
            // Existing rows predate this release; new registrations receive authoritative server time.
            tx.execute("ALTER TABLE " + schema + ".players ADD COLUMN IF NOT EXISTS registered_at timestamptz NOT NULL DEFAULT '1970-01-01 00:00:00+00'");
            tx.execute("ALTER TABLE " + schema + ".players ALTER COLUMN registered_at SET DEFAULT CURRENT_TIMESTAMP");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".farms (owner uuid PRIMARY KEY REFERENCES " + schema
                    + ".players(id), ruleset text NOT NULL, revision bigint NOT NULL CHECK(revision > 0), game_time timestamptz NOT NULL, snapshot jsonb NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".receipts (actor uuid NOT NULL, request_id uuid NOT NULL, hash text NOT NULL, response jsonb NOT NULL, PRIMARY KEY(actor,request_id))");
            tx.execute("ALTER TABLE " + schema + ".receipts ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '24 hours')");
            tx.execute("CREATE INDEX IF NOT EXISTS receipts_expiry_idx ON " + schema + ".receipts(expires_at)");
            tx.execute("CREATE INDEX IF NOT EXISTS receipts_actor_expiry_idx ON " + schema + ".receipts(actor,expires_at)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".friendships (a uuid NOT NULL REFERENCES " + schema
                    + ".players(id), b uuid NOT NULL REFERENCES " + schema + ".players(id), PRIMARY KEY(a,b), CHECK(a::text < b::text))");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".invitations (hash text PRIMARY KEY, owner uuid NOT NULL REFERENCES "
                    + schema + ".players(id), used_by uuid, expires_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".theft_cooldowns (actor uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), last_stolen_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".pest_cooldowns (actor uuid NOT NULL REFERENCES "
                    + schema + ".players(id), kind text NOT NULL CHECK(kind IN ('SPREAD_INSECTS','SPREAD_WEEDS')), "
                    + "last_applied_at timestamptz NOT NULL, PRIMARY KEY(actor,kind))");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".pest_origins (owner uuid NOT NULL REFERENCES " + schema + ".players(id), plot_id integer NOT NULL CHECK(plot_id BETWEEN 0 AND 29), "
                    + "kind text NOT NULL CHECK(kind IN ('SPREAD_INSECTS','SPREAD_WEEDS')), actor uuid NOT NULL REFERENCES " + schema + ".players(id), "
                    + "harvest_revision bigint NOT NULL CHECK(harvest_revision >= 0), arrived_at text NOT NULL, PRIMARY KEY(owner,plot_id,kind))");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".daily_allowances (actor uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), last_claimed_day date NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".login_reward_progress (owner uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), last_claim_date date, completed_day integer NOT NULL CHECK(completed_day BETWEEN 0 AND 30), "
                    + "cycle bigint NOT NULL CHECK(cycle > 0), total_claims bigint NOT NULL CHECK(total_claims > 0), "
                    + "created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".weekly_task_progress (owner uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), week_start date NOT NULL CHECK(extract(isodow FROM week_start)=7), "
                    + "harvests integer NOT NULL CHECK(harvests BETWEEN 0 AND 12), animals integer NOT NULL CHECK(animals BETWEEN 0 AND 5), "
                    + "love integer NOT NULL CHECK(love BETWEEN 0 AND 30), updated_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".achievement_progress (owner uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), clean bigint NOT NULL DEFAULT 0 CHECK(clean >= 0), plant bigint NOT NULL DEFAULT 0 CHECK(plant >= 0), "
                    + "harvest bigint NOT NULL DEFAULT 0 CHECK(harvest >= 0), spread bigint NOT NULL DEFAULT 0 CHECK(spread >= 0), "
                    + "steal bigint NOT NULL DEFAULT 0 CHECK(steal >= 0), green_spent numeric(20,1) NOT NULL DEFAULT 0 CHECK(green_spent >= 0), "
                    + "unlocked text NOT NULL DEFAULT '' CHECK(unlocked ~ '^([a-z0-9-]{1,40}(,[a-z0-9-]{1,40})*)?$'), "
                    + "equipped_title varchar(40), updated_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".farm_backgrounds (owner uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), owned text NOT NULL DEFAULT '' CHECK(owned ~ '^([a-z_]{1,40}(,[a-z_]{1,40})*)?$'), "
                    + "active varchar(40) NOT NULL DEFAULT 'default', updated_at timestamptz NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".farm_decorations ("
                    + "owner uuid NOT NULL REFERENCES " + schema + ".players(id), "
                    + "category varchar(40) NOT NULL CHECK(category IN ('MAIN_HOUSE','DOG_HOUSE','FENCE')), "
                    + "owned text NOT NULL DEFAULT '' CHECK(owned ~ '^([a-z0-9_]{1,40}(,[a-z0-9_]{1,40})*)?$'), "
                    + "active varchar(40) NOT NULL DEFAULT 'default', "
                    + "updated_at timestamptz NOT NULL, "
                    + "PRIMARY KEY(owner, category))");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".cooperative_xp (actor uuid PRIMARY KEY REFERENCES "
                    + schema + ".players(id), day date NOT NULL, xp integer NOT NULL CHECK(xp >= 0))");
            tx.execute("CREATE TABLE IF NOT EXISTS "+schema+".update_note_views (actor uuid PRIMARY KEY REFERENCES "+schema
                    +".players(id), version varchar(80) NOT NULL, seen_day date NOT NULL)");
            tx.execute("CREATE TABLE IF NOT EXISTS " + schema + ".seed_gifts (id uuid PRIMARY KEY, sender uuid NOT NULL REFERENCES "
                    + schema + ".players(id), recipient uuid NOT NULL REFERENCES " + schema + ".players(id), crop_id varchar(60) NOT NULL, "
                    + "quantity int NOT NULL CHECK(quantity BETWEEN 1 AND 5), created_at timestamptz NOT NULL, "
                    + "state text NOT NULL CHECK(state='DELIVERED'), CHECK(sender<>recipient))");
            tx.execute("CREATE INDEX IF NOT EXISTS seed_gifts_pair_idx ON " + schema + ".seed_gifts(sender,recipient,created_at DESC)");
            tx.execute("CREATE INDEX IF NOT EXISTS seed_gifts_recipient_idx ON " + schema + ".seed_gifts(recipient,created_at DESC)");
            pushStore().initialize(tx);
            cropPushStore().initialize(tx);
            socialPushStore().initialize(tx);
            tx.execute("CREATE TABLE IF NOT EXISTS "+schema+".away_reports (owner uuid PRIMARY KEY REFERENCES "+schema
                    +".players(id), last_seen_at timestamptz NOT NULL, ledger jsonb NOT NULL, pending jsonb)");
            tx.execute("ALTER TABLE "+schema+".away_reports ADD COLUMN IF NOT EXISTS pending jsonb");
            tx.execute("REVOKE ALL ON SCHEMA " + schema + " FROM PUBLIC");
            for (String table : List.of("players", "farms", "receipts", "friendships", "invitations", "theft_cooldowns", "pest_cooldowns", "pest_origins", "daily_allowances", "login_reward_progress", "weekly_task_progress", "achievement_progress", "farm_backgrounds", "farm_decorations", "cooperative_xp", "update_note_views", "seed_gifts", "push_subscriptions", "push_tests", "push_events", "crop_push_jobs", "crop_push_deliveries", "social_push_devices", "social_push_cursors", "social_push_deliveries", "away_reports")) {
                tx.execute("ALTER TABLE " + schema + "." + table + " ENABLE ROW LEVEL SECURITY");
                tx.execute("REVOKE ALL ON " + schema + "." + table + " FROM PUBLIC");
            }
            for (String role : List.of("anon", "authenticated")) {
                if (!tx.query("SELECT 1 FROM pg_roles WHERE rolname=?", r -> r.getInt(1), role).isEmpty()) {
                    tx.execute("REVOKE ALL ON SCHEMA " + schema + " FROM " + role);
                    tx.execute("REVOKE ALL ON ALL TABLES IN SCHEMA " + schema + " FROM " + role);
                }
            }
            tx.execute("INSERT INTO " + schema + ".players (id,name,active,registered_at) VALUES (?, ?, true, ?) ON CONFLICT(id) DO NOTHING", owner, "Minha fazenda", java.sql.Timestamp.from(registeredAt));
            return null;
        });
    }

    <T> T transaction(UUID actor, Function<Tx, T> operation) {
        return transaction(actor, operation, false);
    }

    <T> T probe(UUID actor, Function<Tx, T> operation) {
        return transaction(actor, operation, true);
    }

    private <T> T transaction(UUID actor, Function<Tx, T> operation, boolean diagnostic) {
        long acquisitionStarted = System.nanoTime();
        try (Connection connection = pool.getConnection()) {
            RequestTimings.connection(acquisitionStarted);
            long transactionStarted = System.nanoTime();
            connection.setAutoCommit(false);
            try {
                Tx tx = new Tx(connection, diagnostic);
                tx.lock("actor:" + actor);
                T result = operation.apply(tx);
                if (tx.pendingSaves != null) throw new IllegalStateException("Incomplete receipt transaction");
                if (diagnostic) connection.rollback();
                else connection.commit();
                return result;
            } catch (RuntimeException e) {
                try {
                    connection.rollback();
                } catch (SQLException rollback) {
                    e.addSuppressed(rollback);
                }
                throw e;
            } finally {
                RequestTimings.database(transactionStarted);
            }

        } catch (SQLException e) {
            System.err.println(
                    "DB_DIAGNOSTIC sqlState=" + e.getSQLState()
                            + " exception=" + e.getClass().getSimpleName()
                            + " cause=" + (e.getCause() == null
                            ? "none"
                            : e.getCause().getClass().getSimpleName())
            );

            throw new ApiFailure(
                    503,
                    "Banco indisponível; tente novamente com o mesmo identificador de ação."
            );
        }
    }

    final class Tx {
        private final Connection connection;
        private final boolean diagnostic;
        private final Map<UUID, Player> players = new HashMap<>();
        private Map<UUID, FarmWrite> pendingSaves;
        Tx(Connection connection, boolean diagnostic) { this.connection = connection; this.diagnostic = diagnostic; }
        void benchmarkPlayer(UUID id) {
            if (!diagnostic) throw new IllegalStateException("Synthetic participants require a rollback probe");
            execute("INSERT INTO " + schema + ".players (id,name,active) VALUES (?, 'Latency benchmark', true)", id);
        }
        void lock(String key) { query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", r -> 0, key); }
        void lockFarms(UUID... owners) { Arrays.stream(owners).map(UUID::toString).distinct().sorted().forEach(id -> lock("farm:" + id)); }
        Instant lastTheft(UUID actor) {
            return first(query("SELECT last_stolen_at FROM " + schema + ".theft_cooldowns WHERE actor=?",
                    row -> row.getTimestamp(1).toInstant(), actor));
        }
        Instant lastPest(UUID actor, String kind) {
            return first(query("SELECT last_applied_at FROM " + schema + ".pest_cooldowns WHERE actor=? AND kind=?",
                    row -> row.getTimestamp(1).toInstant(), actor, kind));
        }
        void recordPest(UUID actor, String kind, Instant now) {
            execute("INSERT INTO " + schema + ".pest_cooldowns (actor,kind,last_applied_at) VALUES (?,?,?) "
                    + "ON CONFLICT(actor,kind) DO UPDATE SET last_applied_at=EXCLUDED.last_applied_at",
                    actor, kind, java.sql.Timestamp.from(now));
        }
        PestOrigin pestOrigin(UUID owner, int plotId, String kind) {
            return first(query("SELECT actor,harvest_revision,arrived_at FROM " + schema + ".pest_origins WHERE owner=? AND plot_id=? AND kind=?",
                    row -> new PestOrigin(row.getObject(1, UUID.class), row.getLong(2), row.getString(3)), owner, plotId, kind));
        }
        void recordPestOrigin(UUID owner, int plotId, String kind, UUID actor, long harvestRevision, String arrivedAt) {
            execute("INSERT INTO " + schema + ".pest_origins(owner,plot_id,kind,actor,harvest_revision,arrived_at) VALUES(?,?,?,?,?,?) "
                            + "ON CONFLICT(owner,plot_id,kind) DO UPDATE SET actor=EXCLUDED.actor,harvest_revision=EXCLUDED.harvest_revision,arrived_at=EXCLUDED.arrived_at",
                    owner, plotId, kind, actor, harvestRevision, arrivedAt);
        }
        void deletePestOrigin(UUID owner, int plotId, String kind) {
            execute("DELETE FROM " + schema + ".pest_origins WHERE owner=? AND plot_id=? AND kind=?", owner, plotId, kind);
        }
        AwayLedger awayLedger(UUID owner) {
            return first(query("SELECT last_seen_at,ledger FROM " + schema + ".away_reports WHERE owner=?",
                    r -> AwayLedger.fromJson(r.getTimestamp(1).toInstant(), JsonParser.parseString(r.getString(2)).getAsJsonObject()), owner));
        }
        void saveAwayLedger(UUID owner, AwayLedger ledger) {
            execute("INSERT INTO " + schema + ".away_reports (owner,last_seen_at,ledger) VALUES (?,?,?::jsonb) "
                    + "ON CONFLICT(owner) DO UPDATE SET last_seen_at=EXCLUDED.last_seen_at,ledger=EXCLUDED.ledger",
                    owner, java.sql.Timestamp.from(ledger.lastSeenAt()), ledger.toJson().toString());
        }
        /** The report waiting for the client's acknowledgement; it survives lost responses and reloads. */
        JsonObject pendingAwayReport(UUID owner) {
            return first(query("SELECT pending FROM " + schema + ".away_reports WHERE owner=? AND pending IS NOT NULL",
                    r -> JsonParser.parseString(r.getString(1)).getAsJsonObject(), owner));
        }
        void savePendingAwayReport(UUID owner, JsonObject report) {
            execute("UPDATE " + schema + ".away_reports SET pending=?::jsonb WHERE owner=?", report.toString(), owner);
        }
        /** Idempotent: only the report with this id is cleared, so a stale acknowledgement never hides a newer one. */
        void acknowledgeAwayReport(UUID owner, String id) {
            execute("UPDATE " + schema + ".away_reports SET pending=NULL WHERE owner=? AND pending->>'id'=?", owner, id);
        }
        void recordTheft(UUID actor, Instant now) {
            execute("INSERT INTO " + schema + ".theft_cooldowns (actor,last_stolen_at) VALUES (?,?) "
                    + "ON CONFLICT(actor) DO UPDATE SET last_stolen_at=EXCLUDED.last_stolen_at",
                    actor, java.sql.Timestamp.from(now));
        }
        int cooperativeXp(UUID actor, LocalDate day) {
            Integer xp = first(query("SELECT xp FROM " + schema + ".cooperative_xp WHERE actor=? AND day=?",
                    row -> row.getInt(1), actor, day));
            return xp == null ? 0 : xp;
        }
        /** One row per actor; a new UTC day replaces the previous day's total. */
        void addCooperativeXp(UUID actor, LocalDate day, int xp) {
            execute("INSERT INTO " + schema + ".cooperative_xp AS c (actor,day,xp) VALUES (?,?,?) ON CONFLICT(actor) DO UPDATE "
                    + "SET xp=CASE WHEN c.day=EXCLUDED.day THEN c.xp+EXCLUDED.xp ELSE EXCLUDED.xp END, day=EXCLUDED.day",
                    actor, day, xp);
        }
        Instant lastGift(UUID sender, UUID recipient) {
            return first(query("SELECT created_at FROM " + schema + ".seed_gifts WHERE sender=? AND recipient=? ORDER BY created_at DESC LIMIT 1",
                    row -> row.getTimestamp(1).toInstant(), sender, recipient));
        }
        void recordGift(UUID id, UUID sender, UUID recipient, String cropId, int quantity, Instant now) {
            execute("INSERT INTO " + schema + ".seed_gifts (id,sender,recipient,crop_id,quantity,created_at,state) VALUES (?,?,?,?,?,?,'DELIVERED')",
                    id, sender, recipient, cropId, quantity, java.sql.Timestamp.from(now));
        }
        List<Gift> gifts(UUID player) {
            return query("SELECT g.id,g.sender,s.name,g.recipient,r.name,g.crop_id,g.quantity,g.created_at,g.state FROM " + schema
                    + ".seed_gifts g JOIN " + schema + ".players s ON s.id=g.sender JOIN " + schema + ".players r ON r.id=g.recipient "
                    + "WHERE g.sender=? OR g.recipient=? ORDER BY g.created_at DESC LIMIT 50",
                    r -> new Gift(r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getString(3), r.getObject(4, UUID.class),
                            r.getString(5), r.getString(6), r.getInt(7), r.getTimestamp(8).toInstant(), r.getString(9)), player, player);
        }
        Player player(UUID id) {
            // FOR SHARE keeps this row stable until the transaction ends; never cache across requests.
            if (!players.containsKey(id)) players.put(id, first(query("SELECT id,name,active,registered_at FROM " + schema + ".players WHERE id=? FOR SHARE",
                    r -> new Player(r.getObject(1, UUID.class), r.getString(2), r.getBoolean(3),r.getTimestamp(4).toInstant()), id)));
            return players.get(id);
        }
        void setActive(UUID id, boolean active) {
            execute("UPDATE " + schema + ".players SET active=? WHERE id=?", active, id);
            players.remove(id);
        }
        void updateName(UUID id, String name) {
            execute("UPDATE " + schema + ".players SET name=? WHERE id=? AND active AND name<>?", name, id, name);
            players.remove(id);
        }
        void addPlayer(UUID id, String name, int limit, Instant registeredAt) {
            lock("membership");
            if (player(id) != null) return;
            int count = query("SELECT count(*) FROM " + schema + ".players WHERE active", r -> r.getInt(1)).getFirst();
            if (count >= limit) throw new ApiFailure(409, "O grupo de teste atingiu o limite de participantes.");
            execute("INSERT INTO " + schema + ".players (id,name,active,registered_at) VALUES (?,?,true,?)", id, name,java.sql.Timestamp.from(registeredAt));
            players.remove(id);
        }
        Farm farm(UUID owner) {
            return first(query("SELECT f.snapshot,f.revision,f.game_time,f.ruleset,a.last_claimed_day FROM " + schema
                    + ".farms f LEFT JOIN " + schema + ".daily_allowances a ON a.actor=f.owner WHERE f.owner=? FOR UPDATE OF f", r -> {
                if (!GameSave.supports(r.getString(4)))
                    throw new ApiFailure(503, "Versão da fazenda online incompatível.");
                var snapshot = JsonParser.parseString(r.getString(1));
                br.com.colheitafeliz.persistence.CropSaleJsonValidation.validate(snapshot);
                br.com.colheitafeliz.persistence.NotificationJsonValidation.validate(snapshot);
                br.com.colheitafeliz.persistence.AutomationJsonValidation.validate(snapshot);
                br.com.colheitafeliz.persistence.AnimalSaleJsonValidation.validate(snapshot);
                var state = JSON.fromJson(snapshot, GameSnapshot.class);
                br.com.colheitafeliz.persistence.CropSaleJsonValidation.validateTerms(state);
                br.com.colheitafeliz.persistence.AnimalSaleJsonValidation.validateTerms(state);
                return new Farm(state, r.getLong(2), r.getTimestamp(3).toInstant(), r.getObject(5, LocalDate.class));
            }, owner));
        }
        void recordAllowance(UUID actor, LocalDate day) {
            execute("INSERT INTO " + schema + ".daily_allowances (actor,last_claimed_day) VALUES (?,?) "
                    + "ON CONFLICT(actor) DO UPDATE SET last_claimed_day=EXCLUDED.last_claimed_day", actor, day);
        }
        LoginRewardProgress loginRewardProgress(UUID owner) {
            return first(query("SELECT last_claim_date,completed_day,cycle,total_claims FROM " + schema
                            + ".login_reward_progress WHERE owner=?", row -> new LoginRewardProgress(
                            row.getObject(1, LocalDate.class), row.getInt(2), row.getLong(3), row.getLong(4)), owner));
        }
        WeeklyTasks.Progress weeklyTasks(UUID owner) {
            return first(query("SELECT week_start,harvests,animals,love FROM " + schema + ".weekly_task_progress WHERE owner=?",
                    row -> new WeeklyTasks.Progress(row.getObject(1, LocalDate.class), row.getInt(2), row.getInt(3), row.getInt(4)), owner));
        }
        void recordWeeklyTasks(UUID owner, WeeklyTasks.Progress progress, Instant now) {
            execute("INSERT INTO " + schema + ".weekly_task_progress(owner,week_start,harvests,animals,love,updated_at) VALUES(?,?,?,?,?,?) "
                            + "ON CONFLICT(owner) DO UPDATE SET week_start=EXCLUDED.week_start,harvests=EXCLUDED.harvests,"
                            + "animals=EXCLUDED.animals,love=EXCLUDED.love,updated_at=EXCLUDED.updated_at",
                    owner, progress.weekStart(), progress.harvests(), progress.animals(), progress.love(), java.sql.Timestamp.from(now));
        }
        Achievements.Progress achievements(UUID owner) {
            var found = first(query("SELECT clean,plant,harvest,spread,steal,green_spent,unlocked,equipped_title FROM " + schema
                    + ".achievement_progress WHERE owner=?", row -> new Achievements.Progress(row.getLong(1), row.getLong(2), row.getLong(3),
                    row.getLong(4), row.getLong(5), row.getBigDecimal(6),
                    row.getString(7).isEmpty() ? java.util.Set.of() : java.util.Set.of(row.getString(7).split(",")), row.getString(8)), owner));
            return found == null ? Achievements.Progress.empty() : found;
        }
        void addAchievementCounters(UUID owner, Achievements.Delta delta, Instant now) {
            execute("INSERT INTO " + schema + ".achievement_progress AS p(owner,clean,plant,harvest,spread,steal,green_spent,updated_at) "
                            + "VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET clean=p.clean+EXCLUDED.clean,plant=p.plant+EXCLUDED.plant,"
                            + "harvest=p.harvest+EXCLUDED.harvest,spread=p.spread+EXCLUDED.spread,steal=p.steal+EXCLUDED.steal,"
                            + "green_spent=p.green_spent+EXCLUDED.green_spent,updated_at=EXCLUDED.updated_at",
                    owner, delta.clean(), delta.plant(), delta.harvest(), delta.spread(), delta.steal(), delta.green(), java.sql.Timestamp.from(now));
        }
        void saveTitles(UUID owner, java.util.Set<String> unlocked, Achievements.Achievement equipped, Instant now) {
            execute("INSERT INTO " + schema + ".achievement_progress(owner,unlocked,equipped_title,updated_at) VALUES(?,?,?,?) "
                    + "ON CONFLICT(owner) DO UPDATE SET unlocked=EXCLUDED.unlocked,equipped_title=EXCLUDED.equipped_title,updated_at=EXCLUDED.updated_at",
                    owner, String.join(",", new java.util.TreeSet<>(unlocked)), equipped == null ? null : equipped.id(), java.sql.Timestamp.from(now));
        }
        Backgrounds.State backgrounds(UUID owner) {
            var found = first(query("SELECT owned,active FROM " + schema + ".farm_backgrounds WHERE owner=?",
                    row -> new Backgrounds.State(row.getString(1).isEmpty() ? java.util.Set.of() : java.util.Set.of(row.getString(1).split(",")),
                            row.getString(2)), owner));
            return found == null ? Backgrounds.State.initial() : found;
        }
        void saveBackgrounds(UUID owner, Backgrounds.State state, Instant now) {
            execute("INSERT INTO " + schema + ".farm_backgrounds(owner,owned,active,updated_at) VALUES(?,?,?,?) "
                    + "ON CONFLICT(owner) DO UPDATE SET owned=EXCLUDED.owned,active=EXCLUDED.active,updated_at=EXCLUDED.updated_at",
                    owner, String.join(",", new java.util.TreeSet<>(state.owned())), state.active(), java.sql.Timestamp.from(now));
        }
        Decorations.State decorations(UUID owner, Decorations.Category category) {
            var found = first(query("SELECT owned,active FROM " + schema + ".farm_decorations WHERE owner=? AND category=?",
                    row -> new Decorations.State(row.getString(1).isEmpty() ? java.util.Set.of() : java.util.Set.of(row.getString(1).split(",")),
                            row.getString(2)), owner, category.name()));
            return found == null ? Decorations.State.initial() : found;
        }
        void saveDecorations(UUID owner, Decorations.Category category, Decorations.State state, Instant now) {
            execute("INSERT INTO " + schema + ".farm_decorations(owner,category,owned,active,updated_at) VALUES(?,?,?,?,?) "
                    + "ON CONFLICT(owner,category) DO UPDATE SET owned=EXCLUDED.owned,active=EXCLUDED.active,updated_at=EXCLUDED.updated_at",
                    owner, category.name(), String.join(",", new java.util.TreeSet<>(state.owned())), state.active(),
                    java.sql.Timestamp.from(now));
        }
        void recordLoginRewardProgress(UUID owner, LocalDate day, int completedDay, long cycle, long totalClaims, Instant now) {
            execute("INSERT INTO " + schema + ".login_reward_progress(owner,last_claim_date,completed_day,cycle,total_claims,updated_at) "
                            + "VALUES(?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET last_claim_date=EXCLUDED.last_claim_date, "
                            + "completed_day=EXCLUDED.completed_day,cycle=EXCLUDED.cycle,total_claims=EXCLUDED.total_claims,updated_at=EXCLUDED.updated_at",
                    owner, day, completedDay, cycle, totalClaims, java.sql.Timestamp.from(now));
        }
        void save(UUID owner, GameSnapshot snapshot, long revision, Instant now) {
            if (pendingSaves != null) {
                pendingSaves.put(owner, new FarmWrite(owner, snapshot, revision, now));
                return;
            }
            execute("INSERT INTO " + schema + ".farms VALUES (?,?,?,?,?::jsonb) ON CONFLICT(owner) DO UPDATE SET "
                    + "ruleset=EXCLUDED.ruleset,revision=EXCLUDED.revision,game_time=EXCLUDED.game_time,snapshot=EXCLUDED.snapshot",
                    owner, GameSave.RULESET, revision, java.sql.Timestamp.from(now), JSON.toJson(snapshot));
            cropPushStore().reconcileIfEligible(this, owner, snapshot, now);
        }
        Receipt receipt(UUID actor, UUID request) {
            return first(query("SELECT hash,response FROM " + schema + ".receipts WHERE actor=? AND request_id=?",
                    r -> new Receipt(r.getString(1), JsonParser.parseString(r.getString(2)).getAsJsonObject()), actor, request));
        }
        void prepareReceipt(UUID actor, Instant now) {
            // Bounded batches avoid unbounded cleanup work and competing cleaners skip locked rows.
            String expired = "DELETE FROM " + schema + ".receipts WHERE (actor,request_id) IN (SELECT actor,request_id FROM "
                    + schema + ".receipts WHERE expires_at<=?" + (diagnostic ? " AND actor=?" : "")
                    + " ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED)";
            var values = new ArrayList<Object>();
            values.add(java.sql.Timestamp.from(now));
            if (diagnostic) values.add(actor);
            values.add(actor); values.add(java.sql.Timestamp.from(now));
            // Deleted expired rows and counted live rows are disjoint, even under the shared CTE snapshot.
            int count = query("WITH expired AS (" + expired + " RETURNING 1) SELECT count(*) FROM " + schema
                    + ".receipts WHERE actor=? AND expires_at>?", r -> r.getInt(1), values.toArray()).get(0);
            if (count >= RECEIPTS_PER_ACTOR)
                throw new ApiFailure(429, "Limite de 1.000 ações nas últimas 24 horas. Aguarde antes de iniciar outra ação.");
        }
        /** Defer only the writes belonging to the current receipt; remember must flush them before commit. */
        void collectSaves() { pendingSaves = new LinkedHashMap<>(); }
        void remember(UUID actor, UUID request, String hash, JsonObject response, Instant expires) {
            var sql = new StringBuilder();
            var values = new ArrayList<Object>();
            if (pendingSaves != null && !pendingSaves.isEmpty()) {
                sql.append("WITH saved AS (INSERT INTO ").append(schema).append(".farms VALUES ");
                for (var farm : pendingSaves.values()) {
                    if (!values.isEmpty()) sql.append(',');
                    sql.append("(?,?,?,?,?::jsonb)");
                    values.add(farm.owner()); values.add(GameSave.RULESET); values.add(farm.revision());
                    values.add(java.sql.Timestamp.from(farm.time())); values.add(JSON.toJson(farm.snapshot()));
                }
                sql.append(" ON CONFLICT(owner) DO UPDATE SET ruleset=EXCLUDED.ruleset,revision=EXCLUDED.revision,game_time=EXCLUDED.game_time,snapshot=EXCLUDED.snapshot RETURNING owner) ");
            }
            sql.append("INSERT INTO ").append(schema).append(".receipts (actor,request_id,hash,response,expires_at) VALUES (?,?,?,?::jsonb,?)");
            values.add(actor); values.add(request); values.add(hash); values.add(response.toString()); values.add(java.sql.Timestamp.from(expires));
            execute(sql.toString(), values.toArray());
            if (pendingSaves != null) for (var farm : pendingSaves.values())
                cropPushStore().reconcileIfEligible(this, farm.owner(), farm.snapshot(), farm.time());
            pendingSaves = null;
        }
        void invite(String hash, UUID owner, Instant expires) {
            execute("INSERT INTO " + schema + ".invitations VALUES (?,?,NULL,?)", hash, owner, java.sql.Timestamp.from(expires));
        }
        Invitation invitation(String hash) {
            return first(query("SELECT owner,used_by,expires_at FROM " + schema + ".invitations WHERE hash=? FOR UPDATE",
                    r -> new Invitation(r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getTimestamp(3).toInstant()), hash));
        }
        void accept(String hash, UUID user) { execute("UPDATE " + schema + ".invitations SET used_by=? WHERE hash=?", user, hash); }
        void befriend(UUID one, UUID two) {
            List<String> ids = List.of(one.toString(), two.toString()).stream().sorted().toList();
            execute("INSERT INTO " + schema + ".friendships VALUES (?,?) ON CONFLICT DO NOTHING", UUID.fromString(ids.get(0)), UUID.fromString(ids.get(1)));
        }
        boolean friends(UUID one, UUID two) {
            return !query("SELECT 1 FROM " + schema + ".friendships WHERE (a=? AND b=?) OR (a=? AND b=?)", r -> 1, one, two, two, one).isEmpty();
        }
        boolean claimUpdateNotes(UUID actor,String version,LocalDate day){
            return !query("INSERT INTO "+schema+".update_note_views AS previous(actor,version,seen_day) VALUES (?,?,?) "
                    +"ON CONFLICT(actor) DO UPDATE SET version=EXCLUDED.version,seen_day=EXCLUDED.seen_day "
                    +"WHERE previous.version<>EXCLUDED.version OR previous.seen_day<EXCLUDED.seen_day RETURNING actor",
                    r->r.getObject(1,UUID.class),actor,version,day).isEmpty();
        }
        List<Friend> friends(UUID actor,Instant now) {
            // The equipped title comes in the same query, so the list never runs one lookup per friend.
            return query("SELECT p.id,p.name,p.active,g.snapshot->'avatar',g.snapshot->>'vipExpiresAt',a.equipped_title FROM " + schema + ".players p JOIN " + schema
                    + ".friendships f ON p.id=CASE WHEN f.a=? THEN f.b ELSE f.a END LEFT JOIN " + schema
                    + ".farms g ON g.owner=p.id LEFT JOIN " + schema + ".achievement_progress a ON a.owner=p.id WHERE (f.a=? OR f.b=?) AND p.active",
                    r -> new Friend(r.getObject(1, UUID.class), r.getString(2), r.getBoolean(3),publicAvatar(r.getString(4)),
                            r.getString(5)!=null&&now.isBefore(Instant.parse(r.getString(5))),r.getString(6)), actor, actor, actor);
        }
        private br.com.colheitafeliz.game.PlayerAvatar publicAvatar(String json){
            var avatar=json==null?com.google.gson.JsonNull.INSTANCE:JsonParser.parseString(json);
            if(avatar.isJsonNull())return new br.com.colheitafeliz.game.PlayerAvatar("classic",null);
            var wrapper=new com.google.gson.JsonObject();wrapper.add("avatar",avatar);
            br.com.colheitafeliz.persistence.NotificationJsonValidation.validate(wrapper);
            return JSON.fromJson(avatar,br.com.colheitafeliz.game.PlayerAvatar.class);
        }
        void execute(String sql, Object... values) {
            try (PreparedStatement statement = prepare(sql, values)) { statement.execute(); }
            catch (SQLException e) { throw new ApiFailure(503, "Não foi possível confirmar a transação."); }
        }
        <T> List<T> query(String sql, Mapper<T> mapper, Object... values) {
            try (PreparedStatement statement = prepare(sql, values); ResultSet rows = statement.executeQuery()) {
                List<T> result = new ArrayList<>();
                while (rows.next()) result.add(mapper.map(rows));
                return result;
            } catch (SQLException e) { throw new ApiFailure(503, "Não foi possível consultar a fazenda."); }
        }
        private PreparedStatement prepare(String sql, Object[] values) throws SQLException {
            PreparedStatement statement = connection.prepareStatement(sql);
            try {
                for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
                return statement;
            } catch (SQLException e) { statement.close(); throw e; }
        }
    }
    @FunctionalInterface interface Mapper<T> { T map(ResultSet rows) throws SQLException; }
    private static <T> T first(List<T> values) { return values.isEmpty() ? null : values.getFirst(); }
}
