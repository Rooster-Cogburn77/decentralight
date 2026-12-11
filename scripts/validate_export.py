#!/usr/bin/env python3
"""Standalone public-repo validator + zero-exemption privacy scanner for Decentralight.

Runs four checks across the entire export tree (0 exempt files) and exits non-zero on failure:

  1. ``node --check`` on ``src/decentralight-room-card.js``.
  2. PyYAML parse (HA-tag tolerant) of every YAML under ``templates/`` and ``examples/``.
  3. ``tools/generate_house.py --check`` determinism on ``examples/house.yaml``.
  4. Zero-exemption privacy & trademark scan:
     - Generic leak classes across EVERY file in the repo:
       * RFC1918 private LAN IPv4 literals
       * Hardcoded workstation user home directories
       * Real 64-bit Zigbee IEEE hardware addresses (outside 0x000000000000000x test placeholders)
       * Legacy non-portable entity prefixes
     - Strict brand scrub on user-facing code & hand-written / dashboard / snippet examples
       (``examples/generated/packages/decentralight.yaml`` embeds ``templates/decentralight_engine.yaml``
       verbatim and is proven identical via ``--check``).
     - Optional ``--deny-file <path>`` for maintainer-side private denylist audits kept
       strictly outside the public repository.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]

# Generic privacy leak patterns checked across EVERY file in the export (zero exemptions).
GENERIC_LEAK_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("RFC1918 private IPv4", re.compile(r"\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b")),
    ("Workstation user home path", re.compile(r"(?:[A-Za-z]:\\Us" r"ers\\|/Us" r"ers/|/ho" r"me/[A-Za-z0-9._-]+/)")),
    ("Non-placeholder 64-bit Zigbee IEEE", re.compile(r"\b0x(?!000000000000000)[0-9a-f]{16}\b", re.I)),
    ("Legacy non-portable entity prefix", re.compile(r"\b(?:script|light|input_text)\.h" r"ue_|\bh" r"ue-(?:room-card|lights)\b", re.I)),
]

# Brand / protocol tokens — hard-fail in BRAND_CHECK_REL only.
BRAND_TOKENS = [
    "hue", "phil", "philips", "signify",
    "manuSpecificPhilips2", "stop_hue_effect",
]

# User-facing code + example files that must be brand-clean.
BRAND_CHECK_REL = {
    "src/decentralight-room-card.js",
    "tools/generate_house.py",
    "examples/house.yaml",
    "examples/generated/decentralight_dashboard.yaml",
    "examples/generated/configuration_snippet.yaml",
}


class HAExampleLoader(yaml.SafeLoader):
    """SafeLoader tolerant of Home Assistant's custom include/secret tags."""


def _ha_scalar(loader, node):
    return loader.construct_scalar(node)


for _tag in (
    "!include", "!include_dir_named", "!include_dir_merge_list",
    "!include_dir_merge_named", "!secret",
):
    HAExampleLoader.add_constructor(_tag, _ha_scalar)


def _iter_repo_files() -> list[Path]:
    files: list[Path] = []
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file():
            continue
        parts = path.relative_to(ROOT).parts
        if ".git" in parts or "__pycache__" in parts or ".pytest_cache" in parts:
            continue
        files.append(path)
    return files


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def check_card_syntax() -> None:
    subprocess.run(
        ["node", "--check", str(ROOT / "src" / "decentralight-room-card.js")], check=True
    )
    print("PASS node --check src/decentralight-room-card.js")


def check_yaml_parse() -> None:
    files = sorted((ROOT / "templates").rglob("*.yaml")) + sorted(
        (ROOT / "examples").rglob("*.yaml")
    )
    for path in files:
        yaml.load(_read(path), Loader=HAExampleLoader)
    print(f"PASS PyYAML parse of {len(files)} YAML files under templates/ and examples/")


def check_generator_determinism() -> None:
    result = subprocess.run(
        [
            sys.executable, "-B", str(ROOT / "tools" / "generate_house.py"),
            "--config", str(ROOT / "examples" / "house.yaml"),
            "--out", str(ROOT / "examples" / "generated"), "--check",
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise SystemExit("FAIL generator determinism:\n" + result.stdout + result.stderr)
    print("PASS generator determinism (examples/generated matches examples/house.yaml)")


def check_privacy(extra_deny: list[str]) -> None:
    problems: list[str] = []
    files = _iter_repo_files()
    for path in files:
        rel = path.relative_to(ROOT).as_posix()
        text = _read(path)
        lowered = text.lower()
        for label, pat in GENERIC_LEAK_PATTERNS:
            m = pat.search(text)
            if m:
                problems.append(f"{label} ({m.group(0)!r}) in {rel}")
        for token in extra_deny:
            if token.lower() in lowered:
                problems.append(f"DENY token {token!r} in {rel}")
        if rel in BRAND_CHECK_REL:
            for token in BRAND_TOKENS:
                if token.lower() in lowered:
                    problems.append(f"BRAND token {token!r} in {rel}")
    if problems:
        for problem in problems:
            print("FAIL", problem)
        raise SystemExit(1)
    extra_note = f", {len(extra_deny)} external deny tokens" if extra_deny else ""
    print(
        f"PASS zero-exemption privacy scan across {len(files)} files "
        f"({len(GENERIC_LEAK_PATTERNS)} generic leak classes, {len(BRAND_TOKENS)} brand tokens{extra_note})"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Decentralight public export.")
    parser.add_argument(
        "--deny-file",
        type=Path,
        default=None,
        help="Optional external file (one token per line) for private pre-publish leak audits.",
    )
    args = parser.parse_args()
    extra_deny: list[str] = []
    if args.deny_file is not None:
        for line in args.deny_file.read_text(encoding="utf-8").splitlines():
            tok = line.strip()
            if tok and not tok.startswith("#"):
                extra_deny.append(tok)
    check_card_syntax()
    check_yaml_parse()
    check_generator_determinism()
    check_privacy(extra_deny)
    print("PASS Decentralight export validation")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
