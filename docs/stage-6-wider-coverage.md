# Two separate projects after the browser pilots

The May brief calls for Windows capture in section 4.1 and a hosted, anonymised dashboard in section 4.6. These are proposals. Stage 6 installs no native process, alters no system proxy settings and uploads no observations.

## A. Windows application monitoring

**Decision to test**. Can a person tell which of their applications contacted a destination without inspecting private communications?

1. **Start with two controlled desktop applications.** Run both against a local HTTP and HTTPS receiver with synthetic activity. Label the ground truth with the application, start and end times and receiver observations. Include a cached resource, cancelled request, short-lived connection and a shared connection. Record whether each application supports an explicit test proxy.
2. **Compare two sources in that lab.** Use [Windows TCP endpoint tables](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable) to test process attribution. Compare this with a loopback-only proxy configured solely in the test client. Test coverage for tunnelling, direct connections, HTTP/3, IPv6, VPNs and process ID reuse. Leave ambiguous ownership unknown. Never label an IP address as proof of a company, a TCP connection as a submitted form or a byte count as personal data.
3. **Limit the first prototype.** Watch a user-selected application for a short session. Show a visible indicator, Stop and erase, a list of excluded protocols and gaps. No root certificates, system-wide traffic redirection, decryption, raw payload logging, automatic startup or administrator service in this experiment. Avoid retaining usernames, process paths or command lines.
4. **Keep records separate.** A local record can contain a session-relative time, application label, transport, endpoint category, source, outcome and coverage. Keep raw address mappings transient. A separate application timeline must distinguish connection evidence from browser events. Never combine records by a timestamp alone.
5. **Decide whether to expand.** Run repeated trials with both clients active and in different orders. Report wrong application assignments, missed connections, unsupported transports, CPU cost and added delay by scenario. Require zero known cross-app misattributions in the controlled trials and no change to normal networking after stop, crash, restart or uninstall. Review any proposal for a background service or elevated privileges separately.

A website's later handling of information would still require independent evidence from the recipient. A proxy cannot recover that history.

## B. Public dashboard

**Decision to test**. Can aggregate trends teach people about tracking without publishing browsing histories?

| Milestone | Deliverable | Check before proceeding |
| --- | --- | --- |
| Synthetic prototype | Generate fictional service counts with known gaps, false positives and uneven participation. Show technique trends and a dated daily summary. | Results match the generated dataset. An empty period reads “No observations”. No network reporting in extensions. |
| Measurement design | Define a denominator, bounded contribution per reporting period and a fixed public directory of service and technique IDs. Separate observed requests, page signals and inferred purposes. | Independent review of re-identification risk, abuse, sampling bias and false accusations. No arbitrary hostnames, small cells or user-level drill-down. |
| Privacy design | Keep participation off by default. Show a preview and ask separately before contributing. Keep raw receipts, timestamps, aliases, sender notes, IP addresses, signing keys, stable user IDs and URLs out of reports. | Assess transport logs, retries, deletion, rare combinations and differencing across days. Evaluate secure aggregation and noise against a written privacy budget. Suppress results until thresholds are justified and tested. |
| Publication trial | Publish only reviewed aggregates, collection window, coverage, uncertainty, methodology and corrections. Include a route for providers to dispute classifications. | Repeated-query and small-group tests pass independent review. Obtain explicit approval for hosting and public distribution. |

A daily count of a technique is a count of observations in a participating sample. It cannot establish that a service acted maliciously or estimate how many people were harmed. Do not call results anonymous until the collection and publication design has been independently assessed.

## Governance decisions to keep separate

The pilots stay free and account-free. Decide separately whether Australian eligibility and registration remain necessary and what information, if any, would need to be retained. Keep eligibility records separate from activity. Do not silently weaken protection on an inactivity timer. A future reminder could offer an explicit, reversible pause with a visible state. These choices require project decisions before changing the browser defaults.
