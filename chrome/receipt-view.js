"use strict";
ReceiptInsights.show(chrome.storage.session, "Chrome", (event, request) => [
  request, event.mode + " mode"
]);
