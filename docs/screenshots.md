# Transparency Engine in action

These screenshots show [v0.10.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.10.0) using fictional addresses and local test pages. Select any screenshot to enlarge it.

[Offline examples](#offline-examples) · [Compare receipts](#compare-receipts) · [Firefox](#firefox) · [Chrome](#chrome) · [Edge](#edge)

## Offline examples

You can try both demos without installing an extension. Follow either link below, choose **Download raw file** on GitHub and open the saved HTML file in your browser. The examples run locally and send no requests.

### Does the same input always produce the same request?

In the [Flow lab demo](https://github.com/DJW1080/Transparency-Engine/blob/v0.10.0/output/Controlled-test-demo.html), select **Field in URL**, then **Varying baseline**. Read the **Match** row across the five passes.

![Flow lab highlights Hash A in pass 2. The input was A in both of the first two passes.](screenshots/flow-lab.png)

Passes 1 and 2 use the same address. The simulation shows a plain address in the first pass and a hash in the second. Looking only at passes 1, 3 and 5 would hide that difference.

### Compare receipts

Open the [receipt demo](https://github.com/DJW1080/Transparency-Engine/blob/v0.10.0/output/Compare-receipts-demo.html) and choose **Add repeat of A**. All three visits recorded five requests. What changed?

![The three signatures match. The inspector finds two differences in B and one difference between the first two visits.](screenshots/compare-receipts.png)

- **Changed in B** — Both `metrics.test` images completed in the first two visits and failed in B. Choose **Rows 3 and 5** under B to inspect the failures.
- **Only in B** — The browser recorded the `offers.test` script for the first time in B.
- **Baseline varied** — The `media.test` script already failed on the repeat of A. Open **Row 5** under **Repeat** to see why the inspector flags it separately.

Choose **Try an edited copy of B**. The demo changes one recorded outcome. The signature check fails and the inspector clears the comparison. Choose **Restore signed B** to try again.

![The inspector rejects the edited copy of B and asks for the original signed receipt.](screenshots/edited-receipt.png)

To compare your own records, open receipt A in **Inspect → Compare receipts**, select B, then choose **Check an unchanged visit** and load the repeat made between A and B. A valid signature checks a record against its included key. It cannot establish what caused a change.

## Try the extensions locally

[Install the v0.10.0 build for your browser](https://github.com/DJW1080/Transparency-Engine/blob/v0.10.0/docs/stage-10.md#install-in-an-isolated-desktop-profile) in a separate test profile. Extract the [v0.10.0 source ZIP](https://github.com/DJW1080/Transparency-Engine/archive/refs/tags/v0.10.0.zip) and run the following command from the extracted project folder with Python 3.9 or later.

```sh
python3 -B tests/fixture.py
```

On Windows you can use `py -3 tests/fixture.py`. Leave the terminal open during the examples. Both `localhost` and `127.0.0.1` point to this computer. The browser treats them as different hosts.

### Firefox

**Allow one image through a block.** Open [the local test page](http://localhost:8765/), select **Strict** in the shield and choose **Clear** to start with an empty test timeline. Strict applies to all sites in the profile.

1. Click **Request the image** on the page. Open the shield and select the blocked `127.0.0.1` image.
2. Choose **Allow once**. Without reloading, click **Request the image** again within 60 seconds, then once more.
3. Reopen **Activity**. Read from the bottom up. The local server counted one arrival in this run.

<p align="center">
  <a href="screenshots/firefox-allow-once.png"><img src="screenshots/firefox-allow-once.png" width="366" alt="The cancelled image request offers Allow once for the next matching request."></a>
  <a href="screenshots/firefox-activity.png"><img src="screenshots/firefox-activity.png" width="360" alt="Firefox records two blocked images with an allowed image between them."></a>
</p>

Return to **Standard** when finished. Chrome and Edge offer **Allow in this tab** instead. That exception can allow multiple matching requests until you revoke it.

### Chrome

**Follow a hashed email address.** Open the [five-pass test page](http://localhost:8765/repeat?passes=5). Under **Facilitator controls**, select **SHA-256 in query**. In the shield, choose **Trace → Start controlled test**.

![Trace offers a five-pass controlled test and a three-pass quick test.](screenshots/chrome-test-options.png)

1. Choose **Select address**, copy the fictional address and select **Start pass → Go to watched tab**.
2. Paste it into **Test address** and click **Perform action** once. Wait for the local receiver’s message. Return to Trace and choose **End pass**.
3. Repeat for each remaining pass, copying the address shown each time. Keep the same page open for all five passes and finish within five minutes.

![One localhost request per pass matched the SHA-256 hashes of A, A, B, B and A in order.](screenshots/chrome-hash-matches.png)

Choose **View row 3**. This is the first pass with address B. The detail panel shows a matching hash in a URL query and an HTTP 200 response. The match alone cannot tell you which script supplied the value or what the server kept.

![Live observations with row 3 selected. Chrome shows a GET to localhost, SHA-256 of B and a completed HTTP 200 response.](screenshots/chrome-request.png)

Choose **Stop &amp; erase** and reset the test page. Use fictional values only. The page, clipboard and receiver can retain copies after Trace stops.

### Edge

**Follow an image through a redirect.** In **Standard** mode, open [the local test page](http://localhost:8765/) and click **Load a cacheable image through a redirect**. In the shield, choose **Inspect**. Under **Destinations**, select **Redirect chains** and expand `127.0.0.1`.

![Edge shows rows 3 and 4 as steps of chain 3. The first returned HTTP 307 and the second HTTP 200.](screenshots/edge-redirect.png)

One click produced two rows. The shared chain number links the redirect in step 1 to the completed image in step 2. Row numbers and cache results can vary between runs.

Stop the local server with Ctrl+C when you finish.
