import json
import re
import subprocess

devices = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "devices", "available", "-j"]))["devices"]
runtimes = [key for key in devices if "iOS-" in key]
for runtime in sorted(runtimes, key=lambda key: list(map(int, re.findall(r"\d+", key))), reverse=True):
    for name in ("iPhone 17", "iPhone 17 Pro", "iPhone 16 Pro"):
        for device in devices[runtime]:
            if device["name"] == name:
                print("UDID=" + device["udid"])
                raise SystemExit(0)
raise SystemExit("No 1206 x 2622 iPhone simulator installed")
