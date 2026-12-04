/*
 * dc-lite.js — a tiny runtime that renders the site's page templates
 * (<template id="dc-template"> + class Component extends DCLogic).
 * Supports {{ hole }} lookups, <sc-for list as>, <sc-if value>, on* events,
 * setState / renderVals / componentDidMount / componentWillUnmount.
 */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;

  /* ---------- component base ---------- */
  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (patch, cb) {
    var p = typeof patch === 'function' ? patch(this.state, this.props) : patch;
    if (p) this.state = Object.assign({}, this.state, p);
    if (cb) (this.__cbs || (this.__cbs = [])).push(cb);
    if (this.__schedule) this.__schedule();
  };
  DCLogic.prototype.forceUpdate = function (cb) { this.setState(null, cb); };

  /* ---------- helpers ---------- */
  function literal(path) {
    if (path === 'true') return { v: true };
    if (path === 'false') return { v: false };
    if (path === 'null') return { v: null };
    if (/^-?\d+(\.\d+)?$/.test(path)) return { v: Number(path) };
    var m = /^(['"])(.*)\1$/.exec(path);
    if (m) return { v: m[2] };
    return null;
  }
  function lookup(scope, path) {
    var lit = literal(path);
    if (lit) return lit.v;
    var segs = path.split('.');
    var v = scope[segs[0]];
    for (var i = 1; i < segs.length; i++) v = v == null ? undefined : v[segs[i]];
    return v;
  }
  function str(v) { return v == null || typeof v === 'boolean' ? '' : String(v); }
  function truthy(v) { return !!v && v !== 'false'; }
  function parts(value) {
    var out = [], last = 0, m;
    HOLE.lastIndex = 0;
    while ((m = HOLE.exec(value))) {
      if (m.index > last) out.push(value.slice(last, m.index));
      out.push({ path: m[1] });
      last = m.index + m[0].length;
    }
    if (last < value.length) out.push(value.slice(last));
    return out;
  }
  function holePath(value) {
    if (value == null) return null;
    var p = parts(value);
    return p.length === 1 && typeof p[0] === 'object' ? p[0].path : null;
  }
  function splitStyle(s) {
    var out = {}, depth = 0, cur = '', q = null;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) { if (c === q) q = null; cur += c; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      if (c === ';' && depth === 0) { add(cur); cur = ''; } else cur += c;
    }
    add(cur);
    function add(decl) {
      var k = decl.indexOf(':');
      if (k < 0) return;
      var prop = decl.slice(0, k).trim();
      var val = decl.slice(k + 1).trim();
      if (!prop) return;
      var imp = '';
      if (/!important$/i.test(val)) { imp = 'important'; val = val.replace(/!important$/i, '').trim(); }
      out[prop.indexOf('--') === 0 ? prop : prop.toLowerCase()] = [val, imp];
    }
    return out;
  }
  function eventName(attr, el) {
    var n = attr.slice(2).toLowerCase();
    if (n === 'doubleclick') return 'dblclick';
    if (n === 'change') {
      var t = el.localName, type = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'textarea' || (t === 'input' && type !== 'checkbox' && type !== 'radio' && type !== 'file')) return 'input';
    }
    return n;
  }

  /* ---------- prepare the inert template once ---------- */
  function prep(root) {
    var kids = Array.prototype.slice.call(root.children || []);
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      var tag = el.localName;
      var dyn = [];
      var attrs = Array.prototype.slice.call(el.attributes);
      for (var j = 0; j < attrs.length; j++) {
        if (attrs[j].value.indexOf('{{') !== -1) { dyn.push([attrs[j].name, attrs[j].value]); el.removeAttribute(attrs[j].name); }
      }
      if (dyn.length) el.setAttribute('data-dcb', JSON.stringify(dyn));
      if (tag === 'sc-for' || tag === 'sc-if') {
        var t = el.ownerDocument.createElement('template');
        while (el.firstChild) t.content.appendChild(el.firstChild);
        el.appendChild(t);
        prep(t.content);
      } else if (tag !== 'template') {
        prep(el);
      }
    }
  }

  /* ---------- build a live instance from a prepared fragment ---------- */
  function instantiate(content) {
    var frag = document.importNode(content, true);
    var B = [];
    walk(frag, B);
    return { frag: frag, bindings: B, nodes: Array.prototype.slice.call(frag.childNodes) };
  }
  function walk(parent, B) {
    var child = parent.firstChild;
    while (child) {
      var next = child.nextSibling;
      if (child.nodeType === 3) {
        if (child.data.indexOf('{{') !== -1) splitText(child, B);
      } else if (child.nodeType === 1) {
        var tag = child.localName;
        if (tag === 'sc-for' || tag === 'sc-if') {
          block(child, B);
        } else {
          var raw = child.getAttribute('data-dcb');
          if (raw) {
            child.removeAttribute('data-dcb');
            var list = JSON.parse(raw);
            for (var i = 0; i < list.length; i++) attr(child, list[i][0], list[i][1], B);
          }
          if (tag !== 'template') walk(child, B);
        }
      }
      child = next;
    }
  }
  function splitText(node, B) {
    var p = parts(node.data);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < p.length; i++) {
      if (typeof p[i] === 'string') frag.appendChild(document.createTextNode(p[i]));
      else {
        var t = document.createTextNode('');
        frag.appendChild(t);
        B.push({ k: 'text', node: t, path: p[i].path, last: null });
      }
    }
    node.parentNode.replaceChild(frag, node);
  }
  function attr(el, name, value, B) {
    var p = parts(value);
    var single = p.length === 1 && typeof p[0] === 'object';
    if (single && /^on[a-z]+$/.test(name)) {
      var b = { k: 'ev', path: p[0].path, fn: null };
      el.addEventListener(eventName(name, el), function (e) {
        if (typeof b.fn === 'function') return b.fn(e);
      });
      B.push(b);
      return;
    }
    B.push({ k: 'attr', el: el, name: name, parts: p, single: single, inited: false, last: undefined, style: null });
  }
  function block(el, B) {
    var tpl = null;
    for (var i = 0; i < el.children.length; i++) if (el.children[i].localName === 'template') { tpl = el.children[i]; break; }
    var content = tpl ? tpl.content : document.createDocumentFragment();
    if (tpl) el.removeChild(tpl);
    var raw = el.getAttribute('data-dcb');
    var attrs = {};
    if (raw) { el.removeAttribute('data-dcb'); JSON.parse(raw).forEach(function (a) { attrs[a[0]] = a[1]; }); }
    var host = el;
    if (el.namespaceURI === SVGNS) { host = document.createElementNS(SVGNS, 'g'); el.parentNode.replaceChild(host, el); }
    if (el.localName === 'sc-for') {
      B.push({ k: 'for', host: host, path: holePath(attrs.list), as: el.getAttribute('as') || 'item', content: content, items: [] });
    } else {
      B.push({ k: 'if', host: host, path: holePath(attrs.value), content: content, inst: null });
    }
  }

  /* ---------- update bindings ---------- */
  function applyAttr(b, scope) {
    var el = b.el, name = b.name, v;
    if (b.single) {
      v = lookup(scope, b.parts[0].path);
      if (b.inited && v === b.last) return;
    } else {
      v = b.parts.map(function (x) { return typeof x === 'string' ? x : str(lookup(scope, x.path)); }).join('');
      if (b.inited && v === b.last) return;
    }
    b.inited = true; b.last = v;
    var tag = el.localName;
    if (name === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
      var sv = v == null ? '' : String(v);
      if (el.value !== sv) el.value = sv;
      if (tag === 'select') b.select = sv;
      return;
    }
    if (name === 'checked' && tag === 'input') { el.checked = truthy(v); return; }
    if (name === 'style') {
      var next = splitStyle(v == null ? '' : String(v));
      var prev = b.style || {};
      for (var k in prev) if (!(k in next)) el.style.removeProperty(k);
      for (var n in next) el.style.setProperty(n, next[n][0], next[n][1]);
      b.style = next;
      return;
    }
    var keepText = name.indexOf('aria-') === 0 || name.indexOf('data-') === 0;
    if (b.single && typeof v === 'boolean' && !keepText) {
      if (v) el.setAttribute(name, ''); else el.removeAttribute(name);
      if (name === 'disabled' || name === 'selected' || name === 'hidden') { try { el[name] = v; } catch (e) {} }
      return;
    }
    if (v == null) { el.removeAttribute(name); return; }
    el.setAttribute(name, String(v));
  }
  function removeInst(inst) {
    for (var i = 0; i < inst.nodes.length; i++) {
      var n = inst.nodes[i];
      if (n.parentNode) n.parentNode.removeChild(n);
    }
  }
  function update(view, scope) {
    var B = view.bindings;
    for (var i = 0; i < B.length; i++) {
      var b = B[i];
      if (b.k === 'text') {
        var t = str(lookup(scope, b.path));
        if (t !== b.last) { b.node.data = t; b.last = t; }
      } else if (b.k === 'attr') {
        applyAttr(b, scope);
      } else if (b.k === 'ev') {
        b.fn = lookup(scope, b.path);
      } else if (b.k === 'if') {
        if (truthy(b.path ? lookup(scope, b.path) : false)) {
          if (!b.inst) { b.inst = instantiate(b.content); update(b.inst, scope); b.host.appendChild(b.inst.frag); }
          else update(b.inst, scope);
        } else if (b.inst) { removeInst(b.inst); b.inst = null; }
      } else if (b.k === 'for') {
        var list = b.path ? lookup(scope, b.path) : null;
        list = Array.isArray(list) ? list : (list && typeof list.length === 'number' ? Array.prototype.slice.call(list) : []);
        for (var j = 0; j < list.length; j++) {
          var sc = Object.create(scope);
          sc[b.as] = list[j];
          var it = b.items[j];
          if (!it) { it = instantiate(b.content); b.items[j] = it; update(it, sc); b.host.appendChild(it.frag); }
          else update(it, sc);
        }
        while (b.items.length > list.length) removeInst(b.items.pop());
      }
    }
    for (var s = 0; s < B.length; s++) {
      if (B[s].k === 'attr' && B[s].select != null && B[s].el.value !== B[s].select) B[s].el.value = B[s].select;
    }
  }

  /* ---------- mount ---------- */
  function readProps(defaults, overrides) {
    var props = {};
    var decl = {};
    try { decl = JSON.parse(document.getElementById('dc-template').getAttribute('data-props') || '{}'); } catch (e) {}
    Object.keys(decl).forEach(function (k) {
      if (k.charAt(0) !== '$' && decl[k] && 'default' in decl[k]) props[k] = decl[k]['default'];
    });
    Object.assign(props, defaults || {});
    try {
      var q = new URLSearchParams(window.location.search);
      Object.keys(decl).forEach(function (k) { if (k.charAt(0) !== '$' && q.has(k)) props[k] = q.get(k); });
    } catch (e) {}
    Object.assign(props, overrides || {});
    return props;
  }
  function mount(Comp, routeProps) {
    var tpl = document.getElementById('dc-template');
    prep(tpl.content);
    var inst = new Comp(readProps(routeProps));
    var view = null, scheduled = false;
    function render() {
      scheduled = false;
      var vals;
      try { vals = inst.renderVals ? inst.renderVals() : {}; } catch (e) { console.error(e); return; }
      if (!view) {
        view = instantiate(tpl.content);
        update(view, vals || {});
        document.body.insertBefore(view.frag, tpl);
      } else {
        update(view, vals || {});
      }
      var cbs = inst.__cbs; inst.__cbs = null;
      if (cbs) cbs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
    }
    inst.__schedule = function () {
      if (scheduled) return;
      scheduled = true;
      (window.queueMicrotask || function (f) { Promise.resolve().then(f); })(render);
    };
    render();
    if (typeof inst.componentDidMount === 'function') {
      try { inst.componentDidMount(); } catch (e) { console.error(e); }
    }
    window.addEventListener('pagehide', function () {
      if (typeof inst.componentWillUnmount === 'function') { try { inst.componentWillUnmount(); } catch (e) {} }
    });
    return inst;
  }

  window.DCLogic = DCLogic;
  window.DCLite = { mount: mount };
})();
