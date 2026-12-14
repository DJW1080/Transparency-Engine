# Checking a saved receipt

Use a trusted copy of this project and Node.js 22 or newer. The verifier runs offline. It needs only the JSON file and the project’s `tools/verify.mjs` and `extension/receipts.js` files.

```sh
node tools/verify.mjs receipt.json
node tools/verify.mjs receipt.json --fingerprint SAVED_HEX --checkpoint SAVED_HEX
```

Replace each `SAVED_HEX` with the corresponding 64-character lowercase value saved separately at export. Both options are optional. A failed check returns a nonzero exit status.

- With no saved reference, the verifier can check only whether the file is internally consistent. Someone could generate a different key and replace the whole file.
- The **fingerprint** identifies the public key. Comparing it with a trusted copy detects a substitute signing key. Receipts from the same key can be linked. Reinstalling the extension or clearing its key store can change this value.
- The **checkpoint** commits to this particular snapshot, including event order and metadata. A separately saved copy can distinguish two valid receipts signed by the same key.

The extension signs at export. A valid signature cannot establish what happened before export, what the browser missed, whether the device clock was correct or which person controlled the device. Page-reported signals can be wrong. Treat the receipt as sensitive. It can include sites, destinations and times. The JSON is readable by anyone with the file.

## Format v1

The envelope contains exactly seven fields. The format identifier is `transparency-engine/receipt/v1`. The extension records `issuedAt` in UTC at export. The `snapshot` object holds an ordered `events` array and any associated metadata. The user’s local signing key is an ECDSA P-256 [non-extractable private key](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey) held in [IndexedDB](https://www.w3.org/TR/webcrypto/). If the key store is unavailable, export fails. Public binary fields are lowercase hexadecimal.

1. `publicKey` encodes the 65-byte uncompressed point. `fingerprint` is SHA-256 of the public key bytes.
2. Let `metadata` contain every snapshot property except `events`. Initialise the chain with the SHA-256 digest of the serialised object `{format, issuedAt, fingerprint, metadata, count}`, where `count` is the number of events.
3. For each event, in order, replace the digest with SHA-256 of the serialised pair `[previousDigestHex, event]`. The final digest is `checkpoint`. An empty history uses the initial digest.
4. `signature` is the 64-byte concatenation of the two 32-byte signature components. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign) signs the raw 32 checkpoint bytes with ECDSA and SHA-256.

Serialisation uses UTF-8, no extra whitespace, JavaScript `JSON.stringify` for keys and primitive values, recursively sorted object keys in UTF-16 code unit order, and unchanged array order. The verifier checks the values parsed by JavaScript, so indentation and equivalent representations of those values do not affect the check. Use unique property names and represent exact large identifiers as strings.
