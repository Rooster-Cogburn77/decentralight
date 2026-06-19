from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]
EXAMPLE_DIR = ROOT / "examples"


class HomeAssistantExampleLoader(yaml.SafeLoader):
    pass


def construct_include(loader: HomeAssistantExampleLoader, node: yaml.Node) -> str:
    return loader.construct_scalar(node)


HomeAssistantExampleLoader.add_constructor("!include", construct_include)


def main() -> None:
    for path in sorted(EXAMPLE_DIR.glob("*.yaml")):
        with path.open("r", encoding="utf-8") as handle:
            yaml.load(handle, Loader=HomeAssistantExampleLoader)
        print(f"ok {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
