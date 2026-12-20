'use strict';

class InsufficientFundsError extends Error {
  constructor(account, balance, amount) {
    super(`Insufficient funds in "${account}": balance=${balance}, requested=${amount}`);
    this.name = 'InsufficientFundsError';
  }
}

class InvalidAmountError extends Error {
  constructor(amount) {
    super(`Transfer amount must be positive finite number, got ${amount}`);
    this.name = 'InvalidAmountError';
  }
}

function transfer(accounts, from, to, amount) {
  if (!Object.prototype.hasOwnProperty.call(accounts, from)) {
    throw new RangeError(`Unknown source account: ${from}`);
  }
  if (!Object.prototype.hasOwnProperty.call(accounts, to)) {
    throw new RangeError(`Unknown destination account: ${to}`);
  }

  // BUG: missing validation for non-positive/non-finite amounts (InvalidAmountError)
  // BUG: missing overdraft check before mutating balances (InsufficientFundsError)
  accounts[from] -= amount;
  accounts[to] += amount;

  return { from: accounts[from], to: accounts[to] };
}

module.exports = {
  InsufficientFundsError,
  InvalidAmountError,
  transfer,
};
