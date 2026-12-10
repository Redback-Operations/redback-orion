"""Check the crowd service entry point without loading models or running video."""

import unittest

from uvicorn.importer import import_from_string


class CrowdServiceSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Resolve the same import target used to start the service.
        cls.app = import_from_string("shared.services.main:app")

    def test_demo_serves_safety_results_ui(self):
        route = next(
            (route for route in self.app.routes if getattr(route, "path", None) == "/demo"),
            None,
        )
        self.assertIsNotNone(route)
        self.assertIn("GET", route.methods)
        html = route.endpoint()
        self.assertIn("Safety Detection", html)
        self.assertIn('fetch("/process-stadium-monitoring"', html)

    def test_monitoring_response_contracts(self):
        schema = self.app.openapi()
        schemas = schema["components"]["schemas"]
        endpoints = {
            "/process-crowd-detection": "CrowdPipelineResponse",
            "/process-stadium-monitoring": "StadiumMonitoringResponse",
        }
        for path, model in endpoints.items():
            with self.subTest(path=path):
                result = schema["paths"][path]["post"]["responses"]["200"]
                response_schema = result["content"]["application/json"]["schema"]
                self.assertEqual(response_schema["$ref"], f"#/components/schemas/{model}")
                properties = schemas[model]["properties"]
                self.assertIn("stage_timings_ms", properties)
                self.assertIn("profile", properties)
                self.assertEqual(properties["safety_status"]["$ref"], "#/components/schemas/SafetyStageStatus")

        stampede = schemas["SafetyStageStatus"]["properties"]["stampede"]
        self.assertCountEqual(stampede["enum"], ["completed", "skipped"])


if __name__ == "__main__":
    unittest.main()
