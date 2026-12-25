"use strict";

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

// Apply post-validation JSON mutations from Blood back into the caller's JS
// object/array graph in place (coerceTypes, useDefaults, removeAdditional).
function applyInPlace(target, next) {
  if (Array.isArray(target) && Array.isArray(next)) {
    for (let i = 0; i < next.length; i++) {
      if (i < target.length && isPlainObject(target[i]) && isPlainObject(next[i])) {
        applyInPlace(target[i], next[i]);
      } else if (i < target.length && Array.isArray(target[i]) && Array.isArray(next[i])) {
        applyInPlace(target[i], next[i]);
      } else {
        target[i] = next[i];
      }
    }
    target.length = next.length;
    return target;
  }
  if (isPlainObject(target) && isPlainObject(next)) {
    for (const key of Object.keys(target)) {
      if (!Object.prototype.hasOwnProperty.call(next, key)) {
        delete target[key];
      }
    }
    for (const key of Object.keys(next)) {
      if (
        Object.prototype.hasOwnProperty.call(target, key) &&
        ((isPlainObject(target[key]) && isPlainObject(next[key])) ||
          (Array.isArray(target[key]) && Array.isArray(next[key])))
      ) {
        applyInPlace(target[key], next[key]);
      } else {
        target[key] = next[key];
      }
    }
    return target;
  }
  return next;
}

module.exports = { applyInPlace };
