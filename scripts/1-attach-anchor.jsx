/*
 * RCM v1.0 —— 以「组」为单位的递归剪贴
 *
 * 五个命令：
 *   RCM-1-挂锚点     选中图层或组 → 挂到下方（图层会自动包组），建立组蒙版
 *   RCM-2-重建       重算选中范围（自身 + 同锚点同级 + 下方）的组蒙版
 *   RCM-3-解除       移除组蒙版与关系，组和内容原样保留
 *   RCM-4-设为锚点   用 ⊘ 前缀标记 / 取消一个锚点层
 *   RCM-5-关系       列出所有受管组 → 级别 → 依赖 → 锚点
 *
 * 模型：
 *   - 剪贴单位是「组」；一个组一个蒙版；嵌套组蒙版自动相乘 ⇒ 层级 = 嵌套深度。
 *   - 每个受管组在隐藏层 #RCM 里记一条「组ID → 锚点ID」，重建按 ID 走，不看位置。
 *   - 组蒙版 = 锚点的渲染 alpha（锚点自身有图层蒙版时求交）。
 *   - 重建按依赖排序；只对「锚点位于受管组内部」的项补算一遍。
 *
 * 承诺：只写组蒙版 + 组的混合模式（穿透）；绝不改图层样式、图层蒙版、图层顺序。
 */

function rcmCid(s) { return charIDToTypeID(s); }
function rcmDoc() { return app.activeDocument; }

function rcmAllLayers(container, out) {
    var arr = container.layers;
    for (var i = 0; i < arr.length; i++) {
        out.push(arr[i]);
        if (arr[i].typename === "LayerSet") { rcmAllLayers(arr[i], out); }
    }
    return out;
}

function rcmFlat() { return rcmAllLayers(rcmDoc(), []); }

function rcmById(id) {
    var all = rcmFlat();
    for (var i = 0; i < all.length; i++) { if (all[i].id === id) { return all[i]; } }
    return null;
}

function rcmIndexFlat(layer) {
    var all = rcmFlat();
    for (var i = 0; i < all.length; i++) { if (all[i].id === layer.id) { return i; } }
    return -1;
}

function rcmSelect(layer) {
    var d = new ActionDescriptor();
    var r = new ActionReference();
    r.putIdentifier(rcmCid("Lyr "), layer.id);
    d.putReference(rcmCid("null"), r);
    d.putBoolean(rcmCid("MkVs"), false);
    executeAction(rcmCid("slct"), d, DialogModes.NO);
}

function rcmLoadTrsp() {
    var d = new ActionDescriptor();
    var r = new ActionReference();
    r.putProperty(rcmCid("Chnl"), rcmCid("fsel"));
    d.putReference(rcmCid("null"), r);
    var r2 = new ActionReference();
    r2.putEnumerated(rcmCid("Chnl"), rcmCid("Chnl"), rcmCid("Trsp"));
    d.putReference(rcmCid("T   "), r2);
    executeAction(rcmCid("setd"), d, DialogModes.NO);
}

function rcmLoadMask() {
    var d = new ActionDescriptor();
    var r = new ActionReference();
    r.putProperty(rcmCid("Chnl"), rcmCid("fsel"));
    d.putReference(rcmCid("null"), r);
    var r2 = new ActionReference();
    r2.putEnumerated(rcmCid("Chnl"), rcmCid("Chnl"), rcmCid("Msk "));
    d.putReference(rcmCid("T   "), r2);
    executeAction(rcmCid("setd"), d, DialogModes.NO);
}

function rcmMakeMask() {
    var d = new ActionDescriptor();
    d.putClass(rcmCid("Nw  "), rcmCid("Chnl"));
    var r = new ActionReference();
    r.putEnumerated(rcmCid("Chnl"), rcmCid("Chnl"), rcmCid("Msk "));
    d.putReference(rcmCid("At  "), r);
    d.putEnumerated(rcmCid("Usng"), rcmCid("UsrM"), rcmCid("RvlS"));
    executeAction(rcmCid("Mk  "), d, DialogModes.NO);
}

function rcmDeleteMask() {
    var d = new ActionDescriptor();
    var r = new ActionReference();
    r.putEnumerated(rcmCid("Chnl"), rcmCid("Chnl"), rcmCid("Msk "));
    d.putReference(rcmCid("null"), r);
    executeAction(rcmCid("Dlt "), d, DialogModes.NO);
}

function rcmDeselect() { try { rcmDoc().selection.deselect(); } catch (e) { } }

function rcmComposite() {
    try { rcmDoc().activeChannels = rcmDoc().channels; } catch (e1) { }
    try {
        var d = new ActionDescriptor();
        var r = new ActionReference();
        r.putEnumerated(rcmCid("Chnl"), rcmCid("Chnl"), rcmCid("RGB "));
        d.putReference(rcmCid("null"), r);
        executeAction(rcmCid("slct"), d, DialogModes.NO);
    } catch (e2) { }
    try { app.refresh(); } catch (e3) { }
}

