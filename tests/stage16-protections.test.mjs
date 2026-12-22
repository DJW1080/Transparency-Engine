import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import "../extension/policy.js";

const source = readFileSync(new URL("../extension/popup-insights.js", import.meta.url), "utf8");
const block = {host:"media.test", site:"shop.test", method:"POST", type:"xmlhttprequest"};
const grant = {site:"shop.test", host:"media.test", type:"image"};
const page = {tabId:7, site:"shop.test", pageId:"p", controlRevision:"shown", access:true,
  mode:"strict", blocks:[], grant:null, events:[]};

// Run the shared shield against controlled state replies, including concurrent
// reads that a real background cannot conveniently finish in reverse order.
function shield(initial, subdomains = true) {
  let now = 1000;
  const timers = new Set();
  const document = {createElement:() => new Element(), activeElement:null};
  class Element {
    constructor(id) { this.id = id; this.children = []; this.dataset = {}; }
    append(...items) {
      for (const item of items) {
        if (item instanceof Element) item.parentElement = this;
        this.children.push(item);
      }
    }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    after(next) {
      next.parentElement = this.parentElement;
      const siblings = this.parentElement.children;
      siblings.splice(siblings.indexOf(this) + 1, 0, next);
    }
    cloneNode() { return new Element(this.id); }
    replaceWith(next) {
      const parent = this.parentElement;
      parent.replaceChildren(...parent.children.map(item => item === this ? next : item));
      if (document.activeElement === this) document.activeElement = null;
    }
    get disabled() { return this.inactive; }
    set disabled(value) {
      this.inactive = value;
      if (value && document.activeElement === this) document.activeElement = null;
    }
    get textContent() { return this.children.map(c => c.textContent ?? c).join(" "); }
    set textContent(text) { this.replaceChildren(text); }
    get isConnected() { return root.all().includes(this); }
    all() { return [this, ...this.children.flatMap(child => child instanceof Element ? child.all() : [])]; }
    querySelector(selector) {
      return this.all().find(el => selector === "#" + el.id || selector === "." + el.className);
    }
    setAttribute(k,v) { this[k] = v; }
    getAttribute(k) { return this[k]; }
    focus() { document.activeElement = this; }
  }
  const root = new Element("home");
  const panel = new Element("protectionCheck");
  panel.hidden = true;
  const content = new Element("content");
  root.append(panel, content, ...["grant","revoke","beforeEntry","findOnPage","tabBlocks","error"].map(id => new Element(id)));
  const get = document.getElementById = id => root.querySelector("#" + id);
  const world = {document, Policy, Date:{now:() => now},
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); }};
  vm.runInNewContext(source,world);
  const edits = [];
  const service = {
    read:async () => initial,
    edit:async () => { throw new Error("The tab protections changed. Refresh and choose again."); }
  };
  const controls = world.PopupInsights.tabControls({
    subdomains, fail:assert.fail,
    show:title => content.replaceChildren(title),
    button:(id, text, onclick) => Object.assign(new Element(id), {textContent:text, onclick}),
    refresh:async () => controls.render(await service.read()),
    command:async (type, data) => {
      if (type === "state") return service.read(data);
      edits.push(structuredClone({type, ...data}));
      return service.edit(type, data);
    }
  });
  controls.render(initial);
  return {get, controls, service, edits, document, content, async tick() {
    now += 1000;
    for (const fn of [...timers]) { timers.delete(fn); await fn(); }
  }};
}

test("entry and every review refresh request a fresh read of installed protections", async () => {
  const {get, service, controls} = shield(page);
  let current = {...page, blocks:[block]};
  service.read = async options => options?.reviewProtections === true ? current : page;
  await get("tabBlocks").onclick();
  assert(get("removeBlock-0"));
  current = {...page, grant};
  await controls.refreshProtections();
  assert(get("revokeAllowance"));
  current = {...page, blocks:[block], grant};
  await get("refreshProtections").onclick();
  assert(get("removeBlock-0") && get("revokeAllowance"));
});

test("an uncertain global mode leaves verified Chromium tab actions available", async () => {
  const verified = {...page, grant, blocks:[block], ruleWarning:true, sessionWarning:false, modeWarning:true};
  const {get, service, controls, edits} = shield(verified);
  assert(!get("revoke").disabled);
  await get("tabBlocks").onclick();
  assert.match(get("protectionReview").textContent,/Mode unknown/);
  assert(!get("removeBlock-0").disabled && !get("revokeAllowance").disabled);
  await get("removeBlock-0").onclick();
  await get("revokeAllowance").onclick();
  assert.deepEqual(edits.map(e => e.type),["removeBlock","revoke"]);
  const uncertain = {...verified, sessionWarning:true, modeWarning:false};
  controls.render(uncertain);
  assert(get("revoke").disabled);
  service.read = async () => uncertain;
  await controls.refreshProtections();
  assert.match(get("protectionReview").textContent,/Strict/);
  for (const id of ["tabBlockList","temporaryAllowance"]) assert.match(get(id).textContent,/Could not check/);
  assert(!get("removeBlock-0") && !get("revokeAllowance"));
});

