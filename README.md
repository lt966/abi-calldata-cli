# abi-calldata-cli

Small CLI that turns a JSON ABI entry plus a comma separated argument list into
EVM calldata. Built for scripts that already have the ABI on disk and do not
want a full web3 client in the dependency tree.

## Why it exists

Deployment scripts and log shippers often need exactly one encoded call, not a
provider connection. This tool reads the ABI, picks the function by name,
encodes the arguments and prints the payload.

## Behaviour

- Function lookup is by name; duplicate names are rejected as ambiguous.
- The 4-byte selector comes from the `selector` field in the ABI or `--selector`.
- Types: `uint<M>`, `int<M>`, `address`, `bool`, `bytes<M>`, `bytes`, `string`, `T[]`, `T[k]`.
- Arguments split on commas at bracket depth zero, so `--args [1,2],[3]` works.
- `--json` prints `{selector, signature, calldata}` instead of raw hex.
- Exit codes: 0 success, 1 encoding or IO failure, 2 usage error.

## Usage

```sh
node --experimental-strip-types src/cli.ts erc20.json transfer \
  --args 0x000000000000000000000000000000000000dEaD,100
```

Output:

```
0xa9059cbb000000000000000000000000000000000000000000000000000000000000dead0000000000000000000000000000000000000000000000000000000000000064
```

## Caveats

- Tuple types are not implemented; flatten structs before encoding.
- Selectors are never hashed from signatures; provide them in the ABI.
- The ABI file is read directly, nothing is fetched over the network.

## Tests

```sh
node --experimental-strip-types --test tests/*.test.ts
```

Source: https://github.com/lt966/abi-calldata-cli
