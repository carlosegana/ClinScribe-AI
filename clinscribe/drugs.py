from functools import lru_cache
from pathlib import Path


@lru_cache
def drugs() -> list[list[str]]:
    """Every drug in drugs.txt with all its names, Spanish first."""
    lines = (Path(__file__).parent / "drugs.txt").read_text(encoding="utf-8").splitlines()
    return [
        list(dict.fromkeys(name.strip() for name in line.split("/")))
        for line in lines
        if line.strip() and not line.startswith("#")
    ]


def all_names() -> list[str]:
    return [name for names in drugs() for name in names]
