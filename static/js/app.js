let scanData = null;
let allPedRows = [];
let filteredRows = [];
let totalFiltered = 0;

let currentGroups = null;
let currentTitle = "";
let startID = null;
let showIDColumn = false;

let currentPage = 1;
let rowsPerPage = 25;
let scanPath = "";
let currentDetailRow = null;
let currentEditingFilename = "";
let currentEditingRow = null;
let currentPed = null;

/* Helpers */
function isLocalReplace(row) {
    return row.full_base_name === "mp_m_freemode_01" || row.full_base_name === "mp_f_freemode_01";
}

function escapeHTML(s) {
    return String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" } [c]));
}

function toDisplayPath(p) {
    if (!p) return "";
    return p.replace(/\//g, "\\");
}

function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.style.display = "block";
    setTimeout(() => t.style.display = "none", 1500);
}

function setVisibility(id, visible) {
    const el = document.getElementById(id);
    if (!el) return;
    if (visible) {
        el.classList.remove("hidden");
        el.style.display = "";
    } else {
        el.classList.add("hidden");
        el.style.display = "none";
    }
}

/* Initial UI */
setVisibility("scanInputArea", true);
setVisibility("scanSummary", false);
setVisibility("genderSelector", false);
setVisibility("results", false);
setVisibility("tableSection", false);

/* SCAN */
document.getElementById("scanBtn").addEventListener("click", async () => {
    const path = document.getElementById("pathInput").value.trim();
    if (!path) {
        document.getElementById("feedback").innerHTML = "<span style='color:#ff7b7b'>Enter path first.</span>";
        return;
    }

    document.getElementById("feedback").textContent = "Scanning...";

    try {
        const res = await fetch("/api/scan", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                path
            })
        }).then(r => r.json());

        if (!res.ok) {
            document.getElementById("feedback").innerHTML = `<span style='color:#ff7b7b'>${res.error}</span>`;
            return;
        }

        scanData = res.data;
        scanPath = path;

        /* Apply new state */
        document.getElementById("scannedPath").textContent = toDisplayPath(scanPath);
        setVisibility("scanInputArea", false);
        setVisibility("scanSummary", true);
        setVisibility("genderSelector", true);
        setVisibility("results", false);
        setVisibility("tableSection", false);

        /* Gender counts */
        document.getElementById("maleCount").textContent = `${scanData.male_count.ydd} YDD (${scanData.male_count.ymt} Base)`;
        document.getElementById("femaleCount").textContent = `${scanData.female_count.ydd} YDD (${scanData.female_count.ymt} Base)`;

        document.getElementById("feedback").innerHTML =
            "<span style='color:#6ee7b7'>Scanning complete.</span>";

    } catch (e) {
        document.getElementById("feedback").innerHTML = `<span style='color:#ff7b7b'>${e}</span>`;
    }
});

/* Change Scan Location */
document.getElementById("changeScan").addEventListener("click", () => {
    setVisibility("scanInputArea", true);
    setVisibility("scanSummary", false);
    setVisibility("genderSelector", false);
    setVisibility("results", false);
    setVisibility("tableSection", false);
});

/* CHOOSE PED */
document.getElementById("chooseMale").addEventListener("click", () => choosePed("male"));
document.getElementById("chooseFemale").addEventListener("click", () => choosePed("female"));

function choosePed(ped) {
    if (!scanData) {
        alert("No scan data yet.");
        return;
    }

    currentPed = ped;

    /* store full ped rows */
    allPedRows = scanData.detailed
        .filter(d => d.ped_gender === ped)
        .slice()
        .sort((a, b) => {
            const aLocal = isLocalReplace(a);
            const bLocal = isLocalReplace(b);

            if (aLocal && !bLocal) return -1;
            if (!aLocal && bLocal) return 1;

            return a.filename.localeCompare(b.filename, undefined, { numeric: true });
        });

    /* filteredRows = full ped rows initially */
    filteredRows = allPedRows.slice();
    totalFiltered = filteredRows.length;

    document.getElementById("cardTotal").textContent = totalFiltered;
    document.getElementById("cardComponents").textContent =
        filteredRows.filter(r => r.type === "Component").length;
    document.getElementById("cardProps").textContent =
        filteredRows.filter(r => r.type === "Prop").length;
    document.getElementById("cardErrors").textContent =
        filteredRows.filter(r => r.type === "Error").length;

    /* Show stats + breakdown */
    setVisibility("genderSelector", false);
    setVisibility("results", true);
    setVisibility("tableSection", false);

    renderBreakdownsFiltered();
}

