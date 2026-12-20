"""Follow a recurring image through two signed saves and a separate, live tab test."""
import argparse

from fixture import serve
from stage11 import run


if __name__ == "__main__":
    targets = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=[*targets, "all"], default="all")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O to enable assertions.")
    for target in targets if args.browser == "all" else (args.browser,):
        with serve() as fixture:
            run(target, fixture.url.replace("localhost", "127.0.0.1") + "cacheable")
            assert fixture.hits == 1
        print("Verified Stage 14", target, "destination investigation and guided undo", flush=True)
