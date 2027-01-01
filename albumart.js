var MAX_CELLS = 30;

function $(id) { return document.getElementById(id); }

// ---------- Settings ----------

function readInt(id, fallback, min, max) {
	var n = parseInt($(id).value, 10);
	var ok = !isNaN(n) && n >= min && n <= max;
	$(id).classList.toggle("invalid", !ok);
	return ok ? n : fallback;
}

var settings = { size: 100, margin: 0, color: "#ffffff" };

function readStyleSettings() {
	settings.size = readInt("artsize", settings.size, 20, 600);
	settings.margin = readInt("margin", settings.margin, 0, 100);
}

function normalizeHex(v) {
	v = v.trim();
	if (v.charAt(0) !== "#") { v = "#" + v; }
	if (/^#[0-9a-f]{3}$/i.test(v)) {
		v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
	}
	return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
}

function applyStyle() {
	var tab = document.querySelector("#albums table");
	if (!tab) { return; }
	tab.style.setProperty("--size", settings.size + "px");
	document.documentElement.style.setProperty("--size", settings.size + "px");
	tab.style.borderSpacing = settings.margin + "px";
	tab.style.backgroundColor = settings.color;
}

// ---------- Grid ----------

function buildGrid() {
	var numRows = readInt("numRows", 3, 1, MAX_CELLS);
	var numCols = readInt("numCols", 10, 1, MAX_CELLS);

	// Keep the covers that still fit after resizing the grid
	var saved = {};
	document.querySelectorAll("#albums img").forEach(function (img) {
		if (img.getAttribute("src")) {
			saved[img.id] = { src: img.getAttribute("src"), title: img.getAttribute("title") };
		}
	});

	var par = $("albums");
	par.innerHTML = "";
	var tab = document.createElement("TABLE");
	par.appendChild(tab);

	for (var i = 0; i < numRows; i++) {
		var row = tab.insertRow(i);
		for (var j = 0; j < numCols; j++) {
			var cell = row.insertCell(j);
			var img = document.createElement("IMG");
			img.id = i + "," + j;
			img.alt = "";
			img.crossOrigin = "anonymous"; // required to export the canvas
			var s = saved[img.id];
			if (s) {
				img.src = s.src;
				if (s.title) { img.title = s.title; }
			}
			img.addEventListener("click", function () { openDialog(this); });
			enableDragAndDrop(img);
			cell.appendChild(img);
		}
	}
	applyStyle();
}

// ---------- Add album art dialog ----------

var currentImg = null; // grid cell being edited

function setCover(img, src, title) {
	img.src = src;
	if (title) { img.title = title; } else { img.removeAttribute("title"); }
}

function setStatus(id, msg, isError) {
	var el = $(id);
	el.textContent = msg || "";
	el.classList.toggle("error", !!isError);
}

function openDialog(img) {
	currentImg = img;
	$("searchTerm").value = "";
	$("imageUrl").value = "";
	$("searchResults").innerHTML = "";
	setStatus("searchStatus", "");
	setStatus("urlStatus", "");
	$("albumDialog").showModal();
	$("searchTerm").focus();
}

function closeDialog() {
	$("albumDialog").close();
	currentImg = null;
}

function applyAndClose(src, title) {
	if (currentImg) { setCover(currentImg, src, title); }
	closeDialog();
}

