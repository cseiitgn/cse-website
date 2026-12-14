import assert from "node:assert/strict";
import test from "node:test";
import { groupPublications } from "../src/lib/publication-versions.ts";
import data from "../src/data/publications/dblp-career-faculty.json" with { type: "json" };
import additions from "../src/data/publications/faculty-additions.json" with { type: "json" };

const works = groupPublications(data.publications, additions);
const findWork = (id) => works.find((w) => w.versions.some((p) => p.id === id));

test("published versions lead, and every DBLP citation remains accessible once", () => {
  const ids = works.flatMap((w) =>
    w.versions.filter((p) => p.links.dblp).map((p) => p.id),
  );
  assert.deepEqual(ids.sort(), data.publications.map((p) => p.id).sort());
  for (const work of works) {
    if (work.versions.some((p) => p.type !== "preprint"))
      assert.notEqual(work.versions[0].type, "preprint");
    assert.equal(new Set(work.facultyIds).size, work.facultyIds.length);
  }
  const group = findWork("conf/stacs/KomarathKMS23");
  assert.equal(group.versions[0].type, "journal");
  assert.equal(group, findWork("journals/corr/abs-2301-02569"));
  assert.equal(
    findWork("journals/corr/abs-2201-09280"),
    findWork("journals/health/AdhikaryLFPSKBBPP23"),
  );
});

test("Yogesh's nine flagged preprints and six newer matches are grouped with their publications", () => {
  const pairs = [
    ["2508-07677", "conf/smc/DangiM25"],
    ["2508-16606", "conf/smc/MeenaS25"],
    ["2508-10449", "conf/smc/DosiMRM25"],
    ["2401-00728", "journals/soco/AgarwalAM24"],
    ["2410-07920", "conf/smc/CecottiDSM24"],
    ["2410-08570", "conf/smc/EtikikotaM24"],
    ["2405-01277", "conf/ijcnn/RajpuraCM24"],
    ["2410-08561", "conf/smc/ShuklaCM24"],
    ["2405-01269", "conf/embc/RajpuraM24"],
    ["2609-20273", "conf/smc/NWM26"],
    ["2609-20275", "conf/smc/KumarM26"],
    ["2607-24126", "conf/smc/TurankarM26"],
    ["2607-25423", "conf/smc/RajpuraM26"],
    ["2606-18816", "conf/smc/SiddhadM26"],
    ["2607-24081", "conf/smc/DangiM26"],
  ];
  for (const [arxiv, key] of pairs) {
    const w = findWork("journals/corr/abs-" + arxiv);
    assert.equal(w.versions[0].id, key);
    assert.ok(w.facultyIds.includes("yogesh-kumar-meena"));
    assert.ok(w.versions.some((p) => p.links.arxiv));
  }
  for (const key of [
    "conf/pakdd/KumarBMRL18",
    "journals/corr/abs-1803-03664",
    "journals/csr/NahtaCMG24",
    "journals/mta/JainGM25",
  ])
    assert.ok(!findWork(key)?.facultyIds.includes("yogesh-kumar-meena"));
  assert.equal(
    findWork("journals/corr/abs-2606-02035").versions[0].type,
    "preprint",
  );
});

test("a paper and its dataset, close titles and different authors stay separate", () => {
  assert.notEqual(
    findWork("conf/icip/AliVDKKDMSKR25"),
    findWork("data/12/AliVDKKDMSKR25"),
  );
  assert.notEqual(findWork("conf/stoc/Dey024"), findWork("conf/esa/Dey024"));
  const p = data.publications[0];
  const q = {
    ...p,
    id: "other",
    links: { ee: [] },
    authors: [{ name: "Another author" }],
  };
  assert.equal(groupPublications([p, q], []).length, 2);
});

test("a later DBLP import absorbs a faculty submission by DOI without losing attribution", () => {
  const paper = additions.find((a) => a.title.startsWith("Muteract"));
  const record = {
    ...data.publications[0],
    facultyIds: ["shouvick-mondal"],
    links: { doi: paper.doi.toUpperCase(), ee: [] },
  };
  const merged = groupPublications([record], [paper]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].versions.length, 1);
  assert.deepEqual(merged[0].facultyIds, [
    "shouvick-mondal",
    "yogesh-kumar-meena",
  ]);
  assert.deepEqual(record.facultyIds, ["shouvick-mondal"]);
});
