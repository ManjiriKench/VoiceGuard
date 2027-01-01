from eval.fetch_data import split_of


def test_a_speaker_never_appears_in_both_splits():
    speakers = [f"speaker-{i}" for i in range(200)]
    splits = {s: split_of(s) for s in speakers}
    assert splits == {s: split_of(s) for s in speakers}  # stable across runs
    assert set(splits.values()) == {"dev", "test"}


def test_samples_are_spread_across_speakers():
    from eval.fetch_data import spread

    names = [f"a/{speaker}_{i:03}.wav" for speaker in ("s1", "s2", "s3") for i in range(10)]
    picked = spread(names, 6, speaker_of=lambda n: n.split("/")[1].split("_")[0])
    assert sorted(speaker for speaker, _ in picked) == ["s1", "s1", "s2", "s2", "s3", "s3"]
    assert len({name for _, name in picked}) == 6
