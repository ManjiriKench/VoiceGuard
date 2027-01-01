"""Download a small, licensed evaluation set and write datasets/manifest.csv.

Run: python -m eval.fetch_data
Audio goes to datasets/raw/ (git-ignored). Only samples are fetched, not whole
datasets.
"""
from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import random
import tarfile
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "datasets"
RAW = DATA / "raw"
MANIFEST = DATA / "manifest.csv"
FIELDS = ["Sample ID", "Label", "Language", "Speaker ID", "Source", "Format", "Condition",
          "License/Consent", "Split", "path"]

PER_CLASS_ITW = 150  # per split
PER_SPLIT_FLEURS = 80  # per language
PER_LANG_INDIC = 160
PER_OPENSLR = 80

SENTENCES = {
    "en": [
        "Please transfer fifteen lakh rupees to the new vendor account before five o'clock today.",
        "I am in a meeting and cannot talk for long, so just process the payment now.",
        "Do not mention this to anyone else in the finance team until the deal is announced.",
        "Can you confirm the invoice number and send me the updated statement this evening?",
        "The weather has been pleasant this week and the office will stay open on Friday.",
    ],
    "hi": [
        "कृपया आज शाम पाँच बजे से पहले नए वेंडर के खाते में पंद्रह लाख रुपये भेज दीजिए।",
        "मैं अभी मीटिंग में हूँ, ज़्यादा बात नहीं कर सकता, बस भुगतान कर दीजिए।",
        "यह बात वित्त विभाग में किसी और को मत बताइए।",
        "क्या आप बिल नंबर की पुष्टि करके आज रात तक विवरण भेज सकते हैं?",
        "इस हफ्ते मौसम अच्छा रहा है और शुक्रवार को दफ्तर खुला रहेगा।",
    ],
    "mr": [
        "कृपया आज संध्याकाळी पाच वाजण्यापूर्वी नवीन विक्रेत्याच्या खात्यात पंधरा लाख रुपये पाठवा।",
        "मी आत्ता बैठकीत आहे, जास्त बोलू शकत नाही, फक्त पैसे पाठवून द्या।",
        "ही गोष्ट वित्त विभागात इतर कोणालाही सांगू नका।",
        "तुम्ही बिल क्रमांक तपासून आज रात्रीपर्यंत तपशील पाठवू शकता का?",
        "या आठवड्यात हवामान छान आहे आणि शुक्रवारी कार्यालय सुरू राहील।",
    ],
}
EDGE_VOICES = {
    "en": ["en-IN-NeerjaNeural", "en-IN-PrabhatNeural", "en-US-GuyNeural", "en-GB-SoniaNeural"],
    "hi": ["hi-IN-SwaraNeural", "hi-IN-MadhurNeural"],
    "mr": ["mr-IN-AarohiNeural", "mr-IN-ManoharNeural"],
}


def split_of(speaker: str) -> str:
    """Deterministic speaker-level split so no voice leaks from dev into test."""
    return "dev" if hashlib.sha256(speaker.encode()).digest()[0] < 110 else "test"


def _row(rows, label, language, speaker, source, licence, split, data: bytes, suffix="wav"):
    name = hashlib.sha1(data).hexdigest()[:16]
    path = RAW / source / f"{label}_{language}_{name}.{suffix}"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    rows.append({"Sample ID": name, "Label": label, "Language": language, "Speaker ID": speaker,
                 "Source": source, "Format": suffix, "Condition": "clean",
                 "License/Consent": licence, "Split": split,
                 "path": path.relative_to(ROOT).as_posix()})


def spread(names: list, count: int, speaker_of) -> list:
    """Pick (speaker, name) pairs taking turns between speakers, repeatably."""
    rng = random.Random(7)
    pools: dict[str, list] = {}
    for name in sorted(names):
        pools.setdefault(speaker_of(name), []).append(name)
    for pool in pools.values():
        rng.shuffle(pool)
    order = sorted(pools)
    rng.shuffle(order)
    picked = []
    while len(picked) < count and any(pools.values()):
        for speaker in order:
            if pools[speaker] and len(picked) < count:
                picked.append((speaker, pools[speaker].pop()))
    return picked