// 1) Search on iTunes
function searchItunes(term) {
	var url = "https://itunes.apple.com/search?entity=album&limit=12&term=" + encodeURIComponent(term);
	var box = $("searchResults");
	box.innerHTML = "";
	setStatus("searchStatus", "Searching...");

	fetch(url)
		.then(function (res) {
			if (!res.ok) { throw new Error("HTTP " + res.status); }
			return res.json();
		})
		.then(function (data) {
			var results = (data.results || []).filter(function (r) { return r.artworkUrl100; });
			if (results.length === 0) {
				setStatus("searchStatus", "No albums found for \"" + term + "\".", true);
				return;
			}
			setStatus("searchStatus", "Click a cover to use it.");
			results.forEach(function (r) {
				var btn = document.createElement("button");
				btn.type = "button";
				btn.className = "result";
				var thumb = document.createElement("img");
				thumb.src = r.artworkUrl100;
				thumb.alt = "";
				var name = document.createElement("span");
				name.textContent = r.collectionName;
				var artist = document.createElement("span");
				artist.className = "artist";
				artist.textContent = r.artistName;
				btn.appendChild(thumb);
				btn.appendChild(name);
				btn.appendChild(artist);
				btn.addEventListener("click", function () {
					applyAndClose(r.artworkUrl100.replace("100x100bb", "600x600bb"),
						r.artistName + " - " + r.collectionName);
				});
				box.appendChild(btn);
			});
		})
		.catch(function (err) {
			console.error(err);
			setStatus("searchStatus", "Error while searching: " + err.message, true);
		});
}

// 2) Upload from the file system (resized to keep the page light)
var MAX_UPLOAD_SIDE = 800;

function fileToDataUrl(file) {
	return new Promise(function (resolve, reject) {
		if (!file || file.type.indexOf("image/") !== 0) {
			reject(new Error("That file is not an image."));
			return;
		}
		var reader = new FileReader();
		reader.onerror = function () { reject(new Error("The file could not be read.")); };
		reader.onload = function () {
			var im = new Image();
			im.onerror = function () { reject(new Error("The image could not be decoded.")); };
			im.onload = function () {
				var scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
				var c = document.createElement("canvas");
				c.width = Math.round(im.naturalWidth * scale);
				c.height = Math.round(im.naturalHeight * scale);
				c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
				resolve(c.toDataURL("image/jpeg", 0.92));
			};
			im.src = reader.result;
		};
		reader.readAsDataURL(file);
	});
}

function handleFile(file, img, fromDialog) {
	fileToDataUrl(file)
		.then(function (dataUrl) {
			setCover(img, dataUrl, file.name);
			if (fromDialog) { closeDialog(); }
		})
		.catch(function (err) {
			if (fromDialog) { setStatus("searchStatus", err.message, true); } else { alert(err.message); }
		});
}

// 3) Load from a direct URL (must allow cross-origin use so the PNG export keeps working)
function loadFromUrl(url) {
	setStatus("urlStatus", "Loading...");
	var im = new Image();
	im.crossOrigin = "anonymous";
	im.onload = function () {
		setStatus("urlStatus", "");
		applyAndClose(url, url.split("/").pop().split("?")[0]);
	};
	im.onerror = function () {
		setStatus("urlStatus", "The image could not be loaded. Check the URL; the site may also block use from other pages.", true);
	};
	im.src = url;
}

function initDialog() {
	var dlg = $("albumDialog");
	var zone = $("dropzone");

	$("dialogClose").addEventListener("click", closeDialog);
	dlg.addEventListener("click", function (e) { if (e.target === dlg) { closeDialog(); } }); // backdrop

	$("searchForm").addEventListener("submit", function (e) {
		e.preventDefault();
		var term = $("searchTerm").value.trim();
		if (term) { searchItunes(term); }
	});

	$("urlForm").addEventListener("submit", function (e) {
		e.preventDefault();
		var url = $("imageUrl").value.trim();
		if (!/^https?:\/\//i.test(url)) {
			setStatus("urlStatus", "Enter a full URL starting with http:// or https://", true);
			return;
		}
		loadFromUrl(url);
	});

	zone.addEventListener("click", function () { $("fileInput").click(); });
	zone.addEventListener("keydown", function (e) {
		if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("fileInput").click(); }
	});
	$("fileInput").addEventListener("change", function () {
		var f = this.files[0];
		this.value = "";
		if (f && currentImg) { handleFile(f, currentImg, true); }
	});
	["dragenter", "dragover"].forEach(function (t) {
		zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.add("dragover"); });
	});
	["dragleave", "drop"].forEach(function (t) {
		zone.addEventListener(t, function () { zone.classList.remove("dragover"); });
	});
	zone.addEventListener("drop", function (e) {
		e.preventDefault();
		var f = e.dataTransfer.files[0];
		if (f && currentImg) { handleFile(f, currentImg, true); }
	});
}