/* Change Ped */
document.getElementById("changePed").addEventListener("click", () => {
    setVisibility("genderSelector", true);
    setVisibility("results", false);
    setVisibility("tableSection", false);
});

/* Breakdown definitions */
const COMPONENT_MAP = {
    "Ped Head / Face (head)": ["head"],
    "Big Masks (berd)": ["berd"],
    "Hairstyles (hair)": ["hair"],
    "Torso & Gloves (uppr)": ["uppr"],
    "Pants / Trousers (lowr)": ["lowr"],
    "Backpacks (hand)": ["hand"],
    "Shoes (feet)": ["feet"],
    "Parachute, Scuba tank etc. (teef)": ["teef"],
    "Shirts to wear with top / jbib (accs)": ["accs"],
    "Vests (task)": ["task"],
    "Shirt printings, Emblems etc (decl)": ["decl"],
    "Auxiliary parts for torso (jbib)": ["jbib"],
    "Other Components": [
        "eyes",
        "mouth",
        "nose",
        "ears",
        "neck",
        "back",
        "handf",
        "feetf"
    ]
};

const PROP_MAP = {
    "Hats, Helmets, Masks, Ear phones etc (p_head)": ["p_head"],
    "Eye accessories like glasses (p_eyes)": ["p_eyes"],
    "Ear accessories like earrings (p_ears)": ["p_ears"],
    "Watches, Chains etc (p_lwrist)": ["p_lwrist"],
    "Chains (p_rwrist)": ["p_rwrist"],
    "Nose Props (p_nose)": ["p_nose"],
    "Mouth Props (p_mouth)": ["p_mouth"],
    "Face Accessories (p_face)": ["p_face"],
    "Hair Props (p_hair)": ["p_hair"],
    "Body Props (p_body)": ["p_body"],
    "Hands Props (p_hands)": ["p_hands"],
    "Feet Props (p_feet)": ["p_feet"],
    "Other Props": [
        "p_lhand",
        "p_rhand",
        "p_lfoot",
        "p_rfoot",
        "p_torso",
        "p_back",
        "p_neck",
        "p_ring",
        "p_watch"
    ]
};

/* Render breakdowns from full ped dataset (allPedRows) */
function renderBreakdownsFiltered() {
    const cb = document.getElementById("componentBreak");
    cb.innerHTML = "";

    for (const [label, groups] of Object.entries(COMPONENT_MAP)) {
        const cnt = allPedRows.filter(d => groups.includes(d.component)).length;
        if (cnt === 0) continue;
        const el = document.createElement("div");
        el.className = "break-item";
        el.innerHTML = `<div>${label}</div><div class="text-[var(--accent)]">${cnt}</div>`;
        el.addEventListener("click", () => openStartIdModal(label, groups));
        cb.appendChild(el);
    }

    const pb = document.getElementById("propBreak");
    pb.innerHTML = "";

    for (const [label, groups] of Object.entries(PROP_MAP)) {
        const cnt = allPedRows.filter(d => groups.includes(d.component)).length;
        if (cnt === 0) continue;
        const el = document.createElement("div");
        el.className = "break-item";
        el.innerHTML = `<div>${label}</div><div class="text-[var(--accent)]">${cnt}</div>`;
        el.addEventListener("click", () => openStartIdModal(label, groups));
        pb.appendChild(el);
    }
}

/* Start ID modal */
function openStartIdModal(title, groups) {
    currentTitle = title;
    currentGroups = groups;

    const total = allPedRows.filter(d => groups.includes(d.component)).length;
    document.getElementById("startIdNote").textContent =
        `Selected "${title}" — ${total} files. Enter LAST catalog ID or Skip ID.`;

    document.getElementById("startIdInput").value = "";
    document.getElementById("skipIdCheckbox").checked = false;

    document.getElementById("startIdModal").style.display = "flex";
}

