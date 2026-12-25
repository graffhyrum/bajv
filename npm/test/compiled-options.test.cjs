"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Ajv = require("../dist/ajv.js");
const AjvJTD = require("../dist/jtd.js");

test("compiled validation keeps its allErrors option snapshot", () => {
  const ajv = new Ajv({ allErrors: false });
  const validate = ajv.compile({ type: "object", required: ["a", "b"] });

  ajv.opts.allErrors = true;
  validate.source.options.allErrors = true;

  assert.equal(validate({}), false);
  assert.equal(validate.errors.length, 1);
});

test("compiled validation keeps its coercion option snapshot", () => {
  const ajv = new Ajv({ coerceTypes: false });
  const validate = ajv.compile({ type: "object", properties: { value: { type: "string" } } });
  const data = { value: 1 };

  ajv.opts.coerceTypes = true;

  assert.equal(validate(data), false);
  assert.equal(data.value, 1);
});

test("repeated object-schema compilation reuses its validator", () => {
  const ajv = new Ajv();
  const schema = { type: "object", required: ["value"] };
  const first = ajv.compile(schema);

  assert.strictEqual(ajv.compile(schema), first);
  assert.equal(ajv.validate(schema, {}), false);
  assert.equal(ajv.errors.length, 1);
});

test("boolean schemas reuse their validators", () => {
  const ajv = new Ajv();

  assert.strictEqual(ajv.compile(false), ajv.compile(false));
});

test("removeSchema invalidates cached validators", () => {
  const ajv = new Ajv();
  const schema = { type: "string" };
  const first = ajv.compile(schema);

  ajv.removeSchema(schema);
  assert.notStrictEqual(ajv.compile(schema), first);

  const second = ajv.compile(schema);
  const firstBoolean = ajv.compile(false);
  ajv.removeSchema();
  assert.notStrictEqual(ajv.compile(schema), second);
  assert.notStrictEqual(ajv.compile(false), firstBoolean);
});

test("compiled-plan requests omit compile-time registries", () => {
  const ajv = new Ajv();
  ajv.addSchema({ type: "string" }, "external");
  ajv.addFormat("lowercase", /^[a-z]+$/);

  const request = ajv._baseReq("validate", { compiledPlan: "plan" });

  assert.equal(request.schemas, undefined);
  assert.equal(request.formats, undefined);
  assert.equal(request.keywords, undefined);
  assert.ok(request.options);
});

test("compiled plans retain refs and registered formats", () => {
  const ajv = new Ajv();
  ajv.addFormat("lowercase", /^[a-z]+$/);
  ajv.addSchema({ type: "string", minLength: 3, format: "lowercase" }, "external");
  const validate = ajv.compile({ $ref: "external" });

  assert.equal(validate("abc"), true);
  assert.equal(validate("ABCD"), false);
  assert.equal(validate(1), false);
});

test("JTD verbose errors retain nested failing data", () => {
  const ajv = new AjvJTD({ verbose: true });
  const validate = ajv.compile({
    properties: { child: { properties: { value: { type: "int32" } } } },
  });

  assert.equal(validate({ child: { value: "invalid" } }), false);
  assert.equal(validate.errors[0].instancePath, "/child/value");
  assert.equal(validate.errors[0].data, "invalid");
});