// ---------- Batch add images ----------

var batchItems = [];
var batchSeq = 0;
var batchDragId = null;

function gridInfo() {
	var tab = document.querySelector("#albums table");
	var imgs = Array.prototype.slice.call(document.querySelectorAll("#albums img"));
	return {
		imgs: imgs,
		rows: tab.rows.length,
		cols: tab.rows[0].cells.length,
		empty: imgs.filter(function (im) { return !im.getAttribute("src"); })
	};
}

function batchMode() {
	return document.querySelector('input[name="placement"]:checked').value;
}

// How many of the ready images fit, and how many rows would have to be added
function planBatch(n) {
	var g = gridInfo();
	var capacity = batchMode() === "fill" ? g.empty.length : g.imgs.length;
	var deficit = Math.max(0, n - capacity);
	var extraRows = 0;
	if ($("autoRows").checked && deficit > 0) {
		extraRows = Math.min(Math.ceil(deficit / g.cols), Math.max(0, MAX_CELLS - g.rows));
	}
	return { extraRows: extraRows, placeable: Math.min(n, capacity + extraRows * g.cols), capacity: capacity };
}

function openBatch() {
	searchToken++;
	batchItems = [];
	$("batchText").value = "";
	showBatchTab("images");
	updateTextButtons();
	renderBatch();
	$("batchDialog").showModal();
}

function closeBatch() {
	searchToken++;
	$("batchDialog").close();
	batchItems = [];
}

function addBatchFiles(files) {
	var skipped = 0;
	Array.prototype.forEach.call(files, function (file) {
		if (file.type.indexOf("image/") !== 0) { skipped++; return; }
		var item = { id: ++batchSeq, name: file.name, url: null, status: "loading", error: "" };
		batchItems.push(item);
		fileToDataUrl(file)
			.then(function (url) { item.url = url; item.status = "ok"; })
			.catch(function (err) { item.status = "error"; item.error = err.message; })
			.then(renderBatch);
	});
	renderBatch();
	if (skipped) {
		setStatus("batchSummary", skipped + " file(s) skipped: not an image.", true);
	}
}

function moveBatchItem(fromId, toId) {
	var from = batchItems.findIndex(function (i) { return i.id === fromId; });
	var to = batchItems.findIndex(function (i) { return i.id === toId; });
	if (from < 0 || to < 0 || from === to) { return; }
	batchItems.splice(to, 0, batchItems.splice(from, 1)[0]);
	renderBatch();
}

