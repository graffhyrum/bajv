"use strict";

const format = process.env.BAJV_BENCH_FORMAT || "jtd";
if (format !== "jtd" && format !== "json") throw new Error("format must be jtd or json");
const Ajv = require(format === "jtd" ? "../dist/jtd.js" : "../dist/ajv.js");

const depth = 8;
const width = 8;

function schemaAt(level) {
  const properties = {};
  for (let i = 0; i < width; i++) {
    properties[`value${i}`] = { type: format === "jtd" ? "int32" : "integer" };
  }
  if (level > 0) properties.child = schemaAt(level - 1);
  return format === "jtd"
    ? { properties }
    : { type: "object", properties, required: Object.keys(properties) };
}

function dataAt(level) {
  const data = {};
  for (let i = 0; i < width; i++) data[`value${i}`] = i;
  if (level > 0) data.child = dataAt(level - 1);
  return data;
}

const validate = new Ajv().compile(schemaAt(depth));
const data = dataAt(depth);
for (let i = 0; i < 200; i++) {
  if (!validate(data)) throw new Error("validation failed");
}