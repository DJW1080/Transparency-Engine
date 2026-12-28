# What can a receiver confirm?

An extension can record a request even when it cannot tell whether the destination read it. This optional experiment asks a second question. Can the receiver sign an acknowledgement tied to exactly one test?

The lab runs separately from the three extensions. It uses a random challenge and a local HTTP server. It takes no address, website, receipt, file or other user input.

## Run the demonstration

From the project root, use Node.js 22 or later. No package installation or internet connection is needed.

```sh
node tools/receiver-lab.mjs
```

A successful run prints two lines and closes the listener.

```text
The local receiver signed one random challenge. The verifier rejected an edit and a replay.
Website identity, onward sharing and later access remain unknown.
```

Run `node --test tests/stage11-receiver.test.mjs` for the additional controls. These include concurrent sends, a different signing key, a challenge from another run, an unexpected request body, altered replies and a delayed acknowledgement.

## What happens

1. The lab generates 32 random bytes, written as 64 lowercase hexadecimal characters. It gives the receiver their SHA-256 digest so that the receiver will sign only the intended test value.
2. The receiver creates a fresh Ed25519 key pair. The verifier gets the public key directly in memory before the request. It never takes a key from the HTTP reply.
3. The client posts the random text to `/ack` on an ephemeral port bound to `127.0.0.1`. The receiver checks the complete body against the digest and signs the first valid challenge only.
4. The signed text is `transparency-engine/receiver-lab/v1.received.` followed by the challenge. The response adds a dot and the 128 lowercase hexadecimal characters of the signature. The verifier checks the exact prefix, challenge and signature. A local 30-second deadline applies to both signing and acceptance. The verifier accepts a valid reply once.

The [lab script](../tools/receiver-lab.mjs) uses the built-in [Node.js cryptography API](https://nodejs.org/docs/latest-v22.x/api/crypto.html) and [HTTP client and server](https://nodejs.org/api/http.html). It keeps keys and test values in memory and writes no files. It never contacts a live website or changes a browser receipt.

## What the result means

The test receiver acknowledged the random challenge. A missing or rejected acknowledgement leaves delivery unknown. For example, the receiver could read the body and lose the connection before its reply arrives.

One process simulates both parties and supplies the public key independently of the HTTP response. That shortcut cannot establish who operates a real service. A partner trial would need to authenticate the operator and its public key separately. Even a genuine signature records only the signer's statement about that test. It cannot establish that an email address reached the service, that anyone later accessed a record, or that another organisation received a copy. Those claims need separate evidence.
