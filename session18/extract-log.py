import pathlib, struct, json, sys

ROOT = pathlib.Path(__file__).resolve().parent
SNAP = ROOT / "leveldb-snapshot"
OUT = ROOT / "current-save-log.json"


def varint(buf, pos):
    shift = 0
    val = 0
    while True:
        c = buf[pos]
        pos += 1
        val |= (c & 0x7F) << shift
        if not c & 0x80:
            return val, pos
        shift += 7


def read_log(path):
    b = path.read_bytes()
    blocks = [b[i:i + 32768] for i in range(0, len(b), 32768)]
    recs = []
    frag = b""
    for block in blocks:
        pos = 0
        while pos + 7 <= len(block):
            crc, length, typ = struct.unpack("<IHB", block[pos:pos + 7])
            pos += 7
            if length == 0 and typ == 0:
                # zero padding to the end of the block
                break
            data = block[pos:pos + length]
            pos += length
            if typ == 1:
                recs.append(data)
                frag = b""
            elif typ == 2:
                frag = data
            elif typ == 3:
                frag += data
            elif typ == 4:
                frag += data
                recs.append(frag)
                frag = b""
    return recs


def parse_batch(rec):
    if len(rec) < 12:
        return None
    # seq(8) + count(4)
    pos = 12
    last = None
    while pos < len(rec):
        tag = rec[pos]
        pos += 1
        if tag == 1:
            klen, pos = varint(rec, pos)
            key = rec[pos:pos + klen]
            pos += klen
            vlen, pos = varint(rec, pos)
            val = rec[pos:pos + vlen]
            pos += vlen
            last = (key, val)
        elif tag == 0:
            klen, pos = varint(rec, pos)
            key = rec[pos:pos + klen]
            pos += klen
            last = (key, None)
        else:
            break
    return last


def main():
    found = []
    for p in sorted(SNAP.glob("*.log")):
        if p.stat().st_size == 0:
            continue
        recs = read_log(p)
        print(p.name, "log records", len(recs))
        for rec in recs:
            item = parse_batch(rec)
            if not item:
                continue
            key, val = item
            if b"boringfight.project.zh.v2" not in key or not val:
                continue
            enc = val[0]
            raw = val[1:]
            try:
                text = raw.decode("utf-16-le") if enc == 0 else raw.decode("latin-1")
                save = json.loads(text)
                found.append((p.name, save))
            except Exception as exc:
                print("decode fail", p.name, exc, file=sys.stderr)
    if not found:
        raise SystemExit("no save in logs")
    found.sort(key=lambda x: (x[1].get("updatedAt") or 0, x[1].get("version") or 0), reverse=True)
    name, save = found[0]
    OUT.write_text(json.dumps(save, ensure_ascii=False, indent=2), encoding="utf-8")
    print("picked", name, "version", save.get("version"), "updatedAt", save.get("updatedAt"))
    print("wrote", OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
