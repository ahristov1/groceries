#!/usr/bin/env python3
"""A small, dependency-free server for the grocery list and to-do list."""

import argparse
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "groceries.json"
TODOS_FILE = ROOT / "todos.json"
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
}
MAX_BODY_SIZE = 4096


class StorageError(Exception):
    pass


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.Lock()

    def read(self):
        with self.lock:
            return self._read()

    def _read(self):
        if not self.path.exists():
            return []
        with self.path.open(encoding="utf-8") as file:
            items = json.load(file)
        if not isinstance(items, list):
            raise StorageError("The data must be a JSON array")
        return items

    def change(self, action):
        with self.lock:
            items = self._read()
            result = action(items)
            self._write(items)
            return result

    def _write(self, items):
        temporary_path = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=self.path.parent, delete=False
            ) as file:
                temporary_path = Path(file.name)
                json.dump(items, file, ensure_ascii=False, indent=2)
                file.write("\n")
            os.replace(temporary_path, self.path)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()


class ApplicationServer(ThreadingHTTPServer):
    def __init__(self, address, grocery_store, todo_store, base_path=""):
        super().__init__(address, RequestHandler)
        self.grocery_store = grocery_store
        self.todo_store = todo_store
        self.base_path = base_path


class RequestHandler(BaseHTTPRequestHandler):
    def route_path(self):
        path = urlsplit(self.path).path
        base = self.server.base_path
        if base and not path.startswith(base + "/"):
            self.send_error(404)
            return None
        return path[len(base):]

    def respond(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Content-Type must be application/json")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid request length") from None
        if length <= 0 or length > MAX_BODY_SIZE:
            raise ValueError("Invalid request length")
        try:
            body = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ValueError("Invalid JSON") from None
        if not isinstance(body, dict):
            raise ValueError("Expected a JSON object")
        return body

    def run_api(self, operation):
        try:
            self.respond(200, operation())
        except (OSError, json.JSONDecodeError, StorageError) as error:
            self.log_error("Storage error: %s", error)
            self.respond(500, {"error": "Could not access the file."})
        except ValueError as error:
            self.respond(400, {"error": str(error)})
        except KeyError:
            self.respond(404, {"error": "Item not found"})

    def do_GET(self):
        request = urlsplit(self.path)
        if self.server.base_path and request.path == self.server.base_path:
            location = self.server.base_path + "/"
            if request.query:
                location += "?" + request.query
            self.send_response(308)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        path = self.route_path()
        if path is None:
            return
        if path == "/api/groceries":
            self.run_api(self.server.grocery_store.read)
        elif path == "/api/todos":
            self.run_api(self.server.todo_store.read)
        elif path in STATIC_FILES:
            filename, content_type = STATIC_FILES[path]
            try:
                body = (ROOT / filename).read_bytes()
            except OSError as error:
                self.log_error("Static file error: %s", error)
                self.send_error(500)
                return
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_error(404)

    def do_POST(self):
        path = self.route_path()
        if path is None:
            return
        
        if path == "/api/groceries":
            def create():
                body = self.read_body()
                name = validate_name(body.get("name"))
                item = {"id": uuid.uuid4().hex, "name": name, "checked": False}
                return self.server.grocery_store.change(lambda items: (items.append(item), item)[1])
            self.run_api(create)
        elif path == "/api/todos":
            def create():
                body = self.read_body()
                name = validate_name(body.get("name"))
                location = validate_location(body.get("location", ""))
                item = {"id": uuid.uuid4().hex, "name": name, "location": location, "checked": False}
                return self.server.todo_store.change(lambda items: (items.append(item), item)[1])
            self.run_api(create)
        else:
            self.send_error(404)

    def do_PATCH(self):
        path = self.route_path()
        if path is None:
            return
        
        if path.startswith("/api/groceries/"):
            item_id = self.extract_id(path, "/api/groceries/")
            if item_id is None:
                return

            def update():
                body = self.read_body()
                if not body or set(body) - {"name", "checked"}:
                    raise ValueError("Provide a name or checked status")
                changes = {}
                if "name" in body:
                    changes["name"] = validate_name(body["name"])
                if "checked" in body:
                    if not isinstance(body["checked"], bool):
                        raise ValueError("Checked status must be true or false")
                    changes["checked"] = body["checked"]

                def apply(items):
                    item = find_item(items, item_id)
                    item.update(changes)
                    return item

                return self.server.grocery_store.change(apply)

            self.run_api(update)
        elif path.startswith("/api/todos/"):
            item_id = self.extract_id(path, "/api/todos/")
            if item_id is None:
                return

            def update():
                body = self.read_body()
                if not body or set(body) - {"name", "location", "checked"}:
                    raise ValueError("Provide a name, location or checked status")
                changes = {}
                if "name" in body:
                    changes["name"] = validate_name(body["name"])
                if "location" in body:
                    changes["location"] = validate_location(body["location"])
                if "checked" in body:
                    if not isinstance(body["checked"], bool):
                        raise ValueError("Checked status must be true or false")
                    changes["checked"] = body["checked"]

                def apply(items):
                    item = find_item(items, item_id)
                    item.update(changes)
                    return item

                return self.server.todo_store.change(apply)

            self.run_api(update)
        else:
            self.send_error(404)

    def do_DELETE(self):
        path = self.route_path()
        if path is None:
            return
        
        if path.startswith("/api/groceries/"):
            item_id = self.extract_id(path, "/api/groceries/")
            if item_id is None:
                return

            def delete():
                def remove(items):
                    item = find_item(items, item_id)
                    items.remove(item)
                    return item

                return self.server.grocery_store.change(remove)

            self.run_api(delete)
        elif path.startswith("/api/todos/"):
            item_id = self.extract_id(path, "/api/todos/")
            if item_id is None:
                return

            def delete():
                def remove(items):
                    item = find_item(items, item_id)
                    items.remove(item)
                    return item

                return self.server.todo_store.change(remove)

            self.run_api(delete)
        else:
            self.send_error(404)

    def extract_id(self, path, prefix):
        item_id = path[len(prefix):]
        if not item_id or "/" in item_id:
            self.send_error(404)
            return None
        return item_id


def validate_name(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Please enter a name")
    value = value.strip()
    if len(value) > 120:
        raise ValueError("Names must be 120 characters or fewer")
    return value


def validate_location(value):
    if not isinstance(value, str):
        raise ValueError("Location must be a string")
    value = value.strip()
    if len(value) > 80:
        raise ValueError("Location must be 80 characters or fewer")
    return value


def find_item(items, item_id):
    for item in items:
        if item["id"] == item_id:
            return item
    raise KeyError(item_id)


def main():
    parser = argparse.ArgumentParser(description="Run the grocery and to-do list website")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--data-file", type=Path, default=DATA_FILE)
    parser.add_argument("--todos-file", type=Path, default=TODOS_FILE)
    parser.add_argument("--base-path", default="", help="URL prefix, for example /groceriesprivate")
    args = parser.parse_args()
    if args.base_path and not re.fullmatch(r"/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", args.base_path):
        parser.error("--base-path must consist of slash-separated letters, numbers, underscores or hyphens")
    
    grocery_store = Store(args.data_file)
    todo_store = Store(args.todos_file)
    server = ApplicationServer((args.host, args.port), grocery_store, todo_store, args.base_path)
    print(f"Grocery & To-Do list running at http://{args.host}:{args.port}{args.base_path}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
