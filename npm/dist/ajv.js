"use strict";

const { AjvCore, ValidationError, MissingRefError } = require("./core");

class Ajv extends AjvCore {
  constructor(opts = {}) {
    super(Object.assign({}, opts, { dialect: "draft7" }));
  }
}

Ajv.ValidationError = ValidationError;
Ajv.MissingRefError = MissingRefError;

module.exports = exports = Ajv;
module.exports.Ajv = Ajv;
module.exports.default = Ajv;
module.exports.ValidationError = ValidationError;
module.exports.MissingRefError = MissingRefError;
Object.defineProperty(exports, "__esModule", { value: true });
