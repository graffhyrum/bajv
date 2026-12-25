"use strict";

const { invoke } = require("./bajv");
const { ValidationError, MissingRefError, toJsError } = require("./errors");
const { applyInPlace } = require("./mutate");

function serializeFormatDef(def) {
  if (def === true) return "true";
  if (def instanceof RegExp) return def.source;
  if (typeof def === "string") return def;
  if (typeof def === "function") return null;
  if (def && typeof def === "object") {
    if (def.async) return JSON.stringify({ async: true, type: def.type || "string" });
    if (def.validate instanceof RegExp) {
      return JSON.stringify({ type: def.type || "string", validate: def.validate.source });
    }
    if (typeof def.validate === "string") {
      return JSON.stringify({ type: def.type || "string", validate: def.validate });
    }
    if (typeof def.validate === "function") return null;
    if (typeof def.predicate === "string") {
      return JSON.stringify({ type: def.type || "string", predicate: def.predicate });
    }
    if (typeof def.pattern === "string") {
      return JSON.stringify({ type: def.type || "string", pattern: def.pattern });
    }
    return "true";
  }
  return "true";
}

function serializeOptions(opts) {
  const out = {};
  for (const [k, v] of Object.entries(opts || {})) {
    if (k === "formats" || k === "schemas" || k === "keywords" || k === "loadSchema" || k === "logger" || k === "code") {
      continue;
    }
    if (typeof v !== "function") out[k] = v;
  }
  return out;
}

function expandMacros(schema, jsKeywords) {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map((s) => expandMacros(s, jsKeywords));
  let cur = {};
  let extra = [];
  for (const [k, v] of Object.entries(schema)) {
    const def = jsKeywords.get(k);
    if (def && typeof def.macro === "function") {
      extra.push(expandMacros(def.macro(v, schema), jsKeywords));
    } else if (k === "properties" || k === "patternProperties" || k === "$defs" || k === "definitions") {
      const sub = {};
      if (v && typeof v === "object") {
        for (const [pk, pv] of Object.entries(v)) sub[pk] = expandMacros(pv, jsKeywords);
      }
      cur[k] = sub;
    } else if (k === "allOf" || k === "anyOf" || k === "oneOf" || k === "prefixItems") {
      cur[k] = Array.isArray(v) ? v.map((item) => expandMacros(item, jsKeywords)) : v;
    } else if (k === "items" || k === "additionalProperties" || k === "additionalItems" || k === "not" || k === "if" || k === "then" || k === "else" || k === "contains" || k === "propertyNames") {
      cur[k] = expandMacros(v, jsKeywords);
    } else {
      cur[k] = v;
    }
  }
  if (extra.length > 0) {
    const allOf = Array.isArray(cur.allOf) ? cur.allOf.slice() : [];
    for (const ex of extra) allOf.push(ex);
    cur.allOf = allOf;
  }
  return cur;
}

function runJsChecks(schema, data, jsKeywords, jsFormats, instancePath, errors, opts) {
  if (!schema || typeof schema !== "object" || data === undefined) return;
  if (typeof schema.format === "string" && jsFormats.has(schema.format)) {
    const fdef = jsFormats.get(schema.format);
    const fn = typeof fdef === "function" ? fdef : fdef.validate;
    const ftype = typeof fdef === "object" && fdef.type ? fdef.type : "string";
    const matchesType =
      (ftype === "string" && typeof data === "string") ||
      (ftype === "number" && typeof data === "number");
    if (matchesType && typeof fn === "function" && !fn(data)) {
      errors.push({
        instancePath,
        schemaPath: "#/format",
        keyword: "format",
        params: { format: schema.format },
        ...(opts.messages !== false ? { message: `must match format "${schema.format}"` } : {}),
      });
    }
  }
  for (const [k, v] of Object.entries(schema)) {
    const def = jsKeywords.get(k);
    if (def && typeof def.validate === "function") {
      const ok = def.validate(v, data, schema);
      if (!ok) {
        const kwErrs = Array.isArray(def.validate.errors) ? def.validate.errors : null;
        if (kwErrs && kwErrs.length > 0) {
          for (const e of kwErrs) errors.push(e);
        } else {
          errors.push({
            instancePath,
            schemaPath: `#/${k}`,
            keyword: k,
            params: {},
            ...(opts.messages !== false ? { message: `must pass "${k}" keyword validation` } : {}),
          });
        }
      }
    }
  }
  if (schema.properties && data && typeof data === "object" && !Array.isArray(data)) {
    for (const [pk, ps] of Object.entries(schema.properties)) {
      if (Object.prototype.hasOwnProperty.call(data, pk)) {
        runJsChecks(ps, data[pk], jsKeywords, jsFormats, `${instancePath}/${pk}`, errors, opts);
      }
    }
  }
  if (schema.items && Array.isArray(data)) {
    if (Array.isArray(schema.items)) {
      for (let i = 0; i < Math.min(data.length, schema.items.length); i++) {
        runJsChecks(schema.items[i], data[i], jsKeywords, jsFormats, `${instancePath}/${i}`, errors, opts);
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        runJsChecks(schema.items, data[i], jsKeywords, jsFormats, `${instancePath}/${i}`, errors, opts);
      }
    }
  }
}

