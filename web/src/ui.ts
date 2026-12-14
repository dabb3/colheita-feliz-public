import type { Farm, Catalog, CommandFields, Friend } from "./types.ts";
import {avatarSource,type AvatarChoice} from './avatar.ts';
import { animalPath, measureSpriteFootprint } from "./presentation.ts";
import { fertilizerDuration, formatNumber, xpPercent, purchaseLock, seedGrowthLabel, CROP_TIME_NOTICE, dailyAllowanceText } from "./ui-presentation.ts";

export function text(tag: string, value: string, className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}
export function image(path: string, className = "", loading?: "eager" | "lazy") {
  const node = document.createElement("img");
  if (path === "classic/crops/plants_phase_one_to_five/caviar_5.png")
    node.onload = () => {
      node.onload = null;
      try {
        const canvas = document.createElement("canvas"),
          context = canvas.getContext("2d");
        if (!context) return;
        canvas.width = node.naturalWidth;
        canvas.height = node.naturalHeight;
        context.drawImage(node, 0, 0);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height),
          bounds = measureSpriteFootprint(canvas.width, canvas.height, (x, y) => data[(y * canvas.width + x) * 4 + 3]);
        canvas.width = bounds.width;
        canvas.height = bounds.height;
        context.drawImage(node, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
        node.src = canvas.toDataURL();
      } catch {
        // Canvas pixel access may be unavailable; keep the original thumbnail.
      }
    };
  node.alt = "";
  node.className = className;
  if (loading) node.loading = loading;
  node.src = "/assets/" + path;
  return node;
}
export function control(label: string, action: () => void) {
  const node = text("button", label) as HTMLButtonElement;
  node.type = "button";
  node.setAttribute("data-focus-key", label);
  node.onclick = action;
  return node;
}

export function vipBadge(){const badge=text('span','♛ VIP','public-vip-badge');badge.setAttribute('aria-label','VIP ativo');return badge;}
export function friendAvatar(friend:Friend){
 const node=image('classic/icons/avatar_masculino.png','friend-avatar');
 node.referrerPolicy='no-referrer';node.loading='lazy';node.alt=`Avatar de ${friend.name}`;
 node.src=avatarSource(friend.avatar?.id as AvatarChoice,friend.avatar?.photoUrl??undefined);
 node.onerror=()=>{node.onerror=null;node.src=avatarSource('classic');};
 return node;
}

export function renderDailyAllowance(root: HTMLElement, status: Farm['dailyAllowance'], onClaim: () => void) {
  const model = dailyAllowanceText(status);
  if (!model) return;
  const card = document.createElement('section'); card.className = 'daily-allowance';
  const title = text('h3', model.title); title.prepend(image('classic/icons/moeda-comum.png'));
  const claim = control(model.button, onClaim); claim.disabled = model.disabled;
  card.append(title, text('p', model.description), claim, text('p', model.reset, 'muted'));
  root.append(card);
}

export function renderWallet(
  root: HTMLElement,
  farm: Farm,
  visitedName?: string,
  avatarSource = "/assets/classic/icons/avatar_masculino.png",
  onAvatar?: () => void,
) {
  root.replaceChildren();
  const avatar = image("classic/icons/avatar_masculino.png", "avatar");
  avatar.src = avatarSource;
  avatar.referrerPolicy = "no-referrer";
  avatar.onerror = () => {
    avatar.onerror = null;
    avatar.src = "/assets/classic/icons/avatar_masculino.png";
  };
  const picture = onAvatar ? control("", onAvatar) : avatar;
  if (onAvatar) {
    picture.className = "avatar-picker";
    picture.setAttribute("aria-label", "Trocar avatar");
    picture.append(avatar);
  }
  const info = document.createElement("div");
  info.className = "wallet-info";
  const heading = document.createElement("div");
  heading.className = "farm-heading";
  const name = text(
    "strong",
    visitedName ? `Visitando ${visitedName}` : farm.name,
  );
  name.title = name.textContent ?? "";
  if(farm.vipActive)name.append(vipBadge());
  heading.append(name, text("span", `Nível ${farm.level ?? 1}`, "level-badge"));
  const title = farm.equippedTitle ? text("small", farm.equippedTitle, "player-title") : undefined;
  const progress = document.createElement("progress");
  progress.max = 100;
  progress.value = xpPercent(farm.currentXp, farm.xpToNext);
  progress.setAttribute(
    "aria-label",
    `Experiência: ${formatNumber(farm.currentXp)} de ${formatNumber(farm.xpToNext)} XP`,
  );
  const xp = text(
    "small",
    `${formatNumber(farm.currentXp)} / ${formatNumber(farm.xpToNext)} XP`,
    "xp-label",
  );
  const coins = document.createElement("div");
  coins.className = "balances";
  for (const [icon, value, label] of [
    ["moeda-comum", formatNumber(farm.coins), "ouro"],
    ["moeda-verde", formatNumber(farm.greenCoins), "verdes"],
  ]) {
    const row = document.createElement("div");
    row.setAttribute("aria-label", `${value} ${label}`);
    row.append(image(`classic/icons/${icon}.png`), text("strong", value));
    coins.append(row);
  }
  info.append(heading);
  if (title) info.append(title);
  info.append(progress, xp, coins);
  root.append(picture, info);
}