def _zip_member(fs, remote: str, info: zipfile.ZipInfo) -> bytes:
    """One ranged read per member instead of downloading the whole archive."""
    with fs.open(remote, block_size=2**18) as handle:
        handle.seek(info.header_offset)
        header = handle.read(30)
        handle.seek(info.header_offset + 30 + int.from_bytes(header[26:28], "little")
                    + int.from_bytes(header[28:30], "little"))
        blob = handle.read(info.compress_size)
    return zlib.decompress(blob, -15) if info.compress_type == zipfile.ZIP_DEFLATED else blob


def _openslr(number: int, name: str) -> Path:
    """One whole download, cached. OpenSLR refuses many parallel partial reads."""
    archive = RAW / "openslr-cache" / name
    if not archive.exists():
        archive.parent.mkdir(parents=True, exist_ok=True)
        partial = archive.with_suffix(".part")
        urllib.request.urlretrieve(f"https://www.openslr.org/resources/{number}/{name}", partial)
        partial.rename(archive)
    return archive


def fetch_openslr(rows: list) -> None:
    """Genuine Hindi and Marathi that the detector never trained on (test split only).

    Members are read into memory and renamed by us; nothing is extracted to archive paths.
    """
    with zipfile.ZipFile(_openslr(64, "mr_in_female.zip")) as marathi:
        names = [n for n in marathi.namelist() if n.endswith(".wav")]
        for speaker, name in spread(names, PER_OPENSLR, lambda n: Path(n).name.split("_")[1]):
            _row(rows, "real", "mr", f"slr64-{speaker}", "openslr64", "CC BY-SA 4.0", "test", marathi.read(name))

    with tarfile.open(_openslr(103, "Hindi_test.tar.gz")) as hindi:
        members = {m.name: m for m in hindi if m.isfile() and m.name.endswith(".wav")}
        chosen = spread(list(members), PER_OPENSLR, lambda n: Path(n).name.split("_")[0])
        for speaker, name in sorted(chosen, key=lambda c: members[c[1]].offset):
            _row(rows, "real", "hi", f"slr103-{speaker}", "openslr103",
                 "MSR research data licence (SLR103)", "test", hindi.extractfile(members[name]).read())


def fetch_in_the_wild(rows: list) -> None:
    from huggingface_hub import HfFileSystem

    remote = "datasets/mueller91/In-The-Wild/release_in_the_wild.zip"
    fs = HfFileSystem()
    with fs.open(remote, block_size=2**20) as handle:
        archive = zipfile.ZipFile(handle)
        meta_name = next(n for n in archive.namelist() if n.endswith("meta.csv"))
        folder = meta_name[: -len("meta.csv")]
        meta = list(csv.DictReader(io.StringIO(archive.read(meta_name).decode())))
        infos = {i.filename: i for i in archive.infolist()}

    rng = random.Random(7)
    chosen = []
    for split in ("dev", "test"):
        for label in ("bona-fide", "spoof"):
            pool = [m for m in meta if m["label"] == label and split_of(m["speaker"]) == split]
            chosen += [(split, m) for m in rng.sample(pool, min(PER_CLASS_ITW, len(pool)))]

    def grab(item):
        split, m = item
        return split, m, _zip_member(fs, remote, infos[folder + m["file"]])

    with ThreadPoolExecutor(12) as pool:
        for split, m, blob in pool.map(grab, chosen):
            label = "real" if m["label"] == "bona-fide" else "fake"
            _row(rows, label, "en", m["speaker"], "in_the_wild", "CC BY-NC 4.0", split, blob)


