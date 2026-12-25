"use strict";

const path = require("node:path");
const { DynamicLibrary, types } = require("node:ffi");

const DEFAULT_LIB = path.resolve(__dirname, "../../native/libbajv.so");

let cached = null;

function loadNative(libPath = process.env.BAJV_LIB || DEFAULT_LIB) {
  if (cached && cached.path === libPath) return cached;
  const lib = new DynamicLibrary(libPath);
  const bajvCall = lib.getFunction("bajv_call", {
    arguments: [
      types.BUFFER,
      types.UINT_64,
      types.BUFFER,
      types.UINT_64,
      types.BUFFER,
      types.UINT_64,
    ],
    return: types.INT_32,
  });
  const lastTrapCode = lib.getFunction("blood_last_trap_code", {
    arguments: [],
    return: types.INT_32,
  });
  cached = { path: libPath, lib, bajvCall, lastTrapCode };
  return cached;
}

const outLenBuf = Buffer.alloc(8);
let scratchBuf = Buffer.alloc(65536);

function invoke(payload) {
  const { bajvCall, lastTrapCode } = loadNative();
  const req = Buffer.from(JSON.stringify(payload), "utf8");
  const reqLen = BigInt(req.length);
  let rc = bajvCall(req, reqLen, scratchBuf, BigInt(scratchBuf.length), outLenBuf, 1n);
  let trap = lastTrapCode();
  if (trap !== 0) {
    throw new Error(`bajv native trap (code ${trap})`);
  }
  const needed = Number(outLenBuf.readBigUInt64LE(0));
  if (rc === 1) {
    const out = Buffer.alloc(needed);
    rc = bajvCall(req, reqLen, out, BigInt(out.length), outLenBuf, 1n);
    trap = lastTrapCode();
    if (trap !== 0) {
      throw new Error(`bajv native trap (code ${trap})`);
    }
    const len2 = Number(outLenBuf.readBigUInt64LE(0));
    return JSON.parse(out.subarray(0, len2).toString("utf8"));
  }
  if (rc === 2) {
    throw new Error("bajv native received invalid UTF-8 request");
  }
  return JSON.parse(scratchBuf.subarray(0, needed).toString("utf8"));
}

module.exports = { invoke, loadNative };