test("a confirmed Home revoke identifies the original scope only until the page changes", async () => {
  for (const chromium of [true,false]) {
    const initial = {...page, grant:chromium ? {...grant,site:"sale.test"} : {host:"media.test",type:"image",expires:61000}};
    const {get, service, controls} = shield(initial, chromium);
    service.edit = async () => {};
    const fresh = {...page, controlRevision:"revoked"};
    service.read = async () => fresh;
    await get("revoke").onclick();
    const status = get("homeProtectionStatus");
    assert.match(status.textContent,/Revoked.*GET.*image.*media\.test/);
    assert.match(status.textContent,chromium ? /sale\.test and its subdomains/ : /shop\.test only/);
    controls.render({...fresh, pageId:"new"});
    assert.equal(status.textContent,"");
  }
});

test("Tab protections is reachable when empty and reports unavailable sections independently", async () => {
  const {get, service, controls} = shield(page, false);
  assert(!get("tabBlocks").hidden);
  await get("tabBlocks").onclick();
  assert.match(get("tabBlockList").textContent,/No tab blocks/);
  assert.match(get("temporaryAllowance").textContent,/No temporary allowance/);
  service.read = async () => ({...page, blocksWarning:true, grant:{host:"media.test", type:"image", expires:61000}});
  await controls.refreshProtections();
  assert.match(get("tabBlockList").textContent,/Could not check/);
  assert(!get("revokeAllowance").disabled);
  service.read = async () => { throw new Error("offline"); };
  await controls.refreshProtections();
  for (const id of ["tabBlockList","temporaryAllowance"]) assert.match(get(id).textContent,/Could not check/);
  assert(!get("revokeAllowance"));
  service.read = async () => page;
  await get("refreshProtections").onclick();
  assert.match(get("temporaryAllowance").textContent,/No temporary allowance/);
});

test("a stale removal or revoke sends only the displayed values and refreshes without replay", async () => {
  const original = {...page, blocks:[block], grant};
  const target = {tabId:7,site:"shop.test",pageId:"p",controlRevision:"shown"};
  for (const [id,edit] of [["revokeAllowance",{type:"revoke", grant}], ["removeBlock-0",{type:"removeBlock", block}]]) {
    const {get,service,edits} = shield(original);
    await get("tabBlocks").onclick();
    service.read = async () => ({...original, site:"second.test", pageId:"p2", controlRevision:"new"});
    await get(id).onclick();
    assert.deepEqual(edits,[{...target,...edit}]);
    assert.match(get("protectionStatus").textContent,/changed/i);
    assert.match(get("content").textContent,/second.test/);
    assert.match(get("temporaryAllowance").textContent,/Other sites in this tab/);
    assert.match(get("tabBlockList").textContent,/Other sites in this tab/);
  }
});

test("Manage reads the current controls and withholds edits when their revision is missing", async () => {
  const original = {...page, blocks:[block]};
  const {get, controls, service, edits} = shield(original);
  const buttons = [];
  controls.addButton(buttons, original, block);
  service.read = async () => ({...page, grant, controlRevision:undefined});
  await buttons[0].onclick();
  assert.match(get("tabBlockList").textContent,/No tab blocks/);
  assert.match(get("temporaryAllowance").textContent,/media.test/);
  assert.match(get("protectionReview").textContent,/Could not check/);
  assert(get("revokeAllowance").disabled);
  await get("revokeAllowance").onclick();
  assert.deepEqual(edits,[]);
});

test("Home revoke keeps the grant shape and an explicit absent page", async () => {
  const {get,service,edits} = shield({...page, site:"", pageId:null, grant});
  service.edit = async () => {};
  service.read = async () => page;
  await get("revoke").onclick();
  assert.deepEqual(edits,[{type:"revoke", tabId:7, site:"", pageId:null, controlRevision:"shown", grant}]);
});

test("a Home button already under the pointer cannot target a replacement allowance", async () => {
  const {get, controls, document, service, edits} = shield({...page, grant});
  service.edit = async () => {};
  const original = get("revoke");
  original.focus();
  controls.render({...page, grant, controlRevision:"replaced"});
  await original.onclick();
  assert.deepEqual(edits,[]);
  assert.equal(document.activeElement,get("tabBlocks"));
  assert(!get("revoke").disabled);
});

