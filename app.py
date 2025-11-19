import os
import re
import json
import hashlib
import subprocess
import sys
from flask import Flask, render_template, request, jsonify

app = Flask(__name__, template_folder="templates")

SUPPORTED_YDD = ".ydd"
SUPPORTED_YTD = ".ytd"
CACHE_DIR = "cache"
os.makedirs(CACHE_DIR, exist_ok=True)

THUMB = {
    "hair":"💇","berd":"🧔","uppr":"👕","lowr":"👖","hand":"✋","feet":"👟",
    "accs":"🎒","task":"🎽","decl":"📛","teef":"😁","eyes":"👁","ears":"👂",
    "nose":"👃","mouth":"👄","neck":"🧣","back":"🎒","jbib":"🥼","handf":"🤲",
    "feetf":"🥿","p_head":"🎩","p_eyes":"🕶️","p_ears":"👂","p_mouth":"👄",
    "p_lwrist":"⌚","p_rwrist":"⌚","p_lhand":"✋","p_rhand":"🤚",
    "p_lfoot":"👞","p_rfoot":"👞","p_hip":"🎒"
}
def icon(c): return THUMB.get(c, "📦")


# -------------------- notes helpers --------------------
def md5_of_path(p: str) -> str:
    norm = os.path.abspath(p).lower()
    norm = norm.replace("/", "\\")
    return hashlib.md5(norm.encode("utf-8")).hexdigest()

def notes_filepath_for_path(path: str) -> str:
    h = md5_of_path(path)
    return os.path.join(CACHE_DIR, f"notes-{h}.json")

def load_notes_for_path(path: str) -> dict:
    fp = notes_filepath_for_path(path)
    if not os.path.exists(fp):
        try:
            with open(fp, "w", encoding="utf-8") as fh:
                json.dump({}, fh)
        except Exception:
            pass
        return {}
    try:
        with open(fp, "r", encoding="utf-8") as fh:
            return json.load(fh) or {}
    except Exception:
        return {}

def save_notes_for_path(path: str, notes: dict):
    fp = notes_filepath_for_path(path)
    with open(fp, "w", encoding="utf-8") as fh:
        json.dump(notes, fh, indent=2, ensure_ascii=False)


# -------------------- parsing YDD --------------------
def parse_ydd_filename(fname: str):
    if "^" not in fname:
        raise ValueError("Missing ^")
    base, rest = fname.split("^", 1)
    if not rest.lower().endswith(SUPPORTED_YDD):
        raise ValueError("Not a .ydd")
    name = rest[:-4]
    parts = name.split("_")
    if name.startswith("p_"):
        if len(parts) < 3:
            raise ValueError("Invalid prop filename")
        component = parts[0] + "_" + parts[1]
        variant = parts[2]
        # remove first 19 chars from base for props
        trimmed = base[19:] if len(base) > 19 else base
        return {
            "filename": fname,
            "full_base_name": base,
            "base_name": trimmed,
            "component": component,
            "variant": variant,
            "type": "Prop"
        }
    if len(parts) < 2:
        raise ValueError("Invalid component filename")
    component = parts[0]
    variant = parts[1]
    # remove first 17 chars from base for components
    trimmed = base[17:] if len(base) > 17 else base
    return {
        "filename": fname,
        "full_base_name": base,
        "base_name": trimmed,
        "component": component,
        "variant": variant,
        "type": "Component"
    }


# -------------------- parsing YTD --------------------
YTD_REGEX = re.compile(
    r"^(?P<basename>.+)\^(?P<component>[a-z0-9]+)_diff_(?P<variant>[0-9]{3})_(?P<tex>[a-z]).*\.ytd$",
    re.IGNORECASE
)

def parse_ytd_filename(fname: str):
    m = YTD_REGEX.match(fname)
    if not m:
        return None
    return {
        "basename": m.group("basename"),
        "component": m.group("component"),
        "variant": m.group("variant"),
        "texture": m.group("tex").lower(),
        "filename": fname
    }