class AjvCore {
  constructor(opts = {}) {
    this.opts = Object.assign({ allErrors: false, messages: true, meta: true }, opts);
    this.errors = null;
    this.schemas = Object.create(null);
    this.refs = Object.create(null);
    this.formats = Object.create(null);
    this._nativeFormats = Object.create(null);
    this._jsFormats = new Map();
    this._nativeKeywords = [];
    this._jsKeywords = new Map();
    this._validators = new Map();
    this._compiled = new WeakMap();
    this._compiledPrimitives = new Map();
    this._loading = Object.create(null);
    this._dialect = opts.dialect || "draft7";
    if (opts.formats && typeof opts.formats === "object") {
      for (const [name, def] of Object.entries(opts.formats)) this.addFormat(name, def);
    }
    if (Array.isArray(opts.schemas)) {
      for (const sch of opts.schemas) this.addSchema(sch);
    } else if (opts.schemas && typeof opts.schemas === "object") {
      for (const [key, sch] of Object.entries(opts.schemas)) this.addSchema(sch, key);
    }
    if (Array.isArray(opts.keywords)) {
      for (const kw of opts.keywords) this.addKeyword(kw);
    }
  }

  _baseReq(op, extra = {}) {
    const registries = extra.compiledPlan === undefined;
    return Object.assign(
      {
        op,
        options: extra.options === undefined ? serializeOptions(this.opts) : extra.options,
        dialect: extra.dialect === undefined ? this._dialect : extra.dialect,
        jtd: extra.jtd === undefined ? Boolean(this.opts.jtd) : extra.jtd,
        schemas: registries ? this.schemas : undefined,
        formats: registries ? this._nativeFormats : undefined,
        keywords: registries ? this._nativeKeywords : undefined,
      },
      extra
    );
  }

