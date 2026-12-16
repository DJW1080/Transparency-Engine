// Interpret only browser observations on this request step. Service names,
// page signals and wall-clock proximity cannot establish a transfer.
(() => {
  "use strict";
  function stages(event) {
    const result = [];
    if (event.kind !== "request") return result;
    if (event.sendStage === true) result.push("Prepared to send");
    if (event.responseStage === true) result.push("Response started");
    return result;
  }

  function delivery(event) {
    const response = event.responseStage === true;
    const prepared = event.sendStage === true;
    const cached = event.fromCache === true || event.outcome === "cached";
    if (cached) {
      const action = event.outcome === "redirected" ? "This redirect came from cache." :
        "The browser reported a cached response.";
      return action + " There may have been no new transfer.";
    }
    switch (event.outcome) {
      case "cancelled":
      case "failed": {
        const result = event.outcome === "cancelled" ? "was cancelled" : "failed";
        if (response) return "The request " + result + " after a response began. Some data may have passed.";
        return "The request " + result + ". Some data may already have left the browser.";
      }
      case "redirected":
        return "The browser saw a redirect. Check each destination separately.";
      case "completed":
        if (event.status >= 400) return "The response reported an HTTP error. The request may still have reached a service.";
        return "A server, intermediary or local service provided a response.";
      default:
        if (response) return "A response began. The final outcome is unknown.";
        if (prepared) return "The browser prepared to send. The final outcome is unknown.";
        return "The browser started a request. The final outcome is unknown.";
    }
  }
  globalThis.RequestEvidence = Object.freeze({stages, delivery});
})();
