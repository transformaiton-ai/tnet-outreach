"""Run in the pinned engine's Python environment. Uses temporary files and no accounts."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, AsyncMock, Mock

TEMP = tempfile.TemporaryDirectory()
os.environ["SELLBIRD_HOME"] = TEMP.name
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import bridge
from sellbird import home, paths
from sellbird.state import StateManager
from sellbird.config import load_config, load_env
from sellbird.integrations.mail_provider import MailProvider


class TestAdapter(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        home.seed_home(paths.PROJECT_ROOT, home.bundled_defaults())
        self.state = StateManager()
        await self.state.init_db()
        self.config = load_config()
        self.env = load_env()

    async def test_queue(self):
        provider = Mock(spec=MailProvider)
        provider.name = "gmail"
        provider.is_configured.return_value = True
        data = {"email": "first@business.example", "name": "Local test",
                "draft": {"subject": "Test only", "body": "Sample body"}}
        with patch("sellbird.integrations.mail_provider.get_mail_provider", return_value=provider), \
             patch.object(bridge, "check_address", AsyncMock(return_value={"status": "Verified"})):
            first = await bridge.queue(data, self.state, self.config, self.env)
            self.assertEqual(first, await bridge.queue(data, self.state, self.config, self.env))
            self.assertEqual(len(await self.state.get_outbox(status="pending_review")), 1)
            self.assertEqual(len(await self.state.get_outbox(status="approved")), 0)
            data["draft"]["body"] = "Changed"
            with self.assertRaises(bridge.Guidance):
                await bridge.queue(data, self.state, self.config, self.env)
            self.config.channels.email.require_approval = False
            with self.assertRaises(bridge.Guidance):
                await bridge.queue(data, self.state, self.config, self.env)
        provider.send_email.assert_not_called()

    async def test_blocked(self):
        address = "nobody@internalfixture.com"
        await self.state.add_suppression("address", address, source="tnet")
        with patch("sellbird.integrations.email_finder.verify_published_address", AsyncMock()) as verifier:
            for target in [address, "demo@demo.example", "a@example.com", "bad"]:
                with self.assertRaises(bridge.Guidance):
                    await bridge.check_address(target, self.state, self.config, self.env)
            verifier.assert_not_awaited()

    async def test_research(self):
        import httpx
        html = '<a href="mailto:hello@fixture.com">Email us</a>'
        def local(req):
            return httpx.Response(200, text=html, headers={"Content-Type": "text/html"})
        with patch("sellbird.public_http.public_http_client", return_value=httpx.AsyncClient(
                transport=httpx.MockTransport(local))):
            results = await bridge.research("https://fixture.example")
            self.assertEqual(results["emails"][0]["email"], "hello@fixture.com")

    async def test_chat(self):
        with patch("sellbird.brain.Brain.is_within_budget", AsyncMock(return_value=True)), \
             patch("sellbird.brain.Brain.think", AsyncMock(return_value="Draft suggestion")):
            self.assertEqual((await bridge.handle("ask", {"question": "Test"}))["answer"], "Draft suggestion")


if __name__ == "__main__":
    unittest.main()
