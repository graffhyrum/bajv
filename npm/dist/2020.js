"use strict";

const { AjvCore, ValidationError, MissingRefError } = require("./core");

class Ajv2020 extends AjvCore {
  constructor(opts = {}) {
    super(Object.assign({}, opts, { dialect: "2020", dynamicRef: true, next: true, unevaluated: true }));
  }
}

Ajv2020.ValidationError = ValidationError;
Ajv2020.MissingRefError = MissingRefError;

module.exports = exports = Ajv2020;
module.exports.Ajv2020 = Ajv2020;
module.exports.default = Ajv2020;
module.exports.ValidationError = ValidationError;
module.exports.MissingRefError = MissingRefError;
Object.defineProperty(exports, "__esModule", { value: true });