function renderBatch() {
	var list = $("batchList");
	list.innerHTML = "";

	batchItems.forEach(function (item, idx) {
		var li = document.createElement("li");
		li.className = "batch-item";
		li.draggable = true;

		var num = document.createElement("span");
		num.className = "num";
		num.textContent = idx + 1;

		var thumb = document.createElement("img");
		thumb.className = "thumb";
		thumb.alt = "";
		var thumbSrc = item.thumb || item.url;
		if (thumbSrc) { thumb.src = thumbSrc; }

		var name = document.createElement("span");
		name.className = "name";
		name.title = item.name;
		var main = document.createElement("span");
		main.className = "main";
		main.textContent = item.name;
		name.appendChild(main);
		if (item.title) {
			var sub = document.createElement("span");
			sub.className = "sub";
			sub.textContent = "\u2192 " + item.title;
			name.appendChild(sub);
		}

		var state = document.createElement("span");
		var bad = item.status === "error" || item.status === "notfound";
		state.className = "state" + (bad ? " error" : "");
		state.textContent = item.status === "loading"
			? (item.kind === "search" ? "Searching..." : "Processing...")
			: (item.status === "notfound" ? "Not found" : (item.status === "error" ? item.error : ""));

		var rm = document.createElement("button");
		rm.type = "button";
		rm.className = "icon-btn";
		rm.setAttribute("aria-label", "Remove " + item.name);
		rm.innerHTML = "&times;";
		rm.addEventListener("click", function () {
			batchItems = batchItems.filter(function (i) { return i.id !== item.id; });
			renderBatch();
		});

		li.addEventListener("dragstart", function (e) {
			if (e.target !== li) { return; }
			batchDragId = item.id;
			e.dataTransfer.effectAllowed = "move";
			e.dataTransfer.setData("text/plain", String(item.id));
			li.classList.add("dragging");
		});
		li.addEventListener("dragend", function () { batchDragId = null; li.classList.remove("dragging"); });
		li.addEventListener("dragover", function (e) {
			if (batchDragId === null) { return; }
			e.preventDefault();
			li.classList.add("over");
		});
		li.addEventListener("dragleave", function () { li.classList.remove("over"); });
		li.addEventListener("drop", function (e) {
			e.preventDefault();
			li.classList.remove("over");
			if (batchDragId !== null) { moveBatchItem(batchDragId, item.id); }
		});

		var parts = [num, thumb, name, state];
		if (item.kind === "search" && item.results && item.results.length > 0) {
			var other = document.createElement("button");
			other.type = "button";
			other.className = "link-btn";
			other.textContent = item.open ? "Hide" : "Other\u2026";
			other.addEventListener("click", function () { item.open = !item.open; renderBatch(); });
			parts.push(other);
		}
		parts.push(rm);
		parts.forEach(function (el) { li.appendChild(el); });

		if (item.open && item.results) {
			var alts = document.createElement("div");
			alts.className = "alts";
			item.results.forEach(function (r, k) {
				var btn = document.createElement("button");
				btn.type = "button";
				btn.className = "result" + (k === item.chosen ? " selected" : "");
				var t = document.createElement("img");
				t.src = r.artworkUrl100;
				t.alt = "";
				var n = document.createElement("span");
				n.textContent = r.collectionName;
				var ar = document.createElement("span");
				ar.className = "artist";
				ar.textContent = r.artistName;
				[t, n, ar].forEach(function (el) { btn.appendChild(el); });
				btn.addEventListener("click", function () { chooseResult(item, k); renderBatch(); });
				alts.appendChild(btn);
			});
			li.appendChild(alts);
		}
		list.appendChild(li);
	});

	updateBatchSummary();
}

// ----- Text list: one album per line, searched on iTunes -----

var searchToken = 0;
var MAX_LINES = 100;
var SEARCH_CONCURRENCY = 3;

function parseLines(text) {
	return text.split(/\r?\n/)
		.map(function (l) { return l.trim(); })
		.filter(function (l) { return l && l.charAt(0) !== "#"; });
}

