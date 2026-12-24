# Stage 19 · What changed after the mark?

**0.19.0 desktop test builds** · [Checks and hashes](stage-19-validation.md) · [Privacy](privacy.md) · [Pilot exercises](stage-19-pilot.md)

Two requests can look identical in a count. Use **Compare requests** to see what the browser observed in each period and inspect the evidence behind every count.

## Install a test build

Use a fresh regular desktop profile, with sync and autofill off. Close personal tabs and use Standard mode with website access for the exercise. The three ZIPs are unsigned development packages.

| Browser | How to load it |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.19.0-firefox.zip) | At `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting removes it. |
| [Chrome 145+](../output/transparency-engine-0.19.0-chrome.zip) | Extract to an empty folder. At `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.19.0-edge.zip) | Extract the Edge build into its own folder. At `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select that folder. |

## Try a comparison

1. From the project folder run `python3 -B tests/fixture.py` or, on Windows, `python -B tests/fixture.py`. Open [the local test page](http://localhost:8765/). Use only a generated address on a page you control.
2. Open the shield and choose **Trace**. Switch off **Canvas images**. Enable **Follow a generated test address** and **Also check its SHA-256 hash**. Start the five-minute trace. Choose **Select address** and copy the fictional address.
3. On the watched tab, paste the address into **Generated test address** and choose **Keep address on redirect**. Wait for the image result.
4. Return to Trace. Choose **Mark & go to tab** and paste the **same** address again. The form cleared it after the first exercise. Choose **Replace address with hash on redirect**. Wait for the result, then return to Trace and choose **Compare requests**.
5. Look at `127.0.0.1`. The number is one on each side. The first request matched the address. The second matched its SHA-256 hash.

![The local test results with one address match before and one hash match after at the second destination](screenshots/stage-19-comparison.png)

## Follow the evidence

Choose **1** under **After** for `127.0.0.1`. The list includes requests hidden by the live filter. Larger totals open in groups of 20, oldest first. Each request has its own outcome and checks.

![The After count opens the single matching image request at 127.0.0.1](screenshots/stage-19-requests.png)

Choose **View row** and then **Review redirect steps**. In this run the browser linked rows 3 and 4. The request to `localhost` had an address match and an HTTP 307 redirect. The next request had a hash match and HTTP 200. Both hostnames point to this computer. A step can cross the mark, and each step has its own period. Follow **Back** to return to the selected row. **Close review** returns to the count.

![The browser links two steps after the mark. The first matches the address and the next matches the hash.](screenshots/stage-19-steps.png)

The screenshots show the Chrome build using the local fixture and a fictional address. Different browser timings and row numbers are normal. A **match** establishes what appeared as a complete query value. It cannot establish the source field, who computed a hash, why a request happened, or what the server received or kept. A cached image can load without another arrival. To verify arrival in this exercise, use [the independent counters in separate tabs](stage-19-pilot.md#first-demonstration).

## Read the counts

- **Before** starts at Start or Clear. **After** starts at the mark and ends at Compare. Each request belongs to the period in which Trace first observed it. New starts cannot change the result. A late response can update an existing row.
- Each group shares a hostname, method and resource type. Different paths, ports and operations can share a group. Unrecognised hosts are shown separately by row number. Groups with test matches appear first, followed by the largest increases within each set.
- Each request counts once, including a pending, failed or cached request. If it contains both forms, it counts once under **Both forms matched**. Possible email shapes are counted separately and can overlap those results.
- **No exact query match** with hash checking off leaves hashes untested. **Skipped** means the URL exceeded 8,192 characters. **Unchecked** means the check was unavailable when the request began. An empty period means Trace saw no matching requests. None of these results establishes safety.
- Watch coverage warnings can arise outside the comparison. Firefox 140 lacks document identity information. Try periods of similar length and repeat without the action to check for background activity. For two quiet periods and an action use [Check one action](tracing.md#check-one-action) separately.

**Reset comparison** keeps the rows and removes the mark. **Clear rows** also replaces the generated address, without resetting the five-minute clock. The first discard beyond 200 live rows withdraws the comparison. Choose **Stop & erase** when finished. Clear the clipboard, close the disposable profile and stop the fixture. The page, receiver, clipboard and ordinary activity records have separate lifetimes.
