# Stage 23 · Find a request on the map

Select the shield in Firefox, Chrome or Microsoft Edge. Choose **Expand** to keep the original tab in view while you work. The expanded map follows that tab until it closes. The search text stays in the open map.

![The live map in Chrome for Testing groups three requests by hostname.](screenshots/stage-27-map.png)

## Narrow the map

Choose a filter and type part of a hostname or a reviewed company name. Uppercase and lowercase letters work equally well. Filters affect the map and its destination rows. The full timeline, drawing reports and exports stay independent.

| Filter | What remains |
| --- | --- |
| All requests | Every retained request, grouped by hostname. |
| Other hosts | A different hostname from the page, including subdomains. Two hosts may share an owner. |
| Redirects | The requests with a recorded redirect outcome. **Follow redirect** opens consecutive retained hops, including steps outside the filter. |
| Failed or cancelled | Requests with these browser outcomes. A failure can happen after a request starts sending. |

Select a destination to view matching requests, newest first. Use arrow keys, Home or End within the visible destinations or rows. Press Enter or Space to choose one. Use **Reset**, **Show all** or the page node to return to the unfiltered view. Replay steps use the whole retained timeline, so moving the cursor clears the filter.

## Read one request

![An image request has a 200 response. The map shows the evidence and an unknown company.](screenshots/stage-27-evidence.png)

This local example uses two names for one computer. The browser reported preparation, a response and completion. The extension cannot determine whether the image was used for measurement, what the request contained or what a server kept. The drawing report is a separate observation.

Try the [local example](store/reviewer-guide.md#check-the-live-map-and-controls), then see how [company references](stage-25.md) and [updating the page](stage-26.md) change the evidence.
