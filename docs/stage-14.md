# Stage 14 · Investigate a recurring destination

**0.14.0 desktop test builds** · [Validation](stage-14-validation.md) · [Privacy](privacy.md) · [Pilot](stage-14-pilot.md)

## Install in a test profile

Use a fresh profile with sync and autofill off. Grant site access for the exercise and keep Standard protection selected.

| Browser | Install |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.14.0-firefox.zip) | In `about:debugging#/runtime/this-firefox` choose **Load Temporary Add-on** and select the ZIP. Restart removes the temporary installation. |
| [Chrome 145+](../output/transparency-engine-0.14.0-chrome.zip) | Extract into an empty folder. In `chrome://extensions` turn on **Developer mode** and **Load unpacked** from that folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.14.0-edge.zip) | Extract into a separate empty folder. In `edge://extensions` turn on **Developer mode** and **Load unpacked** from that folder. |

## Find a repeat without knowing its name

Run `python3 -B tests/fixture.py` and `python3 -B tests/stage11.py --serve` from the project root in two terminals. Leave both running. Use each printed address only on your computer.

1. In the first address, replace `localhost` with `127.0.0.1` and the final slash with `/cacheable`. Keep the port. Open that page and choose **Request the image**. Open the shield and choose **Inspect → Save to history**.
2. Open the second address exactly as printed. In this fictional shop choose **Check stock** once. Wait for the result. Save this snapshot in the same browser profile.
3. In **Inspect → Local history**, choose **Find recurring destinations**. Anyone watching can see names from your saved pages. Select **127.0.0.1**. Find the **localhost** receipt and open its image row. Both page hostnames in this exercise refer to one computer.
4. Read **Who may provide this service**. The local address has no reviewed provider. For a known host the [bundled directory](stage-7-directory.md#stage-14-provider-additions) gives a source and date. Each reference opens an external site only if you choose it. The directory can change independently of your signed evidence.

## Check a harmless action

1. Return to the shop tab. Open the shield and choose **Find on this page → 127.0.0.1**. Select the GET image and **Review tab test**. This selection comes from the current tab. A saved receipt cannot start a block.
2. Check the proposed scope. Confirm only if you control this test page and can safely repeat the action. Choose **Block in this tab**. The block covers matching requests on other paths and ports over HTTP and HTTPS. Chrome and Edge include subdomains of the selected page. Firefox uses the exact page hostname. All three use the exact destination.
3. Check stock again without reloading. Read **Selected** and **Block on** in the shield. Choose **Undo block**, check stock once more and open **After undo**. Look at the shop's results as well as the shield.

| Observation | Selected | Block on | After undo |
| --- | --- | --- | --- |
| Firefox image | Completed | Cancelled | Completed |
| Chrome and Edge image | Completed | Failed | Completed |
| Image arrivals counted by the local shop | 1 | 0 | 1 |
| Stock checks received | 1 | 1 | 1 |

A failure can occur after delivery. A missing row can mean there was no new request. Only the shop can report what reached it. Never replay a purchase, sign-in, message or form submission to test a block.

4. Choose **Done**. If the comparison disappeared, use **Manage** or **Tab blocks** to check and remove any remaining rule. Clearing activity can leave a block active. A second manual block can replace the comparison after a warning. Its predecessor stays active until removed. Undo creates no allowance. Delete the two test saves, close the test profile and stop both servers.

## Read the counts

![Fictional example with two distinct recurring hosts and one unavailable save](screenshots/stage-14-recurring.png)

The example above uses fictional signed records. **media.test** appears on two page hostnames in three receipts, with four original request rows. **sub.media.test** is a separate destination with eight rows. Both names meet the two-page-host threshold. Four of five saves were checked. The fifth failed verification.

Multiple saved copies of one checkpoint count once. Different checkpoints can overlap. Counts include failed attempts, redirects, cached responses and pending requests. They cannot establish separate visits, tracking, company ownership, consent or delivery. Results cover only unexpired receipts you saved here. For a destination that appears on just one page hostname, use [Find in saved receipts](stage-13.md).
