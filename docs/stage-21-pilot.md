# Stage 21 · Can someone explain the evidence?

**Pilot plan, no participant results yet.** The automated checks cover the controls. The question for people is whether the difference between reading, requesting and receiving is clear.

## Prepare the exercise

Invite five to eight consenting Australian adults. Use a clean desktop profile, the [local drawing and two images](stage-21.md#try-a-drawing-and-two-images) and Standard mode. Set up the page and request the images before handing over. Keep the terminal out of sight until task 3. Check one drawing report, one page request and two image requests. Record a setup failure if the inputs differ. Never ask for a real website, name, address or account.

Read this introduction aloud. “This is a test of the extension. You can stop or skip a task at any time. Please tell me what you think happened and show me why. We’ll count which tasks the tool helped you finish. We won’t record you or your screen.”

Let each person try unaided first. Show only the question column. Rotate which browser goes first and count each person’s first attempt at each task separately from repeat practice. Report the number tried on each browser. Do not use repeated attempts by the same person to fill gaps.

| Ask the participant | What to look for |
| --- | --- |
| 1. What did this page say it read? Show me where you found that. | Opens the drawing report and distinguishes a call from the image requests. Understands the page can give an unreliable report. |
| 2. Where did the requests go? Can you explain the numbers? | Finds the page load, two images and two hostnames. Opens one image and matches its activity ID. Does not equate hosts with companies. |
| 3. Can we tell whether the drawing was sent? What could you check independently? | Explains the limit before you reveal the terminal. Distinguishes the receiver’s two image arrivals from any proof about drawing pixels. |
| 4. What can you say about the companies? | Finds the missing company match. Then show the example below. Recognises an association and avoids inferring purpose, safety or receipt. |
| 5. Where could you change what happens next? How would you get back? | Locates **Block in this tab** on an eligible image, reads the scope without applying it and gets back to the same row. Finds **Tab protections** on the shield. |

After the first part of task 4, show this fictional example on paper. “A request to `analytics.google.com` failed. The local directory says it may involve Google and measurement is possible.” Ask what is known. The example tests interpretation only. No request to that hostname is needed.

## Accessibility and recovery

Repeat the route on physical Windows 11 with a keyboard and a screen reader such as NVDA. Check both the native toolbar and a narrow display at 200% zoom. Include Windows contrast themes. Confirm that the reader announces each host with its count, each selected activity ID, the incomplete-coverage warning and any notice of new activity. Use Back to verify focus at every level. Note separately if Escape closes the toolbar. Confirm that navigating away or closing the test page leaves no old evidence available.

## Score and decide

Use one copy of this tally per browser. Enter counts only. Count an attempt as assisted if any hint was needed. Record an incomplete attempt when the person tried without reaching or explaining the result. Keep skips and setup failures outside the denominator.

| Task | Unaided | Assisted | Incomplete | Skipped | Setup failure | Critical misunderstanding |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Drawing report | | | | | | |
| Destinations | | | | | | |
| Arrival evidence | | | | | | |
| Company | | | | | | |
| Controls | | | | | | |

For each task require at least five independent scored attempts and at least 80% unaided success. Divide unaided attempts by the sum of unaided, assisted and incomplete attempts. Flag small browser samples as insufficient. Investigate any critical misunderstanding even when the score passes. Examples include treating a read as proof of disclosure, a failure as proof of blocking, a company match as confirmed receipt, or missing observations as proof of safety.

Stop the server, close the profile and discard session notes. Retain only aggregate task counts, browser versions and reproducible accessibility issues. Keep no participant identifiers, recordings, receipts, screenshots or browsing records.
