"""Extract person exports for the site from the official DBLP XML dump.

python3 scripts/extract-dblp-profiles.py dblp.xml.gz /tmp/cse-dblp-profiles
DBLP_PROFILE_DIR=/tmp/cse-dblp-profiles node scripts/ingest-dblp-publications.mjs
"""
import gzip
import html
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET


def records(filename):
    """DBLP stores a flat sequence of bibliographic records under its root."""
    end = re.compile(rb"</(?:article|inproceedings|proceedings|book|incollection|phdthesis|mastersthesis|www|data|person)>")
    tail = b""
    with gzip.open(filename, "rb") as stream:
        while chunk := stream.read(4 * 1024 * 1024):
            block = tail + chunk
            start = 0
            for match in end.finditer(block):
                yield block[start:match.end()]
                start = match.end()
            tail = block[start:]


def parse_record(raw):
    # Expand the Latin character entities defined by dblp.dtd, keeping XML escapes.
    s = raw.decode("latin1").split("<dblp>")[-1].strip()
    s = re.sub(r"&([A-Za-z]+);", lambda m: m[0] if m[1] in
               {"amp", "apos", "quot", "lt", "gt"} else html.unescape(m[0]), s)
    return ET.fromstring(s)


def extract(filename, directory):
    roster = Path(__file__).with_name("ingest-dblp-publications.mjs").read_text()
    pids = re.findall(r'dblpPid: "([\w/-]+)"', roster)
    keys = re.compile(b'key="homepages/(?:' + b'|'.join(p.encode() for p in pids) + b')"')
    profiles, identities = {}, {}
    for raw in records(filename):
        if b'key="homepages/' not in raw or not keys.search(raw):
            continue
        person = parse_record(raw)
        pid = person.attrib["key"].removeprefix("homepages/")
        names = [el.text for el in person.findall("author")]
        profile = ET.Element("dblpperson", pid=pid, name=names[0])
        person.tag = "person"
        profile.append(person)
        profiles[pid] = profile
        for name in names:
            if name in identities and identities[name] != pid:
                raise ValueError(f"Ambiguous DBLP author alias: {name}")
            identities[name] = pid
    if set(profiles) != set(pids):
        raise ValueError(f"Missing DBLP person keys: {set(pids) - set(profiles)}")

    # DBLP author strings in the dump include disambiguation suffixes (e.g. 0002).
    # Match only exact aliases from the configured person records.
    needles = re.compile(b">(?:" + b"|".join(re.escape(name.encode("latin1")) for name in identities) + b")</(?:author|editor)>")
    previous = json.loads(Path("src/data/publications/dblp-career-faculty.json").read_text())
    known_pids = {a["name"]: a["pid"] for p in previous["publications"]
                  for a in p["authors"] + p["editors"] if a.get("pid")}
    for raw in records(filename):
        if b"</www>" in raw or not needles.search(raw):
            continue
        record = parse_record(raw)
        matched = set()
        for author in [*record.findall("author"), *record.findall("editor")]:
            pid = identities.get(author.text)
            if pid:
                matched.add(pid)
            pid = pid or known_pids.get(author.text)
            if pid:
                author.set("pid", pid)
        for pid in matched:
            ET.SubElement(profiles[pid], "r").append(record)
    for pid, profile in profiles.items():
        count = len(profile.findall("r"))
        if not count:
            raise ValueError(f"No publication records for {pid}")
        profile.set("n", str(count))
        path = Path(directory) / (pid + ".xml")
        path.parent.mkdir(exist_ok=True, parents=True)
        ET.ElementTree(profile).write(path, encoding="utf-8")


if __name__ == "__main__":
    extract(*sys.argv[1:])
