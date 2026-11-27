'use strict';
// Shared registry so card files can look up other cards at play time.
const CARDS = {};
const isType = (name, t) => CARDS[name].types.includes(t);
module.exports = { CARDS, isType };