test("an edit spanning navigation is reported for the original scope and focus follows the control", async () => {
  const before = {...page, blocks:[block], grant};
  const {get,service,edits,document,controls} = shield(before);
  await get("tabBlocks").onclick();
  get("removeBlock-0").focus();
  const other = {...block, type:"script"};
  service.read = async () => ({...before, blocks:[other,block], controlRevision:"second"});
  await controls.refreshProtections();
  assert.equal(document.activeElement,get("removeBlock-1"));
  let finish;
  service.edit = () => new Promise(resolve => { finish = resolve; });
  const write = get("removeBlock-1").onclick();
  assert(get("revokeAllowance").disabled);
  await get("revokeAllowance").onclick();
  service.read = async () => ({...before, site:"different.test", pageId:"other", blocks:[other], controlRevision:"third"});
  await controls.refreshProtections();
  finish();
  await write;
  assert.equal(edits.length,1);
  assert.match(get("protectionStatus").textContent,/shop\.test/);
  assert.match(get("content").textContent,/different.test/);
  assert.equal(document.activeElement.textContent,"Tab blocks");
  assert(get("revokeAllowance"));
  service.read = async () => ({...page, controlRevision:"fourth"});
  await controls.refreshProtections();
  assert.equal(get("protectionStatus").textContent,"");
});

test("a late state cannot replace a newer review or return after Back", async () => {
  const {get,service,controls,content} = shield(page);
  let finish;
  service.read = () => new Promise(resolve => { finish = resolve; });
  const first = get("tabBlocks").onclick();
  service.read = async () => ({...page, grant});
  await controls.refreshProtections();
  finish(page);
  await first;
  assert(get("revokeAllowance"));
  service.read = () => new Promise(resolve => { finish = resolve; });
  const last = controls.refreshProtections();
  content.replaceChildren("Another view");
  finish(page);
  await last;
  assert.equal(content.textContent,"Another view");
});

test("Firefox shows exact scope, distinguishes imageset and refreshes at expiry", async () => {
  const state = {...page, site:"sub.shop.test", blocks:[{...block, type:"imageset", method:"GET"}],
    grant:{host:"media.test", type:"image", expires:3000}};
  const {get,service,tick,document} = shield(state,false);
  await get("tabBlocks").onclick();
  assert.match(get("tabBlockList").textContent,/Other sites in this tab/);
  assert.match(get("tabBlockList").textContent,/imageset/);
  assert.match(get("temporaryAllowance").textContent,/On this page/);
  assert.match(get("allowanceCountdown").textContent,/2 seconds/);
  assert.equal(get("allowanceCountdown").getAttribute("aria-live"),"off");
  await tick();
  assert.match(get("allowanceCountdown").textContent,/1 second/);
  service.read = async () => ({...state, grant:null, controlRevision:"expired"});
  get("revokeAllowance").focus();
  await tick();
  assert.match(get("temporaryAllowance").textContent,/No temporary allowance/);
  assert(get("removeBlock-0"));
  assert.equal(document.activeElement?.textContent,"Temporary allowance");
});

test("Chromium shows parent scopes and repeated use without assuming coverage on loss of access", async () => {
  const state = {...page, site:"sub.shop.test", blocks:[block], grant};
  const {get,service,controls} = shield(state);
  await get("tabBlocks").onclick();
  for (const id of ["tabBlockList","temporaryAllowance"]) {
    assert.match(get(id).textContent,/On this page/);
    assert.match(get(id).textContent,/shop.test and its subdomains/);
  }
  assert.match(get("protectionReview").textContent,/take priority/i);
  assert.match(get("tabBlockList").textContent,/session/i);
  assert.match(get("temporaryAllowance").textContent,/repeated.*third-party/i);
  assert.match(get("protectionHelp").textContent,/return visits/);
  assert.match(get("protectionHelp").textContent,/HTTP and HTTPS/);
  assert(!get("allowanceCountdown"));
  service.read = async () => ({...state, access:false, controlRevision:"access"});
  await controls.refreshProtections();
  assert.match(get("tabBlockList").textContent,/Page scope unknown/);
  assert(!get("removeBlock-0").disabled);
  service.read = async () => ({...state, ruleWarning:true});
  await controls.refreshProtections();
  for (const id of ["tabBlockList","temporaryAllowance"]) assert.match(get(id).textContent,/Could not check/);
  assert(!get("removeBlock-0") && !get("revokeAllowance"));
});
