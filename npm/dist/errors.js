"use strict";

class ValidationError extends Error {
  constructor(errors) {
    super("validation failed");
    this.errors = errors;
    this.ajv = true;
    this.validation = true;
  }
}

class MissingRefError extends Error {
  constructor(baseId, ref, msg) {
    super(msg || `can't resolve reference ${ref} from id ${baseId}`);
    this.missingRef = ref;
    this.missingSchema = ref;
  }
}

function toJsError(desc) {
  if (!desc) return new Error("bajv error");
  if (desc.kind === "MissingRefError") {
    return new MissingRefError(desc.baseId || "", desc.missingRef || desc.missingSchema || "", desc.message);
  }
  return new Error(desc.message || "schema compilation error");
}

module.exports = { ValidationError, MissingRefError, toJsError };
