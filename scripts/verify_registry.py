#!/usr/bin/env python3
"""Validate config/registry.json without third-party dependencies.

Usage:
    python3 scripts/verify_registry.py [path]
"""

import json
import re
import sys
import urllib.parse

ID_RE = re.compile(r"^[a-z0-9][a-z0-9.-]*$")
FAMILIES = {"deb", "rpm", "arch", "mixed"}
RELEASE_FAMILIES = {"deb", "rpm", "arch"}
STATUSES = {"rolling", "stable", "lts", "eol"}
ABIS = {"1.0", "2.0"}
ACCESS = {"public", "licensed"}

TOP_KEYS = {"schema_version", "generated_at", "defaults", "distros"}
DEFAULTS_KEYS = {"enabled", "arch_group"}
DISTRO_KEYS = {"id", "name", "family", "homepage", "releases"}
RELEASE_KEYS = {"id", "name", "family", "version", "status", "abi", "indexes"}
INDEX_KEYS = {
    "id", "name", "arch", "arch_group", "base_url", "source_base_url",
    "suite", "component", "mirrors", "enabled", "priority", "access", "auth",
}
AUTH_KEYS = {"type", "username_env", "password_env", "password_file"}


class Checker:
    def __init__(self):
        self.errors = []
        self.path = ""
        self.family = ""

    def fail(self, message):
        self.errors.append(f"{self.path}: {message}" if self.path else message)

    def object(self, value, path, allowed, required=()):
        self.path = path
        if not isinstance(value, dict):
            self.fail("must be an object")
            return False
        for key in value:
            if key not in allowed:
                self.fail(f"unknown field {key!r}")
        for key in required:
            if key not in value:
                self.fail(f"missing required field {key!r}")
        return True

    def string(self, value, path, required=True):
        self.path = path
        if value is None:
            if required:
                self.fail("is required")
            return False
        if not isinstance(value, str) or not value.strip():
            self.fail("must be a non-empty string")
            return False
        return True

    def identifier(self, value, path):
        self.path = path
        if not isinstance(value, str) or not ID_RE.fullmatch(value) or len(value) > 64:
            self.fail("must match ^[a-z0-9][a-z0-9.-]*$ and be at most 64 characters")
            return False
        return True

    def url(self, value, path):
        self.path = path
        if not isinstance(value, str):
            self.fail("must be a string")
            return False
        parsed = urllib.parse.urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            self.fail("must be an absolute http/https URL")
            return False
        return True

    def boolean(self, value, path):
        self.path = path
        if not isinstance(value, bool):
            self.fail("must be a boolean")
            return False
        return True

    def integer(self, value, path, minimum=None, maximum=None):
        self.path = path
        if isinstance(value, bool) or not isinstance(value, int):
            self.fail("must be an integer")
            return False
        if minimum is not None and value < minimum:
            self.fail(f"must be >= {minimum}")
        if maximum is not None and value > maximum:
            self.fail(f"must be <= {maximum}")
        return True

    def check_index(self, idx, path, family):
        if not self.object(idx, path, INDEX_KEYS, ("id", "name", "arch", "base_url")):
            return
        self.identifier(idx.get("id"), path + ".id")
        self.string(idx.get("name"), path + ".name")
        self.string(idx.get("arch"), path + ".arch")
        self.url(idx.get("base_url"), path + ".base_url")

        if "arch_group" in idx:
            self.string(idx["arch_group"], path + ".arch_group")
        if "mirrors" in idx:
            self.path = path + ".mirrors"
            mirrors = idx["mirrors"]
            if not isinstance(mirrors, list) or not mirrors:
                self.fail("must be a non-empty array")
            else:
                for i, mirror in enumerate(mirrors):
                    self.url(mirror, f"{path}.mirrors[{i}]")
        if "enabled" in idx:
            self.boolean(idx["enabled"], path + ".enabled")
        if "priority" in idx:
            self.integer(idx["priority"], path + ".priority", 0, 1000)

        if "source_base_url" in idx:
            self.url(idx["source_base_url"], path + ".source_base_url")
            if family != "rpm":
                self.path = path + ".source_base_url"
                self.fail("is only supported for rpm")

        if family == "deb":
            self.string(idx.get("suite"), path + ".suite")
            self.string(idx.get("component"), path + ".component")
        elif family == "arch":
            self.string(idx.get("component"), path + ".component")

        if "access" in idx:
            self.path = path + ".access"
            if idx["access"] not in ACCESS:
                self.fail("must be public or licensed")
        if "auth" in idx:
            auth = idx["auth"]
            if not self.object(auth, path + ".auth", AUTH_KEYS, ("username_env",)):
                return
            self.string(auth.get("username_env"), path + ".auth.username_env")
            if "type" in auth:
                self.path = path + ".auth.type"
                if auth["type"] != "basic":
                    self.fail('must be "basic"')
            has_env = "password_env" in auth
            has_file = "password_file" in auth
            if has_env == has_file:
                self.path = path + ".auth"
                self.fail("set exactly one of password_env or password_file")
            if has_env:
                self.string(auth["password_env"], path + ".auth.password_env")
            if has_file:
                self.string(auth["password_file"], path + ".auth.password_file")

    def check_release(self, rel, path, distro_family):
        if not self.object(rel, path, RELEASE_KEYS, ("id", "name", "version", "status", "indexes")):
            return
        self.identifier(rel.get("id"), path + ".id")
        self.string(rel.get("name"), path + ".name")
        self.string(rel.get("version"), path + ".version")

        family = rel.get("family", distro_family)
        self.path = path + ".family"
        if family not in RELEASE_FAMILIES:
            self.fail(f"must be one of {', '.join(sorted(RELEASE_FAMILIES))}")

        self.path = path + ".status"
        if rel["status"] not in STATUSES:
            self.fail(f"must be one of {', '.join(sorted(STATUSES))}")

        if "abi" in rel:
            self.path = path + ".abi"
            if rel["abi"] not in ABIS:
                self.fail('must be "1.0" or "2.0"')

        indexes = rel.get("indexes")
        if not isinstance(indexes, list) or not indexes:
            self.path = path + ".indexes"
            self.fail("must be a non-empty array")
            return
        seen = set()
        for i, idx in enumerate(indexes):
            ipath = f"{path}.indexes[{i}]"
            self.check_index(idx, ipath, family)
            if isinstance(idx, dict):
                key = (idx.get("id"), idx.get("arch"))
                if key in seen:
                    self.path = ipath
                    self.fail(f"duplicate index id/arch {key}")
                seen.add(key)

    def check(self, doc):
        if not self.object(doc, "", TOP_KEYS, ("schema_version", "distros")):
            return
        self.path = "schema_version"
        if isinstance(doc["schema_version"], bool) or doc["schema_version"] != 1:
            self.fail("must be 1")

        if "generated_at" in doc:
            self.string(doc["generated_at"], "generated_at", required=False)

        if "defaults" in doc:
            defaults = doc["defaults"]
            if self.object(defaults, "defaults", DEFAULTS_KEYS):
                if "enabled" in defaults:
                    self.boolean(defaults["enabled"], "defaults.enabled")
                if "arch_group" in defaults:
                    self.string(defaults["arch_group"], "defaults.arch_group")

        distros = doc["distros"]
        if not isinstance(distros, list) or not distros:
            self.path = "distros"
            self.fail("must be a non-empty array")
            return

        seen = set()
        for i, distro in enumerate(distros):
            dpath = f"distros[{i}]"
            if not self.object(distro, dpath, DISTRO_KEYS, ("id", "name", "family", "homepage", "releases")):
                continue
            self.identifier(distro.get("id"), dpath + ".id")
            self.string(distro.get("name"), dpath + ".name")
            self.path = dpath + ".family"
            family = distro.get("family")
            if family not in FAMILIES:
                self.fail(f"must be one of {', '.join(sorted(FAMILIES))}")
            self.url(distro.get("homepage"), dpath + ".homepage")

            did = distro.get("id")
            if did in seen:
                self.path = dpath + ".id"
                self.fail(f"duplicates distro {did!r}")
            seen.add(did)

            releases = distro.get("releases")
            if not isinstance(releases, list) or not releases:
                self.path = dpath + ".releases"
                self.fail("must be a non-empty array")
                continue
            release_ids = set()
            for j, rel in enumerate(releases):
                rpath = f"{dpath}.releases[{j}]"
                self.check_release(rel, rpath, family)
                if isinstance(rel, dict):
                    rid = rel.get("id")
                    if rid in release_ids:
                        self.path = rpath + ".id"
                        self.fail(f"duplicates release {rid!r}")
                    release_ids.add(rid)


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "config/registry.json"
    try:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
    except OSError as exc:
        print(f"ERROR: cannot read {path}: {exc}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as exc:
        print(f"ERROR: invalid JSON in {path}: {exc}", file=sys.stderr)
        return 1

    checker = Checker()
    checker.check(doc)
    if checker.errors:
        print(f"FAILED: {path}", file=sys.stderr)
        for err in checker.errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    distros = doc["distros"]
    releases = sum(len(d["releases"]) for d in distros)
    indexes = sum(len(r["indexes"]) for d in distros for r in d["releases"])
    print(f"OK {path}: {len(distros)} distros, {releases} releases, {indexes} indexes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
