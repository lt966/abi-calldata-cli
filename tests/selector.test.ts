import test from "node:test";
import assert from "node:assert/strict";
import { AbiError, encodeCalldata } from "../src/abi.ts";
import { resolveSelector } from "../src/cli.ts";

test("rejects selectors that are not four bytes", () => {
  assert.throws(() => encodeCalldata("0xa9", ["uint256"], ["1"]), AbiError);
});

test("falls back to the flag when the ABI has no selector", () => {
  assert.equal(resolveSelector({ name: "transfer" }, "0xa9059cbb"), "0xa9059cbb");
  assert.throws(() => resolveSelector({ name: "transfer" }, undefined), /pass --selector/);
});
