(() => {
  "use strict";
  const reasons = {
    default: "default policy", tracker: "tracker list", once: "one-time exception",
    strict: "strict mode", site: "site rule", tab: "tab block"
  };
  ReceiptInsights.show(browser.storage.session, "Firefox", (event, request) => {
    const decision = event.action === "allow" ? "Allow" : event.action === "block" ? "Block" : "Unknown";
    return [request, decision + " · " + (reasons[event.reason] || "No reason recorded")];
  });
})();