# -------------------- scan folder --------------------
def scan_folder(path: str):
    if not os.path.exists(path):
        return {"error": f"Path not found: {path}"}
    if not os.path.isdir(path):
        return {"error": f"Not a folder: {path}"}

    notes = load_notes_for_path(path)
    detailed = []
    ytd_map = {}  # key -> {letter: filename}

    total = 0
    comp_count = 0
    prop_count = 0
    errors = []
    male_count = 0
    female_count = 0

    for root, dirs, files in os.walk(path):
        folder_rel = os.path.relpath(root, path)
        if folder_rel in [".", "/", "\\"]:
            folder_rel = ""
        for f in files:
            fname = f
            fl = f.lower()
            if fl.endswith(SUPPORTED_YDD):
                total += 1
                try:
                    parsed = parse_ydd_filename(fname)
                    parsed["folder"] = folder_rel
                    parsed["thumbnail"] = icon(parsed["component"])
                    parsed["note"] = notes.get(fname, {})
                    if isinstance(parsed["note"], str):
                        parsed["note"] = {"ydd": parsed["note"], "textures": {}}
                    if not isinstance(parsed["note"], dict):
                        parsed["note"] = {"ydd": "", "textures": {}}
                    if "ydd" not in parsed["note"]:
                        parsed["note"]["ydd"] = ""
                    if "textures" not in parsed["note"]:
                        parsed["note"]["textures"] = {}

                    fb = parsed.get("full_base_name", "").lower()
                    bn = parsed.get("base_name", "").lower()
                    ped_gender = "unknown"
                    if fb.startswith("mp_m_") or bn.startswith("mp_m_") or fb.startswith("mp_m"):
                        ped_gender = "male"
                        male_count += 1
                    elif fb.startswith("mp_f_") or bn.startswith("mp_f_") or fb.startswith("mp_f"):
                        ped_gender = "female"
                        female_count += 1
                    parsed["ped_gender"] = ped_gender

                    detailed.append(parsed)
                    if parsed["type"] == "Component":
                        comp_count += 1
                    else:
                        prop_count += 1
                except Exception as e:
                    detailed.append({
                        "filename": fname,
                        "full_base_name": "",
                        "base_name": "",
                        "component": "",
                        "variant": "",
                        "type": "Error",
                        "folder": folder_rel,
                        "thumbnail": "⚠️",
                        "note": {"ydd": "", "textures": {}},
                        "ped_gender": "unknown"
                    })
                    errors.append(str(e))
            elif fl.endswith(SUPPORTED_YTD):
                pt = parse_ytd_filename(fname)
                if pt:
                    key = (pt["basename"], pt["component"], pt["variant"])
                    if key not in ytd_map:
                        ytd_map[key] = {}
                    if pt["texture"] not in ytd_map[key]:
                        ytd_map[key][pt["texture"]] = fname

    # attach textures mapping & letters
    for entry in detailed:
        key = (entry.get("full_base_name", ""), entry.get("component", ""), entry.get("variant", ""))
        mapping = ytd_map.get(key, {})
        letters = sorted(mapping.keys())
        entry["textures"] = letters
        entry["textures_map"] = mapping

    return {
        "total_files": total,
        "components_count": comp_count,
        "props_count": prop_count,
        "format_errors": len(errors),
        "detailed": detailed,
        "male_count": male_count,
        "female_count": female_count
    }


# -------------------- open folder endpoint --------------------
@app.route("/api/open_folder", methods=["POST"])
def api_open_folder():
    data = request.get_json() or {}
    path = data.get("path")
    if not path:
        return jsonify({"ok": False, "error": "Missing path"})
    if not os.path.exists(path) or not os.path.isdir(path):
        return jsonify({"ok": False, "error": f"Folder not found: {path}"})
    try:
        if os.name == "nt":
            os.startfile(path)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", path])
        else:
            subprocess.Popen(["xdg-open", path])
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)})


# -------------------- API scan --------------------
@app.route("/api/scan", methods=["POST"])
def api_scan():
    data = request.get_json() or {}
    path = data.get("path")
    if not path:
        return jsonify({"ok": False, "error": "Missing path"})
    path = os.path.normpath(path)
    res = scan_folder(path)
    if "error" in res:
        return jsonify({"ok": False, "error": res["error"]})
    notes_fp = notes_filepath_for_path(path)
    return jsonify({"ok": True, "data": res, "notes_file": os.path.basename(notes_fp)})


# -------------------- API save note --------------------
@app.route("/api/save_note", methods=["POST"])
def api_save_note():
    data = request.get_json() or {}
    scan_path = data.get("scan_path")
    filename = data.get("filename")
    ydd_note = data.get("ydd_note", "") or ""
    texture_notes = data.get("texture_notes", {}) or {}

    if not scan_path or not filename:
        return jsonify({"ok": False, "error": "Missing scan_path or filename"})

    notes = load_notes_for_path(scan_path)
    existing = notes.get(filename, {})
    if not isinstance(existing, dict) or "ydd" not in existing:
        existing = {"ydd": "", "textures": {}}
    existing["ydd"] = ydd_note
    existing_textures = existing.get("textures", {})
    for k, v in texture_notes.items():
        if v is None:
            existing_textures.pop(k, None)
        else:
            existing_textures[k] = v
    existing["textures"] = existing_textures
    notes[filename] = existing
    try:
        save_notes_for_path(scan_path, notes)
    except Exception as e:
        return jsonify({"ok": False, "error": f"Failed to save note: {e}"})
    return jsonify({"ok": True})


# -------------------- serve UI --------------------
@app.route("/")
def index():
    return render_template("index.html")


if __name__ == "__main__":
    print("FiveM EUP Analyzer running at http://localhost:3000")
    app.run(debug=True, port=3000, host="0.0.0.0")