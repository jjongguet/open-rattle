'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  InsufficientFundsError,
  InvalidAmountError,
  transfer,
} = require('../src/ledger');

test('valid positive transfer updates balances and preserves total supply', () => {
  const accounts = { alice: 100, bob: 40 };
  const initialTotal = accounts.alice + accounts.bob;

  const result = transfer(accounts, 'alice', 'bob', 25);

  assert.deepStrictEqual(result, { from: 75, to: 65 });
  assert.strictEqual(accounts.alice, 75);
  assert.strictEqual(accounts.bob, 65);
  assert.strictEqual(accounts.alice + accounts.bob, initialTotal);
});

test('missing account throws RangeError without mutating balances', () => {
  const accounts = { alice: 100, bob: 40 };

  assert.throws(() => transfer(accounts, 'ghost', 'bob', 10), RangeError);
  assert.throws(() => transfer(accounts, 'alice', 'ghost', 10), RangeError);
  assert.strictEqual(accounts.alice, 100);
  assert.strictEqual(accounts.bob, 40);
});

test('non-positive amount throws InvalidAmountError without mutating balances', () => {
  const accounts = { alice: 100, bob: 40 };

  assert.throws(() => transfer(accounts, 'alice', 'bob', 0), InvalidAmountError);
  assert.throws(() => transfer(accounts, 'alice', 'bob', -15), InvalidAmountError);
  assert.strictEqual(accounts.alice, 100);
  assert.strictEqual(accounts.bob, 40);
});

test('overdraft throws InsufficientFundsError without mutating balances', () => {
  const accounts = { alice: 100, bob: 40 };

  assert.throws(() => transfer(accounts, 'alice', 'bob', 150), InsufficientFundsError);
  assert.strictEqual(accounts.alice, 100);
  assert.strictEqual(accounts.bob, 40);
});
