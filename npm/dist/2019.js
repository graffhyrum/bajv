"use strict";

const { AjvCore, ValidationError, MissingRefError } = require("./core");

class Ajv2019 extends AjvCore {
  constructor(opts = {}) {
    super(Object.assign({}, opts, { dialect: "2019", dynamicRef: true, next: true, unevaluated: true }));
  }
}

Ajv2019.ValidationError = ValidationError;
Ajv2019.MissingRefError = MissingRefError;

module.exports = exports = Ajv2019;
module.exports.Ajv2019 = Ajv2019;
module.exports.default = Ajv2019;
module.exports.ValidationError = ValidationError;
module.exports.MissingRefError = MissingRefError;
Object.defineProperty(exports, "__esModule", { value: true });