function lineToQuery(line) {
	return line.replace(/^\d+[.)]\s+/, "").replace(/[\t;,"]+/g, " ").replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();
}

function fetchAlbums(term, limit) {
	var url = "https://itunes.apple.com/search?entity=album&limit=" + limit + "&term=" + encodeURIComponent(term);
	return fetch(url)
		.then(function (res) {
			if (!res.ok) { throw new Error("HTTP " + res.status); }
			return res.json();
		})
		.then(function (data) {
			return (data.results || []).filter(function (r) { return r.artworkUrl100; });
		});
}

function chooseResult(item, k) {
	var r = item.results[k];
	item.chosen = k;
	item.thumb = r.artworkUrl100;
	item.url = r.artworkUrl100.replace("100x100bb", "600x600bb");
	item.title = r.artistName + " - " + r.collectionName;
	item.status = "ok";
}

function startTextSearch(lines) {
	var token = ++searchToken;
	var items = lines.map(function (line) {
		return { id: ++batchSeq, kind: "search", name: line, status: "loading", results: [], chosen: 0, open: false };
	});
	batchItems = batchItems.concat(items);
	renderBatch();
	updateTextButtons();

	var queue = items.slice();
	function worker() {
		var item = queue.shift();
		if (!item || token !== searchToken) { return Promise.resolve(); }
		return fetchAlbums(lineToQuery(item.name), 8)
			.then(function (results) {
				if (token !== searchToken) { return; }
				item.results = results;
				if (results.length === 0) { item.status = "notfound"; } else { chooseResult(item, 0); }
			})
			.catch(function (err) {
				if (token !== searchToken) { return; }
				item.status = "error";
				item.error = "Error: " + err.message;
			})
			.then(function () {
				if (token !== searchToken) { return; }
				renderBatch();
				updateTextButtons();
				return worker();
			});
	}
	for (var w = 0; w < SEARCH_CONCURRENCY; w++) { worker(); }
}

function cancelTextSearch() {
	searchToken++;
	batchItems = batchItems.filter(function (i) { return !(i.kind === "search" && i.status === "loading"); });
	renderBatch();
	updateTextButtons();
}

function updateTextButtons() {
	var searching = batchItems.some(function (i) { return i.kind === "search" && i.status === "loading"; });
	$("textCancel").hidden = !searching;
	$("textSearch").disabled = searching;
}

function showBatchTab(name) {
	var text = name === "text";
	$("tabImages").classList.toggle("active", !text);
	$("tabText").classList.toggle("active", text);
	$("tabImages").setAttribute("aria-selected", String(!text));
	$("tabText").setAttribute("aria-selected", String(text));
	$("panelImages").hidden = text;
	$("panelText").hidden = !text;
}

function readTextFile(file) {
	if (!file) { return; }
	var reader = new FileReader();
	reader.onload = function () {
		var box = $("batchText");
		box.value = (box.value ? box.value.replace(/\s+$/, "") + "\n" : "") + reader.result;
	};
	reader.onerror = function () { setStatus("batchSummary", "The file could not be read.", true); };
	reader.readAsText(file);
}

function updateBatchSummary() {
	var ready = batchItems.filter(function (i) { return i.status === "ok"; }).length;
	var loading = batchItems.some(function (i) { return i.status === "loading"; });
	var failed = batchItems.filter(function (i) { return i.status === "error"; }).length;
	var notFound = batchItems.filter(function (i) { return i.status === "notfound"; }).length;
	var btn = $("batchApply");
	var plan = planBatch(ready);

	btn.disabled = loading || plan.placeable === 0;
	btn.textContent = plan.placeable > 0 ? "Add " + plan.placeable + " cover" + (plan.placeable === 1 ? "" : "s") : "Add covers";

	if (batchItems.length === 0) { setStatus("batchSummary", ""); return; }

	var msg = ready + " image" + (ready === 1 ? "" : "s") + " ready";
	if (failed) { msg += " · " + failed + " failed"; }
	if (notFound) { msg += " · " + notFound + " not found"; }
	msg += " · " + plan.capacity + " cell" + (plan.capacity === 1 ? "" : "s") + " available";
	if (plan.extraRows) { msg += " · " + plan.extraRows + " row" + (plan.extraRows === 1 ? "" : "s") + " will be added"; }
	if (plan.placeable < ready) { msg += " · " + (ready - plan.placeable) + " will not fit"; }
	setStatus("batchSummary", msg, plan.placeable < ready);
}

function applyBatch() {
	var ready = batchItems.filter(function (i) { return i.status === "ok"; });
	var plan = planBatch(ready.length);
	if (plan.placeable === 0) { return; }

	if (plan.extraRows > 0) {
		$("numRows").value = gridInfo().rows + plan.extraRows;
		buildGrid();
	}

	var g = gridInfo();
	var targets = batchMode() === "fill" ? g.empty : g.imgs;
	ready.slice(0, plan.placeable).forEach(function (item, idx) {
		setCover(targets[idx], item.url, item.title || item.name.replace(/\.[^.]+$/, ""));
	});
	closeBatch();
}

function initBatch() {
	var dlg = $("batchDialog");
	var zone = $("batchDrop");

	$("batchBtn").addEventListener("click", openBatch);
	$("batchClose").addEventListener("click", closeBatch);
	$("batchCancel").addEventListener("click", closeBatch);
	$("batchApply").addEventListener("click", applyBatch);
	dlg.addEventListener("click", function (e) { if (e.target === dlg) { closeBatch(); } });
	dlg.addEventListener("close", function () { searchToken++; batchItems = []; });

	zone.addEventListener("click", function () { $("batchFiles").click(); });
	zone.addEventListener("keydown", function (e) {
		if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("batchFiles").click(); }
	});
	$("batchFiles").addEventListener("change", function () {
		addBatchFiles(this.files);
		this.value = "";
	});
	["dragenter", "dragover"].forEach(function (t) {
		zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.add("dragover"); });
	});
	["dragleave", "drop"].forEach(function (t) {
		zone.addEventListener(t, function () { zone.classList.remove("dragover"); });
	});
	zone.addEventListener("drop", function (e) {
		e.preventDefault();
		addBatchFiles(e.dataTransfer.files);
	});

	$("tabImages").addEventListener("click", function () { showBatchTab("images"); });
	$("tabText").addEventListener("click", function () { showBatchTab("text"); $("batchText").focus(); });
	$("textFileBtn").addEventListener("click", function () { $("textFile").click(); });
	$("textFile").addEventListener("change", function () { readTextFile(this.files[0]); this.value = ""; });
	$("textCancel").addEventListener("click", cancelTextSearch);
	$("textSearch").addEventListener("click", function () {
		var lines = parseLines($("batchText").value);
		if (lines.length === 0) { setStatus("batchSummary", "Write or load at least one line first.", true); return; }
		if (lines.length > MAX_LINES) {
			lines = lines.slice(0, MAX_LINES);
			setStatus("batchSummary", "Only the first " + MAX_LINES + " lines will be searched.", true);
		}
		$("batchText").value = "";
		startTextSearch(lines);
	});
	var box = $("batchText");
	["dragenter", "dragover"].forEach(function (t) {
		box.addEventListener(t, function (e) { e.preventDefault(); box.classList.add("dragover"); });
	});
	["dragleave", "drop"].forEach(function (t) {
		box.addEventListener(t, function () { box.classList.remove("dragover"); });
	});
	box.addEventListener("drop", function (e) {
		e.preventDefault();
		readTextFile(e.dataTransfer.files[0]);
	});

	document.querySelectorAll('input[name="placement"]').forEach(function (r) {
		r.addEventListener("change", updateBatchSummary);
	});
	$("autoRows").addEventListener("change", updateBatchSummary);
}