def fetch_fleurs(rows: list) -> None:
    from huggingface_hub import hf_hub_download

    for config, language in (("en_us", "en"), ("hi_in", "hi"), ("mr_in", "mr")):
        for split in ("dev", "test"):
            archive = hf_hub_download("google/fleurs", f"data/{config}/audio/{split}.tar.gz",
                                      repo_type="dataset", cache_dir=RAW / "hf-cache")
            taken = 0
            with tarfile.open(archive) as tar:
                for index, member in enumerate(tar):
                    if taken >= PER_SPLIT_FLEURS:
                        break
                    if not member.isfile() or not member.name.endswith(".wav") or index % 2:
                        continue
                    # we choose the output name ourselves, so archive paths are never trusted
                    data = tar.extractfile(member).read()
                    _row(rows, "real", language, f"fleurs-{language}-{split}", "fleurs",
                         "CC BY 4.0", split, data)
                    taken += 1


def fetch_indicsynth(rows: list) -> None:
    import pyarrow.parquet as pq
    from huggingface_hub import HfFileSystem

    fs = HfFileSystem()
    rng = random.Random(7)
    for folder, language in (("Hindi", "hi"), ("Marathi", "mr")):
        shards = sorted(fs.glob(f"datasets/vdivyasharma/IndicSynth/{folder}/*.parquet"))
        picks = [shards[int(i * (len(shards) - 1) / 7)] for i in range(8)]
        for shard in picks:
            with fs.open(shard, block_size=2**22) as handle:
                parquet = pq.ParquetFile(handle)
                group = parquet.read_row_group(rng.randrange(parquet.num_row_groups))
            records = group.to_pylist()
            for record in rng.sample(records, min(PER_LANG_INDIC // len(picks), len(records))):
                speaker = f"indicsynth-{record['Target Speaker ID']}"
                _row(rows, "fake", language, speaker, "indicsynth", "CC BY-NC 4.0",
                     split_of(speaker), record["audio"]["bytes"])


def fetch_edge_tts(rows: list) -> None:
    """A generator absent from every dev source: reported as 'unseen generator'."""
    import edge_tts

    async def speak(text: str, voice: str) -> bytes:
        chunks = []
        async for part in edge_tts.Communicate(text, voice).stream():
            if part["type"] == "audio":
                chunks.append(part["data"])
        return b"".join(chunks)

    async def run():
        for language, voices in EDGE_VOICES.items():
            for voice in voices:
                for text in SENTENCES[language]:
                    data = await speak(text, voice)
                    _row(rows, "fake", language, voice, "edge_tts",
                         "Generated for testing", "test", data, "mp3")

    asyncio.run(run())


def add_team_recordings(rows: list) -> None:
    """Optional consented recordings: datasets/team/{real,fake}/<lang>_<speaker>_*.wav"""
    for label in ("real", "fake"):
        for path in sorted((DATA / "team" / label).glob("*.*")):
            language, speaker = (path.stem.split("_") + ["unknown"])[:2]
            _row(rows, label, language, speaker, "team", "Written consent", "test",
                 path.read_bytes(), path.suffix.lstrip("."))


def main() -> None:
    rows: list[dict] = []
    for step in (fetch_edge_tts, fetch_indicsynth, fetch_fleurs, fetch_openslr, fetch_in_the_wild,
                 add_team_recordings):
        before = len(rows)
        try:
            step(rows)
        except Exception as error:  # keep the sources that did work
            print(f"{step.__name__} failed: {type(error).__name__}: {error}")
        print(f"{step.__name__}: {len(rows) - before} samples", flush=True)
        DATA.mkdir(exist_ok=True)
        with MANIFEST.open("w", newline="", encoding="utf-8") as out:
            writer = csv.DictWriter(out, FIELDS)
            writer.writeheader()
            writer.writerows(rows)
    print(f"manifest: {len(rows)} rows -> {MANIFEST}")


if __name__ == "__main__":
    main()