function rcmSetPass(layer) {
    try {
        rcmSelect(layer);
        var d = new ActionDescriptor();
        var r = new ActionReference();
        r.putEnumerated(rcmCid("Lyr "), rcmCid("Ordn"), rcmCid("Trgt"));
        d.putReference(rcmCid("null"), r);
        var d2 = new ActionDescriptor();
        d2.putEnumerated(rcmCid("Md  "), rcmCid("BlnM"), rcmCid("pass"));
        d.putObject(rcmCid("T   "), rcmCid("Lyr "), d2);
        executeAction(rcmCid("setd"), d, DialogModes.NO);
    } catch (e) { }
}

function rcmHasMask(layer) {
    try { rcmSelect(layer); rcmLoadMask(); return true; } catch (e) { return false; }
}

function rcmDepth(L) {
    var d = 0, p = L.parent;
    while (p && p.typename === "LayerSet") { d++; p = p.parent; }
    return d;
}

// ---------- 清单 ----------
var RCM_NAME = "#RCM";
var RCM_TAG = "RCM4|";

function rcmManifestLayer() {
    var all = rcmFlat();
    for (var i = 0; i < all.length; i++) {
        if (all[i].typename === "ArtLayer" && all[i].name === RCM_NAME) { return all[i]; }
    }
    return null;
}

function rcmReadMap() {
    var map = {};
    var m = rcmManifestLayer();
    if (!m) { return map; }
    var txt = "";
    try { txt = String(m.textItem.contents); } catch (e) { return map; }
    if (txt.indexOf(RCM_TAG) !== 0) { return map; }
    var body = txt.substring(RCM_TAG.length);
    if (!body) { return map; }
    var parts = body.split(";");
    for (var i = 0; i < parts.length; i++) {
        var kv = parts[i].split(":");
        if (kv.length === 2 && kv[0] !== "" && kv[1] !== "") {
            map[parseInt(kv[0], 10)] = parseInt(kv[1], 10);
        }
    }
    return map;
}

function rcmWriteMap(map) {
    var s = [];
    for (var k in map) { s.push(k + ":" + map[k]); }
    var txt = RCM_TAG + s.join(";");
    var m = rcmManifestLayer();
    if (!m) {
        m = rcmDoc().artLayers.add();
        m.kind = LayerKind.TEXT;
        m.name = RCM_NAME;
    }
    try { m.visible = false; } catch (e1) { }
    m.textItem.contents = txt;
    try { m.name = RCM_NAME; } catch (e3) { }
    try { m.visible = false; } catch (e4) { }
}

// ---------- 锚点 ----------
var ANCHOR_PREFIX = "\u2298";   // ⊘

function rcmIsAnchor(layer) { return String(layer.name).indexOf(ANCHOR_PREFIX) === 0; }

// 向上回溯：本级下方找不到 → 去父级找它下方的兄弟
function rcmNearestBelow(L) {
    var cur = L, guard = 0;
    while (cur && guard < 64) {
        guard++;
        var parent = cur.parent;
        var arr = parent.layers;
        var idx = -1;
        for (var i = 0; i < arr.length; i++) { if (arr[i].id === cur.id) { idx = i; break; } }
        if (idx >= 0) {
            var first = null;
            for (var j = idx + 1; j < arr.length; j++) {
                if (rcmIsAnchor(arr[j])) { return arr[j]; }
                if (!first) { first = arr[j]; }
            }
            if (first) { return first; }
        }
        if (parent.typename === "Document") { break; }
        cur = parent;
    }
    return null;
}

// ---------- 索引与轻量刷新 ----------
function rcmBuildIndex() {
    var flat = rcmAllLayers(rcmDoc(), []);
    var map = {};
    for (var i = 0; i < flat.length; i++) { map[flat[i].id] = flat[i]; }
    return { flat: flat, map: map };
}

function rcmIdxOf(idx, layer) {
    for (var i = 0; i < idx.flat.length; i++) { if (idx.flat[i].id === layer.id) { return i; } }
    return -1;
}

function rcmCompositeLight() {
    try { rcmDoc().activeChannels = rcmDoc().channels; } catch (e) { }
}

// 锚点位于多少个受管组内部 → 依赖层数
function rcmDepCount(id, map, idx) {
    var a = idx.map[map[id]];
    if (!a) { return 0; }
    var n = 0, p = a.parent, guard = 0;
    while (p && p.typename === "LayerSet" && guard < 64) {
        if (map[p.id] !== undefined) { n++; }
        p = p.parent; guard++;
    }
    return n;
}