  _stripJsKeywords(schema) {
    if (!schema || typeof schema !== "object") return schema;
    if (Array.isArray(schema)) return schema.map((s) => this._stripJsKeywords(s));
    const out = {};
    for (const [k, v] of Object.entries(schema)) {
      if (k === "$async" || this._jsKeywords.has(k)) continue;
      if (k === "properties" || k === "patternProperties" || k === "$defs" || k === "definitions") {
        const sub = {};
        if (v && typeof v === "object") {
          for (const [pk, pv] of Object.entries(v)) sub[pk] = this._stripJsKeywords(pv);
        }
        out[k] = sub;
      } else if (k === "allOf" || k === "anyOf" || k === "oneOf" || k === "prefixItems") {
        out[k] = Array.isArray(v) ? v.map((i) => this._stripJsKeywords(i)) : v;
      } else if (k === "items" || k === "additionalProperties" || k === "additionalItems" || k === "not" || k === "if" || k === "then" || k === "else") {
        out[k] = this._stripJsKeywords(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  addFormat(name, format) {
    this.formats[name] = format;
    const spec = serializeFormatDef(format);
    if (spec === null) {
      this._jsFormats.set(name, format);
      this._nativeFormats[name] = "true";
    } else {
      this._nativeFormats[name] = spec;
    }
    return this;
  }

  addSchema(schema, key) {
    const id = key || (schema && typeof schema === "object" && (schema.$id || schema.id)) || "";
    if (id) {
      this.schemas[id] = schema;
      this.refs[id] = id;
    }
    return this;
  }

  addMetaSchema(schema, key, _validateSchema) {
    return this.addSchema(schema, key);
  }

  getSchema(keyRef) {
    const clean = typeof keyRef === "string" ? keyRef.replace(/#.*$/, "") : keyRef;
    const schema = this.schemas[keyRef] || this.schemas[clean];
    if (schema === undefined) return undefined;
    if (!this._validators.has(keyRef)) {
      this._validators.set(keyRef, this.compile(schema));
    }
    return this._validators.get(keyRef);
  }

  removeSchema(keyRef) {
    const evictCompiled = (schema) => {
      if (schema !== null && (typeof schema === "object" || typeof schema === "function")) {
        this._compiled.delete(schema);
      } else {
        this._compiledPrimitives.delete(schema);
      }
    };
    if (keyRef instanceof RegExp) {
      for (const k of Object.keys(this.schemas)) {
        if (keyRef.test(k)) {
          const schema = this.schemas[k];
          if (schema !== undefined) evictCompiled(schema);
          delete this.schemas[k];
          delete this.refs[k];
          this._validators.delete(k);
        }
      }
      return this;
    }
    if (keyRef === undefined) {
      this.schemas = Object.create(null);
      this.refs = Object.create(null);
      this._validators.clear();
      this._compiled = new WeakMap();
      this._compiledPrimitives.clear();
      return this;
    }
    if (keyRef !== null && (typeof keyRef === "object" || typeof keyRef === "function")) {
      evictCompiled(keyRef);
    }
    const key = typeof keyRef === "object" && keyRef !== null ? keyRef.$id || keyRef.id : keyRef;
    if (typeof key === "string") {
      const schema = this.schemas[key];
      if (schema !== undefined) evictCompiled(schema);
      delete this.schemas[key];
      delete this.refs[key];
      this._validators.delete(key);
    }
    return this;
  }

  addKeyword(def) {
    const spec = typeof def === "string" ? { keyword: def } : def;
    const name = spec && spec.keyword;
    if (!name) throw new Error("keyword definition must have keyword");
    if (this._jsKeywords.has(name) || this._nativeKeywords.some((k) => k.keyword === name)) {
      throw new Error(`Keyword ${name} is already defined`);
    }
    if (typeof spec.validate === "function" || typeof spec.macro === "function" || typeof spec.compile === "function") {
      this._jsKeywords.set(name, spec);
    } else {
      const res = invoke(this._baseReq("addKeyword", { keyword: spec }));
      if (!res.ok) throw toJsError(res.error);
      this._nativeKeywords.push(spec);
    }
    return this;
  }

  getKeyword(keyword) {
    if (this._jsKeywords.has(keyword)) return this._jsKeywords.get(keyword);
    return this._nativeKeywords.find((k) => k.keyword === keyword) || false;
  }

  removeKeyword(keyword) {
    this._jsKeywords.delete(keyword);
    this._nativeKeywords = this._nativeKeywords.filter((k) => k.keyword !== keyword);
    return this;
  }

  addVocabulary(defs) {
    for (const d of defs) this.addKeyword(d);
    return this;
  }

  defaultMeta() {
    if (this.opts.defaultMeta) return this.opts.defaultMeta;
    if (this._dialect === "2019") return "https://json-schema.org/draft/2019-09/schema";
    if (this._dialect === "2020") return "https://json-schema.org/draft/2020-12/schema";
    return "http://json-schema.org/draft-07/schema";
  }

  validateSchema(schema, throwOrLogError) {
    const res = invoke(this._baseReq("validateSchema", { schema }));
    if (!res.ok) {
      this.errors = null;
      if (throwOrLogError) throw toJsError(res.error);
      return false;
    }
    this.errors = res.errors;
    if (!res.valid && throwOrLogError) {
      throw new Error("schema is invalid: " + res.errorsText);
    }
    return res.valid;
  }

  compile(schema) {
    const cache = schema !== null && (typeof schema === "object" || typeof schema === "function")
      ? this._compiled
      : this._compiledPrimitives;
    if (cache.has(schema)) return cache.get(schema);
    const expanded = this._jsKeywords.size > 0 ? expandMacros(schema, this._jsKeywords) : schema;
    const isAsync = Boolean(schema && typeof schema === "object" && schema.$async === true);
    const nativeSchema = this._jsKeywords.size > 0 || isAsync ? this._stripJsKeywords(expanded) : expanded;
    const compiledOptions = serializeOptions(this.opts);
    const compiledDialect = this._dialect;
    const compiledJtd = Boolean(this.opts.jtd);
    const compiled = invoke(this._baseReq("compile", {
      schema: nativeSchema,
      options: compiledOptions,
      dialect: compiledDialect,
      jtd: compiledJtd,
    }));
    if (!compiled.ok) throw toJsError(compiled.error);
    const self = this;
    const validateFn = function validate(data) {
      const omitData = !(
        compiledOptions.coerceTypes ||
        compiledOptions.useDefaults ||
        compiledOptions.removeAdditional
      );
      const res = invoke(self._baseReq("validate", {
        compiledPlan: compiled.compiledPlan,
        data,
        omitData,
        omitErrorsText: true,
        options: compiledOptions,
        dialect: compiledDialect,
        jtd: compiledJtd,
      }));
      if (!res.ok) throw toJsError(res.error);
      if (res.data !== undefined && data !== null && typeof data === "object") {
        applyInPlace(data, res.data);
      }
      const errs = Array.isArray(res.errors) ? res.errors.slice() : [];
      for (const e of errs) {
        if (e && e.keyword === "discriminator" && e.params && e.params.error === "tag" && !Object.prototype.hasOwnProperty.call(e.params, "tagValue")) {
          e.params.tagValue = undefined;
        }
      }
      if (self._jsKeywords.size > 0 || self._jsFormats.size > 0) {
        runJsChecks(expanded, data, self._jsKeywords, self._jsFormats, "", errs, compiledOptions);
      }
      const valid = errs.length === 0;
      validateFn.errors = valid ? null : errs;
      if (isAsync) {
        return valid ? Promise.resolve(data) : Promise.reject(new ValidationError(errs));
      }
      return valid;
    };
    validateFn.errors = null;
    validateFn.schema = schema;
    validateFn.$async = isAsync;
    validateFn.source = { schema: nativeSchema, options: serializeOptions(this.opts), dialect: compiledDialect };
    cache.set(schema, validateFn);
    return validateFn;
  }

  async compileAsync(schema) {
    const loaded = Object.create(null);
    for (let attempt = 0; attempt < 32; attempt++) {
      const res = invoke(this._baseReq("compileAsync", { schema, loaded }));
      if (res.ok) {
        for (const [k, v] of Object.entries(loaded)) this.addSchema(v, k);
        return this.compile(schema);
      }
      if (res.error && res.error.kind === "MissingRefError" && typeof this.opts.loadSchema === "function") {
        const uri = res.error.missingSchema || res.error.missingRef;
        if (!uri || loaded[uri]) throw toJsError(res.error);
        if (!this._loading[uri]) {
          this._loading[uri] = Promise.resolve(this.opts.loadSchema(uri));
        }
        const resolved = await this._loading[uri];
        delete this._loading[uri];
        if (resolved === undefined) throw toJsError(res.error);
        loaded[uri] = resolved;
        this.addSchema(resolved, uri);
        continue;
      }
      throw toJsError(res.error);
    }
    throw new Error("compileAsync: exceeded remote schema resolution limit");
  }

  validate(schemaKeyRef, data) {
    const v =
      typeof schemaKeyRef === "string"
        ? this.getSchema(schemaKeyRef)
        : this.compile(schemaKeyRef);
    if (!v) throw new Error(`no schema with key or ref "${schemaKeyRef}"`);
    const res = v(data);
    if (!v.$async) this.errors = v.errors;
    return res;
  }

  errorsText(errors = this.errors, { separator = ", ", dataVar = "data" } = {}) {
    if (!errors || errors.length === 0) return "No errors";
    return errors
      .map((e) => `${dataVar}${e.instancePath} ${e.message}`)
      .join(separator);
  }
}

AjvCore.ValidationError = ValidationError;
AjvCore.MissingRefError = MissingRefError;

module.exports = { AjvCore, ValidationError, MissingRefError };
