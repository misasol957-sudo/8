/**
 * Автотесты для чистых функций игры (utils.js).
 * Запуск: node tests/tests.js
 */
const assert = require('assert');
const utils = require('../js/utils.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  [OK] ' + name);
  } catch (err) {
    failed += 1;
    console.error('  [FAIL] ' + name);
    console.error('    ' + err.message);
  }
}

function approxEqual(actual, expected, eps) {
  const e = typeof eps === 'number' ? eps : 0.0001;
  assert.ok(Math.abs(actual - expected) <= e, `Expected ${expected} ± ${e}, got ${actual}`);
}

console.log('\nAstro/Mario platformer — unit tests\n');

// 1. rectsOverlap
test('rectsOverlap: пересекающиеся прямоугольники', () => {
  assert.strictEqual(utils.rectsOverlap(
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 5, y: 5, w: 10, h: 10 }
  ), true);
});

test('rectsOverlap: не пересекающиеся прямоугольники', () => {
  assert.strictEqual(utils.rectsOverlap(
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 20, y: 20, w: 10, h: 10 }
  ), false);
});

// 2. isStomp
test('isStomp: игрок падает сверху на врага', () => {
  // prevBottom был выше верха врага, текущий bottom пересёк верх, скорость вниз
  assert.strictEqual(utils.isStomp(90, 105, 100, 5, 10), true);
});

test('isStomp: боковое столкновение не считается stomp', () => {
  // Игрок двигался вверх/горизонтально — не stomp
  assert.strictEqual(utils.isStomp(100, 100, 100, -2, 10), false);
});

// 3. calculateScore
test('calculateScore: базовая формула для монеты без баффов', () => {
  // base=100, combo=1, level=1, no double => 100
  assert.strictEqual(utils.calculateScore({
    actionBase: 100, combo: 1, level: 1, doubleScoreActive: false, timeBonus: 0
  }), 100);
});

test('calculateScore: формула с комбо, уровнем, двойными очками и бонусом времени', () => {
  // base=200, combo=3 => mult 1 + (2*0.25)=1.5, level=2 => 1 + 0.15=1.15
  // buff x2 => 200 * 1.5 * 1.15 * 2 = 690, + timeBonus 30 => 720
  assert.strictEqual(utils.calculateScore({
    actionBase: 200, combo: 3, level: 2, doubleScoreActive: true, timeBonus: 30
  }), 720);
});

// 4. calculateDamage
test('calculateDamage: обычный удар', () => {
  approxEqual(utils.calculateDamage({ powerActive: false, combo: 1 }), 1);
});

test('calculateDamage: усиленный удар с power-баффом и комбо', () => {
  // 1 * 2 (power) * 1.5 (combo>=3) = 3
  approxEqual(utils.calculateDamage({ powerActive: true, combo: 4 }), 3);
});

// 5. tickBuffs
test('tickBuffs: уменьшает таймеры и удаляет истёкшие', () => {
  const result = utils.tickBuffs({ speed: 2.0, shield: 0.3 }, 0.5);
  approxEqual(result.speed, 1.5);
  assert.strictEqual(result.shield, undefined); // 0.3 - 0.5 <= 0 => удалён
});

// 6. craftFromInventory
test('craftFromInventory: успешный крафт зелья лечения (herb+herb)', () => {
  const inv = ['herb', 'mushroom', 'herb'];
  const res = utils.craftFromInventory(inv, 0, 2);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.recipe.id, 'potion');
  assert.deepStrictEqual(res.newInventory, ['mushroom']);
});

test('craftFromInventory: неверная комбинация', () => {
  const inv = ['mushroom', 'mushroom'];
  const res = utils.craftFromInventory(inv, 0, 1);
  assert.strictEqual(res.ok, false);
  assert.ok(typeof res.reason === 'string' && res.reason.length > 0);
});

// 7. generateLevelLayout
test('generateLevelLayout: детерминированная генерация и наличие земли/финиша', () => {
  const a = utils.generateLevelLayout(1, 40);
  const b = utils.generateLevelLayout(1, 40);
  assert.strictEqual(a.width, b.width);
  assert.strictEqual(a.platforms.length, b.platforms.length);
  assert.ok(a.platforms.length > 5);
  assert.ok(a.goalX > 1000);
  // Есть хотя бы одна ground платформа в начале
  const hasStartGround = a.platforms.some(p => p.type === 'ground' && p.x === 0);
  assert.strictEqual(hasStartGround, true);
});

console.log('\n---');
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log('---\n');

if (failed > 0) {
  process.exit(1);
}
