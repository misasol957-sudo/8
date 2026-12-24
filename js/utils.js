/**
 * utils.js — Чистые функции игровой логики (используются в игре и в автотестах).
 * Экспорт: window.GameUtils (браузер) / module.exports (Node).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameUtils = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Ограничивает значение диапазоном.
   */
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /**
   * AABB-пересечение двух прямоугольников.
   * @returns {boolean}
   */
  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  /**
   * Проверка столкновения игрока с объектом (с небольшим допуском).
   */
  function intersects(ax, ay, aw, ah, bx, by, bw, bh, inset) {
    const i = inset || 0;
    return rectsOverlap(
      { x: ax + i, y: ay + i, w: aw - i * 2, h: ah - i * 2 },
      { x: bx + i, y: by + i, w: bw - i * 2, h: bh - i * 2 }
    );
  }

  /**
   * Определяет, stomp-ли ли игрок врага сверху.
   * playerPrevY/playerY — позиция до и после перемещения.
   */
  function isStomp(playerPrevBottom, playerBottom, enemyTop, playerVy, tolerance) {
    const tol = typeof tolerance === 'number' ? tolerance : 10;
    return playerPrevBottom <= enemyTop + tol && playerBottom >= enemyTop && playerVy > 0;
  }

  /**
   * Формула расчёта очков за действие.
   *
   * Формула:
   *   base = actionBase (монета=100, враг=200, бонус=150, финиш=500)
   *   comboMult = 1 + (combo - 1) * 0.25
   *   levelMult = 1 + (level - 1) * 0.15
   *   buffMult  = doubleScoreActive ? 2 : 1
   *   total = round(base * comboMult * levelMult * buffMult + timeBonus)
   *
   * @param {object} params
   * @returns {number}
   */
  function calculateScore(params) {
    const actionBase = Math.max(0, Number(params.actionBase) || 0);
    const combo = Math.max(1, Number(params.combo) || 1);
    const level = Math.max(1, Number(params.level) || 1);
    const doubleScoreActive = Boolean(params.doubleScoreActive);
    const timeBonus = Math.max(0, Number(params.timeBonus) || 0);

    const comboMult = 1 + (combo - 1) * 0.25;
    const levelMult = 1 + (level - 1) * 0.15;
    const buffMult = doubleScoreActive ? 2 : 1;

    return Math.round(actionBase * comboMult * levelMult * buffMult + timeBonus);
  }

  /**
   * Формула расчёта "урона" по врагу (сколько жизней врага снимает удар).
   * Используется при прыжке на врага/атаке.
   *
   * Формула:
   *   baseDamage = 1
   *   powerBuff = powerActive ? 2 : 1
   *   crit = combo >= 3 ? 1.5 : 1
   *   damage = baseDamage * powerBuff * crit
   */
  function calculateDamage(params) {
    const powerActive = Boolean(params && params.powerActive);
    const combo = Math.max(1, Number(params && params.combo) || 1);
    const baseDamage = 1;
    const powerBuff = powerActive ? 2 : 1;
    const crit = combo >= 3 ? 1.5 : 1;
    return baseDamage * powerBuff * crit;
  }

  /**
   * Применяет тик таймеров баффов.
   * @param {Object<string, number>} buffs - {speed: secondsLeft, ...}
   * @param {number} dt
   * @returns {Object<string, number>} новый объект баффов
   */
  function tickBuffs(buffs, dt) {
    const out = {};
    const source = buffs || {};
    for (const key of Object.keys(source)) {
      const next = Math.max(0, (Number(source[key]) || 0) - dt);
      if (next > 0) out[key] = next;
    }
    return out;
  }

  /**
   * Проверяет, активен ли бафф.
   */
  function hasBuff(buffs, name) {
    return !!(buffs && Number(buffs[name]) > 0);
  }

  /**
   * Рецепты крафта.
   * Ингредиенты — id предметов. Результат — бафф/эффект.
   */
  const CRAFT_RECIPES = [
    {
      id: 'potion',
      name: 'Зелье лечения',
      ingredients: ['herb', 'herb'],
      result: { type: 'heal', amount: 1 },
      description: 'Восстанавливает 1 жизнь'
    },
    {
      id: 'shield',
      name: 'Щит',
      ingredients: ['crystal', 'herb'],
      result: { type: 'buff', buff: 'shield', duration: 10 },
      description: 'Щит на 10 секунд'
    },
    {
      id: 'speed',
      name: 'Эликсир скорости',
      ingredients: ['mushroom', 'crystal'],
      result: { type: 'buff', buff: 'speed', duration: 8 },
      description: 'Ускорение на 8 секунд'
    },
    {
      id: 'double',
      name: 'Зелье двойных очков',
      ingredients: ['mushroom', 'herb'],
      result: { type: 'buff', buff: 'doubleScore', duration: 12 },
      description: 'x2 очки на 12 секунд'
    },
    {
      id: 'power',
      name: 'Зелье силы',
      ingredients: ['mushroom', 'mushroom'],
      result: { type: 'buff', buff: 'power', duration: 10 },
      description: 'Двойной урон на 10 секунд'
    }
  ];

  /**
   * Пытается скрафтить предмет из двух выбранных ингредиентов.
   * @param {string[]} inventory - массив id предметов
   * @param {number} indexA
   * @param {number} indexB
   * @returns {{ok:boolean, recipe?:object, newInventory?:string[], reason?:string}}
   */
  function craftFromInventory(inventory, indexA, indexB) {
    if (!Array.isArray(inventory)) return { ok: false, reason: 'Инвентарь недоступен' };
    if (indexA === indexB) return { ok: false, reason: 'Выберите два разных слота' };
    if (indexA < 0 || indexB < 0 || indexA >= inventory.length || indexB >= inventory.length) {
      return { ok: false, reason: 'Слот пуст' };
    }
    const a = inventory[indexA];
    const b = inventory[indexB];
    if (!a || !b) return { ok: false, reason: 'Слот пуст' };

    const sorted = [a, b].slice().sort();
    const recipe = CRAFT_RECIPES.find((r) => {
      const rSorted = r.ingredients.slice().sort();
      return rSorted.length === sorted.length && rSorted.every((v, i) => v === sorted[i]);
    });

    if (!recipe) {
      return { ok: false, reason: 'Рецепт не найден' };
    }

    // Удаляем два ингредиента (сначала больший индекс, чтобы не сдвигать меньший)
    const newInventory = inventory.slice();
    const maxIdx = Math.max(indexA, indexB);
    const minIdx = Math.min(indexA, indexB);
    newInventory.splice(maxIdx, 1);
    newInventory.splice(minIdx, 1);

    return { ok: true, recipe: recipe, newInventory: newInventory };
  }

  /**
   * Генерирует плоский массив платформ для уровня.
   * Возвращает массив объектов {x,y,w,h,type}.
   * Детерминированный по seed (простая LCG).
   */
  function seededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function generateLevelLayout(level, tileSize) {
    const T = tileSize || 40;
    const rnd = seededRandom(1000 + level * 137);
    const platforms = [];
    const groundY = 12; // в тайлах
    const widthTiles = 90 + level * 10;

    // Земля с ямами
    let x = 0;
    while (x < widthTiles) {
      const gap = x > 10 && rnd() < Math.min(0.22, 0.08 + level * 0.015);
      if (gap) {
        const gapW = 2 + Math.floor(rnd() * 2);
        x += gapW;
        continue;
      }
      const segW = 4 + Math.floor(rnd() * 8);
      platforms.push({ x: x * T, y: groundY * T, w: segW * T, h: 3 * T, type: 'ground' });
      x += segW;
    }

    // Парящие платформы (без пересечений, с проходимыми зазорами)
    const floatCount = 8 + level * 2;
    const floatRows = [7, 8, 9]; // безопасные высоты (зазор до земли достаточный для игрока)
    const usedFloat = []; // [x, right] уже занятые горизонтали
    for (let i = 0; i < floatCount; i++) {
      const pw = (2 + Math.floor(rnd() * 3)) * T; // 2..4 тайла ширины
      let placed = false;
      for (let attempt = 0; attempt < 300 && !placed; attempt++) {
        const candPx = (8 + Math.floor(rnd() * (widthTiles - 16))) * T;
        if (candPx < 280) continue;
        if (candPx + pw > (widthTiles - 10) * T) continue;
        // не пересекаемся с уже взятыми горизонталию (с запасом 24px)
        const conflict = usedFloat.some(([ux, uxR]) => candPx < uxR || candPx + pw + 24 > ux);
        if (conflict) continue;
        usedFloat.push([candPx, candPx + pw + 24]);
        const py = floatRows[Math.floor(rnd() * floatRows.length)] * T;
        platforms.push({ x: candPx, y: py, w: pw, h: T, type: 'float' });
        placed = true;
      }
      if (!placed) break;
    }

    // Финишная площадка
    platforms.push({ x: (widthTiles - 6) * T, y: groundY * T, w: 8 * T, h: 3 * T, type: 'ground' });

    return {
      platforms,
      width: widthTiles * T,
      height: (groundY + 3) * T,
      goalX: (widthTiles - 4) * T,
      goalY: groundY * T - 64 // флаг стоит на земле
    };
  }

  return {
    clamp: clamp,
    rectsOverlap: rectsOverlap,
    intersects: intersects,
    isStomp: isStomp,
    calculateScore: calculateScore,
    calculateDamage: calculateDamage,
    tickBuffs: tickBuffs,
    hasBuff: hasBuff,
    CRAFT_RECIPES: CRAFT_RECIPES,
    craftFromInventory: craftFromInventory,
    seededRandom: seededRandom,
    generateLevelLayout: generateLevelLayout
  };
});