// ---------- Shuffle ----------

function shuffleCollage() {
	var imgs = Array.prototype.slice.call(document.querySelectorAll("#albums img"));
	var items = imgs.map(function (img) {
		return { src: img.getAttribute("src"), title: img.getAttribute("title") };
	});

	for (var k = items.length - 1; k > 0; k--) { // Fisher-Yates
		var r = Math.floor(Math.random() * (k + 1));
		var tmp = items[k]; items[k] = items[r]; items[r] = tmp;
	}

	imgs.forEach(function (img, idx) {
		var it = items[idx];
		if (it.src) { img.setAttribute("src", it.src); } else { img.removeAttribute("src"); }
		if (it.title) { img.setAttribute("title", it.title); } else { img.removeAttribute("title"); }
	});
}

// ---------- Drag and drop (dropping on another cell swaps them) ----------

var dragSourceId = null;

function enableDragAndDrop(img) {
	img.draggable = true;

	img.addEventListener("dragstart", function (e) {
		if (!img.getAttribute("src")) { e.preventDefault(); return; }
		dragSourceId = img.id;
		e.dataTransfer.effectAllowed = "move";
		e.dataTransfer.setData("text/plain", img.id);
		img.style.opacity = "0.4";
	});

	img.addEventListener("dragend", function () {
		img.style.opacity = "";
		dragSourceId = null;
	});

	function hasFiles(e) {
		return Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1;
	}

	img.addEventListener("dragover", function (e) {
		if (dragSourceId === null && !hasFiles(e)) { return; }
		e.preventDefault();
		e.dataTransfer.dropEffect = dragSourceId === null ? "copy" : "move";
		if (dragSourceId === null) { img.classList.add("filedrop"); }
	});

	img.addEventListener("dragleave", function () { img.classList.remove("filedrop"); });

	img.addEventListener("drop", function (e) {
		e.preventDefault();
		img.classList.remove("filedrop");
		if (dragSourceId === null && hasFiles(e)) { // image file dropped from the computer
			handleFile(e.dataTransfer.files[0], img, false);
			return;
		}
		if (dragSourceId === null || dragSourceId === img.id) { return; }
		swapImages($(dragSourceId), img);
	});
}

