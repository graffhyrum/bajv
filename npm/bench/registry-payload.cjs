"use strict";

const Ajv = require("../dist/ajv.js");
const { invoke } = require("../dist/bajv.js");

const includeRegistries = process.env.BAJV_BENCH_INCLUDE_REGISTRIES === "1";
const ajv = new Ajv();
for (let i = 0; i < 80; i++) {
  ajv.addSchema({ id: `unused-${i}`, title: "x".repeat(512), type: "string" });
}

const schema = {
  type: "object",
  properties: { value: { type: "integer" } },
  required: ["value"],
};
const compiled = invoke(ajv._baseReq("compile", { schema }));
if (!compiled.ok) throw new Error("schema compilation failed");

const data = { value: 7 };
for (let i = 0; i < 200; i++) {
  const request = ajv._baseReq("validate", {
    compiledPlan: compiled.compiledPlan,
    data,
    omitData: true,
    omitErrorsText: true,
  });
  if (includeRegistries) {
    Object.assign(request, {
      schemas: ajv.schemas,
      formats: ajv._nativeFormats,
      keywords: ajv._nativeKeywords,
    });
  }
  const result = invoke(request);
  if (!result.ok || result.valid !== true) throw new Error("validation failed");
}