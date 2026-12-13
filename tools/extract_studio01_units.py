"""Convert Studio01 reference unit SVGs into layout data: static background SVG + typed control list (mm)."""
import json, re, sys, xml.etree.ElementTree as ET
NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", NS)

def q(t): return "{%s}%s" % (NS, t)
def num(v, d=0.0):
    try: return float(v)
    except (TypeError, ValueError): return d

def text_of(g):
    t = [e.text for e in g.iter(q("text")) if e.text]
    return " ".join(x.strip() for x in t if x.strip())

def parse(svg_inner, w, h):
    root = ET.fromstring(f'<svg xmlns="{NS}">{svg_inner}</svg>')
    controls, bg = [], []
    for el in list(root):
        cls = el.get("class", "")
        tag = el.tag.replace("{%s}" % NS, "")
        if tag == "g" and "knob" in cls.split():
            c = el.find(q("circle"))
            controls.append({"type": "knob", "x": num(el.get("data-x")), "y": num(el.get("data-y")), "r": num(c.get("r"), 11),
                             "label": text_of(el), "aria": el.get("aria-label") or "", "live": "live" in cls})
        elif tag == "g" and "fader" in cls.split():
            slot = el.find(q("rect")); cap = el.find(".//" + q("g") + "[@class='fadercap']/" + q("rect"))
            horiz = num(slot.get("width")) > num(slot.get("height"))
            controls.append({"type": "fader", "x": num(slot.get("x")), "y": num(slot.get("y")), "w": num(slot.get("width")), "h": num(slot.get("height")),
                             "capw": num(cap.get("width")) if cap is not None else 24, "caph": num(cap.get("height")) if cap is not None else 14,
                             "horizontal": horiz, "label": el.get("aria-label") or "", "live": "live" in cls})
        elif tag == "g" and "push" in cls.split():
            r = el.find(q("rect")); c = el.find(q("circle"))
            if r is not None:
                geo = {"x": num(r.get("x")), "y": num(r.get("y")), "w": num(r.get("width")), "h": num(r.get("height")), "rx": num(r.get("rx"), 2)}
            else:
                geo = {"cx": num(c.get("cx")), "cy": num(c.get("cy")), "r": num(c.get("r"))}
            col = None
            for e in el.iter():
                if e.get("stroke") and e.get("stroke") not in ("none",) and e.tag == (q("circle") if c is not None else q("rect")): col = e.get("stroke")
            controls.append({"type": "push", **geo, "label": text_of(el), "aria": el.get("aria-label") or "", "stroke": col,
                             "transport": "transport" in cls, "live": "live" in cls})
        elif tag == "g" and "meterled" in cls.split():
            rs = el.findall(q("rect"))
            ys = [num(r.get("y")) for r in rs]; hh = num(rs[0].get("height"))
            controls.append({"type": "meter", "x": num(rs[0].get("x")), "y": min(ys), "w": num(rs[0].get("width")), "h": max(ys) + hh - min(ys), "n": len(rs),
                             "label": el.get("data-meter") or ""})
        elif tag == "g" and "deckwave" in cls:
            r = el.find(q("rect"))
            controls.append({"type": "wave", "x": num(r.get("x")), "y": num(r.get("y")), "w": num(r.get("width")), "h": num(r.get("height"))})
        elif el.get("id", "").startswith(("title", "bpm", "source", "jog", "time", "pos", "state", "src")) or (tag == "text" and el.get("id")):
            controls.append({"type": "dyn", "id": re.sub(r"[AB]$", "", el.get("id")), "x": num(el.get("x")), "y": num(el.get("y")),
                             "size": num(el.get("font-size"), 7), "anchor": el.get("text-anchor", "start"), "fill": el.get("fill", "#fff"),
                             "text": el.text or "", "tag": tag, "attrs": {k: v for k, v in el.attrib.items()}})
        else:
            bg.append(ET.tostring(el, encoding="unicode"))
    return {"w": w, "h": h, "bg": "".join(bg).replace(f' xmlns="{NS}"', ""), "controls": controls}

if __name__ == "__main__":
    src, out = sys.argv[1], sys.argv[2]
    s = open(src, encoding="utf-8").read()
    def jsstr(name):
        at = s.find('"', s.find(name)); j = at + 1; buf = []
        while s[j] != '"':
            if s[j] == "\\": buf.append(s[j:j + 2]); j += 2; continue
            buf.append(s[j]); j += 1
        return json.loads('"' + "".join(buf) + '"')
    p = s.find("PROFILES=") + len("PROFILES=")
    profiles, _ = json.JSONDecoder().raw_decode(s[p:])
    defs = jsstr("const DEFS")
    units = {"player": parse(jsstr("const DECK_A"), 344.6, 490.4)}
    for name, m in profiles.items():
        units[name] = parse(m["svg"], m["w"], m["h"])
    json.dump({"defs": defs, "units": units}, open(out, "w"))
    for k, u in units.items():
        kinds = {}
        for c in u["controls"]: kinds[c["type"]] = kinds.get(c["type"], 0) + 1
        print(k, u["w"], "x", u["h"], kinds, "bg", len(u["bg"]))