function swapImages(a, b) {
	["src", "title"].forEach(function (n) {
		var va = a.getAttribute(n), vb = b.getAttribute(n);
		if (vb) { a.setAttribute(n, vb); } else { a.removeAttribute(n); }
		if (va) { b.setAttribute(n, va); } else { b.removeAttribute(n); }
	});
}

// ---------- Download as PNG ----------

function downloadCollage() {
	var tab = document.querySelector("#albums table");
	if (!tab) { return; }

	var size = settings.size, m = settings.margin;
	var rows = tab.rows.length, cols = tab.rows[0].cells.length;
	var canvas = document.createElement("canvas");
	canvas.width = cols * size + (cols + 1) * m;
	canvas.height = rows * size + (rows + 1) * m;
	var ctx = canvas.getContext("2d");
	ctx.fillStyle = settings.color;
	ctx.fillRect(0, 0, canvas.width, canvas.height);

	document.querySelectorAll("#albums img").forEach(function (img) {
		if (!img.getAttribute("src") || !img.complete || img.naturalWidth === 0) { return; }
		var pos = img.id.split(",");
		ctx.drawImage(img,
			m + parseInt(pos[1], 10) * (size + m),
			m + parseInt(pos[0], 10) * (size + m),
			size, size);
	});

	canvas.toBlob(function (blob) {
		if (!blob) { alert("The image could not be generated."); return; }
		var a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = "collage.png";
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
	}, "image/png");
}

// ---------- Init ----------

function onColorText() {
	var hex = normalizeHex($("backcolor").value);
	$("backcolor").classList.toggle("invalid", !hex);
	if (hex) {
		settings.color = hex;
		$("backpicker").value = hex;
		applyStyle();
	}
}

document.addEventListener("DOMContentLoaded", function () {
	$("artsize").addEventListener("input", function () { readStyleSettings(); applyStyle(); });
	$("margin").addEventListener("input", function () { readStyleSettings(); applyStyle(); });
	$("numRows").addEventListener("input", buildGrid);
	$("numCols").addEventListener("input", buildGrid);
	$("backcolor").addEventListener("input", onColorText);
	$("backpicker").addEventListener("input", function () {
		$("backcolor").value = $("backpicker").value;
		onColorText();
	});
	$("shuffleBtn").addEventListener("click", shuffleCollage);
	$("downloadBtn").addEventListener("click", downloadCollage);

	readStyleSettings();
	onColorText();
	initDialog();
	initBatch();
	buildGrid();
});