export function renderMarket(
  root: HTMLElement,
  catalog: Catalog,
  farm: Farm | undefined,
  category: string,
  seedGroup: "common" | "vip",
  onSeedGroup: (group: "common" | "vip") => void,
  onBuy: (fields: CommandFields) => void,
) {
  root.replaceChildren();
  if (category === "crops") {
    const subtabs = document.createElement("div");
    subtabs.className = "tabs seed-tabs";
    for (const [id, label] of [
      ["common", "Comuns"],
      ["vip", "VIP"],
    ] as const) {
      const tab = control(label, () => onSeedGroup(id));
      tab.className = "shop-tab";
      tab.setAttribute("aria-pressed", String(id === seedGroup));
      subtabs.append(tab);
    }
    root.append(subtabs, text("p", CROP_TIME_NOTICE, "muted crop-time-notice"));
  }
  const entries =
    category === "crops"
      ? catalog.crops
          .filter((c) => c.acquisitionSource !== "LOGIN_REWARD")
          .filter((c) => c.vipOnly === (seedGroup === "vip"))
          .map((c) => ({
            id: c.id,
            name: c.name,
            image: `classic/crops/plants_phase_one_to_five/${c.spriteStem}_5.png`,
            details: seedGrowthLabel(c),
            prices: c.seedPrices,
            level: c.requiredLevel,
            vip: c.vipOnly,
            action: "BUY_SEED",
            owned: false,
          }))
      : category === "animals"
        ? catalog.animals.map((a) => ({
            id: a.id,
            name: a.name,
            image:
              a.id === "abelha"
                ? "classic/animals/abelha/abelha.png"
                : animalPath(a.id, "ADULT", false, false, false),
            details: a.productName,
            prices: a.prices,
            level: a.requiredLevel,
            vip: false,
            action: "BUY_ANIMAL",
            owned: !!farm?.animals.some((animal) => animal.id === a.id),
          }))
        : catalog.fertilizers.map((f) => ({
            id: f.id,
            name: f.name,
            image: `classic/icons/adubo-${f.id}.png`,
            details: `Reduz ${fertilizerDuration(f.reductionSeconds)}${f.friendsOnly ? " · em amigos" : ""}`,
            prices: f.prices,
            level: f.requiredLevel,
            vip: false,
            action: "BUY_FERTILIZER",
            owned: false,
          }));
  const scroll = document.createElement("div");
  scroll.className = "market-scroll";
  const grid = document.createElement("div");
  grid.className = "cards market-cards";
  scroll.append(grid);
  root.append(scroll);
  for (const item of entries) {
    const card = document.createElement("article");
    card.className = "card market-card";
    const lock = purchaseLock(
      farm?.level ?? 0,
      item.level,
      item.vip,
      !!farm?.vipActive,
      item.owned,
    );
    if (lock) card.className += " locked";
    const art = image(item.image, "market-art");
    art.loading = "lazy";
    card.append(
      text("h3", item.name),
      art,
      text("p", item.details),
      text("small", `Nível ${item.level}${item.vip ? " · VIP" : ""}`),
    );
    if (lock) card.append(text("span", lock, "lock-badge"));
    for (const [currency, price] of Object.entries(item.prices)) {
      const label = currency === "GOLD" ? "ouro" : "verdes",
        buy = control(`Comprar · ${formatNumber(price)}`, () =>
          onBuy({ action: item.action, itemId: item.id, currency }),
        );
      buy.disabled = !!lock;
      buy.setAttribute(
        "aria-label",
        `Comprar ${item.name} por ${formatNumber(price)} ${label}`,
      );
      buy.title = lock ?? `${formatNumber(price)} ${label}`;
      buy.append(
        image(
          `classic/icons/moeda-${currency === "GOLD" ? "comum" : "verde"}.png`,
          "price-coin",
        ),
      );
      card.append(buy);
    }
    grid.append(card);
  }
  if (!entries.length)
    scroll.append(
      text(
        "p",
        category === "crops" && seedGroup === "vip"
          ? "Nenhuma semente VIP disponível."
          : "Nenhum item nesta categoria.",
        "empty-state",
      ),
    );
}
