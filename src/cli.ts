import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { AbiError, encodeCalldata, stripHex } from "./abi.ts";

export type AbiInput = {
  name?: string;
  type?: string;
  selector?: string;
  inputs?: Array<{ name?: string; type: string }>;
};

export type Options = {
  abiPath: string;
  fnName: string;
  args: string[];
  selector: string | undefined;
  json: boolean;
};

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

const USAGE = [
  "usage: abienc <abi.json> <function> [--args a,b] [--selector 0x12345678] [--json]",
  "",
  "  --args      comma separated argument list, repeatable",
  "  --selector  four byte selector when the ABI entry has none",
  "  --json      print selector, signature and calldata as JSON",
].join("\n");

export function splitArgs(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  let quote = "";
  for (const ch of text) {
    if (quote !== "") {
      current += ch;
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth += 1;
    if (ch === "]" || ch === "}") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim() !== "") out.push(current.trim());
  return out;
}

export function parseArgs(argv: string[]): Options {
  const positional: string[] = [];
  const args: string[] = [];
  let selector: string | undefined;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--args") {
      const value = argv[i + 1];
      if (value === undefined) throw new UsageError("--args needs a value");
      args.push(...splitArgs(value));
      i += 1;
    } else if (token === "--selector") {
      const value = argv[i + 1];
      if (value === undefined) throw new UsageError("--selector needs a value");
      selector = value;
      i += 1;
    } else if (token === "--json") {
      json = true;
    } else if (token.startsWith("-")) {
      throw new UsageError(`unknown flag: ${token}`);
    } else {
      positional.push(token);
    }
  }
  if (positional.length !== 2) throw new UsageError("expected <abi.json> and a function name");
  return { abiPath: positional[0], fnName: positional[1], args, selector, json };
}

export function loadAbi(text: string): AbiInput[] {
  const parsed: unknown = JSON.parse(text);
  const list: unknown = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" && parsed !== null
      ? (parsed as { abi?: unknown }).abi
      : undefined;
  if (!Array.isArray(list)) throw new AbiError("ABI must be an array or an object with an abi array");
  const out: AbiInput[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const item = entry as AbiInput;
    if (typeof item.name !== "string") continue;
    if (item.type !== undefined && item.type !== "function") continue;
    out.push(item);
  }
  return out;
}

export function findFunction(abi: AbiInput[], name: string): AbiInput {
  const matches = abi.filter((entry) => entry.name === name);
  if (matches.length === 0) throw new AbiError(`function not found in ABI: ${name}`);
  if (matches.length > 1) throw new AbiError(`ambiguous function name: ${name}`);
  return matches[0];
}

export function resolveSelector(fn: AbiInput, fallback: string | undefined): string {
  const candidate = fn.selector ?? fallback;
  if (candidate === undefined) {
    throw new AbiError(`no selector for ${fn.name ?? "function"}; pass --selector`);
  }
  return candidate;
}

function unquote(value: string): string {
  const text = value.trim();
  if (text.length >= 2) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' || first === "'") && first === last) return text.slice(1, -1);
  }
  return text;
}

export type Encoded = { selector: string; signature: string; calldata: string };

export function run(options: Options): Encoded {
  const abi = loadAbi(readFileSync(options.abiPath, "utf8"));
  const fn = findFunction(abi, options.fnName);
  const inputs = fn.inputs ?? [];
  const types = inputs.map((input) => input.type);
  if (types.length !== options.args.length) {
    throw new UsageError(`expected ${types.length} arguments, got ${options.args.length}`);
  }
  const selector = resolveSelector(fn, options.selector);
  const calldata = encodeCalldata(selector, types, options.args.map(unquote));
  return {
    selector: "0x" + stripHex(selector).toLowerCase(),
    signature: `${fn.name ?? options.fnName}(${types.join(",")})`,
    calldata,
  };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function main(argv: string[]): number {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${describe(error)}\n${USAGE}\n`);
    return 2;
  }
  try {
    const result = run(options);
    process.stdout.write(options.json ? `${JSON.stringify(result)}\n` : `${result.calldata}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${describe(error)}\n`);
    return 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
