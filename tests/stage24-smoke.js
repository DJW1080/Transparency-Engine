// Shared by Marionette and Playwright. In the local fixture only, compare
// function identities before and after Trace. Discard every return value.
function stage24(step, memory) {
  const $ = id => document.getElementById(id);
  const handles = () => [
    Object.getOwnPropertyDescriptor(Navigator.prototype, "hardwareConcurrency")?.get,
    Object.getOwnPropertyDescriptor(Navigator.prototype, "deviceMemory")?.get,
    Element.prototype.getBoundingClientRect, Element.prototype.getClientRects
  ];
  switch (step) {
    case "prepare":
      window.stage24Original = handles();
      return Boolean(window.stage24Original[1]);
    case "probe":
      void navigator.hardwareConcurrency;
      if ("deviceMemory" in navigator) void navigator.deviceMemory;
      document.body.getBoundingClientRect();
      document.body.getClientRects();
      return handles().every((fn, index) => !fn || fn !== window.stage24Original[index]);
    case "restored":
      if (!handles().every((fn, index) => fn === window.stage24Original[index])) return false;
      delete window.stage24Original;
      return true;
    case "defaults":
      return $("canvas").checked && !$("device").checked && !$("geometry").checked &&
        !$("events").children.length && !$("details").textContent &&
        $("autoInvestigation").hidden && !$("autoFinding").textContent && !$("autoReport").textContent &&
        !$("autoScope").textContent && !$("autoRead").onclick && !$("autoRequest").onclick;
    case "watching":
      return !$("live").hidden && $("label").textContent.includes("Device capabilities + Element layout");
    case "reports": {
      const rows = [...document.querySelectorAll("#events button.read")].map(el => el.textContent);
      const expected = ["Device read · hardwareConcurrency", "Layout read · getBoundingClientRect",
        "Layout read · getClientRects"];
      if (memory) expected.push("Device read · deviceMemory");
      return expected.every(label => rows.some(row => row.includes(label))) &&
        rows.every(row => row.includes("Script host not collected")) &&
        (memory || (!$("gaps").hidden && !rows.some(row => row.includes("deviceMemory"))));
    }
    case "lead": {
      const latest = document.querySelector("#events button.read");
      const label = latest?.querySelector("span").textContent.split(" · ").slice(1).join(" · ");
      return Boolean(label && $("autoRead").getClientRects().length && !$("autoRead").disabled &&
        $("autoReport").innerText.includes("Page report · " + label) &&
        $("autoScope").innerText.includes("imitate or hide reports") &&
        !document.querySelector('#events [aria-pressed="true"]'));
    }
    case "source": {
      const selected = document.querySelector('#events button.read[aria-pressed="true"]');
      return Boolean(selected && selected === document.querySelector("#events button.read") &&
        document.activeElement === $("details") &&
        $("details").querySelector(".label").innerText.endsWith("Row " + selected.dataset.id) &&
        $("autoReport").innerText.includes($("details").querySelector("h3").innerText));
    }
    default: throw Error("Unexpected device check");
  }
}