// ---------- 重建 ----------
function rcmRebuildOne(gid, aid, idx, ch) {
    var g = idx ? idx.map[gid] : rcmById(gid);
    var a = idx ? idx.map[aid] : rcmById(aid);
    if (!g || !a) { return false; }

    var own = false;
    if (!ch) { ch = rcmDoc().channels.add(); ch.name = "RCM_TMP"; own = true; }

    try {
        rcmCompositeLight();
        rcmDeselect();

        rcmSelect(a);
        rcmLoadTrsp();
        rcmDoc().selection.store(ch);

        var am = rcmHasMask(a);
        if (am) {
            rcmSelect(a);
            rcmLoadMask();
            rcmDoc().selection.load(ch, SelectionType.INTERSECT);
        } else {
            rcmDoc().selection.load(ch, SelectionType.REPLACE);
        }

        rcmSelect(g);
        try { rcmDeleteMask(); } catch (eD) { }
        rcmMakeMask();
        rcmCompositeLight();
    } catch (e) {
        if (own) { try { ch.remove(); } catch (e2) { } }
        return false;
    }
    if (own) { try { ch.remove(); } catch (e3) { } }
    return true;
}

// 重建范围：选中节点 + 同锚点同级 + 下方；先按依赖排序，只补依赖项
function rcmRebuildScoped() {
    var sel = rcmDoc().activeLayer;
    var map = rcmReadMap();
    var idx = rcmBuildIndex();

    var startIdx = 0, selAnchor = null, scopeName = "全文档";
    if (sel) {
        startIdx = rcmIdxOf(idx, sel);
        if (map[sel.id] !== undefined) { selAnchor = map[sel.id]; }
        scopeName = "「" + sel.name + "」+同锚点同级+下方";
    }

    var items = [];
    for (var k in map) {
        var id = parseInt(k, 10);
        var g = idx.map[id];
        if (!g) { delete map[id]; continue; }
        if (sel) {
            var isSelf = (g.id === sel.id);
            var isBelow = (rcmIdxOf(idx, g) >= startIdx);
            var isSibling = (selAnchor !== null && map[id] === selAnchor);
            if (!isSelf && !isBelow && !isSibling) { continue; }
        }
        items.push({ id: id, depth: rcmDepth(g), dep: rcmDepCount(id, map, idx) });
    }
    items.sort(function (a, b) {
        if (a.dep !== b.dep) { return a.dep - b.dep; }
        return a.depth - b.depth;
    });

    var ch = rcmDoc().channels.add();
    ch.name = "RCM_TMP";
    var ok = 0, fail = 0;

    try { app.refresh(); } catch (e0) { }

    for (var i = 0; i < items.length; i++) {
        if (rcmRebuildOne(items[i].id, map[items[i].id], idx, ch)) { ok++; } else { fail++; }
    }

    // 只对"锚点位于受管组内部"的项补一遍
    var settle = 0;
    for (var j = 0; j < items.length; j++) {
        if (items[j].dep > 0) {
            if (rcmRebuildOne(items[j].id, map[items[j].id], idx, ch)) { settle++; }
        }
    }

    try { app.refresh(); } catch (e1) { }
    try { ch.remove(); } catch (e2) { }

    rcmWriteMap(map);
    rcmComposite();
    return "重建完成：" + scopeName + " " + ok + " 组" + (settle > 0 ? "（补算 " + settle + "）" : "") + (fail > 0 ? "，失败 " + fail : "");
}
// ===== ENTRY（可替换）=====
function rcmBind() {
    var sel = rcmDoc().activeLayer;
    if (!sel) { return "没有选中图层"; }

    var g = sel, wrapped = false;
    var anchor = null, parent = null, immBelow = null;

    if (sel.typename === "ArtLayer") {
        parent = sel.parent;

        // 关键：锚点必须在移动之前算，否则组一建就跑到容器顶部，锚点就变了
        anchor = rcmNearestBelow(sel);
        immBelow = rcmImmediateBelow(sel);
        if (!anchor) { return "它下方没有任何可用的层级，无法定级"; }

        var G;
        if (parent.typename === "Document") { G = rcmDoc().layerSets.add(); }
        else { G = parent.layerSets.add(); }
        G.name = sel.name;
        sel.move(G, ElementPlacement.INSIDE);
        g = G;
        wrapped = true;

        // 把新组放回原位（原图层本来在容器底部时放回底部）
        if (immBelow) { rcmRestoreAbove(g, immBelow, parent); }
        else { rcmRestoreBottom(g, parent); }
    } else if (sel.typename === "LayerSet") {
        anchor = rcmNearestBelow(sel);
        if (!anchor) { return "它下方没有任何可用的层级，无法定级"; }
    } else {
        return "不支持这种图层类型";
    }

    var map = rcmReadMap();
    map[g.id] = anchor.id;
    rcmWriteMap(map);
    rcmSetPass(g);

    var ok = rcmRebuildOne(g.id, anchor.id);
    rcmComposite();
    return ok ? ("已" + (wrapped ? "包组并" : "") + "挂到「" + anchor.name + "」下面") : "已记录，但蒙版重建失败";
}

var rcmResult = "";
try {
    rcmDoc().suspendHistory("RCM 挂锚点", "rcmResult = rcmBind()");
} catch (e) {
    rcmResult = "出错：" + e.message + "（行 " + e.line + "）";
}
if (rcmResult && rcmResult.indexOf("已") !== 0) { alert(rcmResult); }
// ===== END ENTRY =====
