export interface Publication {
  id: string;
  title: string;
  type: string;
  year: number;
  venue: string;
  authors: { name: string; pid?: string }[];
  facultyIds: string[];
  areaKeywords: string[];
  links: { doi?: string; arxiv?: string; dblp?: string; ee: string[] };
}

type Addition = Omit<Publication, "id" | "authors" | "links"> & {
  authors: string[];
  doi: string;
};

// Reviewed title changes and differing author lists. Avoid fuzzy matching:
// even a single word (e.g. "dual" fault tolerance) can change the result.
const versionOf = new Map([
  ["journals/corr/abs-2503-15222", "conf/icwsm/KadasiKCSSSSMJS25"],
  ["journals/corr/abs-2503-23088", "conf/emnlp/BeniwalVKSJDDAK25"],
  ["journals/corr/abs-2110-01208", "journals/taco/SinghSPJMA23"],
  ["journals/corr/abs-2201-09280", "journals/health/AdhikaryLFPSKBBPP23"],
  ["journals/corr/abs-2012-06469", "conf/wacv/MastanRS22"],
  ["journals/corr/abs-2512-07712", "conf/icvgip/DuttaKVR25"],
  ["journals/corr/abs-2406-14020", "conf/comsnets/SekarKK25"],
  ["journals/corr/abs-2411-15414", "journals/popets/KancherlaBSB25"],
  ["journals/iacr/BhargavanBHKPSWW23", "conf/esorics/BhargavanBHKPSWW23"],
  ["journals/iacr/HoPBB22", "conf/sp/HoPBB22"],
  ["journals/corr/abs-2106-03601", "conf/seke/LiKRL21"],
  ["journals/corr/abs-2101-06217", "conf/ncc/GangopadhyaySR22"],
  ["journals/corr/abs-2106-09358", "conf/ncc/KumawatKR22"],
  ["journals/corr/abs-1908-03793", "conf/icadl/Hazra0GA019"],
  ["journals/corr/PachoriDR17", "journals/ijon/PachoriDR18"],
  ["journals/corr/DasER15", "conf/cocoon/DasER16"],
  ["journals/corr/GangopadhyayTJR15", "conf/globalsip/GangopadhyayTJR16"],
  ["journals/corr/BatraGJWS14", "conf/sensys/BatraGJWS14"],
  ["journals/corr/KellyBPDKRSS14", "conf/sensys/KellyBPDKRSS14"],
  ["journals/corr/abs-1304-0378", "conf/focs/GuptaP13"],
  ["journals/siamcomp/DasguptaDHKM09", "conf/soda/DasguptaDHKM08"],
  ["conf/aaai/MadathilMS26", "journals/aamas/MadathilMS25"],
]);

function identity(p: Publication) {
  // Exclude datasets, edited volumes and theses even if a paper shares the title.
  if (
    !["journal", "conference", "preprint"].includes(p.type) ||
    !p.authors.length
  )
    return p.id;
  const title = p.title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{Sm}]/gu, "");
  const authors = p.authors.map((a) => a.pid || a.name.toLowerCase()).sort();
  return title ? JSON.stringify([title, authors]) : p.id;
}

function byDate(a: Publication, b: Publication) {
  return b.year - a.year || a.title.localeCompare(b.title);
}

export function groupPublications(
  records: Publication[],
  additions: Addition[],
) {
  const byId = new Map(records.map((p) => [p.id, p]));
  const byDoi = new Map<string, Publication>();
  const groups = new Map<string, Publication[]>();
  const priority = ["journal", "conference", "preprint"];

  // Prefer DBLP metadata if a faculty submission is indexed on a later import.
  for (const { doi, authors, ...paper } of additions) {
    const id = "doi:" + doi.toLowerCase();
    byId.set(id, {
      ...paper,
      id,
      authors: authors.map((name) => ({ name })),
      links: { doi, ee: ["https://doi.org/" + doi] },
    });
  }
  for (const p of byId.values()) {
    const doi = p.links.doi?.toLowerCase();
    const existing = doi && byDoi.get(doi);
    if (existing) {
      existing.facultyIds = [
        ...new Set([...existing.facultyIds, ...p.facultyIds]),
      ];
      continue;
    }
    const record = { ...p };
    if (doi) byDoi.set(doi, record);
    const key = identity(byId.get(versionOf.get(p.id) ?? "") ?? p);
    const versions = groups.get(key) ?? [];
    versions.push(record);
    groups.set(key, versions);
  }
  return [...groups.values()]
    .map((versions) => {
      versions.sort(
        (a, b) =>
          priority.indexOf(a.type) - priority.indexOf(b.type) || byDate(a, b),
      );
      return {
        versions,
        facultyIds: [...new Set(versions.flatMap((p) => p.facultyIds))],
        areaKeywords: [...new Set(versions.flatMap((p) => p.areaKeywords))],
      };
    })
    .sort((a, b) => byDate(a.versions[0], b.versions[0]));
}