document.getElementById("startIdCancel").addEventListener("click",
    () => document.getElementById("startIdModal").style.display = "none"
);

/* Confirm Start ID */
document.getElementById("startIdConfirm").addEventListener("click", () => {
    const skip = document.getElementById("skipIdCheckbox").checked;
    const val = document.getElementById("startIdInput").value.trim();

    if (skip || val === "") {
        startID = null;
        showIDColumn = false;
    } else {
        const parsed = parseInt(val, 10);
        if (isNaN(parsed)) {
            alert("Invalid ID number");
            return;
        }
        startID = parsed;
        showIDColumn = true;
    }

    document.getElementById("startIdModal").style.display = "none";

    /* Now filter from full ped rows (allPedRows) */
    filteredRows = allPedRows
        .filter(d => currentGroups.includes(d.component))
        .slice()
        .sort((a, b) => {
            const aLocal = isLocalReplace(a);
            const bLocal = isLocalReplace(b);
            if (aLocal && !bLocal) return -1;
            if (!aLocal && bLocal) return 1;
            return a.filename.localeCompare(b.filename, undefined, { numeric: true });
        });

    totalFiltered = filteredRows.length;

    /* show table view only */
    setVisibility("results", false);
    setVisibility("tableSection", true);

    currentPage = 1;
    rowsPerPage = parseInt(document.getElementById("rowsPerPage").value, 10) || 25;

    renderTable();
});

/* Back to Stats */
document.getElementById("backToStats").addEventListener("click", () => {
    /* Restore FULL ped data */
    filteredRows = allPedRows.slice();
    setVisibility("tableSection", false);
    setVisibility("results", true);
    renderBreakdownsFiltered();
});

/* Pagination */
document.getElementById("rowsPerPage").addEventListener("change", e => {
    rowsPerPage = parseInt(e.target.value, 10);
    currentPage = 1;
    renderTable();
});

document.getElementById("prevPage").addEventListener("click", () => {
    if (currentPage > 1) {
        currentPage--;
        renderTable();
    }
});
document.getElementById("nextPage").addEventListener("click", () => {
    const totalPages = Math.ceil(totalFiltered / rowsPerPage);
    if (currentPage < totalPages) {
        currentPage++;
        renderTable();
    }
});

/* Table rendering */
function renderTable() {
    const tbody = document.getElementById("detailedTable");
    tbody.innerHTML = "";

    const startIndex = (currentPage - 1) * rowsPerPage;
    const endIndex = Math.min(totalFiltered, startIndex + rowsPerPage);
    const slice = filteredRows.slice(startIndex, endIndex);

    slice.forEach((row, i) => {
        const globalIndex = startIndex + i;
        const tr = document.createElement("tr");

        let computedID = null;
        if (isLocalReplace(row)) {
            computedID = parseInt(row.variant, 10);   // "013" -> 13
        } else if (showIDColumn && startID !== null) {
            const firstID = startID - totalFiltered + 1;
            computedID = firstID + globalIndex;
        }

        let texturesDisplay = "—";
        if(row.textures && row.textures.length)
            texturesDisplay = `${row.textures.length} (${row.textures.join(", ")})`;

        let notesDisplay = "click to add notes📝";
        if (row.note) {
            if (row.note.ydd && row.note.ydd.trim()) {
                notesDisplay = escapeHTML(row.note.ydd) + " ✏️";
            } else if (row.note.textures && Object.keys(row.note.textures).length) {
                notesDisplay = `${Object.keys(row.note.textures).length} texture notes ✏️`;
            }
        }

        let baseLabel = isLocalReplace(row) ? "Local Replace" : row.base_name;
        const baseCell = `
            <span>${escapeHTML(baseLabel)}</span>
            <span class="ml-2 text-[var(--muted)] cursor-pointer" title="Show details">🛈</span>
        `;

        tr.innerHTML = `
            <td>${computedID ?? '???'}</td>
            <td>${baseCell}</td>
            <td>${escapeHTML(row.variant)}</td>
            <td>${escapeHTML(texturesDisplay)}</td>
            <td class="cursor-pointer notes-cell">${notesDisplay}</td>
        `;

        /* handlers */
        tr.querySelector("span[title='Show details']")
            .addEventListener("click", () => openFileDetailModal(row));

        tr.querySelector(".notes-cell")
            .addEventListener("click", () => openNotesModal(row));

        tbody.appendChild(tr);
    });

    /* Pager info */
    document.getElementById("pagerInfo").textContent =
        `Showing ${startIndex+1}–${endIndex} of ${totalFiltered}`;

    renderPageNumbers();
}

