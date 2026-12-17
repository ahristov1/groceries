import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest

from server import ApplicationServer, Store


class GroceryApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.grocery_path = Path(self.directory.name) / "groceries.json"
        self.todo_path = Path(self.directory.name) / "todos.json"
        self.server = ApplicationServer(("127.0.0.1", 0), Store(self.grocery_path), Store(self.todo_path))
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()
        self.connection = http.client.HTTPConnection(*self.server.server_address)

    def tearDown(self):
        self.connection.close()
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()
        self.directory.cleanup()

    def request(self, method, path, body=None):
        data = json.dumps(body) if body is not None else None
        headers = {"Content-Type": "application/json"} if body is not None else {}
        self.connection.request(method, path, body=data, headers=headers)
        response = self.connection.getresponse()
        return response.status, json.loads(response.read())

    def test_create_edit_check_and_delete_persist(self):
        status, item = self.request("POST", "/api/groceries", {"name": "  Apples  "})
        self.assertEqual(status, 200)
        self.assertEqual(item["name"], "Apples")
        path = "/api/groceries/" + item["id"]
        status, updated = self.request("PATCH", path, {"name": "Pears", "checked": True})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(self.grocery_path.read_text()), [updated])
        self.assertEqual(self.request("GET", "/api/groceries"), (200, [updated]))
        self.assertEqual(self.request("DELETE", path)[0], 200)
        self.assertEqual(json.loads(self.grocery_path.read_text()), [])
        self.assertEqual(self.request("DELETE", path)[0], 404)

    def test_invalid_input_does_not_change_file(self):
        self.assertEqual(self.request("POST", "/api/groceries", {"name": "  "})[0], 400)
        self.assertEqual(self.request("POST", "/api/groceries", {"name": "x" * 121})[0], 400)
        _, item = self.request("POST", "/api/groceries", {"name": "Milk"})
        path = "/api/groceries/" + item["id"]
        self.assertEqual(self.request("PATCH", path, {"checked": "yes"})[0], 400)
        self.assertEqual(json.loads(self.grocery_path.read_text()), [item])
        self.connection.request("POST", "/api/groceries", body='{"name":"Unwanted"}',
                                headers={"Content-Type": "text/plain"})
        response = self.connection.getresponse()
        self.assertEqual(response.status, 400)
        response.read()
        self.assertEqual(json.loads(self.grocery_path.read_text()), [item])

    def test_corrupt_storage_is_not_overwritten(self):
        self.grocery_path.write_text("{broken", encoding="utf-8")
        self.assertEqual(self.request("GET", "/api/groceries")[0], 500)
        self.assertEqual(self.request("POST", "/api/groceries", {"name": "Milk"})[0], 500)
        self.assertEqual(self.grocery_path.read_text(encoding="utf-8"), "{broken")

    def test_prefixed_routes_and_redirect(self):
        self.server.base_path = "/groceriesprivate"
        self.connection.request("GET", "/groceriesprivate?view=1")
        response = self.connection.getresponse()
        self.assertEqual(response.status, 308)
        self.assertEqual(response.getheader("Location"), "/groceriesprivate/?view=1")
        response.read()
        for path in ("/groceriesprivate/", "/groceriesprivate/style.css", "/groceriesprivate/app.js"):
            self.connection.request("GET", path)
            response = self.connection.getresponse()
            self.assertEqual(response.status, 200, path)
            response.read()
        status, item = self.request("POST", "/groceriesprivate/api/groceries", {"name": "Milk"})
        self.assertEqual(status, 200)
        path = "/groceriesprivate/api/groceries/" + item["id"]
        self.assertEqual(self.request("PATCH", path, {"checked": True})[0], 200)
        self.assertEqual(self.request("DELETE", path)[0], 200)
        for path in ("/", "/api/groceries", "/groceriesprivate-extra/api/groceries"):
            self.connection.request("GET", path)
            response = self.connection.getresponse()
            self.assertEqual(response.status, 404, path)
            response.read()

    def test_todo_create_edit_check_and_delete_persist(self):
        status, item = self.request("POST", "/api/todos", {"name": "  Buy milk  ", "location": "LIDL"})
        self.assertEqual(status, 200)
        self.assertEqual(item["name"], "Buy milk")
        self.assertEqual(item["location"], "LIDL")
        path = "/api/todos/" + item["id"]
        status, updated = self.request("PATCH", path, {"name": "Buy eggs", "location": "REWE", "checked": True})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(self.todo_path.read_text()), [updated])
        self.assertEqual(self.request("GET", "/api/todos"), (200, [updated]))
        self.assertEqual(self.request("DELETE", path)[0], 200)
        self.assertEqual(json.loads(self.todo_path.read_text()), [])
        self.assertEqual(self.request("DELETE", path)[0], 404)

    def test_todo_invalid_input_does_not_change_file(self):
        self.assertEqual(self.request("POST", "/api/todos", {"name": "  ", "location": ""})[0], 400)
        self.assertEqual(self.request("POST", "/api/todos", {"name": "x" * 121, "location": "Here"})[0], 400)
        self.assertEqual(self.request("POST", "/api/todos", {"name": "Task", "location": "x" * 81})[0], 400)
        _, item = self.request("POST", "/api/todos", {"name": "Pay bill", "location": "Bank"})
        path = "/api/todos/" + item["id"]
        self.assertEqual(self.request("PATCH", path, {"checked": "yes"})[0], 400)
        self.assertEqual(json.loads(self.todo_path.read_text()), [item])


if __name__ == "__main__":
    unittest.main()
