import pathlib, struct, json, sys

ROOT = pathlib.Path(__file__).resolve().parent
SNAP = ROOT / "leveldb-snapshot"
OUT = ROOT / "current-save.json"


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


def snappy_decompress(src):
    pos = 0
    ulen, pos = varint(src, pos)
    out = bytearray()
    n = len(src)
    while pos < n:
        tag = src[pos]
        pos += 1
        typ = tag & 3
        if typ == 0:
            ln = tag >> 2
            if ln < 60:
                ln += 1
            else:
                k = ln - 59
                ln = int.from_bytes(src[pos:pos + k], "little") + 1
                pos += k
            out += src[pos:pos + ln]
            pos += ln
        elif typ == 1:
            ln = ((tag >> 2) & 7) + 4
            off = ((tag >> 5) << 8) | src[pos]
            pos += 1
            for _ in range(ln):
                out.append(out[-off])
        elif typ == 2:
            ln = (tag >> 2) + 1
            off = int.from_bytes(src[pos:pos + 2], "little")
            pos += 2
            for _ in range(ln):
                out.append(out[-off])
        else:
            ln = (tag >> 2) + 1
            off = int.from_bytes(src[pos:pos + 4], "little")
            pos += 4
            for _ in range(ln):
                out.append(out[-off])
    assert len(out) == ulen, (len(out), ulen)
    return bytes(out)


def read_block(b, offset, size):
    raw = b[offset:offset + size]
    comp = b[offset + size]
    if comp == 0:
        return raw
    if comp == 1:
        return snappy_decompress(raw)
    raise ValueError("compression %r" % comp)


def parse_block(data):
    n = len(data)
    nr = struct.unpack("<I", data[n - 4:n])[0]
    restarts_start = n - 4 - 4 * nr
    pos = 0
    last = b""
    out = []
    while pos < restarts_start:
        shared, pos = varint(data, pos)
        unshared, pos = varint(data, pos)
        vlen, pos = varint(data, pos)
        key = last[:shared] + data[pos:pos + unshared]
        pos += unshared
        val = data[pos:pos + vlen]
        pos += vlen
        out.append((key, val))
        last = key
    return out


def parse_ldb(path):
    b = path.read_bytes()
    footer = b[-48:]
    mo, pos = varint(footer, 0)
    ms, pos = varint(footer, pos)
    io, pos = varint(footer, pos)
    isz, pos = varint(footer, pos)
    idx = parse_block(read_block(b, io, isz))
    found = []
    for _, v in idx:
        off, p2 = varint(v, 0)
        sz, p2 = varint(v, p2)
        entries = parse_block(read_block(b, off, sz))
        for key, val in entries:
            if b"boringfight.project.zh.v2" not in key:
                continue
            if not val:
                continue
            enc = val[0]
            raw = val[1:]
            try:
                if enc == 0:
                    text = raw.decode("utf-16-le")
                elif enc == 1:
                    text = raw.decode("latin-1")
                else:
                    continue
                found.append((path.name, json.loads(text)))
            except Exception as exc:
                print("decode fail", path.name, exc, file=sys.stderr)
    return found


def main():
    saves = []
    for p in sorted(SNAP.glob("*.ldb")):
        got = parse_ldb(p)
        print(p.name, "records", len(got))
        saves.extend(got)
    if not saves:
        raise SystemExit("no save found")
    saves.sort(key=lambda x: (x[1].get("updatedAt") or 0, x[1].get("version") or 0), reverse=True)
    name, save = saves[0]
    OUT.write_text(json.dumps(save, ensure_ascii=False, indent=2), encoding="utf-8")
    print("picked", name, "version", save.get("version"), "updatedAt", save.get("updatedAt"))
    print("wrote", OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()
