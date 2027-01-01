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
	buildGrid();
});
