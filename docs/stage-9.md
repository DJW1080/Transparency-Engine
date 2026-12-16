# Stage 9 · Compare two signed receipts

17 December 2026 · 0.9.0 local development builds for desktop · [Brief and market review](stage-9-research.md)

## Try the comparison

For a fictional example use `node tools/receipt-demo.mjs` with Node 22+ and open `output/Compare-receipts-demo.html`. It includes both signed examples and the inspector. It works offline, contains no private key and does not load an extension. Rebuilding the example creates a new demonstration key. Try an edited copy of B to see a failed integrity check, then restore it.

For your own exports, open [the Inspector](../extension/inspector.html) from a local checkout. You can compare files on this computer without installing a build. No website upload is required. Keep receipts private. Hosts, public keys and timestamps can identify activity.

### Desktop installs

Use disposable, unsynchronised test profiles. Load the [Firefox ZIP](../output/transparency-engine-0.9.0-firefox.zip) through `about:debugging#/runtime/this-firefox` and **Load Temporary Add-on**. Firefox removes temporary installs on restart. For [Chrome](../output/transparency-engine-0.9.0-chrome.zip) and [Edge](../output/transparency-engine-0.9.0-edge.zip), extract the appropriate ZIP and choose **Developer mode → Load unpacked** at `chrome://extensions` or `edge://extensions`. These are unsigned developer builds. The Stage 8 store worksheets describe the earlier candidate.

1. To make two receipts safely, run `python3 -B tests/fixture.py` and use [the localhost image example](http://localhost:8765/). Request the image, choose **Inspect → Save to history**, reload the original page, request it twice and save another receipt. Use the same site and a similar time window. Stop the server with Ctrl+C afterwards.
2. Open one record via **Local history** or **Open signed JSON**. This becomes A. A live signed Inspect snapshot works too.
3. Choose **Compare receipts**. Select another saved entry and **Compare saved receipt**, or use **Choose JSON for B**. Different keys, overlapping request times, partial data or a different mode can affect interpretation. A is always the open record, even if B was exported earlier.
4. Read the warnings first. Choose either side's row numbers to see the original evidence. **Show unchanged** reveals the remaining groups. **Back to receipt A** clears the comparison. The original receipt and its filters stay in place.
5. **Check the source references** lists full fingerprints and checkpoints. Compare with references kept separately, especially if someone else supplied the files. See [offline verification](receipts.md).

## What counts as a change

- Two receipts must verify with their own included keys, have different checkpoints and share the same canonical top hostname. Subdomains remain distinct. A hostname does not identify an exact page or account. Each file is limited to 2 MB and 200 entries.
- For each destination hostname, method and resource type, compare the counts of each browser outcome and HTTP status, including missing status and cached redirects. A different count or mix is **Changed**. A group can also occur only in A or B. **Unchanged** refers only to those comparison fields. It says nothing about identical contents, path, query string, timing, initiator, policy or later use.
- Grouping ignores event order. Each source link preserves its original signed array position, counting canvas entries even though those signals do not enter the comparison. Cached responses and redirect steps count. These are request entries, not confirmed deliveries or tracking events.
- Changes can reflect unrelated scripts, different pages, timing, cache, mode or capture gaps. Missing entries do not prove blocking. A profile key proves neither the signer’s identity nor the accuracy of a device clock. The two receipts remain separate from each other and from the temporary [A/B/A test](tracing.md).
- The comparison stays in memory. No new permission, account, service, database or export format is involved. Returning to A, switching reports or encountering an invalid second file clears the derived rows. A saved source expires even with history hidden. Local files and other open copies are separate.

## Verification

| Linux target | Protection cycles | Receipt comparison | Other checks |
| --- | ---: | --- | --- |
| Firefox 162.0.1 | 100 | Saved history, changed outcomes, original rows, cleanup | 24 live observations and 21 receiver checks, navigation and signed export |
| Chrome for Testing 151.0.7922.34 | 100 | Signed files, altered B rejection, expiry with hidden history | 24 live observations and 21 receiver checks, restart and cached restoration |
| Edge 159.0.4402.55 | 100 | Signed files, altered B rejection, expiry with hidden history | 24 live observations and 21 receiver checks, restart and cached restoration |

178 Node tests passed with no failures or skips. Mozilla web-ext lint reported zero errors, warnings or notices. The separate Flow Lab observer passed 72 cases and 63 receiver checks. All three browsers opened the offline demo, followed A rows 4 and 6 and B rows 3 and 5, rejected the edit and recovered. Offline Chromium checks included page widths of 320, 600, 768 and 980 pixels. A regression check reproduced expiry while history was hidden on an early build. After the fix, both Chromium targets cleared the saved view and comparison at simulated expiry.

For a compatibility check, each 0.8.0 browser exported a signed receipt of the same localhost exercise. Each corresponding 0.9.0 build opened it offline, preserved all three request rows and rejected copies with an edited host or signature. The 0.9.0 Chrome Inspector also compared all six ordered pairs from different browsers offline. It warned about the different browsers and signing keys and found zero changes in the request groups.

The new tests use disposable profiles and synthetic pages. Automated toolbar tests open the popup document in a tab. All Windows results in the [previous validation](stage-8-validation.md) apply only to Stage 8. The 0.9.0 candidate has no Windows validation or store submission. Repeat the [manual checks](stage-8-manual-checks.md) using the 0.9.0 packages before release.

### Reproduce on Linux

Use the browser dependencies from [the build instructions](chrome.md#build-and-test) and Node 22+. The previous ZIPs are required for inventory and permissions checks.

```sh
node --test tests/*.test.mjs
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
python3 -B tests/firefox.py --addon output/transparency-engine-0.9.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
python3 -B tests/flow_probe.py --browser all
```

Each 0.9.0 ZIP matched two builds. Only the version changed in each manifest. The inventory gained the two shared comparison scripts. The MIT notice is unchanged.

| Target | Files | SHA-256 |
| --- | ---: | --- |
| Firefox | 43 | `ea2c1a93691dd6530504a7609977c107aa7122970c5d692d992f61f42be87142` |
| Chrome | 50 | `0c4f72630ab44c7c8b0d31116b9ae4177d7155b3449a6dcc23f721df8cacda80` |
| Edge | 50 | `b9c2e736442f87f3b4e50ed8c6002b4e249a17c9c89692a3a00a114aea7dec9a` |
