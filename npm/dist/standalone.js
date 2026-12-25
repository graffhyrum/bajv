"use strict";

function standaloneCode(ajv, refsOrFunc) {
  if (!ajv || !ajv.opts || !ajv.opts.code || !ajv.opts.code.source) {
    throw new Error("moduleCode: ajv instance must have code.source option");
  }
  const esm = Boolean(ajv.opts.code.esm);
  const makeExpr = (schema, opts, dialect) =>
    `(() => { const { invoke } = require(${JSON.stringify(require.resolve("./bajv"))}); ` +
    `const schema = ${JSON.stringify(schema)}; const options = ${JSON.stringify(opts)}; ` +
    `const fn = function validate(data) { const r = invoke({ op: "validate", dialect: ${JSON.stringify(dialect)}, schema, options, data }); ` +
    `fn.errors = r.valid ? null : r.errors; return r.valid; }; fn.errors = null; return fn; })()`;
  if (typeof refsOrFunc === "function") {
    const s = refsOrFunc.source || {};
    const expr = makeExpr(s.schema || refsOrFunc.schema, s.options || {}, s.dialect || "draft7");
    if (esm) return `"use strict";\nconst validate = ${expr};\nexport { validate };\nexport default validate;\n`;
    return `"use strict";\nconst validate = ${expr};\nmodule.exports = validate;\nmodule.exports.default = validate;\n`;
  }
  const map = refsOrFunc || Object.fromEntries(Object.keys(ajv.schemas).map((k) => [k, k]));
  const lines = ['"use strict";'];
  for (const [name, id] of Object.entries(map)) {
    const v = ajv.getSchema(id);
    if (!v) throw new Error(`moduleCode: no schema with id ${id}`);
    const s = v.source || {};
    const expr = makeExpr(s.schema || v.schema, s.options || {}, s.dialect || "draft7");
    lines.push(esm ? `export const ${name} = ${expr};` : `exports[${JSON.stringify(name)}] = ${expr};`);
  }
  return lines.join("\n") + "\n";
}

module.exports = exports = standaloneCode;
module.exports.default = standaloneCode;
Object.defineProperty(exports, "__esModule", { value: true });
