# Stage 25 · Who might operate this destination?

In Firefox, Chrome or Microsoft Edge, open the shield, select a destination and choose one request. Open **Full details** to see why the company label appears and what you can check before changing a protection.

## Read a company match

The extension checks the exact hostname against the [bundled directory](../extension/identify.js). It compares the destination with the page hostname separately. Two different hostnames can point to the same provider. A shared provider cannot establish that the same customer operates both services or that the provider received any data.

| Example | What the evidence supports |
| --- | --- |
| `analytics.google.com` on a page at `www.youtube.com` | Both exact names have reviewed Google references. The label is **Possible company match · Google**. |
| `i.redd.it` | A service reference suggests Reddit images. **Company unknown** means the directory lacks a reviewed company association for that hostname. |
| `tenant.clarity.ms` | A [broader domain rule](trackers.md) can match. The extension leaves the company unknown and labels the rule separately in Full details. |
| `analytics.google.com.example` | Similar spelling carries no weight. There is no match. |

For a reviewed match, **Service** describes the association, **Organisation** gives corporate context and **Sources** names both references and the review date. These are local references that may age. They cannot identify the legal recipient, the site's customer or the contents of a request.

## Decide what to check

**What can I check?** uses the saved endpoint code only when the exact host, method and resource type fit the documented operation. For example, a PayPal checkout script can appear before a payment choice. Blocking the script could interrupt checkout. A different request to the same host gets general guidance for its request type or method.

On the [local test page](stage-22.md#follow-one-request), request two images and select a request to `127.0.0.1`. Expect **Company unknown** and image guidance. An image could display content or measure activity. Repetition alone cannot prove tracking. Use the observed stages and response to assess delivery separately.

These explanations add no risk scores, network lookups, permissions or retained fields. Existing blocking rules and version 1 receipt data stay unchanged. The [focused tests](../tests/stage25-destination.test.mjs) cover misleading names, incomplete evidence, endpoint mismatches and live updates in Full details.