/* Page numbers */
function renderPageNumbers() {
    const div = document.getElementById("pageNumbers");
    div.innerHTML = "";

    const totalPages = Math.ceil(totalFiltered / rowsPerPage) || 1;
    const start = Math.max(1, currentPage - 3);
    const end = Math.min(totalPages, currentPage + 3);

    function pageBtn(p) {
        const b = document.createElement("button");
        b.className = "small-btn";
        b.textContent = p;
        if (p === currentPage) {
            b.style.borderColor = "var(--accent)";
            b.style.color = "var(--accent)";
        }
        b.addEventListener("click", () => {
            currentPage = p;
            renderTable();
        });
        return b;
    }

    if (start > 1) {
        div.appendChild(pageBtn(1));
        if (start > 2) {
            const dots = document.createElement("span");
            dots.className = "text-[var(--muted)] px-2";
            dots.textContent = "...";
            div.appendChild(dots);
        }
    }

    for (let p = start; p <= end; p++) {
        div.appendChild(pageBtn(p));
    }

    if (end < totalPages) {
        if (end < totalPages - 1) {
            const dots = document.createElement("span");
            dots.className = "text-[var(--muted)] px-2";
            dots.textContent = "...";
            div.appendChild(dots);
        }
        div.appendChild(pageBtn(totalPages));
    }
}

/* File Detail Modal */
const fileDetailModal = document.getElementById("fileDetailModal");
document.getElementById("fdClose").addEventListener("click",
    () => fileDetailModal.style.display = "none"
);

function openFileDetailModal(row) {
    currentDetailRow = row;

    const basePath = scanPath;
    const subfolder = row.folder || "";
    const fullFolder = subfolder ? (basePath + "\\" + subfolder) : basePath;
    const location = subfolder ?
        (fullFolder + "\\" + row.filename) :
        (basePath + "\\" + row.filename);

    let texHtml = "";
    if (row.textures && row.textures.length) {
        for (const t of row.textures) {
            const fn = (row.textures_map && row.textures_map[t]) ?
                row.textures_map[t] :
                `${row.component}_diff_${row.variant}_${t}.ytd`;

            texHtml += `
        <div class="texture-line">
          <div class="texture-letter">${escapeHTML(t)}</div>
          <div style="flex:1">${escapeHTML(fn)}</div>
        </div>`;
        }
    } else {
        texHtml = `<div class="texture-line"><div style="width:18px"></div><div>— No textures</div></div>`;
    }

    document.getElementById("fdTitle").textContent = row.filename;
    document.getElementById("fdSubtitle").textContent =
        `Component: ${row.component} • Variant: ${row.variant}`;

    document.getElementById("fdBase").textContent = toDisplayPath(basePath);
    document.getElementById("fdSubfolder").textContent = subfolder || "(root)";
    document.getElementById("fdFullFolder").textContent = toDisplayPath(fullFolder);
    document.getElementById("fdLocation").textContent = toDisplayPath(location);
    document.getElementById("fdTextures").innerHTML = texHtml;

    fileDetailModal.style.display = "flex";
}

/* copy + open folder buttons */
document.getElementById("copyBase").addEventListener("click", async () => {
    if (!scanPath) return;
    await navigator.clipboard.writeText(scanPath);
    showToast("Base path copied");
});

document.getElementById("copyFolder").addEventListener("click", async () => {
    if (!currentDetailRow) return;
    const sub = currentDetailRow.folder || "";
    const full = sub ? (scanPath + "\\" + sub) : scanPath;
    await navigator.clipboard.writeText(full);
    showToast("Folder path copied");
});

