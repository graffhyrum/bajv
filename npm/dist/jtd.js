"use strict";

const { invoke } = require("./bajv");
const { toJsError } = require("./errors");
const { AjvCore, ValidationError, MissingRefError } = require("./core");

class AjvJTD extends AjvCore {
  constructor(opts = {}) {
    super(Object.assign({}, opts, { jtd: true }));
  }

  compileSerializer(schema) {
    const compiled = invoke(this._baseReq("compile", { schema }));
    if (!compiled.ok) throw toJsError(compiled.error);
    const self = this;
    return function serialize(data) {
      const res = invoke(self._baseReq("serialize", { schema, data }));
      if (!res.ok) throw toJsError(res.error);
      return res.serialized;
    };
  }

  compileParser(schema) {
    const compiled = invoke(this._baseReq("compile", { schema }));
    if (!compiled.ok) throw toJsError(compiled.error);
    const self = this;
    const parse = function parse(json) {
      const res = invoke(self._baseReq("parse", { schema, json: String(json) }));
      if (!res.ok) {
        parse.message = res.error ? res.error.message : "parse error";
        parse.position = 0;
        return undefined;
      }
      if (res.parseFailed) {
        parse.message = "invalid JSON or schema validation failed";
        parse.position = 0;
        return undefined;
      }
      parse.message = undefined;
      parse.position = undefined;
      return res.parsed;
    };
    return parse;
  }
}

AjvJTD.ValidationError = ValidationError;
AjvJTD.MissingRefError = MissingRefError;

module.exports = exports = AjvJTD;
module.exports.Ajv = AjvJTD;
module.exports.default = AjvJTD;
module.exports.ValidationError = ValidationError;
module.exports.MissingRefError = MissingRefError;
Object.defineProperty(exports, "__esModule", { value: true });
