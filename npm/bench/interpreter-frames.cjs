"use strict";

const AjvJTD = require("../dist/jtd.js");

const depth = 8;
const width = 8;

function schemaAt(level) {
  const properties = {};
  for (let i = 0; i < width; i++) {
    properties[`value${i}`] = { type: "int32" };
  }
  if (level > 0) properties.child = schemaAt(level - 1);
  return { properties };
}

function dataAt(level) {
  const data = {};
  for (let i = 0; i < width; i++) data[`value${i}`] = i;
  if (level > 0) data.child = dataAt(level - 1);
  return data;
}

const validate = new AjvJTD().compile(schemaAt(depth));
const data = dataAt(depth);
for (let i = 0; i < 200; i++) {
  if (!validate(data)) throw new Error("validation failed");
}