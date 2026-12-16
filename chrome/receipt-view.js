"use strict";
ReceiptInsights.show(chrome.storage.session, BuildTarget.browser, (event, request) => [
  request, event.mode + " mode"
]);