document.getElementById("copyLocation").addEventListener("click", async () => {
    if (!currentDetailRow) return;
    const sub = currentDetailRow.folder || "";
    const loc = sub ?
        (scanPath + "\\" + sub + "\\" + currentDetailRow.filename) :
        (scanPath + "\\" + currentDetailRow.filename);
    await navigator.clipboard.writeText(loc);
    showToast("File path copied");
});

document.getElementById("copyTextures").addEventListener("click", async () => {
    if (!currentDetailRow) return;
    const arr = (currentDetailRow.textures || []).map(
        t => currentDetailRow.textures_map[t] ||
        `${currentDetailRow.component}_diff_${currentDetailRow.variant}_${t}.ytd`
    );
    if (arr.length === 0) {
        showToast("No textures");
        return;
    }
    await navigator.clipboard.writeText(arr.join("\n"));
    showToast("Textures copied");
});

document.getElementById("openFolderBtn").addEventListener("click", async () => {
    if (!currentDetailRow) return;
    const sub = currentDetailRow.folder || "";
    const full = sub ? (scanPath + "\\" + sub) : scanPath;
    const res = await fetch("/api/open_folder", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            path: full
        })
    }).then(r => r.json());
    if (!res.ok) alert(res.error || "Failed to open folder");
});

/* NOTES MODAL */
const notesModal = document.getElementById("notesModal");
document.getElementById("noteClose").addEventListener("click", () => notesModal.style.display = "none");
document.getElementById("noteCancel").addEventListener("click", () => notesModal.style.display = "none");

function openNotesModal(row) {
    currentEditingRow = row;
    currentEditingFilename = row.filename;

    document.getElementById("noteTitle").textContent = "Edit Note";
    document.getElementById("noteSub").textContent =
        `Folder: ${row.folder || "(root)"}`;

    document.getElementById("noteYddInput").value =
        (row.note && row.note.ydd) ? row.note.ydd : "";

    const container = document.getElementById("textureInputs");
    container.innerHTML = "";

    if (row.textures && row.textures.length) {
        for (const t of row.textures) {
            const existing = (row.note && row.note.textures && row.note.textures[t]) ?
                row.note.textures[t] :
                "";

            const div = document.createElement("div");
            div.className = "input-line";
            div.innerHTML =
                `<label>${escapeHTML(t)}</label>
         <input type="text" data-tex="${escapeHTML(t)}"
                value="${escapeHTML(existing)}"
                placeholder="Note for texture ${escapeHTML(t)}">`;

            container.appendChild(div);
        }
    } else {
        container.innerHTML =
            `<div class="small-note">No textures for this YDD.</div>`;
    }

    notesModal.style.display = "flex";
}

/* Save notes */
document.getElementById("noteSave").addEventListener("click", async () => {
    if (!scanPath || !currentEditingFilename) {
        alert("Error: missing path or filename");
        return;
    }

    const ydd_note = document.getElementById("noteYddInput").value || "";
    const texture_notes = {};

    document.querySelectorAll("#textureInputs input[data-tex]").forEach(inp => {
        const key = inp.getAttribute("data-tex");
        const val = inp.value || "";
        texture_notes[key] = val.trim();
    });

    const res = await fetch("/api/save_note", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            scan_path: scanPath,
            filename: currentEditingFilename,
            ydd_note,
            texture_notes
        })
    }).then(r => r.json());

    if (!res.ok) {
        alert(res.error || "Save failed");
        return;
    }

    /* Update in-memory */
    for (const e of scanData.detailed) {
        if (e.filename === currentEditingFilename) {
            e.note = {
                ydd: ydd_note,
                textures: texture_notes
            };
            break;
        }
    }
    for (const e of allPedRows) {
        if (e.filename === currentEditingFilename) {
            e.note = {
                ydd: ydd_note,
                textures: texture_notes
            };
            break;
        }
    }

    notesModal.style.display = "none";
    renderTable();
    showToast("Notes saved");
});

/* Close modals when clicking outside */
document.querySelectorAll(".modal-bg").forEach(m => {
    m.addEventListener("click", e => {
        if (e.target === m) {
            m.style.display = "none";
        }
    });
});