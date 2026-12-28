# Microsoft Edge desktop pilot

For Microsoft Edge 145+, [download 0.21.0](../output/transparency-engine-0.21.0-edge.zip) and follow the [Stage 21 installation and page summary guide](stage-21.md). For a local build, load `output/edge` unpacked. [Review the test results](stage-21-validation.md).

## Archived 0.8.0 instructions

The Stage 5 desktop pilot adds Microsoft Edge to the [comparison workflow](stage-5.md). It shares the Chrome extension’s Manifest V3 code, permission set, seven Standard destinations and Strict rules. The build has its own description and receipt label. See Microsoft’s [porting guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension) and [extension API list](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support).

The 0.8.0 test candidate adds [Repeat a test](tracing.md#repeat-a-test-with-two-fictional-addresses) and [linked findings](receipts.md) in Inspect and print. Check the [validation record](stage-8-validation.md) before testing. The previous published release remains [0.7.1](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1).

[Stage 7](stage-7.md) adds company filters and dated sources, two optional browser observations in signed receipts and a separate opt-in test address in Trace. The same seven Standard rules apply.

## Load the pilot

1. Extract the [Edge ZIP](../output/transparency-engine-0.8.0-edge.zip) to a folder you can leave in place. If you built the project locally, use `output/edge`.
2. In a separate Edge desktop profile, open `edge://extensions`. Enable **Developer mode**, choose **Load unpacked** and select the folder that contains `manifest.json`. Microsoft documents the [local installation and reload steps](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading).
3. Open or reload an ordinary website and select the shield in **Extensions**. Choose **Trace ↗** to compare requests, **Inspect** to review a signed snapshot or **Export receipt** to save one.
4. To check the installation, follow the [local comparison example](stage-5.md#try-it-in-under-a-minute). Use the [image test](chrome.md#try-the-controls-on-your-computer) to check blocking, allowing two requests and revocation.

Use the Edge ZIP for Edge. The [signed browser and policy labels](receipts.md) describe the selected package. The profile keeps its own signing key, rules and optional alias book. The extensions do not sync that information between browsers.

## Controls and limits

- **Block in this tab** works as in [Chrome](chrome.md#what-the-controls-mean). It covers the selected site and its subdomains and takes priority over allowances. Use **Tab blocks** to remove a rule. The [Stage 6 guide](stage-6.md) covers optional URL checks, audio reports, alias comparisons and local history.
- **Strict** affects all sites in this profile. **Allow in this tab** can permit repeated matching GET requests for one resource type to one destination hostname while visiting the selected site or its subdomains in that tab. Revoke the exception or close the tab when finished.
- **Rule matches** may be unavailable. A failed request can have several causes, including other extensions or browser settings. Counts cover the tab and cannot establish why an individual request failed.
- **Trace** runs for up to five minutes on one page. Comparing two periods never grants extra access. The extension excludes private windows, request bodies and field contents. See [permissions and storage](chrome.md#data-and-permissions) and [trace coverage](tracing.md#what-the-live-view-can-show).

## Build and test

Use Node.js 22+, Python 3.9+ and a current desktop Edge installation. The test runner also needs the [Playwright package](chrome.md#build-and-test). The production package has no npm dependencies.

```sh
python3 tools/package.py --edge
node --test tests/*.test.mjs
node tests/chrome.mjs --edge --rounds 100
python3 -B tests/flow_probe.py --browser edge
```

The packager generates `output/edge` and a ZIP with a root manifest. It leaves `output/chrome` intact. The test runner accepts `--addon` for an extracted test ZIP and `--screenshots` for a local output folder. Set `MSEDGE` if Playwright needs an explicit Edge executable. The tests use a disposable profile and local fixtures. The independent flow experiment uses a separate test observer that stays out of the Edge package.

The build shares Chrome’s minimum engine version of 145. See the [Stage 6 test matrix](stage-6-validation.md) for Linux results and remaining platform checks.
